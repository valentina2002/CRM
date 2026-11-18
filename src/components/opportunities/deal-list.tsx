"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { StatusChip } from "@/components/crm/chip";
import { daysSince, sourceLabel, type DealSort } from "@/lib/deals";
import { formatCOP, formatDate, formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BoardDeal, PipelineOption } from "./types";

type SortableColumn = { label: string; asc?: DealSort; desc?: DealSort };

const COLUMNS: SortableColumn[] = [
  { label: "Oportunidad", asc: "title" },
  { label: "Contacto" },
  { label: "Etapa" },
  { label: "Estado" },
  { label: "Valor", asc: "value_asc", desc: "value_desc" },
  { label: "Responsable" },
  { label: "Fuente" },
  { label: "Cierre previsto", asc: "close_asc" },
  { label: "Días en etapa", desc: "stage_age" },
  { label: "Creada", asc: "oldest", desc: "recent" },
];

/** Table view of the filtered opportunities; headers change the sort, rows open the editor. */
export function DealList({ pipeline, deals, sort, onSort, onOpen }: { pipeline: PipelineOption; deals: BoardDeal[]; sort: DealSort; onSort: (s: DealSort) => void; onOpen: (deal: BoardDeal) => void }) {
  const stageName = new Map(pipeline.stages.map((s) => [s.id, s.name]));
  const now = new Date();

  if (deals.length === 0) return <EmptyState />;

  return (
    <div className="overflow-x-auto rounded-[10px] border bg-card">
      <table className="w-full min-w-[980px] border-collapse text-[13px]">
        <thead>
          <tr className="border-b bg-[#f7f9fb] text-left text-[12px] font-semibold text-muted-foreground">
            {COLUMNS.map((c) => {
              const active = sort === c.asc || sort === c.desc;
              const next = c.desc && sort !== c.desc ? c.desc : c.asc && sort !== c.asc ? c.asc : (c.desc ?? c.asc);
              return (
                <th key={c.label} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                  {next ? (
                    <button type="button" onClick={() => onSort(next)} className={cn("inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground")}>
                      {c.label}
                      {active ? sort === c.asc ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {deals.map((d) => (
            <tr key={d.id} className="cursor-pointer border-b last:border-0 hover:bg-[#f7f9fb]" onClick={() => onOpen(d)}>
              <td className="px-3 py-2.5 font-semibold">
                <button type="button" className="text-left hover:text-primary hover:underline" onClick={(e) => (e.stopPropagation(), onOpen(d))}>
                  {d.title}
                </button>
              </td>
              <td className="px-3 py-2.5">
                <Link href={`/contactos/${d.contact.id}`} className="hover:text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                  {d.contact.name}
                </Link>
                {d.contact.company ? <div className="text-[12px] text-muted-foreground">{d.contact.company}</div> : null}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">{stageName.get(d.stageId) ?? "—"}</td>
              <td className="px-3 py-2.5">
                <StatusChip status={d.status} />
              </td>
              <td className="px-3 py-2.5 font-semibold whitespace-nowrap tabular-nums">{formatCOP(d.value)}</td>
              <td className="px-3 py-2.5">{d.ownerName ?? <span className="text-muted-foreground">Sin asignar</span>}</td>
              <td className="px-3 py-2.5">{sourceLabel(d.source)}</td>
              <td className="px-3 py-2.5 whitespace-nowrap">{d.expectedCloseAt ? formatDay(d.expectedCloseAt) : <span className="text-muted-foreground">—</span>}</td>
              <td className="px-3 py-2.5 tabular-nums">{daysSince(new Date(d.stageChangedAt), now)}</td>
              <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{formatDate(d.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyState({ onClear }: { onClear?: () => void }) {
  return (
    <div className="grid place-items-center rounded-[10px] border border-dashed bg-card px-6 py-14 text-center">
      <p className="font-semibold">Ninguna oportunidad coincide con los filtros actuales</p>
      <p className="mt-1 text-muted-foreground">Prueba a cambiar o borrar los filtros.</p>
      {onClear ? (
        <button type="button" onClick={onClear} className="mt-3 text-[13px] font-semibold text-primary hover:underline">
          Borrar filtros
        </button>
      ) : null}
    </div>
  );
}
