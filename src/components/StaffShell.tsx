import { Suspense } from "react";
import { signOut } from "@/app/actions";
import { Icon } from "./icons";
import { CommandPalette, SideNav, type NavItem } from "./StaffNav";

export type { NavItem };

/**
 * Desktop shell for facility, RTO and ops staff: a quiet left sidebar with sections, a ⌘K page
 * jumper and the account menu. Below 1024px the sidebar becomes a top bar with a scrolling nav.
 */
export function StaffShell({ title, subtitle, nav, children }: { title: string; subtitle: string; nav: NavItem[]; children: React.ReactNode }) {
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
        <form action={signOut} className="hidden border-t border-line p-3 lg:mt-auto lg:block">
          <button className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-ink">
            <Icon name="logout" />
            Switch user
          </button>
        </form>
      </aside>
      <main id="main" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {children}
        <form action={signOut} className="mt-10 border-t border-line pt-4 lg:hidden">
          <button className="text-sm font-medium text-muted hover:text-ink">Switch user</button>
        </form>
      </main>
    </div>
  );
}
