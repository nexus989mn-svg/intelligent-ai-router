import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/admin/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const endpoint = `${baseUrl}/api/public/v1/chat/completions`;
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Configurações</h1>
      <p className="text-sm text-muted-foreground">Endpoint e integração com n8n.</p>

      <div className="nx-card mt-4 p-4">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">Endpoint OpenAI-compatível</p>
        <p className="mt-2 break-all font-mono text-sm">{endpoint}</p>
        <button
          onClick={() => { navigator.clipboard.writeText(endpoint); }}
          className="mt-3 rounded-md border border-border px-3 py-1.5 text-xs"
        >Copiar URL</button>
      </div>

      <div className="nx-card mt-3 p-4 text-sm leading-relaxed text-muted-foreground">
        <p className="text-foreground">Como usar no n8n</p>
        <ol className="mt-2 list-inside list-decimal space-y-1">
          <li>HTTP Request node, método <span className="font-mono">POST</span>.</li>
          <li>URL: o endpoint acima.</li>
          <li>Header: <span className="font-mono">Authorization: Bearer &lt;NEXUS_GATEWAY_TOKEN&gt;</span></li>
          <li>Body JSON no formato OpenAI Chat Completions.</li>
        </ol>
        <p className="mt-3 text-xs">A Nexus rotaciona automaticamente entre os provedores ativos.</p>
      </div>
    </div>
  );
}
