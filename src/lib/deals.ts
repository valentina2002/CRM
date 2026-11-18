// Pure rules for Oportunidades: statuses, filters (URL <-> object <-> Prisma where), sorting, stage moves,
// close-date slips and the card preferences. No database access: safe to import from client components and tests.

import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { DealStatus } from "@/generated/prisma/enums";
import { CONTACT_SOURCE_LABEL } from "@/lib/constants";

// ---------- statuses ----------

export const DEAL_STATUSES = ["OPEN", "WON", "LOST", "ABANDONED"] as const satisfies readonly DealStatus[];

export const DEAL_STATUS_LABEL: Record<DealStatus, string> = {
  OPEN: "Abierta",
  WON: "Ganada",
  LOST: "Perdida",
  ABANDONED: "Abandonada",
};

/** Statuses that need a reason when a deal gets them. */
export const NEEDS_REASON: readonly DealStatus[] = ["LOST", "ABANDONED"];

/** The board shows open and won deals unless the filter says otherwise. */
export const DEFAULT_STATUSES: readonly DealStatus[] = ["OPEN", "WON"];

export function isClosed(status: DealStatus): boolean {
  return status !== "OPEN";
}

/**
 * Status after moving a deal to a stage: a stage that "marks won" wins it; leaving such a stage reopens a won deal.
 * Lost / abandoned deals keep their status when moved to an ordinary stage.
 */
export function statusAfterMove(current: DealStatus, target: { marksWon: boolean }): DealStatus {
  if (target.marksWon) return "WON";
  if (current === "WON") return "OPEN";
  return current;
}

// ---------- sources ----------

export const DEAL_SOURCE_LABEL: Record<string, string> = {
  ...CONTACT_SOURCE_LABEL,
  app_sync: "Contactos del celular",
  tiktok: "TikTok",
};

export function sourceLabel(source: string | null | undefined): string {
  if (!source) return "—";
  return DEAL_SOURCE_LABEL[source] ?? source;
}

// ---------- close date ----------

const DAY_MS = 86_400_000;

/** Moving the expected close date later counts as a slip (used by the forecast risk). */
export function closeDateSlip(previous: Date | null, next: Date | null): { slips: number; days: number } {
  if (!previous || !next) return { slips: 0, days: 0 };
  const days = Math.round((next.getTime() - previous.getTime()) / DAY_MS);
  return days > 0 ? { slips: 1, days } : { slips: 0, days: 0 };
}

/** Whole days between `since` and `now` (never negative). */
export function daysSince(since: Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS));
}

// ---------- filters ----------

export const DEAL_SORTS = {
  recent: "Más recientes",
  oldest: "Más antiguas",
  value_desc: "Mayor valor",
  value_asc: "Menor valor",
  close_asc: "Cierre más próximo",
  stage_age: "Más días en la etapa",
  title: "Nombre (A-Z)",
} as const;
export type DealSort = keyof typeof DEAL_SORTS;

export type DealFilters = {
  q: string;
  statuses: DealStatus[];
  /** user id, or "none" for deals without owner */
  owner: string;
  source: string;
  tag: string;
  minValue: number | null;
  maxValue: number | null;
  /** YYYY-MM-DD */
  closeFrom: string;
  closeTo: string;
  /** only deals without expected close date */
  noCloseDate: boolean;
  sort: DealSort;
};

