import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { loadAllWorkers, toMatchShift, toMatchWorker } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, ROLE_LABELS, SETTING_LABELS, isValidFor, requiredCredentials } from "@/lib/compliance";
import { SKILL_LABELS, shortlist } from "@/lib/matching";
import { fmtDay, fmtShift } from "@/lib/time";
import { Button, Card, Pill, SectionTitle } from "@/components/ui";
import type { InterviewResult, VideoResult } from "@/lib/ai/rubric";
import { TAG_LABELS, VIDEO_TAG_LABELS } from "@/lib/ai/rubric";
import { RATING_LABELS, REHIRE_LABELS, SCALE, type RatingKey } from "@/lib/references";
import { offerShift, toggleFavourite, withdrawOffer } from "../../../actions";

export const dynamic = "force-dynamic";

export default async function ShiftDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireSession("facility");
  const { id } = await params;
  const sp = await searchParams;
  const shift = await db.shift.findUnique({
    where: { id },
    include: { facility: true, bookings: { where: { status: { in: ["OFFERED", "ACCEPTED"] } }, include: { worker: { include: { credentials: true, badges: true } } } } },
  });
  if (!shift || shift.facilityId !== s.id) notFound();

  const now = new Date();
  const ms = toMatchShift(shift);
  const active = shift.bookings[0];
  const declined = await db.booking.findMany({ where: { shiftId: id, status: "DECLINED" }, select: { workerId: true } });
  const declinedIds = new Set(declined.map((d) => d.workerId));
  const all = (await loadAllWorkers()).filter((w) => !declinedIds.has(w.id));
  const { matches, excluded } = shortlist(
    all.map((w) => toMatchWorker(w, shift.facilityId, now)),
    ms,
    now,
  );
  const favIds = new Set((await db.favourite.findMany({ where: { facilityId: s.id } })).map((f) => f.workerId));
  const byId = new Map(all.map((w) => [w.id, w]));
  const ids = matches.map((m) => m.workerId);
  const [interviews, videos] = await Promise.all([
    db.interview.findMany({ where: { workerId: { in: ids }, status: "COMPLETED" }, orderBy: { completedAt: "desc" } }),
    db.videoIntro.findMany({ where: { workerId: { in: ids }, status: "SCORED" }, orderBy: { createdAt: "desc" } }),
  ]);
  const interviewBy = new Map<string, InterviewResult>();
  for (const it of interviews) if (!interviewBy.has(it.workerId) && it.result) interviewBy.set(it.workerId, it.result as InterviewResult);
  const videoBy = new Map<string, (typeof videos)[number]>();
  for (const v of videos) if (!videoBy.has(v.workerId)) videoBy.set(v.workerId, v);
  const required = requiredCredentials(ms, "CITIZEN");
  // Summarise blockers without naming anyone.
  const counts = new Map<string, number>();
  for (const e of excluded) {
    const key = e.blockers[0].code === "VISA_HOURS_CAP" ? "Would go over the student visa hours cap" : e.blockers[0].code === "NOT_QUALIFIED" ? "Not yet qualified for this role" : e.blockers[0].code === "CLASH" ? "Already booked at that time" : "Missing or lapsed checks for this shift";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const reasonCounts = [...counts.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-1">
        <Card>
          <p className="text-xs font-semibold uppercase text-zinc-500">{SETTING_LABELS[shift.setting]}</p>
          <h1 className="text-lg font-semibold">{ROLE_LABELS[shift.role]}</h1>
          <p className="mt-1 text-sm">{fmtShift(shift.startsAt, shift.endsAt)}</p>
          <p className="text-sm text-zinc-600">${Number(shift.hourlyRate).toFixed(2)}/h base</p>
          <div className="mt-3 flex flex-wrap gap-1">
            {shift.skills.map((k) => (
              <Pill key={k}>{SKILL_LABELS[k] ?? k}</Pill>
            ))}
            {shift.language && <Pill tone="blue">{shift.language} preferred</Pill>}
            {shift.involvesChildren && <Pill tone="amber">Involves children</Pill>}
          </div>
          {shift.notes && <p className="mt-3 text-sm text-zinc-600">{shift.notes}</p>}
        </Card>
        <Card>
          <SectionTitle>Checks required</SectionTitle>
          <ul className="space-y-1 text-sm">
            {required.map((g) => (
              <li key={g.join()}>✓ {g.map((t) => CREDENTIAL_LABELS[t]).join(" or ")}</li>
            ))}
            <li className="text-zinc-500">+ visa work rights and the 48 hour fortnight cap for visa holders</li>
          </ul>
          <p className="mt-2 text-xs text-zinc-500">Workers who don&apos;t meet these are never offered the shift. Checks are re-run at the moment of booking.</p>
        </Card>
      </div>

      <div className="space-y-4 lg:col-span-2">
        {sp.blocked && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">That worker&apos;s checks changed and they can no longer take this shift. The list below is up to date.</div>}

        {active ? (
          <Card className="ring-2 ring-brand-500">
            <div className="flex items-center justify-between">
              <SectionTitle>{active.status === "ACCEPTED" ? "Booked" : "Offer sent, waiting for the worker"}</SectionTitle>
              <Pill tone={active.status === "ACCEPTED" ? "green" : "blue"}>{active.status === "ACCEPTED" ? "Confirmed" : "Pending"}</Pill>
            </div>
            <p className="text-lg font-semibold">{active.worker.name}</p>
            <p className="text-sm text-brand-700">{active.reasons.join(" · ")}</p>
            <h3 className="mt-4 mb-1 text-sm font-semibold">Compliance at time of booking</h3>
            <table className="w-full text-sm">
              <tbody>
                {active.worker.credentials.map((c) => (
                  <tr key={c.id} className="border-t border-black/5">
                    <td className="py-1.5">{CREDENTIAL_LABELS[c.type]}</td>
                    <td className="py-1.5 text-zinc-500">{c.number ?? ""}</td>
                    <td className="py-1.5 text-zinc-500">{c.expiresAt ? `to ${fmtDay(c.expiresAt)}` : "no expiry"}</td>
                    <td className="py-1.5 text-right">
                      <Pill tone={isValidFor(c, shift.endsAt) ? "green" : "red"}>{isValidFor(c, shift.endsAt) ? "Valid for shift" : c.status.toLowerCase()}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {active.status === "OFFERED" && (
              <form action={withdrawOffer} className="mt-3">
                <input type="hidden" name="bookingId" value={active.id} />
                <Button variant="secondary">Withdraw offer</Button>
              </form>
            )}
          </Card>
        ) : (
          <Card>
            <SectionTitle>Top matches</SectionTitle>
            {matches.length === 0 && <p className="text-sm text-zinc-600">No compliant workers available. We&apos;ll widen the search and let you know.</p>}
            <ol className="divide-y divide-black/5">
              {matches.map((m, i) => {
                const w = byId.get(m.workerId)!;
                return (
                  <li key={m.workerId} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {i + 1}. {m.name} {favIds.has(m.workerId) && <span title="Favourite">★</span>}
                      </p>
                      <p className="text-sm text-brand-700">{m.reasons.join(" · ")}</p>
                      <p className="mt-1 text-xs text-zinc-500">
                        {w.suburb}
                        {w.languages.length > 1 ? ` · Speaks ${w.languages.filter((l) => l !== "English").join(", ")}` : ""}
                      </p>
                      <ScreeningPanel interview={interviewBy.get(m.workerId)} video={videoBy.get(m.workerId)} reference={w.references[0]} badges={w.badges} />
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone="green">{m.score}% fit</Pill>
                      <form action={toggleFavourite}>
                        <input type="hidden" name="workerId" value={m.workerId} />
                        <Button variant="ghost" className="px-2" title="Toggle favourite">
                          {favIds.has(m.workerId) ? "★" : "☆"}
                        </Button>
                      </form>
                      <form action={offerShift}>
                        <input type="hidden" name="shiftId" value={shift.id} />
                        <input type="hidden" name="workerId" value={m.workerId} />
                        <Button>Offer shift</Button>
                      </form>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        )}

        <Card>
          <SectionTitle>{excluded.length} workers not shown</SectionTitle>
          <p className="text-xs text-zinc-500">Counts only. Facilities don&apos;t see who was filtered out or their personal check details.</p>
          <ul className="mt-2 space-y-1 text-sm">
            {reasonCounts.map(([msg, n]) => (
              <li key={msg}>
                <b>{n}</b> · {msg}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

type RefView = { facilityName: string; supervisorName: string; supervisorRole: string | null; placementHours: number; wouldRehire: "YES" | "UNSURE" | "NO" | null; comment: string | null } & Record<RatingKey, number | null>;
type BadgeView = { id: string; label: string; trainerName: string; evidence: string | null };

function ScreeningPanel({ interview, video, reference, badges }: { interview?: InterviewResult; video?: { id: string; filePath: string | null; promptText: string; result: unknown }; reference?: RefView; badges: BadgeView[] }) {
  if (!interview && !video && !reference) return <p className="mt-1 text-xs text-zinc-400">Interview, video intro and reference not done yet</p>;
  const vr = video?.result as VideoResult | undefined;
  const parts = [interview && "Interview summary", video && "video intro", reference && "placement reference", badges.length > 0 && "skill sign-offs"].filter(Boolean) as string[];
  return (
    <details className="mt-2 rounded-lg bg-zinc-50 p-2 text-sm">
      <summary className="cursor-pointer text-xs font-semibold text-zinc-600">
        {parts.map((p, i) => (i === 0 ? p : i === parts.length - 1 ? ` and ${p}` : `, ${p}`)).join("")}
      </summary>
      {reference && (
        <div className="mt-2">
          <p className="text-xs font-semibold text-zinc-500">
            Placement reference · {reference.supervisorName}, {reference.supervisorRole} at {reference.facilityName} ({reference.placementHours} h)
          </p>
          <p className="font-medium">{reference.wouldRehire ? REHIRE_LABELS[reference.wouldRehire] : ""}</p>
          <p className="flex flex-wrap gap-x-3 text-xs text-zinc-600">
            {(Object.keys(RATING_LABELS) as RatingKey[]).map((k) => (
              <span key={k}>{RATING_LABELS[k]}: <b>{SCALE[reference[k] ?? 0]}</b></span>
            ))}
          </p>
          {reference.comment && <p className="mt-1 text-xs italic text-zinc-600">&ldquo;{reference.comment}&rdquo;</p>}
        </div>
      )}
      {badges.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-semibold text-zinc-500">Skills signed off by trainers</p>
          {badges.map((b) => (
            <p key={b.id} className="text-xs text-zinc-600"><b>{b.label}</b> · {b.trainerName}{b.evidence ? `: ${b.evidence}` : ""}</p>
          ))}
        </div>
      )}
      {interview && (
        <div className="mt-2">
          <p>{interview.summary}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {interview.tags.map((t) => (
              <Pill key={t} tone="blue">
                {TAG_LABELS[t] ?? t}
              </Pill>
            ))}
          </div>
        </div>
      )}
      {video && (
        <div className="mt-3 grid gap-2 sm:grid-cols-[220px_1fr]">
          {video.filePath ? (
            <video src={`/api/video/${video.id}`} controls playsInline preload="none" className="aspect-[4/3] w-full rounded-lg bg-black" />
          ) : (
            <div className="grid aspect-[4/3] place-items-center rounded-lg bg-zinc-200 text-xs text-zinc-500">Sample profile, no clip</div>
          )}
          <div>
            <p className="text-xs text-zinc-500">&ldquo;{video.promptText}&rdquo;</p>
            {vr && <p className="mt-1">{vr.summary}</p>}
            <div className="mt-1 flex flex-wrap gap-1">
              {vr?.tags.map((t) => (
                <Pill key={t}>{VIDEO_TAG_LABELS[t] ?? t}</Pill>
              ))}
            </div>
            <p className="mt-2 text-xs text-zinc-400">AI summarised the words only. Watch the clip to judge for yourself.</p>
          </div>
        </div>
      )}
    </details>
  );
}
