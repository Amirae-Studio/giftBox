import { answer, checkWrite, deletePattern, readBody, updatePattern } from "@/lib/patternStore";

export async function PUT(req: Request, ctx: RouteContext<"/api/patterns/[id]">) {
  const { id } = await ctx.params;
  return answer(async () => {
    checkWrite(req);
    return Response.json(await updatePattern(id, await readBody(req)));
  });
}
export async function DELETE(req: Request, ctx: RouteContext<"/api/patterns/[id]">) {
  const { id } = await ctx.params;
  return answer(async () => {
    checkWrite(req);
    await deletePattern(id);
    return Response.json({ ok: true });
  });
}
