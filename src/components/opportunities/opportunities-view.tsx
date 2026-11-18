"use client";

import { LayoutGrid, List, Plus, Search, Settings2, SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createViewAction, deleteViewAction, updateViewAction } from "@/app/(app)/oportunidades/actions";
import { DealDialog } from "@/components/crm/deal-dialog";
import { useAction } from "@/components/crm/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { activeFilterCount, DEAL_SORTS, EMPTY_FILTERS, filtersToParams, parseDealFilters, type CardPrefs, type DealFilters, type DealSort } from "@/lib/deals";
import { formatCOP } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CardSettingsDialog } from "./card-settings-dialog";
import { DealBoard } from "./deal-board";
import { DealFiltersDialog } from "./deal-filters-dialog";
import { DealList, EmptyState } from "./deal-list";
import type { BoardDeal, ContactOption, OwnerOption, PipelineOption } from "./types";

export type SavedView = { id: string; name: string; filters: Record<string, string> };
export type ViewMode = "tablero" | "lista";

type Props = {
  pipelines: PipelineOption[];
  pipelineId: string;
  deals: BoardDeal[];
  total: number;
  truncated: boolean;
  filters: DealFilters;
  view: ViewMode;
  savedViews: SavedView[];
  activeViewId: string | null;
  prefs: CardPrefs;
  owners: OwnerOption[];
  contacts: ContactOption[];
  sources: string[];
  tags: string[];
};

