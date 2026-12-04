import { Suspense } from "react";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { signOutStaff } from "@/app/staff-actions";
import { getStaff } from "@/lib/staff";
import { getMember } from "@/lib/member";
import { Icon } from "./icons";
import { CommandPalette, SideNav, type NavItem } from "./StaffNav";

export type { NavItem };

/**
 * Desktop shell for facility, RTO and ops staff: a quiet left sidebar with sections, a ⌘K page
 * jumper and the account menu. Below 1024px the sidebar becomes a top bar with a scrolling nav.
 */
export async function StaffShell({ title, subtitle, nav, children }: { title: string; subtitle: string; nav: NavItem[]; children: React.ReactNode }) {
  const me = await getStaff();
  const member = await getMember();
  // A facility team member who signed in themselves: their name and Sign out, no staff tools.
  const account = member?.kind === "facility" ? (
    <>
      <p className="mb-1 flex items-center gap-2.5 px-2.5 py-2 text-sm"><Icon name="user" className="text-muted" /><span className="min-w-0 flex-1 truncate font-medium">{member.name}</span></p>
      <form action={signOut}>
        <button className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-ink">
          <Icon name="logout" />
          Sign out
        </button>
      </form>
    </>
  ) : null;
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-raised focus:px-3 focus:py-2">Skip to content</a>
      <aside className="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur pt-safe lg:flex lg:h-screen lg:flex-col lg:border-b-0 lg:border-r lg:bg-surface/60">
        <div className="flex items-center gap-2.5 px-5 pb-3 pt-4 lg:pb-4 lg:pt-5">
          <span aria-hidden="true" className="grid size-7 place-items-center rounded-[7px] bg-accent text-on-accent"><Icon name="heart" size={15} /></span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{title}</p>
            <p className="truncate text-xs text-muted">{subtitle}</p>
          </div>
        </div>
        <div className="hidden px-3 pb-2 lg:block">
          <Suspense><CommandPalette items={nav} /></Suspense>
        </div>
        <Suspense><SideNav items={nav} /></Suspense>
        <div className="hidden border-t border-line p-3 lg:mt-auto lg:block">
          {account ?? <>
          {me && (
            <Link href="/account" className="mb-1 flex items-center gap-2.5 rounded-control px-2.5 py-2 text-sm transition-colors hover:bg-surface">
              <Icon name="user" className="text-muted" />
              <span className="min-w-0 flex-1 truncate font-medium">{me.name}</span>
            </Link>
          )}
          <form action={signOut}>
            <button className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-ink">
              <Icon name="layers" />
              Switch view
            </button>
          </form>
          <form action={signOutStaff}>
            <button className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-ink">
              <Icon name="logout" />
              Sign out
            </button>
          </form>
          </>}
        </div>
      </aside>
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {children}
        <div className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4 text-sm font-medium text-muted lg:hidden">
          {member?.kind === "facility" ? (
            <>
              <span>{member.name}</span>
              <form action={signOut}><button className="hover:text-ink">Sign out</button></form>
            </>
          ) : (
            <>
              {me && <Link href="/account" className="hover:text-ink">{me.name}</Link>}
              <form action={signOut}><button className="hover:text-ink">Switch view</button></form>
              <form action={signOutStaff}><button className="hover:text-ink">Sign out</button></form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
