import type { ReactNode } from "react";
import type { DealStatus } from "@/generated/prisma/enums";
import { DEAL_STATUS_LABEL } from "@/lib/deals";
import { cn } from "@/lib/utils";

/** Small gray pill, like `.chip` in the prototype. */
export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("my-px mr-[3px] inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11.5px] font-medium text-[#3d4a5e]", className)}>
      {children}
    </span>
  );
}

const STATUS_TONE: Record<DealStatus, string> = {
  OPEN: "bg-info-soft text-info",
  WON: "bg-success-soft text-primary",
  LOST: "bg-danger-soft text-destructive",
  ABANDONED: "bg-secondary text-muted-foreground",
};

/** Status pill: Abierta · Ganada · Perdida · Abandonada. */
export function StatusChip({ status, className }: { status: DealStatus; className?: string }) {
  return <Chip className={cn(STATUS_TONE[status], className)}>{DEAL_STATUS_LABEL[status]}</Chip>;
}

/** Stage name colored by the deal status (open deals show the stage; closed ones say so). */
export function DealChip({ stage, status }: { stage: string; status: DealStatus }) {
  return <Chip className={STATUS_TONE[status]}>{status === "OPEN" ? stage : `${stage} · ${DEAL_STATUS_LABEL[status]}`}</Chip>;
}

export function Avatar({ initials, className }: { initials: string; className?: string }) {
  return (
    <div className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-[#d7e0ec] text-[13px] font-bold text-[#33435c]", className)} aria-hidden>
      {initials}
    </div>
  );
}

export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={cn("rounded-[10px] border bg-card p-[18px]", className)}>
      {title || actions ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title ? <h3 className="text-[14.5px] font-semibold">{title}</h3> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}
