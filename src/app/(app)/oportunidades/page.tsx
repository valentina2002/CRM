import type { Metadata } from "next";
import { Suspense } from "react";
import { OpportunitiesView, type SavedView } from "@/components/opportunities/opportunities-view";
import { SectionTabs } from "@/components/opportunities/section-tabs";
import type { BoardDeal } from "@/components/opportunities/types";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { parseDealFilters, savedFiltersSchema } from "@/lib/deals";
import { listContactOptions } from "@/lib/services/contacts";
import { getCardPrefs, listSavedViews } from "@/lib/services/deal-views";
import { dealFilterOptions, listBoardDeals, listOwners, type BoardDealRow } from "@/lib/services/deals";
import { listPipelines } from "@/lib/services/pipelines";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Oportunidades" };

export default function OportunidadesPage({ searchParams }: PageProps<"/oportunidades">) {
  return (
    <>
      <PageHeader
        title="Oportunidades"
        subtitle="Arrastra las tarjetas entre etapas o ábrelas para editarlas. Cambiar de etapa o de estado puede disparar automatizaciones."
      />
      <SectionTabs active="oportunidades" />
      <Suspense fallback={<PageSkeleton title="" />}>
        <Opportunities searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function toBoardDeal(d: BoardDealRow): BoardDeal {
  return {
    id: d.id,
    title: d.title,
    value: d.value,
    status: d.status,
    stageId: d.stageId,
    ownerId: d.ownerId,
    ownerName: d.owner ? d.owner.name || d.owner.email : null,
    source: d.source,
    tags: d.tags,
    expectedCloseAt: d.expectedCloseAt ? d.expectedCloseAt.toISOString().slice(0, 10) : null,
    lostReason: d.lostReason,
    stageChangedAt: d.stageChangedAt.toISOString(),
    createdAt: d.createdAt.toISOString(),
    contact: {
      id: d.contact.id,
      name: d.contact.name,
      company: d.contact.company,
      phone: d.contact.phone,
      tags: d.contact.tags,
      notes: d.contact._count.notes,
      openTasks: d.contact._count.tasks,
    },
  };
}

async function Opportunities({ searchParams }: { searchParams: PageProps<"/oportunidades">["searchParams"] }) {
  const user = await requireUser();
  const params = await searchParams;
  const pipelines = await listPipelines();
  const wanted = typeof params.p === "string" ? params.p : null;
  const pipeline = pipelines.find((p) => p.id === wanted) ?? pipelines.find((p) => p.isDefault) ?? pipelines[0];
  if (!pipeline) return <p className="text-muted-foreground">No hay pipelines todavía.</p>;

  const filters = parseDealFilters(params);
  const [board, savedViews, prefs, owners, contacts, options] = await Promise.all([
    listBoardDeals(pipeline.id, filters),
    listSavedViews(user.id, pipeline.id),
    getCardPrefs(user.id),
    listOwners(),
    listContactOptions(),
    dealFilterOptions(),
  ]);
  const listaId = typeof params.lista === "string" ? params.lista : null;
  const views: SavedView[] = savedViews.map((v) => ({ id: v.id, name: v.name, filters: savedFiltersSchema.parse(v.filters) }));

  return (
    <OpportunitiesView
      pipelines={pipelines.map((p) => ({ id: p.id, name: p.name, isDefault: p.isDefault, stages: p.stages.map((s) => ({ id: s.id, name: s.name, probability: s.probability, marksWon: s.marksWon })) }))}
      pipelineId={pipeline.id}
      deals={board.deals.map(toBoardDeal)}
      total={board.total}
      truncated={board.truncated}
      filters={filters}
      view={params.vista === "lista" ? "lista" : "tablero"}
      savedViews={views}
      activeViewId={views.some((v) => v.id === listaId) ? listaId : null}
      prefs={prefs}
      owners={owners}
      contacts={contacts}
      sources={options.sources}
      tags={options.tags}
    />
  );
}
