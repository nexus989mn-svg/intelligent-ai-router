# Nexus V57 — por que o site saiu sem cinema (e a correção)

O que aconteceu nos 3 ajustes da pizzaria (visto no banco):
- O Gemini 2.5 Pro SAIU DO AR (404 em todas as chamadas) e o 2.5 Flash estava sobrecarregado (503). O OpenRouter grátis bateu o limite do dia. Quem escreveu as cenas foi o 2.5 Flash e o Llama 70B.
- No 1º ajuste a IA não entregou o código da cena de abertura e a Nexus manteve a cena antiga calada.
- A cena da fermentação falhou 3 vezes no navegador e saiu do site.

Correções:
- A Nexus agora usa os Gemini que a sua chave enxerga HOJE (catálogo): Pro mais novo (3.1 Pro) para a parte criativa e Flash 3.8/3.5 antes do 2.5 Flash. Entraram também Cerebras gpt-oss-120b e Codestral na fila de reserva.
- O programador de cena recebe um EXEMPLO de cena que compila e passou no navegador (fumaça + câmera na foto + título em coreografia + botão do WhatsApp), para modelos mais fracos acertarem a forma.
- Se a IA não entregar o código da cena, a Nexus pede de novo; se ainda assim não vier, AVISA que ficou a versão antiga (não finge mais).

## Sem IA fixa (V57.1)
- A Nexus escolhe sozinha, a cada etapa, os modelos grátis mais fortes do catálogo de HOJE (tamanho, família e versão do modelo). Saiu um modelo maior → ele entra na frente sem mexer em código.
- Modelo que saiu do ar (404) sai da fila sozinho; sem cota agora (429/503) vai para o fim; provedor que só falhou na semana fica de fora; modelo que já respondeu de verdade ganha confiança.
- No máximo 2 modelos por provedor e rodadas de um modelo por provedor (como o gateway funciona).
- Puter/Claude continua primeiro quando estiver ligado.

## Etapas de cada agente na tela
- A linha do tempo da construção mostra quem está trabalhando: Diretor de arte, Roteirista, Revisor, Programador de cena, Redator, Conferente, Corretor, Segurança, Ajuste rápido.

## Puter (V57.2)
- A validação automática dos provedores não carregava o token da sua CONTA do Puter antes de testar, dizia "Missing secret PUTER_ACCOUNT" e DESLIGAVA o Puter sozinha. Agora carrega o token da conta e nunca desliga o Puter por falha de leitura.

## Puter só no programador + rede de segurança (V57.3)
- O Puter (Claude) agora é usado SÓ pelo Programador de cena (o crédito é pouco; o resto vai nos grátis).
- Se o programador não conseguir (não entregou o código ou a cena reprovou no navegador todas as vezes), a Nexus MONTA a cena do roteiro com as peças testadas (fx/Composer: câmera na foto + fumaça/partículas + título animado + WhatsApp na abertura; troca de fotos; montagem em camadas; carrossel 3D; máscara; profundidade). O roteiro vira cinema mesmo com IA fraca — nunca mais foto parada.

## DeepSeek (V57.4)
- Novo provedor DeepSeek (api.deepseek.com/v1, OpenAI-compatível). Já está cadastrado no banco, DESLIGADO até você pôr a chave.
- Passo a passo: platform.deepseek.com → criar conta com email → API Keys → criar e copiar → Lovable → Cloud → Secrets → nome DEEPSEEK_API_KEY → ligar o DeepSeek em Provedores.
- O cadastro dá crédito grátis (5M tokens por 30 dias). Sem saldo ele só recusa, não cobra.
- A escolha automática coloca o DeepSeek V4 Pro bem na frente (forte em código) sozinha.
- Provedor marcado "sem crédito" não ocupa mais vaga na fila automática.
