import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { videoResponse } from "@/lib/video-response";

/** Candidate answer clips: RTO hiring staff only. Every view is logged. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s || s.kind !== "rto") return new NextResponse("Unauthorised", { status: 401 });
  const { id } = await params;
  const c = await db.roleAnswerClip.findUnique({ where: { id } });
  if (!c || !c.filePath) return new NextResponse("Not found", { status: 404 });
  await audit(`rto:${s.id}`, "hiring.clip.viewed", `roleclip:${c.id}`);
  return videoResponse(req, c.filePath, c.mimeType);
}
