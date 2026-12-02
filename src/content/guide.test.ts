import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MODULES, WHATS_NEW } from "./guide";

const appDir = join(__dirname, "..", "app");
const pageExists = (href: string) => existsSync(join(appDir, href.split(/[?#]/)[0], "page.tsx"));

describe("RTO guide content", () => {
  it("has unique module ids and feature names", () => {
    const ids = MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MODULES) {
      const names = m.features.map((f) => f.name);
      expect(new Set(names).size, m.id).toBe(names.length);
    }
  });

  it("explains every stand-in", () => {
    for (const f of MODULES.flatMap((m) => m.features)) {
      if (f.status === "standin") expect(f.note, f.name).toBeTruthy();
    }
  });

  it("lists What's new newest first with real dates and modules", () => {
    const ids = new Set(MODULES.map((m) => m.id));
    for (const e of WHATS_NEW) {
      expect(e.date, e.title).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(e.date)), e.title).toBe(false);
      expect(ids.has(e.module), e.title).toBe(true);
    }
    const dates = WHATS_NEW.map((e) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("only links to RTO pages that exist", () => {
    const hrefs = [...MODULES.flatMap((m) => m.features.map((f) => f.href)), ...WHATS_NEW.map((e) => e.href)].filter((h): h is string => !!h);
    for (const h of hrefs) {
      expect(h.startsWith("/rto"), h).toBe(true);
      expect(pageExists(h), h).toBe(true);
    }
  });
});
