// V61 — Novidades: o que cada versão trouxe, onde fica e como usar (com atalho para abrir o lugar certo).
import { toast } from "sonner";
import { Copy, ExternalLink, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SectionId } from "@/components/nexus/functions-nav";

type Item = { titulo: string; oque: string; onde: string; abrir?: SectionId; comando?: string; requer?: string };
const VERSOES: { v: string; itens: Item[] }[] = [
  {
    v: "V61.3",
    itens: [
      { titulo: "Barreira contra modelo achatado", oque: "Se o 3D sair sem volume (uma folha, um plano), a Nexus gera de novo sozinha (até 5 vezes) e sempre entrega um modelo: o mais encorpado das tentativas.", onde: "Gerador 3D (automático)", abrir: "mesh3d" },
      { titulo: "Quando a IA de imagem recusa a foto", oque: "Se o filtro da IA grátis recusar, a Nexus pula essa rota e segue: pedido neutro, depois imagem do Gemini, e gera o 3D de qualquer jeito.", onde: "Gerador 3D → notas do preparo", abrir: "mesh3d" },
    ],
  },
  {
    v: "V61.2",
    itens: [
      { titulo: "Cópia fiel da foto", oque: "Qualquer foto, no estilo da própria foto (pessoa, personagem, monstro, animal ou objeto). A Nexus identifica o que é, o estilo e o que não pode faltar; personagem vira corpo inteiro em pose T antes do 3D; o conferente compara com a foto, cobra cada item e refaz se ficar diferente.", onde: "Gerador 3D → aba Personagem → Enviar foto e copiar (ou Criar, que agora faz o mesmo preparo)", abrir: "mesh3d", requer: "IA de visão grátis (Gemini em Provedores) e as filas grátis do Hugging Face." },
      { titulo: "Chave do Hugging Face num lugar só", oque: "A máquina do GitHub usa as chaves da aba Provedores; não precisa de segredo no GitHub.", onde: "Provedores", abrir: "providers" },
    ],
  },
  {
    v: "V61",
    itens: [
      { titulo: "Personagem pela foto (por partes)", oque: "A IA lê a foto (cabelo, olhos, roupa) e monta o personagem com peças prontas do VRoid (CC0): não deforma. Sai com esqueleto e 43 movimentos de captura real.", onde: "Gerador 3D → aba Personagem", abrir: "mesh3d", requer: "Leitura da foto usa a IA de visão grátis (Gemini ou Pollinations da aba Provedores); sem ela, você escolhe as peças e cores à mão." },
      { titulo: "Esqueleto + movimentos em qualquer modelo", oque: "Monta um esqueleto humano padrão sozinho (sem IA) e coloca 43 movimentos de captura real: andar, correr, pular, espada, soco, magia, sentar, rolar, dançar, morrer…", onde: "Gerador 3D → Visualizador → botão “Esqueleto + movimentos”", abrir: "mesh3d", requer: "Funciona melhor com personagem de braços abertos (pose T)." },
      { titulo: "Escolher o movimento no visualizador", oque: "Personagem com esqueleto toca os movimentos no visualizador; escolha qual na lista e salve em Meus modelos (o GLB leva todos os movimentos).", onde: "Gerador 3D → Visualizador → Movimento", abrir: "mesh3d" },
      { titulo: "Textura corrigida (personagens)", oque: "Cada parte (cabelo, rosto, roupa) ganha seu espaço na textura: nada pinta por cima de nada. Partes que nenhuma foto vê pegam a cor da foto mais próxima, em vez de ficar cinza.", onde: "Gerador 3D → Visualizador → botão “Repintar textura”", abrir: "mesh3d" },
      { titulo: "Ações do projeto à vista no chat", oque: "Num projeto, aparecem botões prontos: Copiar pelo link, Gerar app Android e Copiar jogo pelo link.", onde: "Chat → em cima da caixa de mensagem (quando a conversa é de projeto)" },
    ],
  },
  {
    v: "V60",
    itens: [
      { titulo: "Copiar sistema, jogo ou modo livre pelo link", oque: "A Nexus abre o link, estuda as telas e copia cores, fonte, barra lateral e layout.", onde: "Chat de criação", comando: "Copia esse sistema pelo link, com o mesmo visual (cores, fonte, telas): https://" },
      { titulo: "App Android (APK grátis)", oque: "Gera o APK pela máquina do GitHub e manda o link de baixar no chat. A versão para Play Store (AAB assinado) sai quando a chave de assinatura estiver nos Secrets.", onde: "Chat de um projeto já criado", comando: "Transforma esse projeto em app Android e me manda o APK", requer: "Play Store: chave de assinatura nos Secrets do GitHub." },
      { titulo: "Copiadora 3D grátis em sites", oque: "Ao pedir um modelo 3D num site, a Nexus gera grátis (usa o gerador 3D que você já tem) e coloca numa seção 3D que gira com a rolagem.", onde: "Chat de criação de site", comando: "Coloca um modelo 3D do produto girando na seção principal", requer: "Chaves Hugging Face na aba Provedores (a máquina do GitHub usa as mesmas, não precisa de segredo lá)." },
      { titulo: "Textura de várias vistas", oque: "Gera as vistas de lado e costas grátis e pinta cada lado com a foto daquele lado.", onde: "Gerador 3D → Visualizador → Repintar textura", abrir: "mesh3d" },
    ],
  },
  {
    v: "V59.3",
    itens: [
      { titulo: "Designer que conserta responsividade", oque: "Mede o site em 360, 411 e 1440 px, acha texto cortado e cabeçalho quebrado e conserta sem apagar botões que já funcionavam.", onde: "Ajustes de site pelo chat (automático)" },
    ],
  },
];

export function NovidadesPanel({ onOpen }: { onOpen: (id: SectionId) => void }) {
  return (
    <div className="space-y-4">
      <div className="nx-glass flex items-center gap-3 p-4">
        <Rocket className="h-6 w-6 text-primary" />
        <div>
          <h2 className="font-display text-xl font-semibold">Novidades</h2>
          <p className="text-sm text-muted-foreground">O que cada versão trouxe, onde fica e como usar.</p>
        </div>
      </div>
      {VERSOES.map((ver) => (
        <section key={ver.v} className="space-y-2">
          <h3 className="px-1 font-display text-lg font-semibold text-primary">{ver.v}</h3>
          <div className="grid gap-2 md:grid-cols-2">
            {ver.itens.map((it) => (
              <div key={it.titulo} className="nx-glass space-y-2 p-3">
                <p className="font-medium">{it.titulo}</p>
                <p className="text-sm text-muted-foreground">{it.oque}</p>
                <p className="text-xs"><span className="text-muted-foreground">Onde: </span>{it.onde}</p>
                {it.requer && <p className="text-xs text-amber-300/90">Precisa: {it.requer}</p>}
                <div className="flex flex-wrap gap-2">
                  {it.abrir && (
                    <Button size="sm" onClick={() => onOpen(it.abrir!)}>
                      <ExternalLink className="h-4 w-4" /> Abrir
                    </Button>
                  )}
                  {it.comando && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try { await navigator.clipboard.writeText(it.comando!); toast.success("Comando copiado: cole no chat."); }
                        catch { toast.message(it.comando!); }
                      }}
                    >
                      <Copy className="h-4 w-4" /> Copiar comando
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
