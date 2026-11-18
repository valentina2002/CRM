import "server-only";
import { parseActions } from "@/lib/automation-engine";
import { db } from "@/lib/db";
import type { PipelineInput } from "@/lib/validation";
import { DomainError, logActivity, type Tx } from "./core";

/** Pipeline created when none exists (fresh database); the migration creates the same one with fixed ids. */
export const DEFAULT_PIPELINE: PipelineInput = {
  name: "Ventas",
  stages: [
    { name: "Prospecto", probability: 10, marksWon: false },
    { name: "Propuesta enviada", probability: 40, marksWon: false },
    { name: "Negociación", probability: 70, marksWon: false },
    { name: "Cliente activo", probability: 100, marksWon: true },
  ],
};

export type StageInfo = { id: string; name: string; position: number; probability: number; marksWon: boolean; pipelineId: string };

const stageSelect = { id: true, name: true, position: true, probability: true, marksWon: true, pipelineId: true } as const;

/** All pipelines in order, with their stages in order. */
export async function listPipelines() {
  return db.pipeline.findMany({
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: { stages: { orderBy: { position: "asc" }, select: stageSelect } },
  });
}
export type PipelineWithStages = Awaited<ReturnType<typeof listPipelines>>[number];

/** For the Pipelines table: stage and deal counts. */
export async function listPipelineSummaries() {
  const pipelines = await db.pipeline.findMany({
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: { stages: { orderBy: { position: "asc" }, include: { _count: { select: { deals: true } } } } },
  });
  return pipelines.map((p) => ({
    id: p.id,
    name: p.name,
    isDefault: p.isDefault,
    updatedAt: p.updatedAt,
    stages: p.stages.map((s) => ({ id: s.id, name: s.name, probability: s.probability, marksWon: s.marksWon, deals: s._count.deals })),
    deals: p.stages.reduce((a, s) => a + s._count.deals, 0),
  }));
}

/** "Ventas · Negociación" for every stage id (automations show stage ids this way). */
export async function stageNameMap(): Promise<Record<string, string>> {
  const pipelines = await listPipelines();
  const many = pipelines.length > 1;
  return Object.fromEntries(pipelines.flatMap((p) => p.stages.map((s) => [s.id, many ? `${p.name} · ${s.name}` : s.name])));
}

async function createPipelineRows(tx: Tx, input: PipelineInput, opts: { isDefault: boolean; position: number }) {
  return tx.pipeline.create({
    data: {
      name: input.name,
      isDefault: opts.isDefault,
      position: opts.position,
      stages: { create: input.stages.map((s, i) => ({ name: s.name, probability: s.probability, marksWon: s.marksWon, position: i })) },
    },
    include: { stages: { orderBy: { position: "asc" }, select: stageSelect } },
  });
}

/**
 * First stage of the default pipeline: where deals of new contacts land (manual, WhatsApp, Facebook, forms, API).
 * Creates the default pipeline if the database has none.
 */
export async function defaultStage(tx: Tx): Promise<StageInfo> {
  const pipeline =
    (await tx.pipeline.findFirst({ where: { isDefault: true }, include: { stages: { orderBy: { position: "asc" }, take: 1, select: stageSelect } } })) ??
    (await tx.pipeline.findFirst({ orderBy: { position: "asc" }, include: { stages: { orderBy: { position: "asc" }, take: 1, select: stageSelect } } }));
  if (pipeline?.stages[0]) return pipeline.stages[0];
  if (pipeline) {
    return tx.pipelineStage.create({ data: { pipelineId: pipeline.id, name: "Prospecto", probability: 10, position: 0 }, select: stageSelect });
  }
  const created = await createPipelineRows(tx, DEFAULT_PIPELINE, { isDefault: true, position: 0 });
  return created.stages[0];
}

