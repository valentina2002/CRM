"use client";

import { useState, type ReactNode } from "react";
import { createDealAction, deleteDealAction, updateDealAction } from "@/app/(app)/crm-actions";
import { ownerLabel, type BoardDeal, type ContactOption, type OwnerOption, type PipelineOption } from "@/components/opportunities/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { DealStatus } from "@/generated/prisma/enums";
import { DEAL_SOURCE_LABEL, DEAL_STATUS_LABEL, DEAL_STATUSES, NEEDS_REASON } from "@/lib/deals";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "./confirm-dialog";
import { Field } from "./contact-form-dialog";
import { useAction } from "./use-action";

type Props = {
  pipelines: PipelineOption[];
  owners?: OwnerOption[];
  /** Create: either a fixed contact (contact sheet) or a list to choose from (Oportunidades). */
  contactId?: string;
  contacts?: ContactOption[];
  /** Edit an existing deal (its contact does not change). */
  deal?: BoardDeal;
  defaultPipelineId?: string;
  defaultStageId?: string;
  /** Uncontrolled with a trigger, or controlled with open/onOpenChange. */
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

const STATUS_TONE: Record<DealStatus, string> = {
  OPEN: "data-[on=true]:border-info data-[on=true]:bg-info-soft data-[on=true]:text-info",
  WON: "data-[on=true]:border-primary data-[on=true]:bg-success-soft data-[on=true]:text-primary",
  LOST: "data-[on=true]:border-destructive data-[on=true]:bg-danger-soft data-[on=true]:text-destructive",
  ABANDONED: "data-[on=true]:border-[#8a94a6] data-[on=true]:bg-secondary data-[on=true]:text-[#3d4a5e]",
};

/** Create or edit an opportunity: pipeline, stage, status (with reason), owner, source, close date, tags. */
export function DealDialog({ pipelines, owners = [], contactId, contacts = [], deal, defaultPipelineId, defaultStageId, trigger, open: openProp, onOpenChange }: Props) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => (onOpenChange ? onOpenChange(next) : setOpenState(next));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{deal ? "Editar oportunidad" : "Nueva oportunidad"}</DialogTitle>
          <DialogDescription className={deal ? undefined : "sr-only"}>
            {deal ? `${deal.contact.name}${deal.contact.company ? ` · ${deal.contact.company}` : ""}` : "Crea una oportunidad en un pipeline."}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <DealForm
            key={deal?.id ?? "new"}
            pipelines={pipelines}
            owners={owners}
            contactId={contactId}
            contacts={contacts}
            deal={deal}
            defaultPipelineId={defaultPipelineId}
            defaultStageId={defaultStageId}
            onDone={() => setOpen(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function DealForm({ pipelines, owners, contactId, contacts, deal, defaultPipelineId, defaultStageId, onDone }: Omit<Props, "trigger" | "open" | "onOpenChange"> & { owners: OwnerOption[]; contacts: ContactOption[]; onDone: () => void }) {
  const initialPipeline =
    pipelines.find((p) => p.stages.some((s) => s.id === (deal?.stageId ?? defaultStageId))) ??
    pipelines.find((p) => p.id === defaultPipelineId) ??
    pipelines.find((p) => p.isDefault) ??
    pipelines[0];
  const [pipelineId, setPipelineId] = useState(initialPipeline?.id ?? "");
  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? initialPipeline;
  const [stageId, setStageId] = useState(deal?.stageId ?? defaultStageId ?? pipeline?.stages[0]?.id ?? "");
  const [status, setStatus] = useState<DealStatus>(deal?.status ?? "OPEN");
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useAction();

  const stage = pipeline?.stages.find((s) => s.id === stageId);
  const autoWon = Boolean(stage?.marksWon && status === "OPEN");

  if (!deal && !contactId && contacts.length === 0) return <p className="text-muted-foreground">Primero crea un contacto.</p>;
  if (!pipeline) return <p className="text-muted-foreground">Primero crea un pipeline.</p>;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const raw = {
      contactId: contactId ?? form.get("contactId"),
      title: form.get("title"),
      value: form.get("value"),
      stageId,
      status,
      lostReason: form.get("lostReason") ?? "",
      ownerId: form.get("ownerId") ?? "",
      source: form.get("source") ?? "",
      expectedCloseAt: form.get("expectedCloseAt") ?? "",
      tags: String(form.get("tags") ?? ""),
    };
    setError(null);
    if (deal) run(() => updateDealAction(deal.id, raw), { success: "Oportunidad guardada", onError: setError, onSuccess: onDone });
    else run(() => createDealAction(raw), { success: "Oportunidad creada", onError: setError, onSuccess: onDone });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3" noValidate>
      {deal || contactId ? null : (
        <Field label="Contacto" htmlFor="dd_c">
          <NativeSelect id="dd_c" name="contactId">
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.company ? ` — ${c.company}` : ""}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <Field label="Nombre de la oportunidad" htmlFor="dd_t">
        <Input id="dd_t" name="title" defaultValue={deal?.title} placeholder="Ej.: SEO local 6 meses" autoFocus={!deal} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Pipeline" htmlFor="dd_p">
          <NativeSelect
            id="dd_p"
            value={pipelineId}
            onChange={(e) => {
              const next = pipelines.find((p) => p.id === e.target.value);
              setPipelineId(e.target.value);
              setStageId(next?.stages[0]?.id ?? "");
            }}
          >
            {pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Etapa" htmlFor="dd_s">
          <NativeSelect id="dd_s" value={stageId} onChange={(e) => setStageId(e.target.value)}>
            {pipeline.stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.probability} %)
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>

      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-[12.5px] font-semibold text-[#3b475a]">Estado</legend>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {DEAL_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              data-on={status === s}
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={cn("h-8 rounded-md border bg-white text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary", STATUS_TONE[s])}
            >
              {DEAL_STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        {autoWon ? <p className="text-[12px] text-muted-foreground">La etapa “{stage?.name}” marca la oportunidad como ganada al guardar.</p> : null}
      </fieldset>
      {NEEDS_REASON.includes(status) ? (
        <Field label={status === "LOST" ? "Razón de pérdida" : "Razón de abandono"} htmlFor="dd_r">
          <Input id="dd_r" name="lostReason" defaultValue={deal?.lostReason ?? ""} placeholder="Ej.: Presupuesto, eligió otra agencia, no respondió…" maxLength={300} />
        </Field>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Valor (COP)" htmlFor="dd_v">
          <Input id="dd_v" name="value" type="number" min={0} step={50000} defaultValue={deal?.value ?? ""} />
        </Field>
        <Field label="Cierre previsto" htmlFor="dd_d">
          <Input id="dd_d" name="expectedCloseAt" type="date" defaultValue={deal?.expectedCloseAt ?? ""} />
        </Field>
        <Field label="Responsable" htmlFor="dd_o">
          <NativeSelect id="dd_o" name="ownerId" defaultValue={deal?.ownerId ?? ""}>
            <option value="">Sin asignar</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {ownerLabel(o)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Fuente" htmlFor="dd_f">
          <Input id="dd_f" name="source" list="dd_sources" defaultValue={deal?.source ?? ""} placeholder="Ej.: referido, formulario…" maxLength={60} />
          <datalist id="dd_sources">
            {Object.entries(DEAL_SOURCE_LABEL).map(([value, label]) => (
              <option key={value} value={value} label={label} />
            ))}
          </datalist>
        </Field>
      </div>
      <Field label="Etiquetas (separadas por coma)" htmlFor="dd_g">
        <Input id="dd_g" name="tags" defaultValue={deal?.tags.join(", ") ?? ""} placeholder="Ej.: retainer, urgente" />
      </Field>

      {error ? <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">{error}</p> : null}
      <DialogFooter className="mt-1 gap-2 sm:justify-between">
        {deal ? (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="ghost" className="text-destructive hover:text-destructive">
                Eliminar
              </Button>
            }
            title="¿Eliminar la oportunidad?"
            description={`Se elimina “${deal.title}”. El contacto y su historial se conservan.`}
            confirmLabel="Eliminar"
            action={() => deleteDealAction(deal.id)}
            success="Oportunidad eliminada"
            onDone={onDone}
          />
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Guardando…" : deal ? "Guardar" : "Crear"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
