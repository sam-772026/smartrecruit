"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Prompt = { key: string; text: string };
type Phase = "idle" | "previewing" | "recording" | "review" | "uploading";

const MAX_SEC = 120;
const MIN_SEC = 60;

function pickMime(): string {
  const options = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];
  if (typeof MediaRecorder === "undefined") return "";
  return options.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export function Recorder({ prompts }: { prompts: Prompt[] }) {
  const router = useRouter();
  const [promptKey, setPromptKey] = useState(prompts[0].key);
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [practice, setPractice] = useState(false);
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
      setError("We couldn't open your camera. Check that CareMatch is allowed to use the camera and microphone, or upload a video instead.");
    }
  }

  function start(isPractice: boolean) {
    if (!stream.current) return;
    setPractice(isPractice);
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

  function reset() {
    setBlob(null);
    setPhase("idle");
    setSeconds(0);
  }

  async function upload(file: Blob, durationSec: number) {
    setPhase("uploading");
    setError(null);
    const fd = new FormData();
    fd.set("video", file, file.type.includes("mp4") ? "intro.mp4" : "intro.webm");
    fd.set("promptKey", promptKey);
    fd.set("consent", consent ? "yes" : "no");
    fd.set("durationSec", String(durationSec));
    const res = await fetch("/api/video/upload", { method: "POST", body: fd });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error ?? "Upload failed, please try again.");
      setPhase("review");
      return;
    }
    router.push(`/worker/video?step=transcript&id=${json.id}`);
  }

  const tooShort = !practice && duration.current > 0 && duration.current < MIN_SEC;
  const mm = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold">1. Pick a question</legend>
        {prompts.map((p) => (
          <label key={p.key} className={`flex gap-3 rounded-xl border bg-white p-3 text-sm ${promptKey === p.key ? "border-brand-500 ring-1 ring-brand-500" : "border-zinc-200"}`}>
            <input type="radio" name="prompt" value={p.key} checked={promptKey === p.key} onChange={() => setPromptKey(p.key)} disabled={phase === "recording"} />
            {p.text}
          </label>
        ))}
      </fieldset>

      <label className="flex items-start gap-3 rounded-xl bg-white p-3 text-sm">
        <input id="consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
        <span>
          <b>2. I agree</b> to CareMatch storing my video in Australia and showing it to facilities that are considering me for a shift. Only the words I say are assessed. I can delete it at any time.
        </span>
      </label>

      <div className="overflow-hidden rounded-2xl bg-black">
        {phase === "review" && blob ? (
          <video src={URL.createObjectURL(blob)} controls playsInline className="aspect-[4/3] w-full" />
        ) : (
          <video ref={live} muted playsInline className={`aspect-[4/3] w-full ${phase === "previewing" || phase === "recording" ? "" : "hidden"}`} />
        )}
        {phase === "idle" && <div className="grid aspect-[4/3] place-items-center text-sm text-zinc-400">Camera is off</div>}
      </div>

      {phase === "recording" && (
        <div className="flex items-center justify-between rounded-xl bg-white p-3">
          <span className="text-sm font-semibold text-rose-600">● {practice ? "Practice" : "Recording"} {mm(seconds)} / {mm(MAX_SEC)}</span>
          <button onClick={stop} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white">Stop</button>
        </div>
      )}

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}

      <div className="flex flex-col gap-2">
        {phase === "idle" && (
          <button onClick={openCamera} disabled={!consent} className="rounded-lg bg-brand-600 py-3 text-sm font-semibold text-white disabled:opacity-40">
            3. Turn on camera
          </button>
        )}
        {phase === "previewing" && (
          <>
            <button onClick={() => start(false)} className="rounded-lg bg-brand-600 py-3 text-sm font-semibold text-white">Start recording</button>
            <button onClick={() => start(true)} className="rounded-lg bg-white py-3 text-sm font-semibold ring-1 ring-zinc-300">Practice run first (not saved)</button>
          </>
        )}
        {phase === "review" && blob && (
          <>
            {practice ? (
              <p className="text-sm text-zinc-600">That was a practice run and hasn&apos;t been saved. Record for real when you&apos;re ready.</p>
            ) : tooShort ? (
              <p className="text-sm text-amber-800">That was {duration.current} seconds. Aim for at least a minute so employers get a feel for you.</p>
            ) : null}
            {!practice && (
              <button onClick={() => upload(blob, duration.current)} disabled={!consent || duration.current < 20} className="rounded-lg bg-brand-600 py-3 text-sm font-semibold text-white disabled:opacity-40">
                Use this take
              </button>
            )}
            <button onClick={() => { reset(); openCamera(); }} className="rounded-lg bg-white py-3 text-sm font-semibold ring-1 ring-zinc-300">
              {practice ? "Record for real" : "Re-record"}
            </button>
          </>
        )}
        {phase === "uploading" && <p className="text-center text-sm text-zinc-600">Uploading and preparing your transcript…</p>}
      </div>

      {phase === "idle" && (
        <label className="block text-center text-xs text-zinc-500">
          Or upload a video you&apos;ve already recorded:{" "}
          <input
            type="file"
            accept="video/*"
            capture="user"
            disabled={!consent}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f, 0);
            }}
            className="mt-1 block w-full text-xs"
          />
        </label>
      )}
    </div>
  );
}
