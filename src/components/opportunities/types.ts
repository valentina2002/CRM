import type { DealStatus } from "@/generated/prisma/enums";

// Plain (serializable) shapes passed from the server pages to the Oportunidades client components.

export type StageOption = { id: string; name: string; probability: number; marksWon: boolean };
export type PipelineOption = { id: string; name: string; isDefault: boolean; stages: StageOption[] };
export type OwnerOption = { id: string; name: string | null; email: string };
export type ContactOption = { id: string; name: string; company: string | null };

export type BoardDeal = {
  id: string;
  title: string;
  value: number;
  status: DealStatus;
  stageId: string;
  ownerId: string | null;
  ownerName: string | null;
  source: string | null;
  tags: string[];
  /** YYYY-MM-DD */
  expectedCloseAt: string | null;
  lostReason: string | null;
  /** ISO moments */
  stageChangedAt: string;
  createdAt: string;
  contact: { id: string; name: string; company: string | null; phone: string | null; tags: string[]; notes: number; openTasks: number };
};

export const ownerLabel = (o: Pick<OwnerOption, "name" | "email">) => o.name || o.email;
