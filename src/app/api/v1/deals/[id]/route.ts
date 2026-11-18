import { ApiError, apiRoute, ok, readJson, valid } from "@/lib/api/handler";
import { parseDealPatch } from "@/lib/api/schemas";
import { serializeDeal } from "@/lib/api/serialize";
import { normalizeTags } from "@/lib/validation";
import { getDeal, patchDeal } from "@/lib/services/deals";
import { resolveStageRef } from "@/lib/services/pipelines";

/**
 * PATCH /api/v1/deals/{id} — any of `{ pipelineId, stage, status, lostReason, value, title, source, expectedCloseDate, tags }`.
 * A stage change emits `deal.stage_changed`; a status change emits `deal.status_changed`.
 */
export const PATCH = apiRoute<{ id: string }>(async ({ request, params }) => {
  const input = valid(parseDealPatch(await readJson(request)));
  const current = await getDeal(params.id);
  if (!current) throw new ApiError(404, "Oportunidad no encontrada");
  let stageId: string | undefined;
  if (input.stage) {
    const stage = await resolveStageRef(input.stage, input.pipelineId ?? current.stage.pipelineId);
    if (!stage) throw new ApiError(422, "stage no existe en el pipeline");
    stageId = stage.id;
  }
  await patchDeal(params.id, {
    stageId,
    status: input.status,
    lostReason: input.lostReason,
    value: input.value,
    title: input.title,
    source: input.source,
    expectedCloseAt: input.expectedCloseDate,
    tags: input.tags ? normalizeTags(input.tags) : undefined,
  });
  return ok(serializeDeal((await getDeal(params.id)) ?? current));
});
