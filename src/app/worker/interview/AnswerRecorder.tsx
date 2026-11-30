"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Notice } from "@/components/ui";

type Phase = "idle" | "previewing" | "recording" | "review" | "uploading";
const MAX_SEC = 180;
const MIN_SEC = 10;

function pickMime(): string {
  const options = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];
  if (typeof MediaRecorder === "undefined") return "";
  return options.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

/** Records a spoken answer to one interview question, then hands over to the transcript check. */
export function AnswerRecorder({ interviewId, questionId }: { interviewId: string; questionId: string }) {
  const router = useRouter();
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const duration = useRef(0);

  const stopStream = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => () => stopStream(), []);

  async function openCamera() {
    setError(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 }, audio: true });
      if (live.current) {
        live.current.srcObject = stream.current;
        await live.current.play().catch(() => {});
      }
      setPhase("previewing");
    } catch {
      setError("We couldn't open your camera. Check that CareMatch can use the camera and microphone, upload a video instead, or type your answer.");
    }
  }

  function start() {
    if (!stream.current) return;
    const mime = pickMime();
    const r = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      duration.current = Math.round((Date.now() - startedAt.current) / 1000);
      setBlob(new Blob(chunks, { type: r.mimeType || "video/webm" }));
      setPhase("review");
      stopStream();
    };
    rec.current = r;
    startedAt.current = Date.now();
    setSeconds(0);
    r.start(1000);
    setPhase("recording");
    timer.current = setInterval(() => {
      const s = Math.round((Date.now() - startedAt.current) / 1000);
      setSeconds(s);
      if (s >= MAX_SEC) stop();
    }, 250);
  }

  function stop() {
    if (timer.current) clearInterval(timer.current);
    if (rec.current?.state === "recording") rec.current.stop();
  }

  async function upload(file: Blob, durationSec: number) {
    setPhase("uploading");
    setError(null);
    const fd = new FormData();
    fd.set("video", file, file.type.includes("mp4") ? "answer.mp4" : "answer.webm");
    fd.set("interviewId", interviewId);
    fd.set("questionId", questionId);
    fd.set("consent", consent ? "yes" : "no");
    fd.set("durationSec", String(durationSec));
    const res = await fetch("/api/interview/clip", { method: "POST", body: fd });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error ?? "Upload failed, please try again.");
      setPhase(blob ? "review" : "idle");
      return;
    }
    router.push(`/worker/interview?clip=${json.id}`);
  }

  const mm = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  return (
    <div className="space-y-3">
      <label className="flex items-start gap-3 rounded-card bg-raised p-3 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
        <span>
          I agree to CareMatch storing this recording in Australia. Only the words I say are assessed. It&apos;s seen by my RTO and CareMatch reviewers, never by facilities, and I can delete it once my interview is scored.
        </span>
      </label>

      <div className="overflow-hidden rounded-sheet bg-black">
        {phase === "review" && blob ? (
          <video src={URL.createObjectURL(blob)} controls playsInline className="aspect-[4/3] w-full" />
        ) : (
          <video ref={live} muted playsInline className={`aspect-[4/3] w-full ${phase === "previewing" || phase === "recording" ? "" : "hidden"}`} />
        )}
        {phase === "idle" && <div className="grid aspect-[4/3] place-items-center text-sm text-faint">Camera is off</div>}
      </div>

      {phase === "recording" && (
        <div className="flex items-center justify-between rounded-card bg-raised p-3">
          <span className="text-sm font-semibold text-bad">● Recording {mm(seconds)} / {mm(MAX_SEC)}</span>
          <button onClick={stop} className="rounded-control bg-bad px-4 py-2 text-sm font-semibold text-white">Stop</button>
        </div>
      )}
      {error && <Notice tone="red">{error}</Notice>}

      <div className="flex flex-col gap-2">
        {phase === "idle" && (
          <button onClick={openCamera} disabled={!consent} className="rounded-control bg-accent py-3 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-40">Turn on camera</button>
        )}
        {phase === "previewing" && <button onClick={start} className="rounded-control bg-accent py-3 text-sm font-semibold text-on-accent hover:bg-accent-hover">Start recording</button>}
        {phase === "review" && blob && (
          <>
            {duration.current < MIN_SEC && <p className="text-sm text-warn">That was {duration.current} seconds. Say a bit more about what you would do.</p>}
            <button onClick={() => upload(blob, duration.current)} disabled={!consent || duration.current < MIN_SEC} className="rounded-control bg-accent py-3 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-40">Use this answer</button>
            <button onClick={() => { setBlob(null); setPhase("idle"); openCamera(); }} className="rounded-control bg-raised py-3 text-sm font-semibold ring-1 ring-line-strong">Record again</button>
          </>
        )}
        {phase === "uploading" && <p className="text-center text-sm text-muted">Uploading and preparing your transcript…</p>}
      </div>

      {phase === "idle" && (
        <label className="block text-center text-xs text-muted">
          Or upload a video from your phone:{" "}
          <input type="file" accept="video/*" capture="user" disabled={!consent} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, 0); }} className="mt-1 block w-full text-xs" />
        </label>
      )}
    </div>
  );
}
