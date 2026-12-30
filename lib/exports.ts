// Files the studio can write: Bambu project, STL, PrusaSlicer 3MF and a print guide.

import { exportBambu3MF, PRINTERS, type Plate } from "./bambu";
import type { Model } from "./build";
import { designById } from "./designs";
import { layersPerColour, mainText, palette } from "./doc";
import { indexTris, write3MF, writeSTL } from "./geometry";
import { FIRST_LAYER, swapTable } from "./hueforge";
import type { Doc, NetId, Relief } from "./types";

export interface Job { doc: Doc; model: Model; reliefs: Relief[]; name: string; printer: string }

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export const fileSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "gift-box";
export const swapsFor = (doc: Doc, model: Model, id: NetId) => swapTable(palette(doc), doc.lh, model.nets[id].artZ);

export async function exportBambu(job: Job, ids: NetId[]) {
  const { doc, model, reliefs } = job;
  const plates = ids.map((id): Plate => {
    const { tris, name } = model.nets[id];
    return {
      name: id === "base" ? "Gift box" : "Lid",
      parts: [
        { name: `${name} net`, pos: tris, idx: new Uint32Array(tris.length / 3).map((_, i) => i) },
        ...reliefs.filter((r) => r.net === id).map((r) => ({ name: `${r.label} pattern`, pos: r.pos, idx: r.idx })),
      ],
      swaps: swapsFor(doc, model, id).map((s) => ({ z: s.z, filament: s.index + 1, color: s.color })),
    };
  });
  const { blob, report } = await exportBambu3MF({ plates, colours: doc.colors, printerId: job.printer, layerHeight: doc.lh, firstLayer: FIRST_LAYER, title: job.name });
  download(blob, `${fileSlug(job.name)}-${ids.length > 1 ? "box-and-lid" : ids[0] === "base" ? "box" : "lid"}-bambu.3mf`);
  return report;
}

export async function exportPart(job: Job, id: NetId, format: "stl" | "3mf") {
  const { tris } = job.model.nets[id];
  const reliefs = job.reliefs.filter((r) => r.net === id);
  const name = `${fileSlug(job.name)}-${id === "base" ? "box" : "lid"}`;
  if (format === "stl") download(new Blob([writeSTL([{ tris }, ...reliefs], name)], { type: "model/stl" }), `${name}.stl`);
  else download(await write3MF([indexTris(tris), ...reliefs], swapsFor(job.doc, job.model, id), name), `${name}-prusaslicer.3mf`);
}

export function printGuide({ doc, model, printer, name }: Omit<Job, "reliefs">) {
  const pal = palette(doc), text = mainText(doc);
  const lines = [
    `${name.toUpperCase()} - PRINT GUIDE`,
    `Pattern: ${doc.pattern?.name ?? designById(doc.designId).name}${text ? `   Text: ${text}` : ""}`, "",
    `Layer height ${doc.lh.toFixed(2)} mm, first layer ${FIRST_LAYER.toFixed(2)} mm, each colour ${(layersPerColour(doc) * doc.lh).toFixed(2)} mm thick.`,
    "Print flat as exported (outside face up), 100% infill.", "",
    `BAMBU STUDIO: open the Bambu 3MF (set up for the ${PRINTERS.find((p) => p.id === printer)?.name}).`,
    "  Put the colours in the AMS in this order; the filament changes are already on the layer slider.",
    "OTHER SLICERS / NO AMS: add a filament change (M600 / pause) at each layer below.", "",
  ];
  for (const id of ["base", "lid"] as const) {
    lines.push(id === "base" ? "BOX" : "LID", `  Start with   ${pal[0].name}  ${pal[0].color}`);
    for (const s of swapsFor(doc, model, id)) lines.push(`  Layer ${String(s.layer).padStart(3)}  (Z ${s.z.toFixed(2)} mm)  -> ${s.name}  ${s.color}`);
    lines.push("");
  }
  lines.push(
    "ASSEMBLY", "  1. Let the print cool, peel it off the plate.",
    "  2. Fold the walls down along the thin hinges (printed side stays outside).",
    "     A few seconds of warm air on a hinge makes PLA fold without cracking.",
    "  3. Box: tuck or glue the corner tabs inside the neighbouring walls.",
    doc.shape === "fold" ? "  4. Lid: fold the corner tabs in, then fold the end flaps over them to lock." : "  4. Lid: fold the walls down and glue the tabs inside.",
  );
  if (model.growth > 0.01) lines.push(`  The pattern runs to the rim of the box, so the lid is printed ${model.growth.toFixed(1)} mm wider than the original to fit over it.`);
  return lines.join("\n");
}
