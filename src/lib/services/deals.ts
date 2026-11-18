import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { DealStatus } from "@/generated/prisma/enums";
import { buildDealWhere, closeDateSlip, DEAL_STATUS_LABEL, dealOrderBy, NEEDS_REASON, statusAfterMove, type DealFilters } from "@/lib/deals";
import { db } from "@/lib/db";
import { formatCOP, isoToDbDate } from "@/lib/format";
import type { DealInput } from "@/lib/validation";
import { DomainError, emit, logActivity, type Tx } from "./core";

const stageSelect = { id: true, name: true, pipelineId: true, marksWon: true, probability: true, position: true, pipeline: { select: { name: true } } } as const;

type StageRow = Prisma.PipelineStageGetPayload<{ select: typeof stageSelect }>;

/** Fields a user (UI) or the API can change on a deal. `undefined` = leave as is. */
export type DealPatch = {
  title?: string;
  value?: number;
  stageId?: string;
  status?: DealStatus;
  lostReason?: string | null;
  ownerId?: string | null;
  source?: string | null;
  expectedCloseAt?: string | null; // YYYY-MM-DD
  tags?: string[];
};

async function loadStage(tx: Tx, stageId: string): Promise<StageRow> {
  const stage = await tx.pipelineStage.findUnique({ where: { id: stageId }, select: stageSelect });
  if (!stage) throw new DomainError("Etapa no encontrada", "not_found");
  return stage;
}

async function checkOwner(tx: Tx, ownerId: string | null | undefined) {
  if (!ownerId) return;
  const user = await tx.user.findUnique({ where: { id: ownerId }, select: { id: true } });
  if (!user) throw new DomainError("Responsable no encontrado", "not_found");
}

const stageLabel = (s: StageRow, withPipeline: boolean) => (withPipeline ? `${s.pipeline.name} · ${s.name}` : s.name);

export async function createDeal(input: DealInput) {
  const contact = await db.contact.findUnique({ where: { id: input.contactId }, select: { name: true, source: true } });
  if (!contact) throw new DomainError("Contacto no encontrado", "not_found");
  return db.$transaction(async (tx) => {
    const stage = await loadStage(tx, input.stageId);
    await checkOwner(tx, input.ownerId);
    const status: DealStatus = stage.marksWon && input.status === "OPEN" ? "WON" : input.status;
    const deal = await tx.deal.create({
      data: {
        contactId: input.contactId,
        title: input.title,
        value: input.value,
        stageId: stage.id,
        status,
        closedAt: status === "OPEN" ? null : new Date(),
        lostReason: NEEDS_REASON.includes(status) ? input.lostReason : null,
        ownerId: input.ownerId,
        source: input.source ?? contact.source,
        expectedCloseAt: input.expectedCloseAt ? isoToDbDate(input.expectedCloseAt) : null,
        tags: input.tags,
      },
    });
    await logActivity(tx, {
      type: "deal.created",
      text: `Nueva oportunidad: ${deal.title} (${formatCOP(deal.value)}) en ${stageLabel(stage, true)}`,
      contactId: input.contactId,
      data: { dealId: deal.id, stageId: stage.id },
    });
    return deal;
  });
}

/**
 * Applies a patch in one transaction: logs every change in the contact history and emits `deal.stage_changed` /
 * `deal.status_changed`. Moving to a stage that "marks won" wins the deal unless the patch sets another status.
 */
