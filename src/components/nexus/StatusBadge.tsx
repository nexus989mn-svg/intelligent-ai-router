import type { Database } from "@/integrations/supabase/types";

export type ProviderStatus = Database["public"]["Enums"]["provider_status"];

const META: Record<ProviderStatus, { label: string; dot: string; text: string; bg: string }> = {
  active:    { label: "Ativo",        dot: "bg-[oklch(0.72_0.17_145)]", text: "text-[oklch(0.85_0.17_145)]", bg: "bg-[oklch(0.72_0.17_145)/0.12]" },
  no_credit: { label: "Sem crédito",  dot: "bg-[oklch(0.82_0.18_75)]",  text: "text-[oklch(0.88_0.18_75)]",  bg: "bg-[oklch(0.82_0.18_75)/0.12]" },
  error:     { label: "Erro",         dot: "bg-destructive",            text: "text-destructive",            bg: "bg-destructive/15" },
  disabled:  { label: "Desativado",   dot: "bg-muted-foreground",       text: "text-muted-foreground",       bg: "bg-muted" },
  testing:   { label: "Testando",     dot: "bg-[oklch(0.65_0.15_230)]", text: "text-[oklch(0.78_0.15_230)]", bg: "bg-[oklch(0.65_0.15_230)/0.12]" },
};

export function StatusBadge({ status, pulse = false }: { status: ProviderStatus; pulse?: boolean }) {
  const m = META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${m.bg} ${m.text}`}>
      <span className={`relative inline-block size-1.5 rounded-full ${m.dot} ${pulse ? "nx-pulse-dot" : ""}`} />
      {m.label}
    </span>
  );
}
