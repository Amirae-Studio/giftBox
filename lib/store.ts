// Saved patterns, as the browser sees them.
import type { Adjust, NetId } from "./types";

export interface PatternMeta {
  id: string;
  name: string;
  created: number;
  updated: number;
  colours: string[];
  adjust: Partial<Record<NetId, Adjust>>;
  files: Partial<Record<NetId, string>>;
  parts: Record<NetId, boolean>;
  thumb: boolean;
}

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
  return data;
}
const send = (method: string, url: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => json<PatternMeta>(r));

export const patternApi = {
  list: () => fetch("/api/patterns", { cache: "no-store" }).then((r) => json<{ patterns: PatternMeta[] }>(r)).then((d) => d.patterns),
  create: (data: unknown) => send("POST", "/api/patterns", data),
  update: (id: string, data: unknown) => send("PUT", `/api/patterns/${id}`, data),
  remove: (id: string) => fetch(`/api/patterns/${id}`, { method: "DELETE" }).then((r) => json(r)),
  thumbUrl: (m: PatternMeta) => `/api/patterns/${m.id}/thumb.png?t=${m.updated}`,
  svg: async (id: string, part: NetId) => {
    const res = await fetch(`/api/patterns/${id}/${part === "base" ? "body" : "lid"}.svg`, { cache: "no-store" });
    if (!res.ok) throw new Error("The saved SVG could not be loaded.");
    return res.text();
  },
};

/** "waves-body.svg" + "waves_lid.svg" -> "Waves"; "pattern-lid.svg" -> "Pattern 3" */
export function nameFromFiles(names: string[], count: number) {
  const stems = names.map((n) => n.replace(/\.svg$/i, "").replace(/(^|[\s_.-]+)(body|lid|box|base|top|cover)(?=$|[\s_.-])/gi, " ").replace(/[\s_.-]+/g, " ").trim());
  const stem = stems.find((s) => s && !/^pattern$/i.test(s));
  return stem ? stem.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40) : `Pattern ${count + 1}`;
}
