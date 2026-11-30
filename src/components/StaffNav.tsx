"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";

export type NavItem = { href: string; label: string; icon: IconName; section?: string };

function useIsActive() {
  const pathname = usePathname();
  const sp = useSearchParams();
  return (href: string, all: NavItem[]) => {
    const [path, query] = href.split("?");
    if (query) return pathname === path && sp.toString() === query;
    if (pathname === path) return !all.some((o) => o.href.startsWith(path + "?") && sp.toString() === o.href.split("?")[1]);
    // Child routes (e.g. /facility/shifts/123) light up their nearest parent, but "/x" doesn't claim "/x/y" when "/x/y" is its own item.
    return pathname.startsWith(path + "/") && !all.some((o) => o.href !== href && pathname.startsWith(o.href.split("?")[0]) && o.href.split("?")[0].length > path.length);
  };
}

export function SideNav({ items }: { items: NavItem[] }) {
  const isActive = useIsActive();
  let lastSection: string | undefined;
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-2 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0">
      {items.map((it) => {
        const active = isActive(it.href, items);
        const header = it.section && it.section !== lastSection ? it.section : null;
        lastSection = it.section;
        return (
          <div key={it.href} className="contents">
            {header && <p className="hidden px-2 pb-1 pt-4 text-xs font-medium text-faint lg:block">{header}</p>}
            <Link
              href={it.href}
              aria-current={active ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2.5 rounded-control px-2.5 py-2 text-sm font-medium transition-colors ${active ? "bg-surface text-ink" : "text-muted hover:bg-surface hover:text-ink"}`}
            >
              <Icon name={it.icon} className={active ? "text-accent" : ""} />
              {it.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}

/** ⌘K / Ctrl+K: jump to any page this role can open. Searches pages only, never people. */
export function CommandPalette({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const results = useMemo(() => items.filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase())), [items, q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { setQ(""); setSel(0); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);

  const go = (href: string) => { setOpen(false); router.push(href); };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex h-9 w-full items-center gap-2 rounded-control border border-line bg-raised px-2.5 text-sm text-muted transition-colors hover:border-line-strong">
        <Icon name="search" size={16} />
        <span className="flex-1 text-left">Go to…</span>
        <kbd className="hidden rounded border border-line px-1 font-sans text-[11px] text-faint sm:inline">⌘K</kbd>
      </button>
      <dialog ref={ref} onClose={() => setOpen(false)} aria-label="Go to a page" className="m-auto mt-[12vh] w-[min(560px,calc(100vw-32px))] animate-fade-in rounded-sheet border border-line bg-raised p-0 text-ink shadow-pop">
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Icon name="search" className="text-muted" />
          <input
            autoFocus
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === "Enter" && results[sel]) go(results[sel].href);
            }}
            placeholder="Go to a page"
            aria-label="Search pages"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={results[sel] ? `cmdk-${sel}` : undefined}
            className="h-12 flex-1 bg-transparent text-base outline-none"
          />
        </div>
        <ul id="cmdk-list" role="listbox" className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No pages match.</li>}
          {results.map((r, i) => (
            <li key={r.href} id={`cmdk-${i}`} role="option" aria-selected={i === sel}>
              <button type="button" onMouseEnter={() => setSel(i)} onClick={() => go(r.href)} className={`flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm ${i === sel ? "bg-surface" : ""}`}>
                <Icon name={r.icon} className="text-muted" />
                <span className="flex-1">{r.label}</span>
                {r.section && <span className="text-xs text-faint">{r.section}</span>}
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
