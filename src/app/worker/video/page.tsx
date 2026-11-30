import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { latestVideo } from "@/lib/screening";
import { VIDEO_PROMPTS, VIDEO_TAG_LABELS, type VideoResult } from "@/lib/ai/rubric";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, Pill, SectionTitle } from "@/components/ui";
import { deleteVideo, submitTranscript } from "../screening-actions";
import { Recorder } from "./Recorder";

export const dynamic = "force-dynamic";


function AssessedTable() {
  return (
    <Card>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="mb-1 font-semibold text-emerald-700">What&apos;s assessed</p>
          <ul className="space-y-1">
            <li>Answers the question</li>
            <li>Your experience and why you care</li>
            <li>How clearly you explain things</li>
            <li>Being understood, not your accent</li>
          </ul>
        </div>
        <div>
          <p className="mb-1 font-semibold text-zinc-500">Never assessed</p>
          <ul className="space-y-1 text-zinc-600">
            <li>Your face or expressions</li>
            <li>Body language</li>
            <li>Emotion or &quot;personality&quot;</li>
            <li>Accent, looks, age or background</li>
          </ul>
        </div>
      </div>
      <p className="mt-3 text-xs text-zinc-500">AI reads only a written transcript of what you say. Facilities watch the clip themselves, like meeting you in person.</p>
    </Card>
  );
}

export default async function VideoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("worker");
  const sp = await searchParams;

  if (sp.step === "transcript" && sp.id) {
    const v = await db.videoIntro.findUnique({ where: { id: sp.id } });
    if (v && v.workerId === s.id) {
      return (
        <WorkerSubpage title="Check your transcript">
          <Card className="text-sm">
            <p className="font-medium">This is what the AI will read.</p>
            <p className="mt-1 text-zinc-600">Fix anything the captions got wrong so it matches what you said. Nothing is assessed until you press Submit.</p>
          </Card>
          {v.filePath && <video src={`/api/video/${v.id}`} controls playsInline className="aspect-[4/3] w-full rounded-2xl bg-black" />}
          {sp.short && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The transcript looks too short. Please check it matches your recording.</p>}
          <form action={submitTranscript} className="space-y-3">
            <input type="hidden" name="videoId" value={v.id} />
            <label htmlFor="transcript" className="text-sm font-semibold">
              Transcript · {v.promptText}
            </label>
            <textarea id="transcript" name="transcript" rows={10} defaultValue={v.transcript ?? ""} className="w-full rounded-xl border border-zinc-300 bg-white p-3 text-base" />
            <Button className="w-full py-3">Submit</Button>
          </form>
          <p className="text-xs text-zinc-500">Pilot note: captions are sample text until automatic transcription is switched on.</p>
        </WorkerSubpage>
      );
    }
  }

  const v = await latestVideo(s.id);
  const live = v && (v.status === "SCORED" || v.status === "NEEDS_HUMAN") ? v : null;

  if (live && !sp.new) {
    const r = live.result as VideoResult | null;
    return (
      <WorkerSubpage title="Your video intro">
        {sp.done && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Saved. Facilities can now see your intro when they&apos;re considering you.</p>}
        {live.filePath ? (
          <video src={`/api/video/${live.id}`} controls playsInline className="aspect-[4/3] w-full rounded-2xl bg-black" />
        ) : (
          <Card className="text-sm text-zinc-600">Sample profile: no clip stored.</Card>
        )}
        <Card>
          <SectionTitle>What facilities see next to your clip</SectionTitle>
          {r ? (
            <>
              <p className="text-sm">{r.summary}</p>
              <div className="mt-2 flex flex-wrap gap-1">{r.tags.map((t) => <Pill key={t} tone="blue">{VIDEO_TAG_LABELS[t] ?? t}</Pill>)}</div>
            </>
          ) : (
            <p className="text-sm text-zinc-600">A trainer is reviewing your transcript and will add a summary soon.</p>
          )}
          <p className="mt-3 text-xs text-zinc-500">Question: {live.promptText}</p>
        </Card>
        <div className="flex gap-2">
          <a href="/worker/video?new=1" className="flex-1 rounded-lg bg-white py-3 text-center text-sm font-semibold ring-1 ring-zinc-300">Record a new one</a>
          <form action={deleteVideo} className="flex-1">
            <input type="hidden" name="videoId" value={live.id} />
            <Button variant="secondary" className="w-full py-3 text-rose-700">Delete video</Button>
          </form>
        </div>
        <p className="text-xs text-zinc-500">Stored in Australia. Deleted automatically 12 months after you last use CareMatch. Never used to train AI.</p>
      </WorkerSubpage>
    );
  }

  return (
    <WorkerSubpage title="Video intro">
      {sp.deleted && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Your video and transcript have been deleted.</p>}
      <Card>
        <h1 className="text-lg font-semibold">Show employers how you communicate</h1>
        <p className="mt-1 text-sm text-zinc-600">Record 1 to 2 minutes on your phone. Do a practice run first, and re-record as many times as you like. Only the take you choose is saved.</p>
      </Card>
      <AssessedTable />
      <Recorder prompts={VIDEO_PROMPTS.map((p) => ({ key: p.key, text: p.text }))} />
    </WorkerSubpage>
  );
}