/** Automations whose trigger condition, "mover a etapa" or "detener si" points at any of these stages. */
async function automationsUsing(tx: Tx, stageIds: string[]): Promise<string[]> {
  if (stageIds.length === 0) return [];
  const ids = new Set(stageIds);
  const automations = await tx.automation.findMany({ select: { name: true, trigger: true, condition: true, actions: true } });
  return automations
    .filter(
      (a) =>
        (a.trigger === "DEAL_STAGE_CHANGED" && a.condition && ids.has(a.condition)) ||
        parseActions(a.actions).some((x) => (x.type === "move_stage" && ids.has(x.value)) || (x.type === "stop_if" && x.value.startsWith("stage:") && ids.has(x.value.slice(6)))),
    )
    .map((a) => a.name);
}

export async function createPipeline(input: PipelineInput) {
  return db.$transaction(async (tx) => {
    const count = await tx.pipeline.count();
    const last = await tx.pipeline.aggregate({ _max: { position: true } });
    const pipeline = await createPipelineRows(tx, input, { isDefault: count === 0, position: (last._max.position ?? -1) + 1 });
    await logActivity(tx, { type: "pipeline.saved", text: `Pipeline “${pipeline.name}” creado con ${pipeline.stages.length} etapas` });
    return pipeline;
  });
}

/**
 * Saves the name and the stages (in the given order). Stages with an `id` are updated, new ones created,
 * missing ones deleted — only when no deal sits in them and no automation uses them.
 */
export async function updatePipeline(id: string, input: PipelineInput) {
  return db.$transaction(async (tx) => {
    const pipeline = await tx.pipeline.findUnique({
      where: { id },
      include: { stages: { include: { _count: { select: { deals: true } } } } },
    });
    if (!pipeline) throw new DomainError("Pipeline no encontrado", "not_found");

    const existing = new Map(pipeline.stages.map((s) => [s.id, s]));
    for (const s of input.stages) {
      if (s.id && !existing.has(s.id)) throw new DomainError("Una de las etapas ya no existe; recarga la página", "conflict");
    }
    const kept = new Set(input.stages.flatMap((s) => (s.id ? [s.id] : [])));
    const removed = pipeline.stages.filter((s) => !kept.has(s.id));
    const withDeals = removed.filter((s) => s._count.deals > 0);
    if (withDeals.length) {
      const list = withDeals.map((s) => `“${s.name}” (${s._count.deals})`).join(", ");
      throw new DomainError(`No se puede quitar ${list}: primero mueve sus oportunidades a otra etapa`, "conflict");
    }
    const usedBy = await automationsUsing(tx, removed.map((s) => s.id));
    if (usedBy.length) {
      throw new DomainError(`No se puede quitar la etapa: la usa la automatización “${usedBy[0]}”. Cámbiala primero.`, "conflict");
    }

    if (removed.length) await tx.pipelineStage.deleteMany({ where: { id: { in: removed.map((s) => s.id) } } });
    // Positions are rewritten in order (no unique index on position, so no temporary collisions).
    for (const [i, s] of input.stages.entries()) {
      const data = { name: s.name, probability: s.probability, marksWon: s.marksWon, position: i };
      if (s.id) await tx.pipelineStage.update({ where: { id: s.id }, data });
      else await tx.pipelineStage.create({ data: { ...data, pipelineId: id } });
    }
    const saved = await tx.pipeline.update({ where: { id }, data: { name: input.name } });
    await logActivity(tx, { type: "pipeline.saved", text: `Pipeline “${saved.name}” guardado (${input.stages.length} etapas)` });
    return saved;
  });
}

