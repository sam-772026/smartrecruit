import Link from "next/link";
import { Icon } from "./icons";

/** A pushed screen in the worker app: back to Today, a large title, one column of content. */
export function WorkerSubpage({ title, children, back = { href: "/worker", label: "Today" } }: { title: string; children: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-canvas">
      <header className="sticky top-0 z-10 border-b border-line bg-canvas/90 backdrop-blur pt-safe">
        <div className="flex h-11 items-center px-2">
          <Link href={back.href} className="flex h-11 items-center gap-0.5 rounded-control pl-1 pr-3 text-[15px] font-medium text-accent-ink">
            <Icon name="chevronLeft" size={22} />
            {back.label}
          </Link>
        </div>
      </header>
      <main className="flex-1 space-y-4 px-4 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-3">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
        {children}
      </main>
    </div>
  );
}
