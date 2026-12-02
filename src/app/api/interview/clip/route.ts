import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getStaff } from "@/lib/staff";
import { ALLOWED_TYPES, MAX_VIDEO_BYTES } from "@/lib/video-store";
import { ANSWER_MAX_SEC, ANSWER_MIN_SEC, ClipError, createAnswerClip } from "@/lib/answer-clips";

/** Upload a spoken answer to the current interview question. */
export async function POST(req: Request) {
  // Not covered by middleware (see src/middleware.ts), so check the staff sign-in here.
  if (!(await getStaff())) return NextResponse.json({ error: "Your sign-in has ended. Sign in again, then record again." }, { status: 401 });
  const s = await getSession();
  if (!s || s.kind !== "worker") return NextResponse.json({ error: "Sign in as a worker" }, { status: 401 });
  const form = await req.formData();
  const file = form.get("video");
  if (form.get("consent") !== "yes") return NextResponse.json({ error: "Consent is required" }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: "No video" }, { status: 400 });
  const type = file.type.split(";")[0];
  if (!ALLOWED_TYPES.includes(type)) return NextResponse.json({ error: "Unsupported video format" }, { status: 400 });
  if (file.size > MAX_VIDEO_BYTES) return NextResponse.json({ error: "Video is too large" }, { status: 400 });
  const duration = Math.round(Number(form.get("durationSec") ?? 0));
  if (duration > 0 && (duration < ANSWER_MIN_SEC || duration > ANSWER_MAX_SEC + 10)) {
    return NextResponse.json({ error: `Please answer in ${ANSWER_MIN_SEC} seconds to 3 minutes` }, { status: 400 });
  }
  try {
    const clip = await createAnswerClip(s.id, String(form.get("interviewId") ?? ""), String(form.get("questionId") ?? ""), Buffer.from(await file.arrayBuffer()), type, duration);
    return NextResponse.json({ id: clip.id });
  } catch (e) {
    if (e instanceof ClipError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
