import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { loadAllWorkers, toMatchShift, toMatchWorker } from "@/lib/data";
import { requireSession } from "@/lib/session";
import { CREDENTIAL_LABELS, ROLE_LABELS, SETTING_LABELS, isValidFor, requiredCredentials } from "@/lib/compliance";
import { SKILL_LABELS, shortlist } from "@/lib/matching";
import { fmtDay, fmtShift, fmtTime } from "@/lib/time";
import Link from "next/link";
import { Avatar, Button, Card, ConfirmSubmit, Notice, Pill, SectionTitle, fieldClass } from "@/components/ui";
import { Icon } from "@/components/icons";
import type { InterviewResult, VideoResult } from "@/lib/ai/rubric";
import { TAG_LABELS, VIDEO_TAG_LABELS } from "@/lib/ai/rubric";
import { RATING_LABELS, REHIRE_LABELS, SCALE, type RatingKey } from "@/lib/references";
import { offerShift, toggleFavourite, withdrawOffer } from "../../../actions";
import { broadcastUrgent } from "../../../shift-alert-actions";
import { DEFAULT_URGENT_RADIUS_KM, URGENT_RADIUS_OPTIONS } from "@/lib/shift-alerts";
import { AutoRefresh } from "@/components/AutoRefresh";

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

  const selected = matches.find((m) => m.workerId === sp.w) ?? matches[0];
  const sel = selected ? byId.get(selected.workerId)! : null;
  const stage = active ? (active.status === "ACCEPTED" ? 2 : 1) : 0;
  const canBroadcast = !active && shift.status === "OPEN" && shift.startsAt > now;
  const waitingUrgent = canBroadcast && shift.urgent;
  const wider = URGENT_RADIUS_OPTIONS.filter((km) => !shift.broadcastKm || km > shift.broadcastKm);

  return (
    <div>
      <Link href="/facility" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <Icon name="chevronLeft" size={16} />
        Shifts
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight sm:text-2xl">{ROLE_LABELS[shift.role]} · {fmtDay(shift.startsAt)}</h1>
          <p className="mt-1 text-sm text-muted">
            {fmtShift(shift.startsAt, shift.endsAt)} · {SETTING_LABELS[shift.setting]} · ${Number(shift.hourlyRate).toFixed(2)}/h base
          </p>
        </div>
        <ol className="flex overflow-hidden rounded-control border border-line text-[13px]" aria-label="Progress">
          {[["Shortlist", matches.length], ["Offer sent", active?.status === "OFFERED" ? 1 : 0], ["Booked", active?.status === "ACCEPTED" ? 1 : 0]].map(([label, n], i) => (
            <li key={label as string} aria-current={i === stage ? "step" : undefined} className={`border-r border-line px-3.5 py-1.5 last:border-r-0 ${i === stage ? "bg-accent-soft text-accent-ink" : "text-muted"}`}>
              <span className="tabular block text-base font-semibold leading-tight">{n}</span>
              {label}
            </li>
          ))}
        </ol>
      </div>

      {waitingUrgent && <AutoRefresh seconds={15} />}
      {sp.alerted && Number(sp.alerted) > 0 && <Notice tone="green" className="mb-4">{sp.alerted} nearby {sp.alerted === "1" ? "worker who meets" : "workers who meet"} every check for this shift {sp.alerted === "1" ? "has" : "have"} been alerted. They can accept it straight away, or you can send an offer below.</Notice>}
      {sp.urgent !== undefined && <Notice tone={Number(sp.urgent) > 0 ? "green" : "amber"} className="mb-4">{Number(sp.urgent) > 0 ? `Urgent alert sent to ${sp.urgent} cleared ${sp.urgent === "1" ? "worker" : "workers"}. The first to accept is booked, and this page updates by itself.` : "No new cleared workers in that range. Try a wider range, or send an offer from the shortlist."}</Notice>}
      {active?.status === "ACCEPTED" && shift.urgent && <Notice tone="green" className="mb-4">Filled by urgent alert.</Notice>}
      {sp.blocked && <Notice tone="red" className="mb-4">That worker&apos;s checks changed and they can no longer take this shift. The list below is up to date.</Notice>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_360px]">
        <aside className="space-y-4">
          {canBroadcast && (
            <Card className={shift.urgent ? "border-bad/40" : ""}>
              <SectionTitle as="h3">Urgent fill</SectionTitle>
              {shift.urgent && shift.broadcastAt ? (
                <p className="text-sm">
                  Alert sent to <b>{shift.broadcastCount}</b> cleared {shift.broadcastCount === 1 ? "worker" : "workers"} within {shift.broadcastKm} km at {fmtTime(shift.broadcastAt)}. Waiting for the first to accept.
                </p>
              ) : (
                <p className="text-sm text-muted">Need someone fast? Alert every worker nearby who meets every check. The first to accept is booked.</p>
              )}
              {wider.length > 0 && <form action={broadcastUrgent} className="mt-3 space-y-2">
                <input type="hidden" name="shiftId" value={shift.id} />
                <label className="block text-[13px] font-medium">
                  {shift.urgent ? "Widen to" : "Workers within"}
                  <select name="radius" defaultValue={String(wider.includes(DEFAULT_URGENT_RADIUS_KM) ? DEFAULT_URGENT_RADIUS_KM : wider[0])} className={fieldClass}>
                    {wider.map((km) => <option key={km} value={km}>{km} km</option>)}
                  </select>
                </label>
                <ConfirmSubmit
                    label={shift.urgent ? "Alert more workers" : "Send urgent alert"}
                    variant={shift.urgent ? "secondary" : "primary"}
                    className="w-full"
                    title="Send an urgent alert?"
                    confirmLabel="Send alert"
                    body={<>Every cleared worker in range gets an alert now. The first to accept is booked straight away, so only send it if you&apos;ll take whoever accepts. Workers already alerted aren&apos;t alerted twice.</>}
                />
              </form>}
            </Card>
          )}
          <Card>
            <SectionTitle as="h3">This shift</SectionTitle>
            {(shift.skills.length > 0 || shift.language || shift.involvesChildren) && (
              <div className="flex flex-wrap gap-1.5">
                {shift.skills.map((k) => <Pill key={k}>{SKILL_LABELS[k] ?? k}</Pill>)}
                {shift.language && <Pill>{shift.language} preferred</Pill>}
                {shift.involvesChildren && <Pill>Involves children</Pill>}
              </div>
            )}
            {shift.notes && <p className="mt-3 text-sm text-muted">{shift.notes}</p>}
          </Card>
          <Card>
            <SectionTitle as="h3">Checks required</SectionTitle>
            <ul className="space-y-1.5 text-sm">
              {required.map((g) => (
                <li key={g.join()} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-ok" />{g.map((t) => CREDENTIAL_LABELS[t]).join(" or ")}</li>
              ))}
              <li className="flex gap-2 text-muted"><Icon name="plus" size={16} className="mt-0.5" />Visa work rights and the 48 hour fortnight cap for visa holders</li>
            </ul>
            <p className="mt-3 text-xs text-muted">Workers who don&apos;t meet these are never offered the shift. Checks are re-run at the moment of booking.</p>
          </Card>
          <Card>
            <SectionTitle as="h3">{excluded.length} {excluded.length === 1 ? "worker" : "workers"} not shown</SectionTitle>
            <ul className="space-y-1 text-sm">
              {reasonCounts.map(([msg, n]) => (
                <li key={msg} className="flex gap-2"><b className="tabular w-4 text-right">{n}</b><span className="text-muted">{msg}</span></li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">Counts only. Facilities don&apos;t see who was filtered out or their personal check details.</p>
          </Card>
        </aside>

        {active ? (
          <section className="xl:col-span-2">
            <Card className="p-0">
              <div className="flex flex-wrap items-center gap-4 border-b border-line p-5">
                <Avatar name={active.worker.name} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-muted">{active.status === "ACCEPTED" ? "Booked" : "Offer sent, waiting for the worker"}</p>
                  <h2 className="text-lg font-semibold">{active.worker.name}</h2>
                </div>
                <Pill tone={active.status === "ACCEPTED" ? "green" : "blue"}>{active.status === "ACCEPTED" ? "Confirmed" : "Pending"}</Pill>
              </div>
              <div className="p-5">
                <ul className="mb-5 space-y-1.5 text-sm">{active.reasons.map((r) => <li key={r} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-ok" />{r}</li>)}</ul>
                <h3 className="mb-2 text-[13px] font-semibold text-muted">Compliance at time of booking</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <tbody>
                      {active.worker.credentials.map((c) => (
                        <tr key={c.id} className="border-t border-line">
                          <td className="py-2 pr-3">{CREDENTIAL_LABELS[c.type]}</td>
                          <td className="py-2 pr-3 text-muted">{c.number ?? ""}</td>
                          <td className="whitespace-nowrap py-2 pr-3 text-muted">{c.expiresAt ? `to ${fmtDay(c.expiresAt)}` : "no expiry"}</td>
                          <td className="py-2 text-right">
                            <Pill tone={isValidFor(c, shift.endsAt) ? "green" : "red"}>{isValidFor(c, shift.endsAt) ? "Valid for shift" : c.status.toLowerCase()}</Pill>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {active.status === "OFFERED" && (
                  <form action={withdrawOffer} className="mt-5">
                    <input type="hidden" name="bookingId" value={active.id} />
                    <Button variant="secondary">Withdraw offer</Button>
                  </form>
                )}
              </div>
            </Card>
          </section>
        ) : (
          <>
            <section aria-labelledby="m-h">
              <div className="mb-2 flex items-baseline justify-between">
                <h2 id="m-h" className="text-[13px] font-semibold text-muted">{matches.length} compliant {matches.length === 1 ? "match" : "matches"}, best first</h2>
              </div>
              {matches.length === 0 ? (
                <Card><p className="text-sm text-muted">No compliant workers available. We&apos;ll widen the search and let you know.</p></Card>
              ) : (
                <ul className="space-y-2">
                  {matches.map((m) => {
                    const w = byId.get(m.workerId)!;
                    const on = m.workerId === selected?.workerId;
                    return (
                      <li key={m.workerId}>
                        <Link
                          href={`/facility/shifts/${shift.id}?w=${m.workerId}#profile`}
                          scroll={false}
                          aria-current={on ? "true" : undefined}
                          className={`flex items-center gap-3 rounded-card border bg-raised px-4 py-3 transition-colors ${on ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong"}`}
                        >
                          <Avatar name={m.name} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 font-medium">
                              {m.name}
                              {favIds.has(m.workerId) && <><Icon name="star" size={14} className="fill-current text-warn" /><span className="sr-only">Favourite</span></>}
                            </span>
                            <span className="block truncate text-[13px] text-muted">{m.reasons.slice(0, 3).join(" · ")}</span>
                          </span>
                          <span className="hidden text-[13px] text-muted sm:inline xl:hidden">{w.suburb}</span>
                          <span className="tabular w-16 text-right text-sm font-semibold text-accent-ink">{m.score}% fit</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {selected && sel && (
              <section id="profile" aria-label={`${selected.name}'s profile`} className="lg:col-start-2 xl:col-start-auto">
                <Card className="p-0 xl:sticky xl:top-6">
                  <div className="flex items-center gap-3 border-b border-line p-4">
                    <Avatar name={selected.name} size="lg" />
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[17px] font-semibold">{selected.name}</h2>
                      <p className="text-[13px] text-muted">
                        {sel.suburb}
                        {sel.languages.length > 1 ? ` · Speaks ${sel.languages.filter((l) => l !== "English").join(", ")}` : ""} · {selected.score}% fit
                      </p>
                    </div>
                  </div>
                  <div className="space-y-5 p-4">
                    <div>
                      <h3 className="mb-2 text-[13px] font-semibold text-muted">Why {selected.name.split(" ")[0]}</h3>
                      <ul className="space-y-1.5 text-sm">{selected.reasons.map((r) => <li key={r} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-ok" />{r}</li>)}</ul>
                    </div>
                    <Screening interview={interviewBy.get(selected.workerId)} video={videoBy.get(selected.workerId)} reference={sel.references[0]} badges={sel.badges} />
                    <div className="flex gap-2 border-t border-line pt-4">
                      <form action={offerShift} className="flex-1">
                        <input type="hidden" name="shiftId" value={shift.id} />
                        <input type="hidden" name="workerId" value={selected.workerId} />
                        <ConfirmSubmit
                          label="Offer shift"
                          className="w-full"
                          title={`Offer this shift to ${selected.name}?`}
                          confirmLabel="Send offer"
                          body={<>{fmtShift(shift.startsAt, shift.endsAt)}. They&apos;ll get a notification and can accept or decline. You can withdraw the offer until they accept.</>}
                        />
                      </form>
                      <form action={toggleFavourite}>
                        <input type="hidden" name="workerId" value={selected.workerId} />
                        <Button variant="secondary" className="w-10 px-0" aria-pressed={favIds.has(selected.workerId)} aria-label={favIds.has(selected.workerId) ? "Remove from favourites" : "Add to favourites"}>
                          <Icon name="star" className={favIds.has(selected.workerId) ? "fill-current text-warn" : ""} />
                        </Button>
                      </form>
                    </div>
                  </div>
                </Card>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

type RefView = { facilityName: string; supervisorName: string; supervisorRole: string | null; placementHours: number; wouldRehire: "YES" | "UNSURE" | "NO" | null; comment: string | null } & Record<RatingKey, number | null>;
type BadgeView = { id: string; label: string; trainerName: string; evidence: string | null };

function Screening({ interview, video, reference, badges }: { interview?: InterviewResult; video?: { id: string; filePath: string | null; promptText: string; result: unknown }; reference?: RefView; badges: BadgeView[] }) {
  const vr = video?.result as VideoResult | undefined;
  if (!interview && !video && !reference && badges.length === 0) return <p className="text-sm text-muted">Interview, video intro and reference not done yet.</p>;
  return (
    <>
      {badges.length > 0 && (
        <div>
          <h3 className="mb-2 text-[13px] font-semibold text-muted">Skills signed off by trainers</h3>
          <ul className="space-y-1.5 text-sm">
            {badges.map((b) => (
              <li key={b.id} className="flex gap-2"><Icon name="award" size={16} className="mt-0.5 text-accent-ink" /><span><b className="font-medium">{b.label}</b> <span className="text-muted">· {b.trainerName}{b.evidence ? `: ${b.evidence}` : ""}</span></span></li>
            ))}
          </ul>
        </div>
      )}
      {interview && (
        <details className="group" open>
          <summary className="flex cursor-pointer list-none items-center justify-between text-[13px] font-semibold text-muted">AI interview summary<Icon name="chevronRight" size={16} className="transition-transform group-open:rotate-90" /></summary>
          <p className="mt-2 text-sm">{interview.summary}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{interview.tags.map((t) => <Pill key={t}>{TAG_LABELS[t] ?? t}</Pill>)}</div>
        </details>
      )}
      {video && (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between text-[13px] font-semibold text-muted">Video intro<Icon name="chevronRight" size={16} className="transition-transform group-open:rotate-90" /></summary>
          <div className="mt-2 space-y-2">
            {video.filePath ? (
              <video src={`/api/video/${video.id}`} controls playsInline preload="none" className="aspect-[4/3] w-full rounded-control bg-black" />
            ) : (
              <div className="grid aspect-[4/3] place-items-center rounded-control bg-surface text-xs text-muted">Sample profile, no clip</div>
            )}
            <p className="text-xs text-muted">&ldquo;{video.promptText}&rdquo;</p>
            {vr && <p className="text-sm">{vr.summary}</p>}
            <div className="flex flex-wrap gap-1.5">{vr?.tags.map((t) => <Pill key={t}>{VIDEO_TAG_LABELS[t] ?? t}</Pill>)}</div>
            <p className="text-xs text-muted">AI summarised the words only. Watch the clip to judge for yourself.</p>
          </div>
        </details>
      )}
      {reference && (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between text-[13px] font-semibold text-muted">Placement reference<Icon name="chevronRight" size={16} className="transition-transform group-open:rotate-90" /></summary>
          <div className="mt-2 space-y-1.5 text-sm">
            <p className="text-xs text-muted">{reference.supervisorName}, {reference.supervisorRole} at {reference.facilityName} ({reference.placementHours} h)</p>
            {reference.wouldRehire && <p className="font-medium">{REHIRE_LABELS[reference.wouldRehire]}</p>}
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 text-[13px]">
              {(Object.keys(RATING_LABELS) as RatingKey[]).map((k) => (
                <div key={k} className="contents"><dt className="text-muted">{RATING_LABELS[k]}</dt><dd className="font-medium">{SCALE[reference[k] ?? 0]}</dd></div>
              ))}
            </dl>
            {reference.comment && <p className="text-[13px] italic text-muted">&ldquo;{reference.comment}&rdquo;</p>}
          </div>
        </details>
      )}
    </>
  );
}
