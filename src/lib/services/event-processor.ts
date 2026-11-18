import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { resumeAutomation, runAutomationsForEvent, type EngineEvent, type EnginePorts, type StageNames } from "@/lib/automation-engine";
import { DEAL_STATUS_LABEL, statusAfterMove } from "@/lib/deals";
import { db } from "@/lib/db";
import { logActivity, type Tx } from "./core";
import { replyChannel } from "./reply-channel";
import { queueWebhookDeliveries } from "./webhooks-out";

/** DB implementation of the engine ports. No emit() here: automation actions never create events. */
function dbPorts(tx: Tx, stageNames: StageNames): EnginePorts {
  return {
    stageNames,

    async loadContact(id) {
      const c = await tx.contact.findUnique({ where: { id }, select: { id: true, name: true, company: true, phone: true, channels: { select: { channel: true } } } });
      if (!c) return null;
      return { id: c.id, name: c.name, company: c.company, phone: c.phone, reachable: c.channels.some((ch) => ch.channel === "FACEBOOK" || ch.channel === "INSTAGRAM") };
    },

    async sendWhatsApp(contact, text) {
      // Saved as QUEUED in the unified thread; the outbox of that channel delivers it. It goes out on the channel
      // the customer last wrote on (Facebook / Instagram) when they have an identity there, otherwise on WhatsApp.
      const now = new Date();
      const conversation = await tx.conversation.upsert({
        where: { contactId: contact.id },
        update: { lastMessageAt: now },
        create: { contactId: contact.id, lastMessageAt: now, lastChannel: "WHATSAPP" },
      });
      const channel = await replyChannel(tx, contact.id, conversation.lastChannel, Boolean(contact.phone));
      await tx.message.create({
        data: { conversationId: conversation.id, channel, direction: "OUT", via: "AUTOMATION", body: text, status: "QUEUED", sentAt: now },
      });
    },

    async addTag(contact, tag) {
      const current = await tx.contact.findUnique({ where: { id: contact.id }, select: { tags: true } });
      if (!current || current.tags.some((t) => t.toLocaleLowerCase("es-CO") === tag.toLocaleLowerCase("es-CO"))) return false;
      await tx.contact.update({ where: { id: contact.id }, data: { tags: { push: tag } } });
      await logActivity(tx, { type: "tag.added", text: `Etiqueta agregada: ${tag} (automatización)`, contactId: contact.id, data: { tag } });
      return true;
    },

    // Only deals of the target stage's pipeline move; lost / abandoned ones stay where they are.
    async moveStage(contact, stageId) {
      const target = await tx.pipelineStage.findUnique({ where: { id: stageId } });
      if (!target) throw new Error("La etapa ya no existe");
      const deals = await tx.deal.findMany({
        where: { contactId: contact.id, status: { in: ["OPEN", "WON"] }, stageId: { not: stageId }, stage: { pipelineId: target.pipelineId } },
        include: { stage: { select: { name: true } } },
      });
      const now = new Date();
      for (const deal of deals) {
        const status = statusAfterMove(deal.status, target);
        await tx.deal.update({
          where: { id: deal.id },
          data: { stageId, stageChangedAt: now, ...(status !== deal.status ? { status, statusChangedAt: now, closedAt: status === "OPEN" ? null : now } : {}) },
        });
        await logActivity(tx, {
          type: "deal.stage_changed",
          text: `“${deal.title}” pasó de ${deal.stage.name} a ${target.name} (automatización)`,
          contactId: contact.id,
          data: { dealId: deal.id, from: deal.stageId, to: stageId, automated: true },
        });
      }
      return deals.length;
    },

    async setStatus(contact, status) {
      const deals = await tx.deal.findMany({ where: { contactId: contact.id, status: "OPEN" } });
      const now = new Date();
      for (const deal of deals) {
        await tx.deal.update({
          where: { id: deal.id },
          data: { status, statusChangedAt: now, closedAt: now, lostReason: status === "WON" ? null : "Automatización" },
        });
        await logActivity(tx, {
          type: "deal.status_changed",
          text: `“${deal.title}” se marcó como ${DEAL_STATUS_LABEL[status]} (automatización)`,
          contactId: contact.id,
          data: { dealId: deal.id, from: deal.status, to: status, automated: true },
        });
      }
      return deals.length;
    },

    async createTask(contact, text) {
      const task = await tx.task.create({ data: { text, contactId: contact.id } });
      await logActivity(tx, { type: "task.created", text: `Tarea creada: ${text} (automatización)`, contactId: contact.id, data: { taskId: task.id } });
    },

    async recordRun(run) {
      await tx.automationRun.create({ data: { automationId: run.automationId, eventId: run.eventId, ok: run.ok, detail: run.detail } });
    },

    now: () => new Date(),

    async schedule(run) {
      await tx.automationJob.create({
        data: {
          automationId: run.automationId,
          contactId: run.contactId,
          eventId: run.eventId,
          event: run.event as unknown as Prisma.InputJsonObject,
          nextIndex: run.nextIndex,
          startedAt: run.startedAt,
          resumeAt: run.resumeAt,
        },
      });
    },

    async shouldStop(condition, { contactId, event, startedAt }) {
      if (condition === "replied") {
        // Any live message from the customer (any channel) after the automation started.
        const reply = await tx.message.findFirst({
          where: { conversation: { contactId }, direction: "IN", sentAt: { gt: startedAt }, OR: [{ via: null }, { via: { not: "HISTORY" } }] },
          select: { id: true },
        });
        return Boolean(reply);
      }
      if (condition === "invoice_paid") {
        const invoiceId = (event.payload as { invoiceId?: string }).invoiceId;
        if (!invoiceId) return false;
        const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { status: true } });
        return !invoice || invoice.status === "PAID"; // a deleted draft also ends the reminders
      }
      if (condition.startsWith("stage:")) {
        const deal = await tx.deal.findFirst({ where: { contactId, stageId: condition.slice(6), status: { in: ["OPEN", "WON"] } }, select: { id: true } });
        return Boolean(deal);
      }
      if (condition.startsWith("status:")) {
        const status = condition.slice(7) as "OPEN" | "WON" | "LOST" | "ABANDONED";
        const deal = await tx.deal.findFirst({ where: { contactId, status }, select: { id: true } });
        return Boolean(deal);
      }
      return false;
    },
  };
}

