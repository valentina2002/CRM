import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { parseCardPrefs, type CardPrefs } from "@/lib/deals";
import { db } from "@/lib/db";
import { DomainError } from "./core";

// Per-user preferences of the Oportunidades screen: saved lists (tabs of filters) and the card layout.

export async function listSavedViews(userId: string, pipelineId: string) {
  return db.savedDealView.findMany({ where: { userId, pipelineId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
}

export async function createSavedView(userId: string, pipelineId: string, name: string, filters: Record<string, string>) {
  const pipeline = await db.pipeline.findUnique({ where: { id: pipelineId }, select: { id: true } });
  if (!pipeline) throw new DomainError("Pipeline no encontrado", "not_found");
  const count = await db.savedDealView.count({ where: { userId, pipelineId } });
  if (count >= 12) throw new DomainError("Máximo 12 listas por pipeline", "conflict");
  return db.savedDealView.create({ data: { userId, pipelineId, name, filters, position: count } });
}

async function ownView(userId: string, viewId: string) {
  const view = await db.savedDealView.findUnique({ where: { id: viewId } });
  if (!view || view.userId !== userId) throw new DomainError("Lista no encontrada", "not_found");
  return view;
}

export async function updateSavedView(userId: string, viewId: string, filters: Record<string, string>) {
  await ownView(userId, viewId);
  await db.savedDealView.update({ where: { id: viewId }, data: { filters } });
}

export async function deleteSavedView(userId: string, viewId: string) {
  await ownView(userId, viewId);
  await db.savedDealView.delete({ where: { id: viewId } });
}

export async function getCardPrefs(userId: string): Promise<CardPrefs> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  return parseCardPrefs(user?.preferences);
}

export async function saveCardPrefs(userId: string, prefs: CardPrefs) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  if (!user) throw new DomainError("Usuario no encontrado", "not_found");
  const current = (user.preferences && typeof user.preferences === "object" && !Array.isArray(user.preferences) ? user.preferences : {}) as Prisma.JsonObject;
  await db.user.update({ where: { id: userId }, data: { preferences: { ...current, dealCard: prefs } } });
}
