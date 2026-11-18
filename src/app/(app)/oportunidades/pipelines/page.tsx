import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PipelineEditorDialog } from "@/components/opportunities/pipeline-editor-dialog";
import { PipelineRowActions } from "@/components/opportunities/pipeline-row-actions";
import { SectionTabs } from "@/components/opportunities/section-tabs";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { listPipelineSummaries } from "@/lib/services/pipelines";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Pipelines" };

export default function PipelinesPage() {
  return (
    <>
      <PageHeader
        title="Oportunidades"
        subtitle="Cada pipeline tiene sus propias etapas: adáptalas a tu proceso de venta."
        actions={<PipelineEditorDialog trigger={<Button>+ Crear pipeline</Button>} />}
      />
      <SectionTabs active="pipelines" />
      <Suspense fallback={<PageSkeleton title="" />}>
        <PipelinesTable />
      </Suspense>
    </>
  );
}

async function PipelinesTable() {
  await requireUser();
  const pipelines = await listPipelineSummaries();
  return (
    <div className="overflow-x-auto rounded-[10px] border bg-card">
      <table className="w-full min-w-[720px] border-collapse text-[13.5px]">
        <thead>
          <tr className="border-b bg-[#f7f9fb] text-left text-[12px] font-semibold text-muted-foreground">
            <th className="w-12 px-3 py-2.5">#</th>
            <th className="px-3 py-2.5">Nombre del pipeline</th>
            <th className="px-3 py-2.5">Etapas</th>
            <th className="px-3 py-2.5 text-right">Total de etapas</th>
            <th className="px-3 py-2.5 text-right">Oportunidades</th>
            <th className="px-3 py-2.5">Actualizado el</th>
            <th className="w-12 px-3 py-2.5">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {pipelines.map((p, i) => (
            <tr key={p.id} className="border-b last:border-0">
              <td className="px-3 py-3 text-muted-foreground tabular-nums">{i + 1}</td>
              <td className="px-3 py-3">
                <Link href={`/oportunidades?p=${p.id}`} className="font-semibold hover:text-primary hover:underline">
                  {p.name}
                </Link>
                {p.isDefault ? <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-primary">Principal</span> : null}
              </td>
              <td className="max-w-[340px] px-3 py-3 text-[12.5px] text-muted-foreground">{p.stages.map((s) => s.name).join(" → ")}</td>
              <td className="px-3 py-3 text-right tabular-nums">{p.stages.length}</td>
              <td className="px-3 py-3 text-right tabular-nums">{p.deals}</td>
              <td className="px-3 py-3 whitespace-nowrap text-muted-foreground">{formatDateTime(p.updatedAt)}</td>
              <td className="px-3 py-3">
                <PipelineRowActions pipeline={p} first={i === 0} last={i === pipelines.length - 1} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t px-3 py-2.5 text-[12.5px] text-muted-foreground">
        Los contactos nuevos (a mano, WhatsApp, Facebook, Instagram, formularios y API) crean su oportunidad en la primera etapa del pipeline principal.
      </p>
    </div>
  );
}
