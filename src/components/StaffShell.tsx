import Link from "next/link";
import { signOut } from "@/app/actions";

export function StaffShell({ title, subtitle, nav, children }: { title: string; subtitle: string; nav: [string, string][]; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-black/5 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <div>
              <p className="text-xs font-semibold text-brand-600">CareMatch · {subtitle}</p>
              <p className="font-semibold">{title}</p>
            </div>
            <nav className="flex gap-1">
              {nav.map(([href, label]) => (
                <Link key={href} href={href} className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100">
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <form action={signOut}>
            <button className="text-sm text-zinc-500 hover:text-ink">Switch user</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
