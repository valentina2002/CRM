import { describe, expect, it } from "vitest";
import { computeDashboard, invoiceTotal } from "./dashboard";
import { contactInputSchema, dealInputSchema,
  pipelineInputSchema, invoiceInputSchema, normalizeTags, taskInputSchema } from "./validation";

describe("normalizeTags", () => {
  it("splits, trims and dedupes case-insensitively", () => {
    expect(normalizeTags(" cliente, VIP ,, Cliente,retainer ")).toEqual(["cliente", "VIP", "retainer"]);
    expect(normalizeTags(["lead", "  lead  ", "Web"])).toEqual(["lead", "Web"]);
    expect(normalizeTags(undefined)).toEqual([]);
  });
});

describe("contactInputSchema", () => {
  it("normalizes a full contact", () => {
    const r = contactInputSchema.parse({
      name: "  Mariana López ",
      company: "Spa Bienestar",
      phone: "300 555 0199",
      email: "Mariana@Ejemplo.co",
      service: "SEO local",
      monthlyValue: "1.200.000",
      tags: "lead, web",
    });
    expect(r).toEqual({
      name: "Mariana López",
      company: "Spa Bienestar",
      phone: "+573005550199",
      email: "mariana@ejemplo.co",
      service: "SEO local",
      monthlyValue: 1200000,
      tags: ["lead", "web"],
    });
  });

  it("turns empty optional fields into null", () => {
    const r = contactInputSchema.parse({ name: "Ana", company: "", phone: "", email: "", monthlyValue: "" });
    expect(r).toMatchObject({ company: null, phone: null, email: null, service: null, monthlyValue: 0, tags: [] });
  });

  it("rejects missing name, bad phone and bad email with Spanish messages", () => {
    const noName = contactInputSchema.safeParse({ name: " ", monthlyValue: 0 });
    expect(noName.error?.issues[0]?.message).toBe("El nombre es obligatorio");
    const badPhone = contactInputSchema.safeParse({ name: "Ana", phone: "123", monthlyValue: 0 });
    expect(badPhone.error?.issues[0]?.message).toBe("Número de WhatsApp no válido");
    const badEmail = contactInputSchema.safeParse({ name: "Ana", email: "ana@", monthlyValue: 0 });
    expect(badEmail.error?.issues[0]?.message).toBe("Correo no válido");
  });

  it("rejects services that are not in the list", () => {
    expect(contactInputSchema.safeParse({ name: "Ana", service: "Diseño web", monthlyValue: 0 }).success).toBe(false);
  });
});

describe("deal and task schemas", () => {
  it("needs a stage and a reason for lost / abandoned deals", () => {
    const ok = dealInputSchema.safeParse({ contactId: "c1", title: "Plan", value: "900.000", stageId: "st_negotiation", tags: "seo, SEO, local", expectedCloseAt: "2026-12-01" });
    expect(ok.success && ok.data).toMatchObject({ value: 900000, status: "OPEN", tags: ["seo", "local"], expectedCloseAt: "2026-12-01", ownerId: null, lostReason: null });
    expect(dealInputSchema.safeParse({ contactId: "c1", title: "Plan", value: 0, stageId: "" }).success).toBe(false);
    expect(dealInputSchema.safeParse({ contactId: "c1", title: "Plan", value: 0, stageId: "s", status: "LOST" }).success).toBe(false);
    expect(dealInputSchema.safeParse({ contactId: "c1", title: "Plan", value: 0, stageId: "s", status: "LOST", lostReason: "Presupuesto" }).success).toBe(true);
    expect(dealInputSchema.safeParse({ contactId: "c1", title: "Plan", value: 0, stageId: "s", status: "GANADA" }).success).toBe(false);
  });
  it("validates pipelines: at least one stage, no repeated names, probability 0–100", () => {
    const stage = (name: string, probability = 10) => ({ name, probability, marksWon: false });
    expect(pipelineInputSchema.safeParse({ name: "Ventas", stages: [stage("Nuevo"), stage("Ganado", 100)] }).success).toBe(true);
    expect(pipelineInputSchema.safeParse({ name: "Ventas", stages: [] }).success).toBe(false);
    expect(pipelineInputSchema.safeParse({ name: "Ventas", stages: [stage("Nuevo"), stage("nuevo")] }).success).toBe(false);
    expect(pipelineInputSchema.safeParse({ name: "Ventas", stages: [stage("Nuevo", 120)] }).success).toBe(false);
    expect(pipelineInputSchema.safeParse({ name: " ", stages: [stage("Nuevo")] }).success).toBe(false);
  });
  it("accepts optional due date", () => {
    expect(taskInputSchema.parse({ text: "Llamar", dueAt: "" })).toEqual({ text: "Llamar", contactId: null, dueAt: null });
    expect(taskInputSchema.parse({ text: "Llamar", dueAt: "2026-11-10", contactId: "c1" }).dueAt).toBe("2026-11-10");
  });
});

