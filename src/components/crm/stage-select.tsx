"use client";

import { changeStageAction } from "@/app/(app)/crm-actions";
import type { StageOption } from "@/components/opportunities/types";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { useAction } from "./use-action";

/** Stage picker for one deal (stages of its pipeline); changing it moves the deal and emits deal.stage_changed. */
export function StageSelect({ dealId, stageId, stages, className }: { dealId: string; stageId: string; stages: StageOption[]; className?: string }) {
  const { pending, run } = useAction();
  return (
    <NativeSelect
      aria-label="Etapa"
      value={stageId}
      disabled={pending}
      className={cn("h-8 text-xs text-muted-foreground", className)}
      onChange={(e) => {
        const next = stages.find((s) => s.id === e.target.value);
        if (!next) return;
        run(() => changeStageAction(dealId, next.id), { success: next.marksWon ? `Movida a ${next.name} y marcada como ganada` : `Movida a ${next.name}` });
      }}
    >
      {stages.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </NativeSelect>
  );
}
