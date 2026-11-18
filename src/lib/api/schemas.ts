import { z } from "zod";
import { DEAL_STATUSES } from "@/lib/deals";
import { addDaysISO, normalizePhone, todayISO } from "@/lib/format";
import { contactInputSchema, copAmount, invoiceInputSchema, isoDay } from "@/lib/validation";

// Zod schemas for the public REST API (/api/v1). They reuse the same rules as the UI forms
// (src/lib/validation.ts) and only adapt what a JSON client sends (nulls, optional fields, defaults).

const spanish = z.locales.es().localeError;

/** Stage reference: the stage id or its name in the pipeline ("Negociación"); resolved against the DB by the route. */
const stage = z.string("stage debe ser texto (id o nombre de la etapa)").trim().min(1).max(80);
const dealStatus = z.enum(DEAL_STATUSES, `status debe ser uno de: ${DEAL_STATUSES.join(", ")}`);

/** "YYYY-MM-DD" that is also a real calendar day. */
const day = isoDay.refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, "Fecha inválida");

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** JSON clients send null to clear a field; the form schema expects "" for phone and email. */
const contactBody = z.preprocess((raw) => {
  if (!isRecord(raw)) return raw;
  return { ...raw, phone: raw.phone ?? "", email: raw.email ?? "" };
}, contactInputSchema);

export const CONTACT_FIELDS = ["name", "company", "phone", "email", "service", "tags", "monthlyValue"] as const;

export function parseContactCreate(raw: unknown) {
  return contactBody.safeParse(raw, { error: spanish });
}

/** PATCH: only the fields present in the body change; the rest keep their current value. */
export function parseContactPatch(current: Record<(typeof CONTACT_FIELDS)[number], unknown>, raw: unknown) {
  const hasField = isRecord(raw) && CONTACT_FIELDS.some((k) => k in raw);
  const merged: Record<string, unknown> = {};
  for (const key of CONTACT_FIELDS) merged[key] = isRecord(raw) && key in raw ? raw[key] : current[key];
  return contactBody
    .refine(() => hasField, `Envía al menos un campo para actualizar: ${CONTACT_FIELDS.join(", ")}`)
    .safeParse(merged, { error: spanish });
}

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));
const tagList = z.array(z.string().max(40)).max(30).optional();

const dealCreate = z.object({
  contactId: z.string().min(1, "contactId es obligatorio"),
  title: z.string().trim().min(1, "title es obligatorio").max(160),
  value: copAmount,
  pipelineId: z.string().max(60).optional(),
  stage: stage.optional(),
  status: dealStatus.optional(),
  lostReason: optionalText(300),
  source: optionalText(60),
  expectedCloseDate: day.nullable().optional(),
  tags: tagList,
});
export const parseDealCreate = (raw: unknown) => dealCreate.safeParse(raw, { error: spanish });

export const DEAL_PATCH_FIELDS = ["pipelineId", "stage", "status", "lostReason", "value", "title", "source", "expectedCloseDate", "tags"] as const;

const dealPatch = z
  .object({
    pipelineId: z.string().max(60).optional(),
    stage: stage.optional(),
    status: dealStatus.optional(),
    lostReason: optionalText(300),
    value: z.number().int().min(0, "El valor no puede ser negativo").max(10_000_000_000).optional(),
    title: z.string().trim().min(1).max(160).optional(),
    source: optionalText(60),
    expectedCloseDate: day.nullable().optional(),
    tags: tagList,
  })
  .refine((v) => DEAL_PATCH_FIELDS.some((k) => v[k] !== undefined), `Envía al menos uno de: ${DEAL_PATCH_FIELDS.join(", ")}`)
  .refine((v) => !v.pipelineId || v.stage, { message: "Para cambiar de pipeline envía también stage", path: ["stage"] });
export const parseDealPatch = (raw: unknown) => dealPatch.safeParse(raw, { error: spanish });

const messageCreate = z
  .object({
    contactId: z.string().trim().max(60).optional().transform((v) => v || undefined),
    to: z.string().trim().max(40).optional(),
    text: z.string().trim().min(1, "text es obligatorio").max(4096, "El texto no puede superar 4096 caracteres"),
  })
  .transform((v, ctx) => {
    if (v.contactId) return { contactId: v.contactId, to: null, text: v.text };
    const to = normalizePhone(v.to);
    if (!to) {
      ctx.addIssue({ code: "custom", message: v.to ? "to no es un número de WhatsApp válido (usa formato E.164)" : "Envía contactId o to" });
      return z.NEVER;
    }
    return { contactId: null, to, text: v.text };
  });
export const parseMessageCreate = (raw: unknown) => messageCreate.safeParse(raw, { error: spanish });

/** issueDate defaults to today (Bogotá) and dueDate to 15 days later, like the editor in the UI. */
const invoiceCreate = z.preprocess((raw) => {
  if (!isRecord(raw)) return raw;
  const issueDate = typeof raw.issueDate === "string" ? raw.issueDate : todayISO();
  const dueDate = raw.dueDate ?? (day.safeParse(issueDate).success ? addDaysISO(issueDate, 15) : issueDate);
  return { ...raw, issueDate, dueDate };
}, invoiceInputSchema.and(z.object({ issueDate: day, dueDate: day })));
export const parseInvoiceCreate = (raw: unknown) => invoiceCreate.safeParse(raw, { error: spanish });

const invoicePay = z.object({ paidAt: day.optional() }).transform((v) => ({ paidAt: v.paidAt ?? todayISO() }));
export const parseInvoicePay = (raw: unknown) => invoicePay.safeParse(raw ?? {}, { error: spanish });

export const INVOICE_STATUSES = ["DRAFT", "SENT", "PAID", "OVERDUE"] as const;

const page = z.coerce.number().int().min(1).max(100_000).catch(1);
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);

const contactQuery = z.object({ q: text(120), tag: text(40), page });
const dealQuery = z.object({ pipelineId: text(60), stage: text(80), status: dealStatus.optional(), contactId: text(60) });
const invoiceQuery = z.object({
  status: z.enum(INVOICE_STATUSES, `status debe ser uno de: ${INVOICE_STATUSES.join(", ")}`).optional(),
  contactId: text(60),
});
const messageQuery = z.object({ limit: z.coerce.number().int().min(1).max(300).catch(100) });

const fromSearch = (params: URLSearchParams) => Object.fromEntries([...params].filter(([, v]) => v !== ""));

export const parseContactQuery = (p: URLSearchParams) => contactQuery.safeParse(fromSearch(p), { error: spanish });
export const parseDealQuery = (p: URLSearchParams) => dealQuery.safeParse(fromSearch(p), { error: spanish });
export const parseInvoiceQuery = (p: URLSearchParams) => invoiceQuery.safeParse(fromSearch(p), { error: spanish });
export const parseMessageQuery = (p: URLSearchParams) => messageQuery.safeParse(fromSearch(p), { error: spanish });

/** `{ error, details }` body for a 422: the first problem as the message, all of them in details. */
export function validationError(error: z.ZodError): { error: string; details: { field: string; message: string }[] } {
  const details = error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
  const first = details[0];
  return { error: first ? (first.field ? `${first.field}: ${first.message}` : first.message) : "Datos inválidos", details };
}
