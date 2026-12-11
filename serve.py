#!/usr/bin/env python3
"""Local server for the gift box generator.

    python3 serve.py [port]        (default 8765) -> http://localhost:8765

Static files (marked no-store, so the browser never mixes old and new script
files after an update) plus a small API that keeps uploaded patterns as files
in ./patterns/, so they stay part of the generator:

    GET    /api/patterns          list saved patterns
    POST   /api/patterns          save a new one
    PUT    /api/patterns/<id>     rename / change colours, fit or files
    DELETE /api/patterns/<id>     delete it

    /manage                       the manage-patterns page

Each pattern is a folder: patterns/<id>/{meta.json, body.svg, lid.svg, thumb.png}.
The server only listens on this computer (127.0.0.1).
"""
import base64
import functools
import http.server
import json
import os
import re
import secrets
import sys
import time
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
PATTERNS = os.path.join(HERE, "patterns")
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,70}$")
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
PART_FILE = {"base": "body.svg", "lid": "lid.svg"}
MAX_REQUEST = 12 * 1024 * 1024
MAX_SVG = 5 * 1024 * 1024
MAX_THUMB = 600 * 1024


class ApiError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def slug(name):
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:30]
    return s or "pattern"


def clean_adjust(value):
    out = {}
    if not isinstance(value, dict):
        return out
    for part in PART_FILE:
        a = value.get(part)
        if isinstance(a, dict):
            try:
                out[part] = {
                    "scale": min(1.25, max(0.8, float(a.get("scale", 1)))),
                    "dx": min(20.0, max(-20.0, float(a.get("dx", 0)))),
                    "dy": min(20.0, max(-20.0, float(a.get("dy", 0)))),
                }
            except (TypeError, ValueError):
                pass
    return out


def read_meta(pid):
    with open(os.path.join(PATTERNS, pid, "meta.json"), encoding="utf-8") as f:
        meta = json.load(f)
    folder = os.path.join(PATTERNS, pid)
    meta["id"] = pid
    meta["parts"] = {part: os.path.isfile(os.path.join(folder, fn)) for part, fn in PART_FILE.items()}
    meta["thumb"] = os.path.isfile(os.path.join(folder, "thumb.png"))
    return meta


def list_patterns():
    out = []
    if os.path.isdir(PATTERNS):
        for pid in os.listdir(PATTERNS):
            if ID_RE.match(pid) and os.path.isfile(os.path.join(PATTERNS, pid, "meta.json")):
                try:
                    out.append(read_meta(pid))
                except (OSError, ValueError):
                    pass
    out.sort(key=lambda m: m.get("created", 0))
    return out


