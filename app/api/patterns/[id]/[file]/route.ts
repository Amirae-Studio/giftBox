import { answer, readPatternFile } from "@/lib/patternStore";

export async function GET(_req: Request, ctx: RouteContext<"/api/patterns/[id]/[file]">) {
  const { id, file } = await ctx.params;
  return answer(async () => {
    const { data, type } = await readPatternFile(id, file);
    // uploaded SVGs are data: never let one run scripts if it is opened directly
    return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "Cache-Control": "no-cache", "Content-Security-Policy": "script-src 'none'; sandbox", "X-Content-Type-Options": "nosniff" } });
  });
}