const sameParams = (a: Record<string, string>, b: Record<string, string>) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** Oportunidades screen: pipeline picker, saved lists, filters, sort, search, board/list and the deal editor. */
export function OpportunitiesView(props: Props) {
  const { pipelines, pipelineId, deals, total, truncated, filters, view, savedViews, activeViewId, prefs, owners, contacts, sources, tags } = props;
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines[0];
  const [editing, setEditing] = useState<BoardDeal | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [newViewOpen, setNewViewOpen] = useState(false);
  const { pending, run } = useAction();

  function go(next: { pipelineId?: string; filters?: DealFilters; view?: ViewMode; viewId?: string | null }, replace = false) {
    const params = new URLSearchParams();
    params.set("p", next.pipelineId ?? pipelineId);
    if ((next.view ?? view) === "lista") params.set("vista", "lista");
    const viewId = next.viewId !== undefined ? next.viewId : next.pipelineId && next.pipelineId !== pipelineId ? null : activeViewId;
    if (viewId) params.set("lista", viewId);
    for (const [k, v] of Object.entries(filtersToParams(next.filters ?? filters))) params.set(k, v);
    const url = `/oportunidades?${params}`;
    startNavigation(() => (replace ? router.replace(url, { scroll: false }) : router.push(url, { scroll: false })));
  }

  // Search box: debounced, replaces the URL (no history entry per keystroke).
  const [q, setQ] = useState(filters.q);
  const [sentQ, setSentQ] = useState(filters.q);
  const [prevQ, setPrevQ] = useState(filters.q);
  if (filters.q !== prevQ) {
    // The URL changed from outside the box (a saved list, "Borrar filtros"): show its search.
    setPrevQ(filters.q);
    if (filters.q !== sentQ) {
      setQ(filters.q);
      setSentQ(filters.q);
    }
  }
  const latest = useRef({ filters, go });
  useEffect(() => {
    latest.current = { filters, go };
  });
  useEffect(() => {
    const wanted = q.trim();
    if (wanted === sentQ) return;
    const t = setTimeout(() => {
      setSentQ(wanted);
      latest.current.go({ filters: { ...latest.current.filters, q: wanted } }, true);
    }, 350);
    return () => clearTimeout(t);
  }, [q, sentQ]);

  const activeView = savedViews.find((v) => v.id === activeViewId) ?? null;
  const currentParams = filtersToParams(filters);
  const dirty = activeView ? !sameParams(currentParams, filtersToParams(parseDealFilters(activeView.filters))) : false;
  const filterCount = activeFilterCount(filters);
  const totalValue = deals.reduce((a, d) => a + d.value, 0);

  if (!pipeline) return <p className="text-muted-foreground">No hay pipelines. Crea uno en la pestaña Pipelines.</p>;

  return (
    <div className={cn("transition-opacity", navigating && "opacity-70")}>
      {/* Row 1: pipeline, count, view toggle, add */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <NativeSelect aria-label="Pipeline" className="h-9 w-auto min-w-[200px] font-medium" value={pipeline.id} onChange={(e) => go({ pipelineId: e.target.value, filters: EMPTY_FILTERS, viewId: null })}>
          {pipelines.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.isDefault ? " (principal)" : ""}
            </option>
          ))}
        </NativeSelect>
        <span className="rounded-full bg-info-soft px-2.5 py-1 text-[12.5px] font-semibold text-info tabular-nums">
          {total} {total === 1 ? "oportunidad" : "oportunidades"} · {formatCOP(totalValue)}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex overflow-hidden rounded-md border" role="group" aria-label="Vista">
            <button type="button" aria-pressed={view === "tablero"} title="Tablero" onClick={() => go({ view: "tablero" })} className={cn("grid size-9 place-items-center text-muted-foreground hover:bg-secondary", view === "tablero" && "bg-info-soft text-info")}>
              <LayoutGrid className="size-4" />
              <span className="sr-only">Tablero</span>
            </button>
            <button type="button" aria-pressed={view === "lista"} title="Lista" onClick={() => go({ view: "lista" })} className={cn("grid size-9 place-items-center border-l text-muted-foreground hover:bg-secondary", view === "lista" && "bg-info-soft text-info")}>
              <List className="size-4" />
              <span className="sr-only">Lista</span>
            </button>
          </div>
          <DealDialog
            pipelines={pipelines}
            owners={owners}
            contacts={contacts}
            defaultPipelineId={pipeline.id}
            trigger={
              <Button>
                <Plus className="size-4" /> Añadir oportunidad
              </Button>
            }
          />
        </div>
      </div>

      {/* Row 2: saved lists */}
      <div className="mb-3 flex items-center gap-1 overflow-x-auto overflow-y-hidden border-b text-[13px]" role="tablist" aria-label="Listas guardadas">
        <ListTab active={!activeView} onClick={() => go({ filters: EMPTY_FILTERS, viewId: null })}>
          Todas
        </ListTab>
        {savedViews.map((v) => (
          <ListTab key={v.id} active={v.id === activeViewId} onClick={() => go({ filters: parseDealFilters(v.filters), viewId: v.id })}>
            {v.name}
          </ListTab>
        ))}
        <button type="button" onClick={() => setNewViewOpen(true)} className="flex shrink-0 items-center gap-1 px-2.5 pb-2 font-medium text-muted-foreground hover:text-foreground">
          <Plus className="size-3.5" /> Lista
        </button>
        {activeView ? (
          <div className="ml-auto flex shrink-0 items-center gap-1 pb-1.5">
            {dirty ? (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => updateViewAction(activeView.id, currentParams), { success: `Lista “${activeView.name}” actualizada` })}>
                Guardar cambios en la lista
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              className="text-muted-foreground"
              onClick={() => {
                if (!window.confirm(`¿Eliminar la lista “${activeView.name}”? Las oportunidades no se borran.`)) return;
                run(() => deleteViewAction(activeView.id), { success: "Lista eliminada", onSuccess: () => go({ filters: EMPTY_FILTERS, viewId: null }) });
              }}
            >
              <X className="size-3.5" /> Eliminar lista
            </Button>
          </div>
        ) : null}
      </div>

      {/* Row 3: filters, sort, search, card settings */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setFiltersOpen(true)} className={cn(filterCount > 0 && "border-info text-info")}>
          <SlidersHorizontal className="size-3.5" /> Filtros{filterCount ? ` (${filterCount})` : ""}
        </Button>
        <NativeSelect aria-label="Ordenar" className="h-8 w-auto text-[13px]" value={filters.sort} onChange={(e) => go({ filters: { ...filters, sort: e.target.value as DealSort } })}>
          {(Object.keys(DEAL_SORTS) as DealSort[]).map((s) => (
            <option key={s} value={s}>
              Ordenar: {DEAL_SORTS[s]}
            </option>
          ))}
        </NativeSelect>
        {filterCount ? (
          <button type="button" className="text-[12.5px] font-medium text-muted-foreground hover:text-foreground hover:underline" onClick={() => go({ filters: { ...EMPTY_FILTERS, q: filters.q, sort: filters.sort } })}>
            Borrar filtros
          </button>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" aria-label="Buscar oportunidades" placeholder="Buscar oportunidad o contacto" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-[240px] pl-8 text-[13px]" />
          </div>
          {view === "tablero" ? (
            <Button variant="outline" size="sm" onClick={() => setCardOpen(true)}>
              <Settings2 className="size-3.5" /> Personalizar tarjeta
            </Button>
          ) : null}
        </div>
      </div>

      {truncated ? <p className="mb-3 rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">Se muestran las primeras {deals.length} de {total}. Usa los filtros para acotar.</p> : null}

      {view === "lista" ? (
        <DealList pipeline={pipeline} deals={deals} sort={filters.sort} onSort={(sort) => go({ filters: { ...filters, sort } })} onOpen={setEditing} />
      ) : deals.length === 0 && filterCount + (filters.q ? 1 : 0) > 0 ? (
        <EmptyState onClear={() => (setQ(""), go({ filters: EMPTY_FILTERS }))} />
      ) : (
        <DealBoard pipeline={pipeline} deals={deals} prefs={prefs} onOpen={setEditing} />
      )}

      <DealDialog pipelines={pipelines} owners={owners} deal={editing ?? undefined} open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} />
      <DealFiltersDialog open={filtersOpen} onOpenChange={setFiltersOpen} filters={filters} owners={owners} sources={sources} tags={tags} onApply={(f) => go({ filters: f })} />
      <CardSettingsDialog open={cardOpen} onOpenChange={setCardOpen} prefs={prefs} />
      <NewViewDialog
        open={newViewOpen}
        onOpenChange={setNewViewOpen}
        onSave={(name, done) =>
          run(() => createViewAction(pipeline.id, name, currentParams), {
            success: `Lista “${name}” guardada`,
            onSuccess: (data) => {
              done();
              go({ viewId: data.id });
            },
          })
        }
        pending={pending}
      />
    </div>
  );
}

function ListTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn("-mb-px shrink-0 border-b-2 border-transparent px-2.5 pb-2 font-medium whitespace-nowrap text-muted-foreground hover:text-foreground", active && "border-primary text-primary")}
    >
      {children}
    </button>
  );
}

function NewViewDialog({ open, onOpenChange, onSave, pending }: { open: boolean; onOpenChange: (o: boolean) => void; onSave: (name: string, done: () => void) => void; pending: boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>Nueva lista</DialogTitle>
          <DialogDescription>Guarda los filtros, la búsqueda y el orden actuales como una pestaña de este pipeline.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get("name") ?? "").trim();
            if (name) onSave(name, () => onOpenChange(false));
          }}
        >
          <Input name="name" aria-label="Nombre de la lista" placeholder="Ej.: Por cerrar este mes" maxLength={40} autoFocus />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              Guardar lista
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
