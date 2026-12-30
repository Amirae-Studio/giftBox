import { answer, checkWrite, createPattern, listPatterns, readBody } from "@/lib/patternStore";
import { connection } from "next/server";

export async function GET() {
  await connection(); // the folder can change at any time
  return answer(async () => Response.json({ patterns: await listPatterns() }));
}
export async function POST(req: Request) {
  return answer(async () => {
    checkWrite(req);
    return Response.json(await createPattern(await readBody(req)), { status: 201 });
  });
}
