// Saved patterns on disk: one folder per pattern in ./patterns with meta.json,
// body.svg, lid.svg and thumb.png. Server only; the browser uses lib/store.ts.
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Adjust, NetId } from "./types";
import type { PatternMeta } from "./store";

const ROOT = path.join(process.cwd(), "patterns");
const ID = /^[a-z0-9][a-z0-9-]{0,70}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const FILE: Record<NetId, string> = { base: "body.svg", lid: "lid.svg" };
const TYPES: Record<string, string> = { "body.svg": "image/svg+xml", "lid.svg": "image/svg+xml", "thumb.png": "image/png" };
const MAX_REQUEST = 12 * 1024 * 1024, MAX_SVG = 5 * 1024 * 1024, MAX_THUMB = 600 * 1024;

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
type Meta = Omit<PatternMeta, "id" | "parts" | "thumb">;
type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => !!v && typeof v === "object" && !Array.isArray(v);

const exists = (f: string) => stat(f).then((s) => s.isFile(), () => false);
function folder(id: string) {
  if (!ID.test(id)) throw new ApiError(404, "No such pattern.");
  return path.join(ROOT, id);
}

export async function readMeta(id: string): Promise<PatternMeta> {
  const dir = folder(id);
  const raw = await readFile(path.join(dir, "meta.json"), "utf8").catch(() => { throw new ApiError(404, "No such pattern."); });
  const [base, lid, thumb] = await Promise.all(["body.svg", "lid.svg", "thumb.png"].map((f) => exists(path.join(dir, f))));
  return { ...(JSON.parse(raw) as Meta), id, parts: { base, lid }, thumb };
}

export async function listPatterns(): Promise<PatternMeta[]> {
  const ids = (await readdir(ROOT).catch(() => [] as string[])).filter((id) => ID.test(id));
  const all = await Promise.all(ids.map((id) => readMeta(id).catch(() => null)));
  return all.filter((m) => m !== null).sort((a, b) => a.created - b.created);
}

export async function readPatternFile(id: string, file: string) {
  if (!(file in TYPES)) throw new ApiError(404, "No such file.");
  const data = await readFile(path.join(folder(id), file)).catch(() => { throw new ApiError(404, "No such file."); });
  return { data, type: TYPES[file] };
}

function cleanAdjust(v: unknown) {
  const out: Partial<Record<NetId, Adjust>> = {};
  if (!isObj(v)) return out;
  const n = (x: unknown, d: number, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
  for (const part of ["base", "lid"] as const) {
    const a = v[part];
    if (isObj(a)) out[part] = { scale: n(a.scale, 1, 0.8, 1.25), dx: n(a.dx, 0, -20, 20), dy: n(a.dy, 0, -20, 20) };
  }
  return out;
}

/** Checks the whole request first, then writes. */
async function apply(dir: string, meta: Meta, data: Loose) {
  const files: [string, string | Buffer][] = [];
  if ("name" in data) meta.name = String(data.name ?? "").trim().slice(0, 60) || meta.name;
  if ("colours" in data) {
    const c = data.colours;
    if (!Array.isArray(c) || c.length < 1 || c.length > 4 || !c.every((x) => typeof x === "string" && HEX.test(x))) throw new ApiError(400, "colours must be 1-4 hex colours like #f69525.");
    meta.colours = c.map((x: string) => x.toLowerCase());
  }
  if ("adjust" in data) meta.adjust = { ...meta.adjust, ...cleanAdjust(data.adjust) };
  for (const part of ["base", "lid"] as const) {
    if (!(part in data)) continue;
    const v = data[part];
    const svg = isObj(v) ? v.svg : null;
    if (typeof svg !== "string" || !/<svg/i.test(svg.slice(0, 4000)) || Buffer.byteLength(svg) > MAX_SVG) throw new ApiError(400, `${part}: not an SVG file, or larger than 5 MB.`);
    files.push([FILE[part], svg]);
    meta.files = { ...meta.files, [part]: String((v as Loose).name || FILE[part]).slice(0, 120) };
  }
  const png = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(typeof data.thumb === "string" ? data.thumb : "");
  if (png) {
    const raw = Buffer.from(png[1], "base64");
    if (raw.length <= MAX_THUMB) files.push(["thumb.png", raw]);
  }
  meta.updated = Date.now();
  await mkdir(dir, { recursive: true });
  for (const [f, content] of files) await writeFile(path.join(dir, f), content);
  await writeFile(path.join(dir, "meta.json"), JSON.stringify(meta, null, 1));
}

export async function createPattern(data: Loose) {
  if (!("base" in data) && !("lid" in data)) throw new ApiError(400, "Send at least one SVG.");
  const name = String(data.name ?? "").trim().slice(0, 60) || "Untitled pattern";
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "pattern";
  const id = `${slug}-${randomBytes(3).toString("hex")}`;
  const now = Date.now();
  await apply(folder(id), { name, created: now, updated: now, colours: [], adjust: {}, files: {} }, data);
  return readMeta(id);
}
export async function updatePattern(id: string, data: Loose) {
  const { id: _id, parts: _parts, thumb: _thumb, ...meta } = await readMeta(id);
  void _id; void _parts; void _thumb;
  await apply(folder(id), meta, data);
  return readMeta(id);
}
export async function deletePattern(id: string) {
  await readMeta(id);
  await rm(folder(id), { recursive: true });
}

// ---- requests -----------------------------------------------------------------------

/**
 * Patterns are files on this computer and there is no sign-in, so changing them is
 * only allowed while developing, or when GIFTBOX_PATTERN_WRITES=1 is set.
 */
export function checkWrite(req: Request) {
  if (process.env.NODE_ENV === "production" && process.env.GIFTBOX_PATTERN_WRITES !== "1") throw new ApiError(403, "Saving patterns is switched off on this server.");
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) throw new ApiError(403, "Cross-site request refused.");
}
export async function readBody(req: Request): Promise<Loose> {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new ApiError(415, "Send JSON.");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_REQUEST) throw new ApiError(413, "The request is too large.");
  const text = await req.text();
  if (text.length > MAX_REQUEST) throw new ApiError(413, "The request is too large.");
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new ApiError(400, "Invalid JSON."); }
  if (!isObj(data)) throw new ApiError(400, "Expected a JSON object.");
  return data;
}
export async function answer(fn: () => Promise<Response>) {
  try { return await fn(); } catch (e) {
    if (e instanceof ApiError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "The pattern files could not be read or written." }, { status: 500 });
  }
}