export const EMPTY_FILTERS: DealFilters = {
  q: "",
  statuses: [...DEFAULT_STATUSES],
  owner: "",
  source: "",
  tag: "",
  minValue: null,
  maxValue: null,
  closeFrom: "",
  closeTo: "",
  noCloseDate: false,
  sort: "recent",
};

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function read(params: Params, key: string): string {
  const v = params instanceof URLSearchParams ? params.get(key) : params[key];
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" that is also a real calendar day (rejects 2026-13-99, 2026-02-30). */
function isRealDay(v: string): boolean {
  if (!ISO_DAY.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function amount(raw: string): number | null {
  if (!raw) return null;
  const n = Number(raw.replace(/[^\d]/g, ""));
  return Number.isFinite(n) && raw.replace(/[^\d]/g, "") !== "" ? n : null;
}

/** URL search params → filters. Unknown or malformed values fall back to the defaults (never throws). */
export function parseDealFilters(params: Params): DealFilters {
  const statusRaw = read(params, "estado");
  const statuses =
    statusRaw === "todas"
      ? [...DEAL_STATUSES]
      : statusRaw
        ? DEAL_STATUSES.filter((s) => statusRaw.split(",").includes(s))
        : [...DEFAULT_STATUSES];
  const sort = read(params, "orden");
  const closeFrom = read(params, "desde");
  const closeTo = read(params, "hasta");
  return {
    q: read(params, "q").slice(0, 100),
    statuses: statuses.length ? statuses : [...DEFAULT_STATUSES],
    owner: read(params, "resp").slice(0, 60),
    source: read(params, "fuente").slice(0, 60),
    tag: read(params, "etiqueta").slice(0, 40),
    minValue: amount(read(params, "min")),
    maxValue: amount(read(params, "max")),
    closeFrom: isRealDay(closeFrom) ? closeFrom : "",
    closeTo: isRealDay(closeTo) ? closeTo : "",
    noCloseDate: read(params, "sinfecha") === "1",
    sort: sort in DEAL_SORTS ? (sort as DealSort) : "recent",
  };
}

/** Filters → URL params, leaving out defaults so URLs stay short. */
export function filtersToParams(f: DealFilters): Record<string, string> {
  const out: Record<string, string> = {};
  if (f.q) out.q = f.q;
  const sameAsDefault = f.statuses.length === DEFAULT_STATUSES.length && DEFAULT_STATUSES.every((s) => f.statuses.includes(s));
  if (!sameAsDefault) out.estado = f.statuses.length === DEAL_STATUSES.length ? "todas" : DEAL_STATUSES.filter((s) => f.statuses.includes(s)).join(",");
  if (f.owner) out.resp = f.owner;
  if (f.source) out.fuente = f.source;
  if (f.tag) out.etiqueta = f.tag;
  if (f.minValue !== null) out.min = String(f.minValue);
  if (f.maxValue !== null) out.max = String(f.maxValue);
  if (f.closeFrom) out.desde = f.closeFrom;
  if (f.closeTo) out.hasta = f.closeTo;
  if (f.noCloseDate) out.sinfecha = "1";
  if (f.sort !== "recent") out.orden = f.sort;
  return out;
}

/** How many advanced filters differ from the defaults (shown as "Filtros (N)"). Search and sort are not counted. */
export function activeFilterCount(f: DealFilters): number {
  const p = filtersToParams(f);
  return Object.keys(p).filter((k) => k !== "q" && k !== "orden").length;
}

/** Saved lists store their filters as JSON; read them back defensively. */
export const savedFiltersSchema = z.record(z.string(), z.string().max(200)).catch({});

/** Prisma `where` for the deals of one pipeline matching the filters. */
export function buildDealWhere(pipelineId: string, f: DealFilters): Prisma.DealWhereInput {
  const and: Prisma.DealWhereInput[] = [{ stage: { pipelineId } }, { status: { in: f.statuses } }];
  if (f.owner === "none") and.push({ ownerId: null });
  else if (f.owner) and.push({ ownerId: f.owner });
  if (f.source) and.push({ source: { equals: f.source, mode: "insensitive" } });
  if (f.tag) and.push({ tags: { has: f.tag } });
  if (f.minValue !== null) and.push({ value: { gte: f.minValue } });
  if (f.maxValue !== null) and.push({ value: { lte: f.maxValue } });
  if (f.noCloseDate) and.push({ expectedCloseAt: null });
  else {
    if (f.closeFrom) and.push({ expectedCloseAt: { gte: new Date(`${f.closeFrom}T00:00:00Z`) } });
    if (f.closeTo) and.push({ expectedCloseAt: { lte: new Date(`${f.closeTo}T00:00:00Z`) } });
  }
  if (f.q) {
    const contains = { contains: f.q, mode: "insensitive" as const };
    and.push({
      OR: [
        { title: contains },
        { contact: { name: contains } },
        { contact: { company: contains } },
        { contact: { email: contains } },
        { contact: { phone: { contains: f.q.replace(/[^\d+]/g, "") || f.q } } },
      ],
    });
  }
  return { AND: and };
}

export function dealOrderBy(sort: DealSort): Prisma.DealOrderByWithRelationInput[] {
  switch (sort) {
    case "oldest":
      return [{ createdAt: "asc" }, { id: "asc" }];
    case "value_desc":
      return [{ value: "desc" }, { createdAt: "desc" }];
    case "value_asc":
      return [{ value: "asc" }, { createdAt: "desc" }];
    case "close_asc":
      return [{ expectedCloseAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }];
    case "stage_age":
      return [{ stageChangedAt: "asc" }, { id: "asc" }];
    case "title":
      return [{ title: "asc" }, { id: "asc" }];
    default:
      return [{ createdAt: "desc" }, { id: "asc" }];
  }
}

// ---------- card preferences ----------

export const CARD_FIELDS = {
  contact: "Contacto",
  company: "Empresa",
  value: "Valor",
  owner: "Responsable",
  source: "Fuente",
  closeDate: "Cierre previsto",
  status: "Estado",
  tags: "Etiquetas",
  daysInStage: "Días en la etapa",
  createdAt: "Creada el",
  lostReason: "Razón de pérdida",
} as const;
export type CardField = keyof typeof CARD_FIELDS;

export const QUICK_ACTIONS = {
  call: "Llamar",
  chat: "Conversación",
  tasks: "Tareas pendientes",
  notes: "Notas",
  tags: "Etiquetas del contacto",
} as const;
export type QuickAction = keyof typeof QUICK_ACTIONS;

export const CARD_LAYOUTS = { default: "Por defecto", compact: "Compacto", unlabeled: "Sin etiquetas" } as const;
export type CardLayout = keyof typeof CARD_LAYOUTS;

const cardFieldKeys = Object.keys(CARD_FIELDS) as [CardField, ...CardField[]];
const quickActionKeys = Object.keys(QUICK_ACTIONS) as [QuickAction, ...QuickAction[]];

export type CardPrefs = { layout: CardLayout; fields: CardField[]; quickActions: QuickAction[] };

export const DEFAULT_CARD_PREFS: CardPrefs = {
  layout: "default",
  fields: ["contact", "company", "value", "owner", "source", "closeDate"],
  quickActions: ["call", "chat", "tasks", "notes", "tags"],
};

const unique = <T,>(list: T[]) => [...new Set(list)];

export const cardPrefsSchema = z.object({
  layout: z.enum(Object.keys(CARD_LAYOUTS) as [CardLayout, ...CardLayout[]]),
  fields: z.array(z.enum(cardFieldKeys)).max(cardFieldKeys.length).transform(unique),
  quickActions: z.array(z.enum(quickActionKeys)).max(quickActionKeys.length).transform(unique),
});

/** Reads `User.preferences.dealCard`, falling back to the defaults for anything missing or invalid. */
export function parseCardPrefs(preferences: unknown): CardPrefs {
  const raw = (preferences as { dealCard?: unknown } | null)?.dealCard;
  const parsed = cardPrefsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_CARD_PREFS;
}
