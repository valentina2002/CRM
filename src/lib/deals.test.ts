import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  buildDealWhere,
  closeDateSlip,
  daysSince,
  DEFAULT_CARD_PREFS,
  EMPTY_FILTERS,
  filtersToParams,
  parseCardPrefs,
  parseDealFilters,
  sourceLabel,
  statusAfterMove,
} from "./deals";

describe("stage moves and status", () => {
  it("a stage that marks won wins the deal; leaving it reopens a won deal", () => {
    expect(statusAfterMove("OPEN", { marksWon: true })).toBe("WON");
    expect(statusAfterMove("LOST", { marksWon: true })).toBe("WON");
    expect(statusAfterMove("WON", { marksWon: false })).toBe("OPEN");
    expect(statusAfterMove("OPEN", { marksWon: false })).toBe("OPEN");
    expect(statusAfterMove("LOST", { marksWon: false })).toBe("LOST");
    expect(statusAfterMove("ABANDONED", { marksWon: false })).toBe("ABANDONED");
  });
});

describe("close date slips", () => {
  const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
  it("counts only moves to a later date", () => {
    expect(closeDateSlip(d("2026-11-10"), d("2026-11-24"))).toEqual({ slips: 1, days: 14 });
    expect(closeDateSlip(d("2026-11-10"), d("2026-11-01"))).toEqual({ slips: 0, days: 0 });
    expect(closeDateSlip(null, d("2026-11-24"))).toEqual({ slips: 0, days: 0 });
    expect(closeDateSlip(d("2026-11-10"), null)).toEqual({ slips: 0, days: 0 });
  });
  it("days since never goes negative", () => {
    const now = new Date("2026-11-18T12:00:00Z");
    expect(daysSince(new Date("2026-11-15T13:00:00Z"), now)).toBe(2);
    expect(daysSince(new Date("2026-11-19T00:00:00Z"), now)).toBe(0);
  });
});

describe("filters", () => {
  it("defaults: open and won deals, newest first", () => {
    const f = parseDealFilters({});
    expect(f).toEqual(EMPTY_FILTERS);
    expect(filtersToParams(f)).toEqual({});
    expect(activeFilterCount(f)).toBe(0);
  });

  it("round-trips through URL params and ignores garbage", () => {
    const f = parseDealFilters(new URLSearchParams("estado=LOST,ABANDONED,NOPE&resp=none&fuente=form&min=1.000.000&max=abc&desde=2026-11-01&hasta=2026-13-99&orden=value_desc&q=  seo  "));
    expect(f).toMatchObject({ statuses: ["LOST", "ABANDONED"], owner: "none", source: "form", minValue: 1000000, maxValue: null, closeFrom: "2026-11-01", closeTo: "", sort: "value_desc", q: "seo" });
    expect(parseDealFilters(filtersToParams(f))).toEqual(f);
    expect(activeFilterCount(f)).toBe(5); // estado, resp, fuente, min, desde (search and sort don't count)
    expect(parseDealFilters({ estado: "todas" }).statuses).toEqual(["OPEN", "WON", "LOST", "ABANDONED"]);
    expect(filtersToParams(parseDealFilters({ estado: "todas" }))).toEqual({ estado: "todas" });
    expect(parseDealFilters({ estado: "nada", orden: "random" })).toMatchObject({ statuses: ["OPEN", "WON"], sort: "recent" });
  });

  it("builds a Prisma where scoped to the pipeline", () => {
    const where = buildDealWhere("pl_1", { ...EMPTY_FILTERS, owner: "none", tag: "vip", minValue: 5, noCloseDate: true, closeFrom: "2026-11-01", q: "300 555" });
    const and = where.AND as unknown[];
    expect(and).toContainEqual({ stage: { pipelineId: "pl_1" } });
    expect(and).toContainEqual({ status: { in: ["OPEN", "WON"] } });
    expect(and).toContainEqual({ ownerId: null });
    expect(and).toContainEqual({ tags: { has: "vip" } });
    expect(and).toContainEqual({ value: { gte: 5 } });
    expect(and).toContainEqual({ expectedCloseAt: null }); // "sin fecha" wins over the date range
    expect(JSON.stringify(and)).not.toContain("gte\":\"2026");
    expect(JSON.stringify(and)).toContain('"contains":"300555"');
  });
});

describe("card preferences", () => {
  it("falls back to the defaults and drops invalid parts", () => {
    expect(parseCardPrefs(null)).toEqual(DEFAULT_CARD_PREFS);
    expect(parseCardPrefs({ dealCard: { layout: "huge", fields: [], quickActions: [] } })).toEqual(DEFAULT_CARD_PREFS);
    expect(parseCardPrefs({ dealCard: { layout: "compact", fields: ["value", "value", "owner"], quickActions: ["chat"] } })).toEqual({
      layout: "compact",
      fields: ["value", "owner"],
      quickActions: ["chat"],
    });
  });
  it("labels sources", () => {
    expect(sourceLabel("form")).toBe("Formulario web");
    expect(sourceLabel("referido")).toBe("referido");
    expect(sourceLabel(null)).toBe("—");
  });
});