export async function deletePipeline(id: string) {
  await db.$transaction(async (tx) => {
    const pipeline = await tx.pipeline.findUnique({ where: { id }, include: { stages: { select: { id: true } } } });
    if (!pipeline) throw new DomainError("Pipeline no encontrado", "not_found");
    if ((await tx.pipeline.count()) <= 1) throw new DomainError("Debe quedar al menos un pipeline", "conflict");
    const deals = await tx.deal.count({ where: { stage: { pipelineId: id } } });
    if (deals > 0) throw new DomainError(`El pipeline tiene ${deals} oportunidad(es): muévelas o elimínalas primero`, "conflict");
    const usedBy = await automationsUsing(tx, pipeline.stages.map((s) => s.id));
    if (usedBy.length) throw new DomainError(`La automatización “${usedBy[0]}” usa etapas de este pipeline. Cámbiala primero.`, "conflict");

    await tx.pipeline.delete({ where: { id } });
    if (pipeline.isDefault) {
      const next = await tx.pipeline.findFirst({ orderBy: { position: "asc" } });
      if (next) await tx.pipeline.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    await logActivity(tx, { type: "pipeline.deleted", text: `Pipeline “${pipeline.name}” eliminado` });
  });
}

/** The default pipeline receives the deals of new contacts. */
export async function setDefaultPipeline(id: string) {
  await db.$transaction(async (tx) => {
    const pipeline = await tx.pipeline.findUnique({ where: { id } });
    if (!pipeline) throw new DomainError("Pipeline no encontrado", "not_found");
    await tx.pipeline.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
    await tx.pipeline.update({ where: { id }, data: { isDefault: true } });
    await logActivity(tx, { type: "pipeline.saved", text: `“${pipeline.name}” es ahora el pipeline principal` });
  });
}

/** Moves a pipeline one place up (-1) or down (+1) in the list. */
export async function movePipeline(id: string, direction: -1 | 1) {
  await db.$transaction(async (tx) => {
    const all = await tx.pipeline.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } });
    const from = all.findIndex((p) => p.id === id);
    if (from < 0) throw new DomainError("Pipeline no encontrado", "not_found");
    const to = from + direction;
    if (to < 0 || to >= all.length) return;
    [all[from], all[to]] = [all[to], all[from]];
    for (const [i, p] of all.entries()) await tx.pipeline.update({ where: { id: p.id }, data: { position: i } });
  });
}

const LEGACY_STAGE_IDS: Record<string, string> = {
  prospect: "st_prospect",
  proposal_sent: "st_proposal",
  negotiation: "st_negotiation",
  active_client: "st_active",
};

const foldName = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/**
 * Resolves a stage reference from the API: a stage id, its name inside the pipeline ("negociacion" matches
 * "Negociación"), or one of the old fixed keys (PROSPECT…) when those stages still exist. `pipelineId` null = the
 * default pipeline. Returns null when nothing matches.
 */
export async function resolveStageRef(ref: string, pipelineId: string | null): Promise<StageInfo | null> {
  const byId = await db.pipelineStage.findUnique({ where: { id: ref }, select: stageSelect });
  if (byId && (!pipelineId || byId.pipelineId === pipelineId)) return byId;
  const pipeline = pipelineId
    ? await db.pipeline.findUnique({ where: { id: pipelineId }, include: { stages: { orderBy: { position: "asc" }, select: stageSelect } } })
    : await db.pipeline.findFirst({ orderBy: [{ isDefault: "desc" }, { position: "asc" }], include: { stages: { orderBy: { position: "asc" }, select: stageSelect } } });
  if (!pipeline) return null;
  const wanted = foldName(ref);
  const legacy = LEGACY_STAGE_IDS[wanted];
  return pipeline.stages.find((s) => foldName(s.name) === wanted || s.id === legacy) ?? null;
}

/** First stage of a pipeline (default pipeline when null); null when the pipeline does not exist. */
export async function defaultStageId(pipelineId: string | null): Promise<string | null> {
  if (!pipelineId) return (await db.$transaction((tx) => defaultStage(tx))).id;
  const stage = await db.pipelineStage.findFirst({ where: { pipelineId }, orderBy: { position: "asc" }, select: { id: true } });
  return stage?.id ?? null;
}
