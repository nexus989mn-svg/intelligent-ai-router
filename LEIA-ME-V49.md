# Nexus V49 — Security Lab "Atacar pelo link" + sites mais caprichados

Sem SQL novo.

## Security Lab → aba "Atacar pelo link"
Cole o endereço publicado, marque que o site é seu (ou que tem autorização) e clique em Atacar.
Sem enviar código: a máquina do GitHub procura arquivos/rotas expostos e, com "IA atacando" ligado,
o Strix (usando as IAs da Nexus) tenta invadir de verdade. Até 40 min; o relatório abre sozinho.

## Criação de sites
- Foto repetida: as cenas sob medida também entram na conta (antes só as seções do kit).
- A logo nunca vira foto de cena.
- Foto com espaço vazio de propósito (ex.: prato vazio no centro) vira palco: um produto surge nela.
- Regras para as cenas: respeitar a proporção da foto (sem cortar o produto), nada de foto "dançando",
  movimento lento e ligado à rolagem, versão simples no celular.

## IAs mais rápidas (o "tá travando / demorando")
- A fila de provedores estava com Mistral e Kilo na frente: cada um esperava 30 s e falhava antes do Gemini
  responder. Agora quem falhou nos últimos 15 min e não voltou a responder vai para o fim da fila.
- Construção de sites usava dois modelos que saíram do ar (Qwen Coder grátis e Qwen3 32B do Groq): o erro
  derrubava o provedor inteiro. Trocados pelos que estão respondendo (Gemini 2.5 Flash, Qwen3.8 27B, Nemotron 3 Ultra).

## Prévia com UM endereço por projeto
Antes, cada ajuste abria um endereço de prévia novo. Agora o projeto tem um endereço fixo (o do primeiro);
quando um ajuste fica pronto, ele aparece nesse mesmo endereço (sem cache do HTML). Enquanto o ajuste
está sendo construído, o cartão mostra a prévia dele; ao terminar, volta para o endereço fixo.
