"use client";

import { ChevronDown, ChevronUp, Pencil, Star, Trash2 } from "lucide-react";
import { deletePipelineAction, movePipelineAction, setDefaultPipelineAction } from "@/app/(app)/oportunidades/actions";
import { ConfirmDialog } from "@/components/crm/confirm-dialog";
import { useAction } from "@/components/crm/use-action";
import { PipelineEditorDialog, type EditablePipeline } from "./pipeline-editor-dialog";

const btn = "grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30 [&_svg]:size-4";

/** Edit · make default · move up/down · delete, for one row of the Pipelines table. */
export function PipelineRowActions({ pipeline, first, last }: { pipeline: EditablePipeline & { isDefault: boolean; deals: number }; first: boolean; last: boolean }) {
  const { pending, run } = useAction();
  return (
    <div className="flex items-center justify-end gap-0.5">
      <PipelineEditorDialog
        pipeline={pipeline}
        trigger={
          <button type="button" className={btn} title="Editar" aria-label={`Editar ${pipeline.name}`}>
            <Pencil />
          </button>
        }
      />
      <button
        type="button"
        className={btn}
        disabled={pending || pipeline.isDefault}
        title={pipeline.isDefault ? "Es el pipeline principal" : "Hacer principal"}
        aria-label={`Hacer principal ${pipeline.name}`}
        onClick={() => run(() => setDefaultPipelineAction(pipeline.id), { success: `“${pipeline.name}” es ahora el principal` })}
      >
        <Star />
      </button>
      <button type="button" className={btn} disabled={pending || first} title="Subir" aria-label={`Subir ${pipeline.name}`} onClick={() => run(() => movePipelineAction(pipeline.id, -1))}>
        <ChevronUp />
      </button>
      <button type="button" className={btn} disabled={pending || last} title="Bajar" aria-label={`Bajar ${pipeline.name}`} onClick={() => run(() => movePipelineAction(pipeline.id, 1))}>
        <ChevronDown />
      </button>
      <ConfirmDialog
        trigger={
          <button type="button" className={btn} title="Eliminar" aria-label={`Eliminar ${pipeline.name}`}>
            <Trash2 />
          </button>
        }
        title={`¿Eliminar “${pipeline.name}”?`}
        description={
          pipeline.deals
            ? `Tiene ${pipeline.deals} oportunidad(es): muévelas a otro pipeline o elimínalas antes.`
            : "Se eliminan el pipeline, sus etapas y sus listas guardadas. No se puede deshacer."
        }
        confirmLabel="Eliminar"
        action={() => deletePipelineAction(pipeline.id)}
        success="Pipeline eliminado"
      />
    </div>
  );
}
