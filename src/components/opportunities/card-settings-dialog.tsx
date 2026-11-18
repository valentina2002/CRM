"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { saveCardPrefsAction } from "@/app/(app)/oportunidades/actions";
import { useAction } from "@/components/crm/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CARD_FIELDS, CARD_LAYOUTS, DEFAULT_CARD_PREFS, QUICK_ACTIONS, type CardField, type CardLayout, type CardPrefs, type QuickAction } from "@/lib/deals";
import { cn } from "@/lib/utils";
import { DealCardBody } from "./deal-card";
import type { BoardDeal } from "./types";

const SAMPLE: BoardDeal = {
  id: "sample",
  title: "SEO local 6 meses",
  value: 1_200_000,
  status: "OPEN",
  stageId: "",
  ownerId: "u",
  ownerName: "Valentina",
  source: "form",
  tags: ["retainer"],
  expectedCloseAt: "2026-12-05",
  lostReason: null,
  stageChangedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  createdAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
  contact: { id: "sample", name: "Carlos Restrepo", company: "Clínica Dental Sonrisa", phone: "+573005550102", tags: ["lead"], notes: 2, openTasks: 1 },
};

/** "Personalizar la tarjeta": layout, which fields (and their order) and which quick actions the cards show. */
export function CardSettingsDialog({ open, onOpenChange, prefs }: { open: boolean; onOpenChange: (open: boolean) => void; prefs: CardPrefs }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Personalizar la tarjeta</DialogTitle>
          <DialogDescription>Así se verán las oportunidades en el tablero. Se guarda para tu usuario.</DialogDescription>
        </DialogHeader>
        {open ? <CardSettingsForm initial={prefs} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CardSettingsForm({ initial, onDone }: { initial: CardPrefs; onDone: () => void }) {
  const [prefs, setPrefs] = useState<CardPrefs>(initial);
  const [tab, setTab] = useState<"fields" | "actions">("fields");
  const { pending, run } = useAction();
  const hidden = (Object.keys(CARD_FIELDS) as CardField[]).filter((f) => !prefs.fields.includes(f));

  const setLayout = (layout: CardLayout) => setPrefs((p) => ({ ...p, layout }));
  const toggleField = (f: CardField, on: boolean) => setPrefs((p) => ({ ...p, fields: on ? [...p.fields, f] : p.fields.filter((x) => x !== f) }));
  const moveField = (i: number, dir: -1 | 1) =>
    setPrefs((p) => {
      const fields = [...p.fields];
      const j = i + dir;
      if (j < 0 || j >= fields.length) return p;
      [fields[i], fields[j]] = [fields[j], fields[i]];
      return { ...p, fields };
    });
  const toggleAction = (a: QuickAction, on: boolean) =>
    setPrefs((p) => ({ ...p, quickActions: on ? (Object.keys(QUICK_ACTIONS) as QuickAction[]).filter((x) => x === a || p.quickActions.includes(x)) : p.quickActions.filter((x) => x !== a) }));

  return (
    <div className="grid gap-4">
      <div className="rounded-[10px] bg-[#eaeef3] p-3">
        <p className="mb-2 text-[12px] font-semibold text-muted-foreground">Vista previa</p>
        <DealCardBody deal={SAMPLE} prefs={prefs} className="cursor-default" />
      </div>

      <fieldset>
        <legend className="mb-1.5 text-[12.5px] font-semibold text-[#3b475a]">Diseño de la tarjeta</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {(Object.keys(CARD_LAYOUTS) as CardLayout[]).map((l) => (
            <label key={l} className="flex items-center gap-1.5 text-[13px]">
              <input type="radio" name="layout" className="size-4 accent-[var(--primary)]" checked={prefs.layout === l} onChange={() => setLayout(l)} />
              {CARD_LAYOUTS[l]}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <div role="tablist" className="mb-2 flex gap-4 border-b text-[13px] font-semibold">
          {(
            [
              ["fields", `Campos (${prefs.fields.length} de ${Object.keys(CARD_FIELDS).length})`],
              ["actions", "Actividades rápidas"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn("-mb-px border-b-2 border-transparent pb-2 text-muted-foreground", tab === key && "border-primary text-primary")}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "fields" ? (
          <div className="grid gap-1">
            <div className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] text-muted-foreground">
              <input type="checkbox" checked disabled className="size-4" aria-label="Nombre de la oportunidad (siempre visible)" />
              Nombre de la oportunidad <span className="text-[11.5px]">(siempre visible)</span>
            </div>
            {prefs.fields.map((f, i) => (
              <div key={f} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-secondary">
                <input type="checkbox" checked className="size-4 accent-[var(--primary)]" aria-label={CARD_FIELDS[f]} onChange={() => toggleField(f, false)} />
                <span className="flex-1">{CARD_FIELDS[f]}</span>
                <button type="button" aria-label={`Subir ${CARD_FIELDS[f]}`} disabled={i === 0} onClick={() => moveField(i, -1)} className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30">
                  <ChevronUp className="size-4" />
                </button>
                <button type="button" aria-label={`Bajar ${CARD_FIELDS[f]}`} disabled={i === prefs.fields.length - 1} onClick={() => moveField(i, 1)} className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30">
                  <ChevronDown className="size-4" />
                </button>
              </div>
            ))}
            {hidden.length ? <p className="mt-2 px-1.5 text-[12px] font-semibold text-muted-foreground">Añadir campos</p> : null}
            {hidden.map((f) => (
              <label key={f} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-secondary">
                <input type="checkbox" checked={false} className="size-4 accent-[var(--primary)]" onChange={() => toggleField(f, true)} />
                {CARD_FIELDS[f]}
              </label>
            ))}
          </div>
        ) : (
          <div className="grid gap-1">
            {(Object.keys(QUICK_ACTIONS) as QuickAction[]).map((a) => (
              <label key={a} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-secondary">
                <input type="checkbox" checked={prefs.quickActions.includes(a)} className="size-4 accent-[var(--primary)]" onChange={(e) => toggleAction(a, e.target.checked)} />
                {QUICK_ACTIONS[a]}
              </label>
            ))}
          </div>
        )}
      </div>

      <DialogFooter className="gap-2 sm:justify-between">
        <Button type="button" variant="ghost" onClick={() => setPrefs(DEFAULT_CARD_PREFS)}>
          Restablecer
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
            Cancelar
          </Button>
          <Button type="button" disabled={pending} onClick={() => run(() => saveCardPrefsAction(prefs), { success: "Tarjeta actualizada", onSuccess: onDone })}>
            {pending ? "Guardando…" : "Aplicar"}
          </Button>
        </div>
      </DialogFooter>
    </div>
  );
}
