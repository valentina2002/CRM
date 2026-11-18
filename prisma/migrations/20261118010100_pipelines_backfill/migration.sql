-- Oportunidades A (2/2): moves deals and automations off the fixed Stage enum.
-- The five fixed stages become the default pipeline "Ventas" with four stages (fixed ids so seed and templates can
-- refer to them); "Perdido" stops being a stage and becomes the status LOST; "Cliente activo" marks deals as won.

INSERT INTO "Pipeline" ("id", "name", "position", "isDefault", "updatedAt")
VALUES ('pl_ventas', 'Ventas', 0, true, CURRENT_TIMESTAMP);

INSERT INTO "PipelineStage" ("id", "pipelineId", "name", "position", "probability", "marksWon") VALUES
  ('st_prospect',    'pl_ventas', 'Prospecto',         0,  10, false),
  ('st_proposal',    'pl_ventas', 'Propuesta enviada', 1,  40, false),
  ('st_negotiation', 'pl_ventas', 'Negociación',       2,  70, false),
  ('st_active',      'pl_ventas', 'Cliente activo',    3, 100, true);

-- Deals: stage -> stageId + status. Lost deals keep their history but sit in the first stage.
UPDATE "Deal" SET
  "stageId" = CASE "stage"::TEXT
    WHEN 'PROSPECT' THEN 'st_prospect'
    WHEN 'PROPOSAL_SENT' THEN 'st_proposal'
    WHEN 'NEGOTIATION' THEN 'st_negotiation'
    WHEN 'ACTIVE_CLIENT' THEN 'st_active'
    ELSE 'st_prospect' END,
  "status" = CASE "stage"::TEXT
    WHEN 'ACTIVE_CLIENT' THEN 'WON'::"DealStatus"
    WHEN 'LOST' THEN 'LOST'::"DealStatus"
    ELSE 'OPEN'::"DealStatus" END,
  "closedAt" = CASE WHEN "stage"::TEXT IN ('ACTIVE_CLIENT', 'LOST') THEN "updatedAt" ELSE NULL END,
  "stageChangedAt" = "updatedAt",
  "statusChangedAt" = "updatedAt",
  "tags" = COALESCE("tags", ARRAY[]::TEXT[]);

-- Deals inherit the contact origin as their source.
UPDATE "Deal" d SET "source" = c."source" FROM "Contact" c WHERE c."id" = d."contactId" AND d."source" IS NULL;

ALTER TABLE "Deal" ALTER COLUMN "stageId" SET NOT NULL;
ALTER TABLE "Deal" DROP COLUMN "stage";
DROP TYPE "Stage";

CREATE INDEX "Deal_stageId_status_idx" ON "Deal"("stageId", "status");
CREATE INDEX "Deal_contactId_idx" ON "Deal"("contactId");
CREATE INDEX "Deal_status_closedAt_idx" ON "Deal"("status", "closedAt");
ALTER TABLE "Deal" ADD CONSTRAINT "Deal_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "PipelineStage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Automation triggers: "Perdido" / "Cliente activo" become status triggers; other stage conditions hold the stage id.
UPDATE "Automation" SET "trigger" = 'DEAL_STATUS_CHANGED', "condition" = 'LOST'
WHERE "trigger" = 'DEAL_STAGE_CHANGED' AND "condition" = 'LOST';

UPDATE "Automation" SET "trigger" = 'DEAL_STATUS_CHANGED', "condition" = 'WON'
WHERE "trigger" = 'DEAL_STAGE_CHANGED' AND "condition" = 'ACTIVE_CLIENT';

UPDATE "Automation" SET "condition" = CASE "condition"
    WHEN 'PROSPECT' THEN 'st_prospect'
    WHEN 'PROPOSAL_SENT' THEN 'st_proposal'
    WHEN 'NEGOTIATION' THEN 'st_negotiation'
    ELSE "condition" END
WHERE "trigger" = 'DEAL_STAGE_CHANGED';

-- Automation actions: move_stage -> stage id (move to "Perdido" -> set_status LOST);
-- stop_if "stage:LOST" -> "status:LOST", other "stage:X" -> "stage:<id>".
UPDATE "Automation" a SET "actions" = (
  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN e->>'type' = 'move_stage' AND e->>'value' = 'LOST'
        THEN jsonb_build_object('type', 'set_status', 'value', 'LOST')
      WHEN e->>'type' = 'move_stage'
        THEN jsonb_set(e, '{value}', to_jsonb(CASE e->>'value'
          WHEN 'PROSPECT' THEN 'st_prospect' WHEN 'PROPOSAL_SENT' THEN 'st_proposal'
          WHEN 'NEGOTIATION' THEN 'st_negotiation' WHEN 'ACTIVE_CLIENT' THEN 'st_active'
          ELSE e->>'value' END))
      WHEN e->>'type' = 'stop_if' AND e->>'value' = 'stage:LOST'
        THEN jsonb_set(e, '{value}', to_jsonb('status:LOST'::TEXT))
      WHEN e->>'type' = 'stop_if' AND e->>'value' LIKE 'stage:%'
        THEN jsonb_set(e, '{value}', to_jsonb('stage:' || CASE substring(e->>'value' FROM 7)
          WHEN 'PROSPECT' THEN 'st_prospect' WHEN 'PROPOSAL_SENT' THEN 'st_proposal'
          WHEN 'NEGOTIATION' THEN 'st_negotiation' WHEN 'ACTIVE_CLIENT' THEN 'st_active'
          ELSE substring(e->>'value' FROM 7) END))
      ELSE e
    END ORDER BY t.ord), '[]'::jsonb)
  FROM jsonb_array_elements(a."actions"::jsonb) WITH ORDINALITY AS t(e, ord)
)
WHERE jsonb_typeof(a."actions"::jsonb) = 'array';
