"use client";

import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { savePipelineAction } from "@/app/(app)/oportunidades/actions";
import { Field } from "@/components/crm/contact-form-dialog";
import { useAction } from "@/components/crm/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type EditablePipeline = { id: string; name: string; stages: { id: string; name: string; probability: number; marksWon: boolean; deals: number }[] };

type StageRow = { key: string; id?: string; name: string; probability: string; marksWon: boolean; deals: number };

let counter = 0;
const newKey = () => `new-${++counter}`;

const TEMPLATE: StageRow[] = [
  { key: "t1", name: "Nuevo", probability: "10", marksWon: false, deals: 0 },
  { key: "t2", name: "Contactado", probability: "30", marksWon: false, deals: 0 },
  { key: "t3", name: "Propuesta", probability: "60", marksWon: false, deals: 0 },
  { key: "t4", name: "Ganado", probability: "100", marksWon: true, deals: 0 },
];

/** Create or edit a pipeline: its name and its stages (name, probability, "marks won"), in order. */
export function PipelineEditorDialog({ pipeline, trigger }: { pipeline?: EditablePipeline; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>{pipeline ? `Editar “${pipeline.name}”` : "Crear pipeline"}</DialogTitle>
          <DialogDescription>
            Ponle las etapas de tu proceso de venta. La probabilidad sirve para el pronóstico (valor × probabilidad) y una etapa “ganada” marca
            la oportunidad como ganada al llegar a ella.
          </DialogDescription>
        </DialogHeader>
        {open ? <PipelineForm pipeline={pipeline} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PipelineForm({ pipeline, onDone }: { pipeline?: EditablePipeline; onDone: () => void }) {
  const [name, setName] = useState(pipeline?.name ?? "");
  const [stages, setStages] = useState<StageRow[]>(
    pipeline ? pipeline.stages.map((s) => ({ key: s.id, id: s.id, name: s.name, probability: String(s.probability), marksWon: s.marksWon, deals: s.deals })) : TEMPLATE,
  );
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useAction();

  const update = (key: string, patch: Partial<StageRow>) => setStages((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const move = (i: number, dir: -1 | 1) =>
    setStages((list) => {
      const next = [...list];
      const j = i + dir;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const raw = {
      name,
      stages: stages.map((s) => ({ id: s.id, name: s.name, probability: s.probability === "" ? 0 : Number(s.probability), marksWon: s.marksWon })),
    };
    run(() => savePipelineAction(pipeline?.id ?? null, raw), { success: pipeline ? "Pipeline guardado" : "Pipeline creado", onError: setError, onSuccess: onDone });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <Field label="Nombre del pipeline" htmlFor="pe_n">
        <Input id="pe_n" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Ventas, Renovaciones, Reactivación" maxLength={80} autoFocus={!pipeline} />
      </Field>

      <div>
        <div className="mb-1.5 grid grid-cols-[1fr_88px_74px_84px] gap-2 px-1 text-[12px] font-semibold text-muted-foreground">
          <span>Etapa</span>
          <span>Probabilidad</span>
          <span className="text-center">Ganada</span>
          <span />
        </div>
        <ol className="grid gap-1.5">
          {stages.map((s, i) => (
            <li key={s.key} className="grid grid-cols-[1fr_88px_74px_84px] items-center gap-2 rounded-md border bg-[#fafbfc] p-1.5">
              <div className="min-w-0">
                <Input aria-label={`Nombre de la etapa ${i + 1}`} value={s.name} maxLength={60} onChange={(e) => update(s.key, { name: e.target.value })} className="h-8 bg-white" />
                {s.deals ? <p className="mt-0.5 px-1 text-[11.5px] text-muted-foreground">{s.deals} oportunidad(es)</p> : null}
              </div>
              <div className="relative">
                <Input
                  aria-label={`Probabilidad de ${s.name || `la etapa ${i + 1}`}`}
                  type="number"
                  min={0}
                  max={100}
                  value={s.probability}
                  onChange={(e) => update(s.key, { probability: e.target.value })}
                  className="h-8 bg-white pr-6"
                />
                <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[12px] text-muted-foreground">%</span>
              </div>
              <label className="flex justify-center">
                <input type="checkbox" className="size-4 accent-[var(--primary)]" aria-label={`${s.name || `Etapa ${i + 1}`} marca la oportunidad como ganada`} checked={s.marksWon} onChange={(e) => update(s.key, { marksWon: e.target.checked })} />
              </label>
              <div className="flex justify-end gap-0.5">
                <IconButton label="Subir" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ChevronUp />
                </IconButton>
                <IconButton label="Bajar" disabled={i === stages.length - 1} onClick={() => move(i, 1)}>
                  <ChevronDown />
                </IconButton>
                <IconButton
                  label={s.deals ? "Tiene oportunidades: muévelas antes de quitarla" : "Quitar etapa"}
                  disabled={stages.length === 1 || s.deals > 0}
                  onClick={() => setStages((list) => list.filter((x) => x.key !== s.key))}
                >
                  <Trash2 />
                </IconButton>
              </div>
            </li>
          ))}
        </ol>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          disabled={stages.length >= 20}
          onClick={() => setStages((list) => [...list, { key: newKey(), name: "", probability: "50", marksWon: false, deals: 0 }])}
        >
          <Plus className="size-3.5" /> Agregar etapa
        </Button>
      </div>

      {error ? <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">{error}</p> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : pipeline ? "Guardar" : "Crear pipeline"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-white hover:text-foreground disabled:opacity-30 [&_svg]:size-4">
      {children}
    </button>
  );
}