export async function patchDeal(dealId: string, patch: DealPatch) {
  return db.$transaction(async (tx) => {
    const deal = await tx.deal.findUnique({ where: { id: dealId }, include: { stage: { select: stageSelect }, contact: { select: { name: true } } } });
    if (!deal) throw new DomainError("Oportunidad no encontrada", "not_found");
    const now = new Date();
    const data: Prisma.DealUncheckedUpdateInput = {};

    // Stage
    let stage = deal.stage;
    const stageChanged = patch.stageId !== undefined && patch.stageId !== deal.stageId;
    if (stageChanged) {
      stage = await loadStage(tx, patch.stageId!);
      data.stageId = stage.id;
      data.stageChangedAt = now;
    }

    // Status: an explicit different status wins; otherwise a stage move may win/reopen the deal.
    const explicit = patch.status !== undefined && patch.status !== deal.status;
    const status: DealStatus = explicit ? patch.status! : stageChanged ? statusAfterMove(deal.status, stage) : deal.status;
    const statusChanged = status !== deal.status;
    let reason: string | null = deal.lostReason;
    if (NEEDS_REASON.includes(status)) {
      reason = patch.lostReason !== undefined ? patch.lostReason : statusChanged ? null : deal.lostReason;
      if (!reason && statusChanged) throw new DomainError("Escribe la razón (perdida o abandonada)");
    } else reason = null;
    if (statusChanged) {
      data.status = status;
      data.statusChangedAt = now;
      data.closedAt = status === "OPEN" ? null : now;
    }
    if (reason !== deal.lostReason) data.lostReason = reason;

    // Other fields
    const changed: string[] = [];
    if (patch.title !== undefined && patch.title !== deal.title) {
      data.title = patch.title;
      changed.push("título");
    }
    if (patch.value !== undefined && patch.value !== deal.value) {
      data.value = patch.value;
      changed.push("valor");
    }
    if (patch.ownerId !== undefined && patch.ownerId !== deal.ownerId) {
      await checkOwner(tx, patch.ownerId);
      data.ownerId = patch.ownerId;
      changed.push("responsable");
    }
    if (patch.source !== undefined && patch.source !== deal.source) {
      data.source = patch.source;
      changed.push("fuente");
    }
    if (patch.tags !== undefined && patch.tags.join("\u0000") !== deal.tags.join("\u0000")) {
      data.tags = patch.tags;
      changed.push("etiquetas");
    }
    if (patch.expectedCloseAt !== undefined) {
      const next = patch.expectedCloseAt ? isoToDbDate(patch.expectedCloseAt) : null;
      if ((next?.getTime() ?? null) !== (deal.expectedCloseAt?.getTime() ?? null)) {
        data.expectedCloseAt = next;
        const slip = closeDateSlip(deal.expectedCloseAt, next);
        if (slip.slips) {
          data.closeDateSlips = { increment: slip.slips };
          data.closeDateSlipDays = { increment: slip.days };
        }
        changed.push("fecha de cierre");
      }
    }

    if (Object.keys(data).length === 0) return deal;
    const updated = await tx.deal.update({ where: { id: dealId }, data });
    const title = updated.title;

    if (stageChanged) {
      const crossPipeline = stage.pipelineId !== deal.stage.pipelineId;
      await logActivity(tx, {
        type: "deal.stage_changed",
        text: `“${title}” de ${deal.contact.name} pasó de ${stageLabel(deal.stage, crossPipeline)} a ${stageLabel(stage, crossPipeline)}`,
        contactId: deal.contactId,
        data: { dealId, from: deal.stageId, to: stage.id },
      });
      await emit(tx, "deal.stage_changed", {
        dealId,
        contactId: deal.contactId,
        pipelineId: stage.pipelineId,
        from: deal.stageId,
        to: stage.id,
        fromName: deal.stage.name,
        toName: stage.name,
      });
    }
    if (statusChanged) {
      await logActivity(tx, {
        type: "deal.status_changed",
        text: `“${title}” de ${deal.contact.name} se marcó como ${DEAL_STATUS_LABEL[status]}${reason ? `: ${reason}` : ""}`,
        contactId: deal.contactId,
        data: { dealId, from: deal.status, to: status },
      });
      await emit(tx, "deal.status_changed", { dealId, contactId: deal.contactId, from: deal.status, to: status, reason });
    }
    if (changed.length) {
      await logActivity(tx, {
        type: "deal.updated",
        text: `Oportunidad actualizada: ${title} (${formatCOP(updated.value)}) · ${changed.join(", ")}`,
        contactId: deal.contactId,
        data: { dealId },
      });
    }
    return updated;
  });
}

/** Full edit from the deal dialog (the contact of a deal does not change). */
export async function updateDeal(dealId: string, input: DealInput) {
  return patchDeal(dealId, {
    title: input.title,
    value: input.value,
    stageId: input.stageId,
    status: input.status,
    lostReason: input.lostReason,
    ownerId: input.ownerId,
    source: input.source,
    expectedCloseAt: input.expectedCloseAt,
    tags: input.tags,
  });
}

export async function changeDealStage(dealId: string, stageId: string) {
  return patchDeal(dealId, { stageId });
}

export async function changeDealStatus(dealId: string, status: DealStatus, reason: string | null) {
  return patchDeal(dealId, { status, lostReason: NEEDS_REASON.includes(status) ? reason : undefined });
}

export async function deleteDeal(dealId: string) {
  const deal = await db.deal.findUnique({ where: { id: dealId } });
  if (!deal) throw new DomainError("Oportunidad no encontrada", "not_found");
  await db.$transaction(async (tx) => {
    await tx.deal.delete({ where: { id: dealId } });
    await logActivity(tx, { type: "deal.deleted", text: `Oportunidad eliminada: ${deal.title}`, contactId: deal.contactId });
  });
}

const BOARD_LIMIT = 500;

/** Deals of one pipeline for the board / list, with what the cards show. */
export async function listBoardDeals(pipelineId: string, filters: DealFilters) {
  const where = buildDealWhere(pipelineId, filters);
  const [deals, total] = await Promise.all([
    db.deal.findMany({
      where,
      orderBy: dealOrderBy(filters.sort),
      take: BOARD_LIMIT,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        contact: {
          select: {
            id: true,
            name: true,
            company: true,
            phone: true,
            tags: true,
            _count: { select: { notes: true, tasks: { where: { done: false } } } },
          },
        },
      },
    }),
    db.deal.count({ where }),
  ]);
  return { deals, total, truncated: total > deals.length };
}
export type BoardDealRow = Awaited<ReturnType<typeof listBoardDeals>>["deals"][number];

/** Distinct sources and tags already used on deals (filter suggestions). */
export async function dealFilterOptions() {
  const rows = await db.deal.findMany({ select: { source: true, tags: true } });
  const sources = [...new Set(rows.flatMap((r) => (r.source ? [r.source] : [])))].sort();
  const tags = [...new Set(rows.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b, "es"));
  return { sources, tags };
}

/** Deals for the REST API. */
export async function listDeals(filter: { stageId?: string; pipelineId?: string; status?: DealStatus; contactId?: string } = {}) {
  return db.deal.findMany({
    where: {
      ...(filter.stageId ? { stageId: filter.stageId } : {}),
      ...(filter.pipelineId ? { stage: { pipelineId: filter.pipelineId } } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.contactId ? { contactId: filter.contactId } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    include: { stage: { select: stageSelect } },
  });
}

export async function getDeal(id: string) {
  return db.deal.findUnique({ where: { id }, include: { stage: { select: stageSelect } } });
}

/** Users that can own deals (owner picker). */
export async function listOwners() {
  return db.user.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true } });
}
