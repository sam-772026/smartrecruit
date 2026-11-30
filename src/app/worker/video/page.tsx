import { db } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { latestVideo } from "@/lib/screening";
import { VIDEO_PROMPTS, VIDEO_TAG_LABELS, type VideoResult } from "@/lib/ai/rubric";
import { WorkerSubpage } from "@/components/WorkerSubpage";
import { Button, Card, Pill, SectionTitle, Notice } from "@/components/ui";
import { deleteVideo, submitTranscript } from "../screening-actions";
import { Recorder } from "./Recorder";

export const dynamic = "force-dynamic";


function AssessedTable() {
  return (
    <Card>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="mb-1 font-semibold text-ok">What&apos;s assessed</p>
          <ul className="space-y-1">
            <li>Answers the question</li>
            <li>Your experience and why you care</li>
            <li>How clearly you explain things</li>
            <li>Being understood, not your accent</li>
          </ul>
        </div>
        <div>
          <p className="mb-1 font-semibold text-muted">Never assessed</p>
          <ul className="space-y-1 text-muted">
            <li>Your face or expressions</li>
            <li>Body language</li>
            <li>Emotion or &quot;personality&quot;</li>
            <li>Accent, looks, age or background</li>
          </ul>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">AI reads only a written transcript of what you say. Facilities watch the clip themselves, like meeting you in person.</p>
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
            <p className="mt-1 text-muted">Fix anything the captions got wrong so it matches what you said. Nothing is assessed until you press Submit.</p>
          </Card>
          {v.filePath && <video src={`/api/video/${v.id}`} controls playsInline className="aspect-[4/3] w-full rounded-2xl bg-black" />}
          {sp.short && <Notice tone="amber">The transcript looks too short. Please check it matches your recording.</Notice>}
          <form action={submitTranscript} className="space-y-3">
            <input type="hidden" name="videoId" value={v.id} />
            <label htmlFor="transcript" className="text-sm font-semibold">
              Transcript · {v.promptText}
            </label>
            <textarea id="transcript" name="transcript" rows={10} defaultValue={v.transcript ?? ""} className="w-full rounded-card border border-line-strong bg-raised p-3 text-base" />
            <Button size="lg" className="w-full">Submit</Button>
          </form>
          <p className="text-xs text-muted">Pilot note: captions are sample text until automatic transcription is switched on.</p>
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
        {sp.done && <Notice tone="green">Saved. Facilities can now see your intro when they&apos;re considering you.</Notice>}
        {live.filePath ? (
          <video src={`/api/video/${live.id}`} controls playsInline className="aspect-[4/3] w-full rounded-2xl bg-black" />
        ) : (
          <Card className="text-sm text-muted">Sample profile: no clip stored.</Card>
        )}
        <Card>
          <SectionTitle>What facilities see next to your clip</SectionTitle>
          {r ? (
            <>
              <p className="text-sm">{r.summary}</p>
              <div className="mt-2 flex flex-wrap gap-1">{r.tags.map((t) => <Pill key={t} tone="blue">{VIDEO_TAG_LABELS[t] ?? t}</Pill>)}</div>
            </>
          ) : (
            <p className="text-sm text-muted">A trainer is reviewing your transcript and will add a summary soon.</p>
          )}
          <p className="mt-3 text-xs text-muted">Question: {live.promptText}</p>
        </Card>
        <div className="flex gap-2">
          <a href="/worker/video?new=1" className="flex-1 rounded-control bg-raised py-3 text-center text-sm font-semibold ring-1 ring-line-strong">Record a new one</a>
          <form action={deleteVideo} className="flex-1">
            <input type="hidden" name="videoId" value={live.id} />
            <Button variant="danger" size="lg" className="w-full">Delete video</Button>
          </form>
        </div>
        <p className="text-xs text-muted">Stored in Australia. Deleted automatically 12 months after you last use CareMatch. Never used to train AI.</p>
      </WorkerSubpage>
    );
  }

  return (
    <WorkerSubpage title="Video intro">
      {sp.deleted && <Notice tone="green">Your video and transcript have been deleted.</Notice>}
      <Card>
        <h2 className="text-lg font-semibold">Show employers how you communicate</h2>
        <p className="mt-1 text-sm text-muted">Record 1 to 2 minutes on your phone. Do a practice run first, and re-record as many times as you like. Only the take you choose is saved.</p>
      </Card>
      <AssessedTable />
      <Recorder prompts={VIDEO_PROMPTS.map((p) => ({ key: p.key, text: p.text }))} />
    </WorkerSubpage>
  );
}
