"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PipelineOption } from "@/components/opportunities/types";

type Catalog = { pipelines: PipelineOption[]; names: Record<string, string> };

const StageCatalog = createContext<Catalog>({ pipelines: [], names: {} });

/** Pipelines and stage names for the automation builder and cards (stages are editable, so they come from the DB). */
export function StageCatalogProvider({ pipelines, children }: { pipelines: PipelineOption[]; children: ReactNode }) {
  const many = pipelines.length > 1;
  const names = Object.fromEntries(pipelines.flatMap((p) => p.stages.map((s) => [s.id, many ? `${p.name} · ${s.name}` : s.name])));
  return <StageCatalog.Provider value={{ pipelines, names }}>{children}</StageCatalog.Provider>;
}

export const useStageCatalog = () => useContext(StageCatalog);

/** <option>s of every stage, grouped by pipeline when there is more than one. */
export function StageOptions({ prefix = "", label = (name: string) => name }: { prefix?: string; label?: (name: string) => string }) {
  const { pipelines } = useStageCatalog();
  if (pipelines.length === 1) {
    return pipelines[0].stages.map((s) => (
      <option key={s.id} value={`${prefix}${s.id}`}>
        {label(s.name)}
      </option>
    ));
  }
  return pipelines.map((p) => (
    <optgroup key={p.id} label={p.name}>
      {p.stages.map((s) => (
        <option key={s.id} value={`${prefix}${s.id}`}>
          {label(s.name)}
        </option>
      ))}
    </optgroup>
  ));
}
