"use client";

import { CheckSquare, MessageCircle, Phone, StickyNote, Tag } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { StatusChip } from "@/components/crm/chip";
import { CARD_FIELDS, daysSince, sourceLabel, type CardField, type CardPrefs } from "@/lib/deals";
import { formatCOP, formatDate, formatDay, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BoardDeal } from "./types";

const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation() };

/** Value shown for one card field (null = nothing to show). */
function fieldValue(field: CardField, deal: BoardDeal, now: Date): ReactNode {
  switch (field) {
    case "contact":
      return (
        <Link href={`/contactos/${deal.contact.id}`} className="hover:text-primary hover:underline" {...stop}>
          {deal.contact.name}
        </Link>
      );
    case "company":
      return deal.contact.company;
    case "value":
      return <strong className="text-foreground tabular-nums">{formatCOP(deal.value)}</strong>;
    case "owner":
      return deal.ownerName;
    case "source":
      return deal.source ? sourceLabel(deal.source) : null;
    case "closeDate":
      return deal.expectedCloseAt ? formatDay(deal.expectedCloseAt) : null;
    case "status":
      return <StatusChip status={deal.status} className="my-0" />;
    case "tags":
      return deal.tags.length ? deal.tags.join(", ") : null;
    case "daysInStage": {
      const d = daysSince(new Date(deal.stageChangedAt), now);
      return d === 0 ? "Hoy" : `${d} ${d === 1 ? "día" : "días"}`;
    }
    case "createdAt":
      return formatDate(deal.createdAt);
    case "lostReason":
      return deal.lostReason;
  }
}

function QuickAction({ href, label, icon, count }: { href?: string; label: string; icon: ReactNode; count?: number }) {
  const body = (
    <>
      {icon}
      {count ? <span className="absolute -top-1.5 -right-1.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-[3px] text-[9.5px] leading-none font-bold text-white">{count}</span> : null}
    </>
  );
  const cls = "relative grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground [&_svg]:size-[14px]";
  return href ? (
    <Link href={href} title={label} aria-label={count ? `${label}: ${count}` : label} className={cls} {...stop}>
      {body}
    </Link>
  ) : (
    <span title={label} aria-label={label} className={cn(cls, "opacity-40")}>
      {body}
    </span>
  );
}

/** One opportunity card, drawn according to the user's card settings (layout, fields, quick actions). */
export function DealCardBody({ deal, prefs, onOpen, className, children, now = new Date() }: { deal: BoardDeal; prefs: CardPrefs; onOpen?: () => void; className?: string; children?: ReactNode; now?: Date }) {
  const compact = prefs.layout === "compact";
  const rows = prefs.fields.map((f) => ({ field: f, value: fieldValue(f, deal, now) })).filter((r) => r.value !== null && r.value !== "" && r.value !== undefined);
  const sheet = `/contactos/${deal.contact.id}`;

  return (
    <div className={cn("cursor-grab rounded-[9px] border bg-white shadow-[0_1px_2px_rgba(15,26,44,.04)] active:cursor-grabbing", compact ? "p-2" : "p-[11px]", className)}>
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={onOpen} {...stop} className={cn("text-left font-semibold hover:text-primary hover:underline", compact ? "text-[13px]" : "text-[13.5px]")}>
          {deal.title}
        </button>
        {deal.ownerName ? (
          <span title={deal.ownerName} className="grid size-6 shrink-0 place-items-center rounded-full bg-[#d7e0ec] text-[10px] font-bold text-[#33435c]">
            {initials(deal.ownerName)}
          </span>
        ) : null}
      </div>

      {rows.length ? (
        compact ? (
          <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
            {rows.map((r, i) => (
              <span key={r.field}>
                {i ? " · " : ""}
                {r.value}
              </span>
            ))}
          </p>
        ) : (
          <dl className={cn("mt-1.5 grid gap-y-0.5 text-[12.5px]", prefs.layout === "default" && "grid-cols-[auto_1fr] gap-x-2")}>
            {rows.map((r) =>
              prefs.layout === "default" ? (
                <div key={r.field} className="contents">
                  <dt className="max-w-[96px] truncate text-muted-foreground" title={CARD_FIELDS[r.field]}>{CARD_FIELDS[r.field]}:</dt>
                  <dd className="min-w-0 truncate text-[#3d4a5e]">{r.value}</dd>
                </div>
              ) : (
                <dd key={r.field} className="min-w-0 truncate text-[#3d4a5e]">
                  {r.value}
                </dd>
              ),
            )}
          </dl>
        )
      ) : null}

      {prefs.quickActions.length ? (
        <div className={cn("flex items-center gap-1.5", compact ? "mt-1" : "mt-2")}>
          {prefs.quickActions.map((a) => {
            switch (a) {
              case "call":
                return <QuickAction key={a} label="Llamar" icon={<Phone />} href={deal.contact.phone ? `tel:${deal.contact.phone}` : undefined} />;
              case "chat":
                return <QuickAction key={a} label="Abrir conversación" icon={<MessageCircle />} href={`/conversaciones?c=${deal.contact.id}`} />;
              case "tasks":
                return <QuickAction key={a} label="Tareas pendientes" icon={<CheckSquare />} href={sheet} count={deal.contact.openTasks} />;
              case "notes":
                return <QuickAction key={a} label="Notas" icon={<StickyNote />} href={sheet} count={deal.contact.notes} />;
              case "tags":
                return <QuickAction key={a} label="Etiquetas del contacto" icon={<Tag />} href={sheet} count={deal.contact.tags.length} />;
            }
          })}
        </div>
      ) : null}
      {children}
    </div>
  );
}
