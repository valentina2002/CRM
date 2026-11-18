"use server";

import { z } from "zod";
import { fail, runAction } from "@/lib/action-result";
import { cardPrefsSchema, savedFiltersSchema } from "@/lib/deals";
import { requireUser } from "@/lib/session";
import { saveCardPrefs, createSavedView, deleteSavedView, updateSavedView } from "@/lib/services/deal-views";
import { createPipeline, deletePipeline, movePipeline, setDefaultPipeline, updatePipeline } from "@/lib/services/pipelines";
import { firstError, pipelineInputSchema } from "@/lib/validation";

const id = z.string().min(1).max(64);

// ---------- pipelines ----------

export async function savePipelineAction(pipelineId: string | null, raw: unknown) {
  await requireUser();
  const parsed = pipelineInputSchema.safeParse(raw);
  if (!parsed.success) return fail(firstError(parsed.error));
  if (pipelineId && !id.safeParse(pipelineId).success) return fail("Pipeline inválido");
  return runAction(async () => {
    const pipeline = pipelineId ? await updatePipeline(pipelineId, parsed.data) : await createPipeline(parsed.data);
    return { id: pipeline.id };
  });
}

export async function deletePipelineAction(pipelineId: string) {
  if (!id.safeParse(pipelineId).success) return fail("Pipeline inválido");
  return runAction(() => deletePipeline(pipelineId));
}

export async function setDefaultPipelineAction(pipelineId: string) {
  if (!id.safeParse(pipelineId).success) return fail("Pipeline inválido");
  return runAction(() => setDefaultPipeline(pipelineId));
}

export async function movePipelineAction(pipelineId: string, direction: number) {
  if (!id.safeParse(pipelineId).success || (direction !== 1 && direction !== -1)) return fail("Pipeline inválido");
  return runAction(() => movePipeline(pipelineId, direction));
}

// ---------- saved lists and card preferences (per user) ----------

const viewName = z.string().trim().min(1, "Ponle un nombre a la lista").max(40, "Máximo 40 caracteres");

export async function createViewAction(pipelineId: string, name: string, filters: unknown) {
  const user = await requireUser();
  const parsedName = viewName.safeParse(name);
  if (!parsedName.success) return fail(firstError(parsedName.error));
  if (!id.safeParse(pipelineId).success) return fail("Pipeline inválido");
  return runAction(async () => {
    const view = await createSavedView(user.id, pipelineId, parsedName.data, savedFiltersSchema.parse(filters));
    return { id: view.id };
  });
}

export async function updateViewAction(viewId: string, filters: unknown) {
  const user = await requireUser();
  if (!id.safeParse(viewId).success) return fail("Lista inválida");
  return runAction(() => updateSavedView(user.id, viewId, savedFiltersSchema.parse(filters)));
}

export async function deleteViewAction(viewId: string) {
  const user = await requireUser();
  if (!id.safeParse(viewId).success) return fail("Lista inválida");
  return runAction(() => deleteSavedView(user.id, viewId));
}

export async function saveCardPrefsAction(raw: unknown) {
  const user = await requireUser();
  const parsed = cardPrefsSchema.safeParse(raw);
  if (!parsed.success) return fail("Configuración de tarjeta inválida");
  return runAction(() => saveCardPrefs(user.id, parsed.data));
}
