// Saved patterns live on disk in generator/patterns/ and are reached through
// the small API in serve.py. Used by the generator and the manage page.

async function json(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The server answered ${res.status}`);
  return data;
}
const send = (method, url, body) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json);

export const PART_FILE = { base: 'body.svg', lid: 'lid.svg' };
export const PART_LABEL = { base: 'Box body', lid: 'Lid' };

export const api = {
  list: () => fetch('/api/patterns', { cache: 'no-store' }).then(json).then((d) => d.patterns),
  create: (data) => send('POST', '/api/patterns', data),
  update: (id, data) => send('PUT', `/api/patterns/${id}`, data),
  remove: (id) => fetch(`/api/patterns/${id}`, { method: 'DELETE' }).then(json),
  svgUrl: (id, part) => `/patterns/${id}/${PART_FILE[part]}`,
  thumbUrl: (meta) => `/patterns/${meta.id}/thumb.png?t=${meta.updated || 0}`,
  svgText: (id, part) => fetch(`/patterns/${id}/${PART_FILE[part]}`, { cache: 'no-store' }).then((r) => {
    if (!r.ok) throw new Error('The saved SVG could not be loaded.');
    return r.text();
  }),
};

// "pattern-body.svg" + "pattern-lid.svg" -> "Pattern 3"; "waves_lid.svg" -> "Waves"
export function nameFromFiles(names, count) {
  const stems = names.map((n) => n.replace(/\.svg$/i, '').replace(/(^|[\s_.-]+)(body|lid|box|base|top|cover)(?=$|[\s_.-])/gi, ' ').replace(/[\s_.-]+/g, ' ').trim());
  const stem = stems.find((s) => s && !/^pattern$/i.test(s));
  return stem ? stem.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40) : `Pattern ${count + 1}`;
}
