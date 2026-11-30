import { NextResponse } from "next/server";
import { ALLOWED_TYPES, MAX_VIDEO_BYTES } from "@/lib/video-store";
import { openCandidate } from "@/lib/hiring/store";
import { CLIP_MAX_SEC, CLIP_MIN_SEC, ClipError, createRoleClip } from "@/lib/hiring/clips";

/** A candidate uploads a spoken answer. Their private link is their only credential. */
export async function POST(req: Request) {
  const form = await req.formData();
  const c = await openCandidate(String(form.get("token") ?? ""));
  if (!c) return NextResponse.json({ error: "This link has expired or already been used." }, { status: 401 });
  const file = form.get("video");
  if (!(file instanceof File)) return NextResponse.json({ error: "No video" }, { status: 400 });
  const type = file.type.split(";")[0];
  if (!ALLOWED_TYPES.includes(type)) return NextResponse.json({ error: "Unsupported video format" }, { status: 400 });
  if (file.size > MAX_VIDEO_BYTES) return NextResponse.json({ error: "Video is too large" }, { status: 400 });
  const duration = Math.round(Number(form.get("durationSec") ?? 0));
  if (duration > 0 && (duration < CLIP_MIN_SEC || duration > CLIP_MAX_SEC + 10)) {
    return NextResponse.json({ error: `Please answer in ${CLIP_MIN_SEC} seconds to 3 minutes` }, { status: 400 });
  }
  try {
    const clip = await createRoleClip(c, String(form.get("questionId") ?? ""), Buffer.from(await file.arrayBuffer()), type, duration);
    return NextResponse.json({ id: clip.id });
  } catch (e) {
    if (e instanceof ClipError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
