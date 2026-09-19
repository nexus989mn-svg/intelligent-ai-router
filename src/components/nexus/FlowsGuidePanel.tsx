// Guias de configuração no n8n — Agendamento (Executor) e Designer (Criação).
import { useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Palette, ClipboardCopy } from "lucide-react";

function Code({ children }: { children: string }) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => { navigator.clipboard.writeText(children); toast.success("Copiado"); }}
        className="absolute right-1 top-1 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground"
      >
        <ClipboardCopy className="inline size-3" /> copiar
      </button>
      <pre className="overflow-x-auto rounded-lg bg-background/70 p-2 pr-16 text-[10px] leading-relaxed">{children}</pre>
    </div>
  );
}

export function FlowsGuidePanel() {
  const [tab, setTab] = useState<"schedule" | "design">("schedule");
  const base = typeof window !== "undefined" ? window.location.origin : "https://intelligent-ai-router.lovable.app";

  const scheduleCreate = `POST ${base}/api/public/executor/tasks
Authorization: Bearer <EXECUTOR_API_KEY>
Content-Type: application/json

{
  "company_id": "{{ $json.company_id || $json.companyId || $json.company_slug }}",
  "action": "book",
  "service": "{{ $json.servico }}",
  "date": "{{ $json.data }}",
  "time": "{{ $json.hora }}",
  "customer": { "name": "{{ $json.nome }}", "phone": "{{ $json.telefone }}" },
  "conversation_id": "{{ $json.conversation_id }}",
  "callback_url": "https://SEU-N8N/webhook/executor"
}`;

  const scheduleCompanies = `GET ${base}/api/public/executor/companies
Authorization: Bearer <EXECUTOR_API_KEY>

// Use no pedido o id, slug ou nome exato retornado aqui.`;

  const scheduleCallback = `// Webhook do n8n recebe quando o Executor termina
{
  "task_id": "...",
  "company_id": "...",
  "conversation_id": "wa-5511999998888",
  "status": "completed | needs_customer | needs_intervention | failed",
  "evidence": { "confirmation": "...", "slots": ["14:30"] }
}`;

  const designCreate = `POST ${base}/api/public/v1/design/jobs
Authorization: Bearer <NEXUS_GATEWAY_TOKEN>
Content-Type: application/json

{
  "company_id": "{{ $json.company_id }}",
  "client_ref": "{{ $json.conversation_id }}",
  "kind": "catalog",            // catalog | menu | logo | brand_identity | social_post | flyer | video
  "brand": "{{ $json.marca }}",
  "niche": "pizzaria",
  "format": "square",           // square | story | a4 | wide
  "pages": 3,
  "palette": ["#111111", "#FFD700"],
  "items": ["Margherita R$ 39", "Pepperoni R$ 45"],
  "copy": ["Massa de fermentação natural"],
  "contacts": ["@suapizzaria", "(11) 99999-8888"],
  "brief": "{{ $json.pedido_do_cliente }}",
  "callback_url": "https://SEU-N8N/webhook/designer",
  "sync": false,                // false = recebe job_id e depois callback/GET
  "intercept": false            // true = pausa em "review" para revisão manual no painel
}`;

  const designCallback = `// Retorno (callback ou GET) — sempre amarrado ao pedido
{
  "jobId": "...",
  "companyId": "...",
  "clientRef": "wa-5511999998888",
  "conversationId": "wa-5511999998888",
  "status": "completed | partial | failed",
  "artDirection": { "concept": "...", "palette": ["#..."] },
  "references": [{ "source": "behance", "url": "..." }],
  "assets": [{ "page": 1, "label": "capa", "url": "https://...", "mime": "image/png" }],
  "callback": { "delivered": true, "status": 200 },
  "checklist": ["marca visível", "2 item(ns) do pedido"]
}`;

  const designPoll = `GET ${base}/api/public/v1/design/jobs?id={{ $json.job_id }}
Authorization: Bearer <NEXUS_GATEWAY_TOKEN>

// fila (opcional, se preferir cron em vez de disparo automático)
POST ${base}/api/public/v1/design/process`;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex gap-1">
        {([
          { id: "schedule", label: "Agendamento", icon: CalendarClock },
          { id: "design", label: "Designer / criação", icon: Palette },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 ${
              tab === t.id ? "border-primary text-primary" : "border-border text-muted-foreground"
            }`}
          >
            <t.icon className="size-3" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "schedule" ? (
        <div className="nx-card space-y-2 p-3">
          <p className="text-sm font-medium">Fluxo de agendamento</p>
          <p className="text-muted-foreground">
            Cliente → IA assistente → n8n → Nexus Executor → site da empresa cadastrada → retorno no webhook.
            O site nunca vem no pedido: é lido do cadastro pela <code>company_id</code>.
          </p>
          <p className="font-medium">1. Nó HTTP Request — criar tarefa</p>
          <p className="text-muted-foreground">Antes, consulte as empresas cadastradas para não enviar um identificador inexistente.</p>
          <Code>{scheduleCompanies}</Code>
          <Code>{scheduleCreate}</Code>
          <p className="font-medium">2. Nó Webhook — receber o resultado</p>
          <Code>{scheduleCallback}</Code>
          <p className="text-muted-foreground">
            Use um nó Switch no <code>status</code>: <code>completed</code> responde o cliente,
            <code> needs_customer</code> pede o dado que faltou, <code>needs_intervention</code> chama um humano,
            <code> failed</code> chama <code>/tasks/:id/retry</code>.
          </p>
        </div>
      ) : (
        <div className="nx-card space-y-2 p-3">
          <p className="text-sm font-medium">Fluxo do designer</p>
          <p className="text-muted-foreground">
            A IA do fluxo manda o pedido detalhado. O Nexus pesquisa referências (Behance, Dribbble,
             Pinterest, Canva e Unsplash), monta a direção de arte e só então cria as peças — na ordem da fila,
            duas por vez, cada entrega amarrada a <code>company_id</code> + <code>client_ref</code>.
          </p>
          <p className="font-medium">1. Nó HTTP Request — criar pedido de arte</p>
          <Code>{designCreate}</Code>
          <p className="font-medium">2. Nó Webhook — receber as artes</p>
          <Code>{designCallback}</Code>
          <p className="font-medium">3. Consultar / empurrar a fila</p>
          <Code>{designPoll}</Code>
          <p className="text-muted-foreground">
             A resposta inicial confirma em <code>received</code> tudo que foi interpretado. O callback entrega as URLs
             das imagens; se ele falhar, consulte o <code>result_url</code> retornado na criação. Use <code>sync: true</code>
             somente para pedidos pequenos que precisam voltar na mesma resposta.
          </p>
        </div>
      )}
    </div>
  );
}