def apply_fields(folder, meta, data, creating):
    """Validates the request and writes files; mutates meta."""
    if "name" in data or creating:
        name = str(data.get("name") or "").strip()[:60]
        meta["name"] = name or meta.get("name") or "Untitled pattern"
    if "colours" in data:
        colours = data["colours"]
        if not (isinstance(colours, list) and 1 <= len(colours) <= 4 and all(isinstance(c, str) and HEX_RE.match(c) for c in colours)):
            raise ApiError(400, "colours must be 1-4 hex colours like #f69525")
        meta["colours"] = [c.lower() for c in colours]
    if "adjust" in data:
        meta["adjust"] = {**meta.get("adjust", {}), **clean_adjust(data["adjust"])}
    for part, filename in PART_FILE.items():
        if part not in data:
            continue
        value = data[part]
        path = os.path.join(folder, filename)
        if value is None:  # remove this part
            if os.path.isfile(path):
                os.remove(path)
            meta.get("files", {}).pop(part, None)
            meta.get("adjust", {}).pop(part, None)
            continue
        svg = value.get("svg") if isinstance(value, dict) else None
        if not isinstance(svg, str) or "<svg" not in svg[:4000].lower() or len(svg.encode("utf-8")) > MAX_SVG:
            raise ApiError(400, f"{part}: not an SVG file (or larger than 5 MB)")
        with open(path, "w", encoding="utf-8") as f:
            f.write(svg)
        meta.setdefault("files", {})[part] = str(value.get("name") or filename)[:120]
    if "thumb" in data and isinstance(data["thumb"], str) and data["thumb"].startswith("data:image/png;base64,"):
        try:
            raw = base64.b64decode(data["thumb"].split(",", 1)[1], validate=True)
        except ValueError:
            raise ApiError(400, "thumb is not valid base64")
        if len(raw) <= MAX_THUMB:
            with open(os.path.join(folder, "thumb.png"), "wb") as f:
                f.write(raw)
    meta["updated"] = int(time.time() * 1000)


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        if urlparse(self.path).path.startswith("/patterns/"):
            # uploaded SVGs are data: never let one run scripts if opened directly
            self.send_header("Content-Security-Policy", "script-src 'none'; sandbox")
        super().end_headers()

    # ---- helpers ----
    def send_json(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def same_origin(self):
        origin = self.headers.get("Origin")
        return not origin or urlparse(origin).netloc == self.headers.get("Host")

    def read_json(self):
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            raise ApiError(415, "send JSON")
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_REQUEST:
            raise ApiError(413, "request is empty or too large")
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except ValueError:
            raise ApiError(400, "invalid JSON")
        if not isinstance(data, dict):
            raise ApiError(400, "expected a JSON object")
        return data

    def pattern_id(self):
        """Id from /api/patterns/<id>, or None for the collection."""
        path = urlparse(self.path).path.rstrip("/")
        if path == "/api/patterns":
            return None
        m = re.match(r"^/api/patterns/([^/]+)$", path)
        if not m or not ID_RE.match(m.group(1)):
            raise ApiError(404, "no such pattern")
        return m.group(1)

    def api(self, fn):
        try:
            if not self.same_origin():
                raise ApiError(403, "cross-site request refused")
            fn()
        except ApiError as e:
            self.send_json(e.code, {"error": e.message})
        except OSError as e:
            self.send_json(500, {"error": f"could not write files: {e.strerror}"})

    def is_api(self):
        return urlparse(self.path).path.startswith("/api/")

    # ---- routes ----
    def do_GET(self):
        path = urlparse(self.path).path
        if path.rstrip("/") == "/api/patterns":
            return self.api(lambda: self.send_json(200, {"patterns": list_patterns()}))
        if path.startswith("/api/"):
            return self.send_json(404, {"error": "unknown endpoint"})
        if path.rstrip("/") == "/manage":
            self.path = "/manage.html"
        super().do_GET()

    def do_POST(self):
        def create():
            if self.pattern_id() is not None:
                raise ApiError(405, "POST to /api/patterns")
            data = self.read_json()
            if not any(isinstance(data.get(p), dict) for p in PART_FILE):
                raise ApiError(400, "a pattern needs a body or a lid SVG")
            pid = f"{slug(str(data.get('name') or 'pattern'))}-{secrets.token_hex(3)}"
            folder = os.path.join(PATTERNS, pid)
            os.makedirs(folder)
            meta = {"created": int(time.time() * 1000), "colours": [], "adjust": {}, "files": {}}
            try:
                apply_fields(folder, meta, data, creating=True)
            except ApiError:
                for fn in os.listdir(folder):
                    os.remove(os.path.join(folder, fn))
                os.rmdir(folder)
                raise
            with open(os.path.join(folder, "meta.json"), "w", encoding="utf-8") as f:
                json.dump(meta, f, indent=1)
            self.send_json(201, read_meta(pid))
        if not self.is_api():
            return self.send_error(405)
        self.api(create)

    def do_PUT(self):
        def update():
            pid = self.pattern_id()
            folder = os.path.join(PATTERNS, pid or "")
            if not pid or not os.path.isfile(os.path.join(folder, "meta.json")):
                raise ApiError(404, "no such pattern")
            data = self.read_json()
            with open(os.path.join(folder, "meta.json"), encoding="utf-8") as f:
                meta = json.load(f)
            apply_fields(folder, meta, data, creating=False)
            with open(os.path.join(folder, "meta.json"), "w", encoding="utf-8") as f:
                json.dump(meta, f, indent=1)
            self.send_json(200, read_meta(pid))
        if not self.is_api():
            return self.send_error(405)
        self.api(update)

    def do_DELETE(self):
        def delete():
            pid = self.pattern_id()
            folder = os.path.join(PATTERNS, pid or "")
            if not pid or not os.path.isdir(folder):
                raise ApiError(404, "no such pattern")
            for fn in os.listdir(folder):
                full = os.path.join(folder, fn)
                if os.path.isfile(full):
                    os.remove(full)
            os.rmdir(folder)
            self.send_json(200, {"deleted": pid})
        if not self.is_api():
            return self.send_error(405)
        self.api(delete)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    handler = functools.partial(Handler, directory=HERE)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Gift box generator: http://localhost:{port}   (patterns: http://localhost:{port}/manage)")
        httpd.serve_forever()
