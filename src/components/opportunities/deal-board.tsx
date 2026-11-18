"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { startTransition, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { changeStageAction } from "@/app/(app)/crm-actions";
import { announceAutomations } from "@/components/crm/use-action";
import { NativeSelect } from "@/components/ui/native-select";
import { statusAfterMove, type CardPrefs } from "@/lib/deals";
import { formatCOP } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DealCardBody } from "./deal-card";
import type { BoardDeal, PipelineOption } from "./types";

/** Kanban of one pipeline: drag & drop (mouse, touch, keyboard) plus a stage selector on phones. */
export function DealBoard({ pipeline, deals, prefs, onOpen }: { pipeline: PipelineOption; deals: BoardDeal[]; prefs: CardPrefs; onOpen: (deal: BoardDeal) => void }) {
  const [board, moveDeal] = useOptimistic(deals, (state, { id, stageId }: { id: string; stageId: string }) => {
    const target = pipeline.stages.find((s) => s.id === stageId);
    return state.map((d) => (d.id === id && target ? { ...d, stageId, status: statusAfterMove(d.status, target), stageChangedAt: new Date().toISOString() } : d));
  });
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  function move(id: string, stageId: string) {
    const deal = board.find((d) => d.id === id);
    const target = pipeline.stages.find((s) => s.id === stageId);
    if (!deal || !target || deal.stageId === stageId) return;
    startTransition(async () => {
      moveDeal({ id, stageId });
      const result = await changeStageAction(id, stageId);
      if (!result.ok) return void toast.error(result.error);
      toast.success(result.data.status === "WON" && deal.status !== "WON" ? `“${deal.title}” pasó a ${target.name} y quedó ganada` : `“${deal.title}” pasó a ${target.name}`);
      announceAutomations(result.automations);
    });
  }

  const active = activeId ? board.find((d) => d.id === activeId) : null;
  const columns = pipeline.stages.length;

  return (
    <DndContext
      id="pipeline-board" // stable id: avoids server/client mismatch in aria-describedby
      sensors={sensors}
      onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
      onDragEnd={(event: DragEndEvent) => {
        setActiveId(null);
        if (event.over) move(String(event.active.id), String(event.over.id));
      }}
      onDragCancel={() => setActiveId(null)}
      accessibility={{
        screenReaderInstructions: { draggable: "Presiona espacio para levantar la tarjeta, usa las flechas para moverla y espacio para soltarla." },
      }}
    >
      <div className="grid snap-x gap-3 overflow-x-auto pb-1.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(230px, 1fr))` }}>
        {pipeline.stages.map((s) => {
          const inStage = board.filter((d) => d.stageId === s.id);
          return (
            <Column key={s.id} id={s.id} label={s.name} probability={s.probability} count={inStage.length} total={inStage.reduce((a, d) => a + d.value, 0)}>
              {inStage.map((d) => (
                <DealCard key={d.id} deal={d} prefs={prefs} pipeline={pipeline} onMove={move} onOpen={() => onOpen(d)} hidden={d.id === activeId} />
              ))}
              {inStage.length === 0 ? <p className="px-1 py-6 text-center text-[12.5px] text-muted-foreground">Suelta aquí</p> : null}
            </Column>
          );
        })}
      </div>
      <DragOverlay>{active ? <DealCardBody deal={active} prefs={prefs} className="rotate-2 shadow-lg" /> : null}</DragOverlay>
    </DndContext>
  );
}

function Column({ id, label, probability, count, total, children }: { id: string; label: string; probability: number; count: number; total: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section ref={setNodeRef} aria-label={label} className={cn("min-h-[380px] snap-start rounded-[10px] bg-[#eaeef3] p-2.5 transition-colors", isOver && "bg-[#dbe7f7]")}>
      <div className="px-1 pt-0.5 pb-2.5">
        <div className="flex items-baseline justify-between gap-2 text-[13px] font-semibold">
          <span className="truncate">{label}</span>
          <span className="shrink-0 text-[11.5px] font-medium text-muted-foreground tabular-nums" title="Probabilidad de cierre">
            {probability} %
          </span>
        </div>
        <div className="text-xs text-muted-foreground tabular-nums">
          {count} {count === 1 ? "oportunidad" : "oportunidades"} · {formatCOP(total)}
        </div>
      </div>
      {children}
    </section>
  );
}

function DealCard({ deal, prefs, pipeline, onMove, onOpen, hidden }: { deal: BoardDeal; prefs: CardPrefs; pipeline: PipelineOption; onMove: (id: string, stageId: string) => void; onOpen: () => void; hidden: boolean }) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({ id: deal.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cn("mb-[9px] touch-manipulation", hidden && "opacity-40")}
      {...attributes}
      {...listeners}
      aria-roledescription="tarjeta arrastrable"
      aria-label={`${deal.title} · ${deal.contact.name} · ${formatCOP(deal.value)}`}
    >
      <DealCardBody deal={deal} prefs={prefs} onOpen={onOpen}>
        <NativeSelect
          aria-label={`Etapa de ${deal.title}`}
          value={deal.stageId}
          className="mt-1.5 h-7 bg-[#fafbfc] px-1 text-xs text-muted-foreground md:hidden"
          // Keep the select usable: don't start a drag from it.
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => onMove(deal.id, e.target.value)}
        >
          {pipeline.stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
      </DealCardBody>
    </div>
  );
}
