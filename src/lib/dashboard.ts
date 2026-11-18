import type { DealStatus, InvoiceStatus } from "@/generated/prisma/enums";

export type InvoiceLike = {
  status: InvoiceStatus;
  paidAt: Date | null;
  items: { quantity: number; unitPrice: number }[];
};

/** Sum of quantity × unit price. */
export function invoiceTotal(invoice: Pick<InvoiceLike, "items">): number {
  return invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
}

/** "YYYY-MM" of a moment in Bogotá. */
export function bogotaMonth(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit" }).format(date);
}

/** "YYYY-MM" of a calendar day stored as @db.Date (UTC midnight). */
export function dayMonth(day: Date): string {
  return day.toISOString().slice(0, 7);
}

export type DashboardInput = {
  contactCount: number;
  /** All deals; the stage bars use those of the default pipeline. */
  deals: { stageId: string; status: DealStatus; value: number; contactId: string }[];
  /** Stages of the default pipeline, in order. */
  stages: { id: string; name: string }[];
  invoices: InvoiceLike[];
  unread: number;
  now?: Date;
};

export function computeDashboard({ contactCount, deals, stages, invoices, unread, now = new Date() }: DashboardInput) {
  const open = deals.filter((d) => d.status === "OPEN");
  const month = bogotaMonth(now);
  const paidThisMonth = invoices.filter((i) => i.status === "PAID" && i.paidAt && dayMonth(i.paidAt) === month);
  const receivable = invoices.filter((i) => i.status === "SENT" || i.status === "OVERDUE");
  const sum = (list: typeof deals) => list.reduce((a, d) => a + d.value, 0);
  const active = deals.filter((d) => d.status === "OPEN" || d.status === "WON");
  const closedLost = deals.filter((d) => (d.status === "LOST" || d.status === "ABANDONED") && stages.some((s) => s.id === d.stageId));
  const byStage = [
    ...stages.map((s) => {
      const inStage = active.filter((d) => d.stageId === s.id);
      return { key: s.id, label: s.name, count: inStage.length, value: sum(inStage), muted: false };
    }),
    { key: "lost", label: "Perdidas / abandonadas", count: closedLost.length, value: sum(closedLost), muted: true },
  ];

  return {
    contacts: contactCount,
    activeClients: new Set(deals.filter((d) => d.status === "WON").map((d) => d.contactId)).size,
    pipelineOpen: open.reduce((a, d) => a + d.value, 0),
    pipelineOpenCount: open.length,
    collectedThisMonth: paidThisMonth.reduce((a, i) => a + invoiceTotal(i), 0),
    collectedThisMonthCount: paidThisMonth.length,
    receivable: receivable.reduce((a, i) => a + invoiceTotal(i), 0),
    overdueCount: invoices.filter((i) => i.status === "OVERDUE").length,
    unread,
    byStage,
    maxStageValue: Math.max(1, ...byStage.map((b) => b.value)),
  };
}
