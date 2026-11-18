import { ApiError, apiRoute, ok, readJson, valid } from "@/lib/api/handler";
import { parseDealCreate, parseDealQuery } from "@/lib/api/schemas";
import { serializeDeal } from "@/lib/api/serialize";
import { createDeal, getDeal, listDeals } from "@/lib/services/deals";
import { defaultStageId, resolveStageRef } from "@/lib/services/pipelines";

/** GET /api/v1/deals?pipelineId=&stage=&status=&contactId= */
export const GET = apiRoute(async ({ url }) => {
  const query = valid(parseDealQuery(url.searchParams));
  let stageId: string | undefined;
  if (query.stage) {
    const stage = await resolveStageRef(query.stage, query.pipelineId ?? null);
    if (!stage) throw new ApiError(422, "stage no existe en el pipeline");
    stageId = stage.id;
  }
  const rows = await listDeals({ pipelineId: query.pipelineId, stageId, status: query.status, contactId: query.contactId });
  return ok(rows.map(serializeDeal), { total: rows.length });
});

/**
 * POST /api/v1/deals — `{ contactId, title, value?, pipelineId?, stage?, status?, … }`.
 * Without stage it lands in the first stage of the pipeline (default pipeline when pipelineId is missing).
 */
export const POST = apiRoute(async ({ request }) => {
  const input = valid(parseDealCreate(await readJson(request)));
  let stageId: string;
  if (input.stage) {
    const stage = await resolveStageRef(input.stage, input.pipelineId ?? null);
    if (!stage) throw new ApiError(422, "stage no existe en el pipeline");
    stageId = stage.id;
  } else {
    const first = await defaultStageId(input.pipelineId ?? null);
    if (!first) throw new ApiError(422, "pipelineId no existe");
    stageId = first;
  }
  const status = input.status ?? "OPEN";
  if ((status === "LOST" || status === "ABANDONED") && !input.lostReason) throw new ApiError(422, "lostReason es obligatorio para LOST o ABANDONED");
  const deal = await createDeal({
    contactId: input.contactId,
    title: input.title,
    value: input.value,
    stageId,
    status,
    lostReason: input.lostReason ?? null,
    ownerId: null,
    source: input.source ?? "api",
    expectedCloseAt: input.expectedCloseDate ?? null,
    tags: input.tags ?? [],
  });
  return ok(serializeDeal((await getDeal(deal.id))!), {}, 201);
});
