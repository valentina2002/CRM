"use client";

import { useState } from "react";
import { Field } from "@/components/crm/contact-form-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { DealStatus } from "@/generated/prisma/enums";
import { DEAL_STATUS_LABEL, DEAL_STATUSES, DEFAULT_STATUSES, EMPTY_FILTERS, sourceLabel, type DealFilters } from "@/lib/deals";
import { ownerLabel, type OwnerOption } from "./types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: DealFilters;
  owners: OwnerOption[];
  sources: string[];
  tags: string[];
  onApply: (filters: DealFilters) => void;
};

/** "Filtros avanzados": status, owner, source, tag, value range and expected close date. */
export function DealFiltersDialog({ open, onOpenChange, filters, owners, sources, tags, onApply }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Filtros avanzados</DialogTitle>
          <DialogDescription>Se aplican al tablero y a la lista. Guárdalos como una lista para volver a ellos.</DialogDescription>
        </DialogHeader>
        {open ? <FiltersForm filters={filters} owners={owners} sources={sources} tags={tags} onApply={(f) => (onApply(f), onOpenChange(false))} onCancel={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function FiltersForm({ filters, owners, sources, tags, onApply, onCancel }: Omit<Props, "open" | "onOpenChange"> & { onCancel: () => void }) {
  const [statuses, setStatuses] = useState<DealStatus[]>(filters.statuses);
  const [noCloseDate, setNoCloseDate] = useState(filters.noCloseDate);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const num = (k: string) => {
      const raw = String(form.get(k) ?? "").replace(/[^\d]/g, "");
      return raw ? Number(raw) : null;
    };
    onApply({
      ...filters,
      statuses: statuses.length ? statuses : [...DEFAULT_STATUSES],
      owner: String(form.get("owner") ?? ""),
      source: String(form.get("source") ?? "").trim(),
      tag: String(form.get("tag") ?? ""),
      minValue: num("min"),
      maxValue: num("max"),
      closeFrom: noCloseDate ? "" : String(form.get("from") ?? ""),
      closeTo: noCloseDate ? "" : String(form.get("to") ?? ""),
      noCloseDate,
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3" noValidate>
      <fieldset>
        <legend className="mb-1.5 text-[12.5px] font-semibold text-[#3b475a]">Estado</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {DEAL_STATUSES.map((s) => (
            <label key={s} className="flex items-center gap-1.5 text-[13px]">
              <input
                type="checkbox"
                className="size-4 accent-[var(--primary)]"
                checked={statuses.includes(s)}
                onChange={(e) => setStatuses((prev) => (e.target.checked ? [...prev, s] : prev.filter((x) => x !== s)))}
              />
              {DEAL_STATUS_LABEL[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Responsable" htmlFor="ff_o">
          <NativeSelect id="ff_o" name="owner" defaultValue={filters.owner}>
            <option value="">Todos</option>
            <option value="none">Sin asignar</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {ownerLabel(o)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Fuente" htmlFor="ff_s">
          <NativeSelect id="ff_s" name="source" defaultValue={filters.source}>
            <option value="">Todas</option>
            {[...new Set([...sources, ...(filters.source ? [filters.source] : [])])].map((s) => (
              <option key={s} value={s}>
                {sourceLabel(s)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Etiqueta de la oportunidad" htmlFor="ff_t">
          <NativeSelect id="ff_t" name="tag" defaultValue={filters.tag}>
            <option value="">Todas</option>
            {[...new Set([...tags, ...(filters.tag ? [filters.tag] : [])])].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Valor mínimo" htmlFor="ff_min">
            <Input id="ff_min" name="min" inputMode="numeric" defaultValue={filters.minValue ?? ""} placeholder="0" />
          </Field>
          <Field label="Valor máximo" htmlFor="ff_max">
            <Input id="ff_max" name="max" inputMode="numeric" defaultValue={filters.maxValue ?? ""} placeholder="Sin límite" />
          </Field>
        </div>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-[12.5px] font-semibold text-[#3b475a]">Cierre previsto</legend>
        <div className="grid grid-cols-2 gap-2">
          <Input aria-label="Desde" name="from" type="date" defaultValue={filters.closeFrom} disabled={noCloseDate} />
          <Input aria-label="Hasta" name="to" type="date" defaultValue={filters.closeTo} disabled={noCloseDate} />
        </div>
        <label className="flex items-center gap-1.5 text-[13px]">
          <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={noCloseDate} onChange={(e) => setNoCloseDate(e.target.checked)} />
          Solo las que no tienen fecha de cierre
        </label>
      </fieldset>
      <DialogFooter className="mt-1 gap-2 sm:justify-between">
        <Button type="button" variant="ghost" onClick={() => onApply({ ...EMPTY_FILTERS, q: filters.q, sort: filters.sort })}>
          Borrar filtros
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit">Aplicar</Button>
        </div>
      </DialogFooter>
    </form>
  );
}
