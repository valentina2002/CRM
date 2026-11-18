import Link from "next/link";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "oportunidades", href: "/oportunidades", label: "Oportunidades" },
  { key: "pipelines", href: "/oportunidades/pipelines", label: "Pipelines" },
] as const;

/** Tabs of the Oportunidades section (Pronóstico and Acciones en lote come in part B). */
export function SectionTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Secciones de oportunidades" className="mb-5 flex gap-1 border-b text-[14px]">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={cn("-mb-px border-b-2 border-transparent px-3 pb-2.5 font-medium text-muted-foreground hover:text-foreground", t.key === active && "border-primary text-primary")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
