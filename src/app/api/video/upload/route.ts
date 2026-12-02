import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getStaff } from "@/lib/staff";
import { db } from "@/lib/db";
import { audit } from "@/lib/data";
import { ALLOWED_TYPES, MAX_VIDEO_BYTES, saveVideoFile } from "@/lib/video-store";
import { videoPrompt } from "@/lib/screening";
import { transcribe } from "@/lib/transcribe";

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
  if (duration > 0 && (duration < 20 || duration > 150)) return NextResponse.json({ error: "Please record between 60 and 120 seconds" }, { status: 400 });

  const prompt = videoPrompt(String(form.get("promptKey") ?? "intro"));
  const rel = await saveVideoFile(s.id, Buffer.from(await file.arrayBuffer()), type);
  const t = await transcribe(rel, prompt.key);
  const v = await db.videoIntro.create({
    data: {
      workerId: s.id,
      promptKey: prompt.key,
      promptText: prompt.text,
      filePath: rel,
      mimeType: type,
      durationSec: duration || null,
      transcript: t.text,
      consentAt: new Date(),
      deleteAfter: new Date(Date.now() + 365 * 86_400_000),
    },
  });
  await audit(`worker:${s.id}`, "video.uploaded", `video:${v.id}`, { bytes: file.size, transcriber: t.provider });
  return NextResponse.json({ id: v.id });
}