/** Stage names for automation run messages ("movida a Negociación"). */
async function loadStageNames(client: Tx | typeof db): Promise<StageNames> {
  const stages = await client.pipelineStage.findMany({ select: { id: true, name: true } });
  return Object.fromEntries(stages.map((s) => [s.id, s.name]));
}

function toEngineEvent(e: { id: string; type: string; payload: unknown }): EngineEvent | null {
  const p = e.payload as Record<string, unknown> | null;
  if (!p || typeof p.contactId !== "string") return null;
  return { id: e.id, type: e.type, payload: p } as EngineEvent;
}

/**
 * Processes pending domain events: runs matching automations (in one transaction per event), counts
 * runs, logs them, queues the outgoing webhooks and marks the event processed. Safe to call concurrently (events are claimed first).
 * Called right after each mutation (server actions) and by the backup cron route.
 */
export async function processPendingEvents(limit = 50) {
  const events = await db.event.findMany({ where: { status: "pending" }, orderBy: { createdAt: "asc" }, take: limit });
  if (events.length === 0) return { processed: 0, runs: [] as { name: string; ok: boolean }[] };
  const automations = await db.automation.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } });
  const stageNames = await loadStageNames(db);

  const runs: { name: string; ok: boolean }[] = [];
  let processed = 0;
  for (const event of events) {
    const claimed = await db.event.updateMany({ where: { id: event.id, status: "pending" }, data: { status: "processing" } });
    if (!claimed.count) continue;
    try {
      await db.$transaction(
        async (tx) => {
          const engineEvent = toEngineEvent(event);
          if (engineEvent) {
            const outcome = await runAutomationsForEvent(engineEvent, automations, dbPorts(tx, stageNames));
            for (const r of outcome.ran) {
              await tx.automation.update({ where: { id: r.automationId }, data: { runCount: { increment: 1 } } });
              await logActivity(tx, {
                type: "automation.run",
                text: `Automatización “${r.name}” ${r.ok ? "ejecutada" : "ejecutada con errores"}`,
                contactId: engineEvent.payload.contactId,
                data: { automationId: r.automationId, eventId: event.id, ok: r.ok },
              });
              runs.push({ name: r.name, ok: r.ok });
            }
          }
          // Outgoing webhooks: one pending delivery per subscribed endpoint (sent by processWebhookDeliveries).
          await queueWebhookDeliveries(tx, event);
          await tx.event.update({ where: { id: event.id }, data: { status: "processed", processedAt: new Date() } });
        },
        { timeout: 15_000 },
      );
      processed++;
    } catch (error) {
      console.error(`Error procesando el evento ${event.id} (${event.type})`, error);
      await db.event.update({ where: { id: event.id }, data: { status: "failed", processedAt: new Date() } }).catch(() => {});
    }
  }
  return { processed, runs };
}

/**
 * Resumes automations whose wait is over (AutomationJob with resumeAt <= now). Each job is claimed first,
 * so concurrent runs never resume it twice. Runs after UI actions, API calls, webhooks and the cron route;
 * how late a wait can fire depends on how often that happens (see docs/05, Fase 7).
 */
export async function processDueAutomationJobs(limit = 50, now: Date = new Date()) {
  const due = await db.automationJob.findMany({ where: { status: "pending", resumeAt: { lte: now } }, orderBy: { resumeAt: "asc" }, take: limit });
  let resumed = 0;
  for (const job of due) {
    const claimed = await db.automationJob.updateMany({ where: { id: job.id, status: "pending" }, data: { status: "processing" } });
    if (!claimed.count) continue;
    try {
      const status = await db.$transaction(
        async (tx) => {
          const automation = await tx.automation.findUnique({ where: { id: job.automationId } });
          const outcome = await resumeAutomation(
            { eventId: job.eventId, contactId: job.contactId, event: job.event as unknown as Pick<EngineEvent, "type" | "payload">, nextIndex: job.nextIndex, startedAt: job.startedAt },
            automation,
            dbPorts(tx, await loadStageNames(tx)),
          );
          if (!outcome) return "cancelled";
          await logActivity(tx, {
            type: "automation.run",
            text: `Automatización “${automation!.name}” continuó después de la espera${outcome.ok ? "" : " (con errores)"}`,
            contactId: job.contactId,
            data: { automationId: job.automationId, jobId: job.id, ok: outcome.ok },
          });
          return "done";
        },
        { timeout: 15_000 },
      );
      await db.automationJob.update({ where: { id: job.id }, data: { status } });
      if (status === "done") resumed++;
    } catch (error) {
      console.error(`Error retomando la automatización (job ${job.id})`, error);
      await db.automationJob.update({ where: { id: job.id }, data: { status: "failed" } }).catch(() => {});
    }
  }
  return { resumed };
}
