import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { videoResponse } from "@/lib/video-response";

/** Interview answer clips: the worker, RTO staff and CareMatch reviewers only. Never facilities. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new NextResponse("Unauthorised", { status: 401 });
  const { id } = await params;
  const c = await db.answerClip.findUnique({ where: { id } });
  const allowed = s.kind === "rto" || s.kind === "ops" || (s.kind === "worker" && c?.workerId === s.id);
  if (!c || !c.filePath || !allowed) return new NextResponse("Not found", { status: 404 });
  if (s.kind !== "worker") await audit(`${s.kind}:${s.id}`, "interview.clip.viewed", `clip:${c.id}`);
  return videoResponse(req, c.filePath, c.mimeType);
}
