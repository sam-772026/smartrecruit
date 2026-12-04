import { privacyFacts } from "@/lib/privacy";
import { PRIVACY_VERSION, privacyNotice } from "@/content/privacy";
import { fmtDay } from "@/lib/time";
import { Icon } from "@/components/icons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Privacy notice · CareMatch" };

/** The full privacy notice. Public, so candidates and students can read it before they sign in. */
export default function PrivacyPage() {
  const facts = privacyFacts();
  const sections = privacyNotice(facts);
  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6">
      <span aria-hidden="true" className="mb-5 grid size-10 place-items-center rounded-[10px] bg-accent text-on-accent"><Icon name="heart" size={20} /></span>
      <h1 className="text-[28px] font-semibold leading-tight tracking-tight sm:text-[32px]">Privacy notice</h1>
      <p className="mt-2 text-sm text-muted">How {facts.org} handles your information in CareMatch. Last updated {fmtDay(new Date(`${PRIVACY_VERSION}T12:00:00Z`))}.</p>
      <div className="mt-8 space-y-8">
        {sections.map((s) => (
          <section key={s.heading}>
            <h2 className="text-lg font-semibold tracking-tight">{s.heading}</h2>
            {s.paras?.map((p) => <p key={p} className="mt-2 text-[15px] leading-relaxed text-muted">{p}</p>)}
            {s.points && (
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-muted marker:text-faint">
                {s.points.map((p) => <li key={p}>{p}</li>)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