describe("dashboard", () => {
  const now = new Date("2026-11-06T20:00:00Z");
  const items = (n: number) => [{ quantity: 1, unitPrice: n }];

  it("computes invoice totals", () => {
    expect(invoiceTotal({ items: [{ quantity: 4, unitPrice: 450000 }, { quantity: 1, unitPrice: 100 }] })).toBe(1800100);
  });

  it("computes KPIs like the prototype, with 'cobrado' limited to the current month", () => {
    const d = computeDashboard({
      now,
      contactCount: 6,
      unread: 3,
      stages: [
        { id: "p", name: "Prospecto" },
        { id: "s", name: "Propuesta enviada" },
        { id: "n", name: "Negociación" },
        { id: "a", name: "Cliente activo" },
      ],
      deals: [
        { stageId: "a", status: "WON", value: 2400000, contactId: "c1" },
        { stageId: "p", status: "OPEN", value: 1200000, contactId: "c2" },
        { stageId: "a", status: "WON", value: 900000, contactId: "c3" },
        { stageId: "a", status: "WON", value: 100, contactId: "c3" }, // same client twice: counted once
        { stageId: "s", status: "OPEN", value: 1800000, contactId: "c4" },
        { stageId: "p", status: "OPEN", value: 1500000, contactId: "c5" },
        { stageId: "n", status: "OPEN", value: 2000000, contactId: "c6" },
        { stageId: "n", status: "LOST", value: 700000, contactId: "c7" },
        { stageId: "other-pipeline", status: "OPEN", value: 50, contactId: "c8" },
      ],
      invoices: [
        { status: "PAID", paidAt: new Date("2026-11-02T00:00:00Z"), items: items(2400000) },
        { status: "PAID", paidAt: new Date("2026-10-15T00:00:00Z"), items: items(999) }, // last month
        { status: "SENT", paidAt: null, items: items(2400000) },
        { status: "OVERDUE", paidAt: null, items: items(900000) },
        { status: "DRAFT", paidAt: null, items: items(1800000) },
      ],
    });
    expect(d.activeClients).toBe(2);
    expect(d.pipelineOpen).toBe(6500050);
    expect(d.pipelineOpenCount).toBe(5);
    expect(d.collectedThisMonth).toBe(2400000);
    expect(d.receivable).toBe(3300000);
    expect(d.overdueCount).toBe(1);
    expect(d.byStage.find((b) => b.key === "a")).toMatchObject({ label: "Cliente activo", count: 3, value: 3300100 });
    expect(d.byStage.find((b) => b.key === "n")).toMatchObject({ count: 1, value: 2000000 });
    expect(d.byStage.at(-1)).toMatchObject({ key: "lost", count: 1, value: 700000, muted: true });
    expect(d.maxStageValue).toBe(3300100);
  });

  it("uses the Bogotá month for now and the calendar day for paidAt", () => {
    // paidAt is a calendar day (31 oct); "now" is 1 nov 03:00 UTC = still 31 oct 22:00 in Bogotá → same month.
    const late = computeDashboard({
      now: new Date("2026-11-01T03:00:00Z"),
      contactCount: 0,
      unread: 0,
      deals: [],
      stages: [],
      invoices: [{ status: "PAID", paidAt: new Date("2026-10-31T00:00:00Z"), items: items(7) }],
    });
    expect(late.collectedThisMonth).toBe(7);
    const d = computeDashboard({
      now,
      contactCount: 0,
      unread: 0,
      deals: [],
      stages: [],
      invoices: [{ status: "PAID", paidAt: new Date("2026-10-31T00:00:00Z"), items: items(5) }],
    });
    expect(d.collectedThisMonth).toBe(0);
    expect(d.maxStageValue).toBe(1);
  });
});

describe("invoice schema", () => {
  const base = { contactId: "c1", issueDate: "2026-11-06", dueDate: "2026-11-21", items: [{ description: " Plan SEO ", quantity: "1", unitPrice: "2.400.000" }] };
  it("parses lines with COP amounts", () => {
    const r = invoiceInputSchema.parse(base);
    expect(r.items).toEqual([{ description: "Plan SEO", quantity: 1, unitPrice: 2400000 }]);
    expect(r.notes).toBeNull();
  });
  it("requires at least one line and a due date after issue", () => {
    expect(invoiceInputSchema.safeParse({ ...base, items: [] }).error?.issues[0]?.message).toBe("Agrega al menos una actividad");
    expect(invoiceInputSchema.safeParse({ ...base, dueDate: "2026-11-01" }).error?.issues[0]?.message).toBe(
      "La fecha límite no puede ser anterior a la de emisión",
    );
    expect(invoiceInputSchema.safeParse({ ...base, items: [{ description: "x", quantity: 0, unitPrice: 1 }] }).success).toBe(false);
  });
});
