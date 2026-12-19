# Nexus IA V35 — "Criar projeto" com capricho

1. Responde enquanto cria: pergunta durante a construção vai para o chat normal; pedido de mudança fica anotado
   e vira o próximo ajuste sozinho quando a versão termina (a mensagem nova aparece na conversa).
2. Sempre modelo forte: Claude/Codex do Puter; sem cota, os mais fortes da fila (Nemotron Ultra, Gemini Pro,
   gpt-oss-120b, GPT-4.1) antes dos rápidos. A linha do tempo mostra a IA usada e avisa quando foi modelo fraco.
3. Estudos e skills sempre: referências que você mandou (ex.: ZIP da barbearia) entram em todo projeto, de qualquer
   tipo, e também nos ajustes. Skills premium + cinematic entram em landing e sistema.
4. Direção de arte antes do código (DIRECAO-DE-ARTE.md) e conferência de qualidade antes de entregar
   (código + navegador no celular e no computador), com até 3 rodadas de correção:
   menu no cabeçalho e no celular, ícones oficiais (WhatsApp/Instagram), telefone formatado,
   cena com ScrollTrigger, sem buraco vazio, sem erro no navegador.
5. Modelos ganharam src/components/BrandIcons.tsx (ícones oficiais, Simple Icons CC0) e phoneDisplay()/instagramLink().
6. Corrigido: prévia não subia por causa do arquivo vazio .gitkeep; servidor de teste antigo ficava aberto e a
   conferência olhava o site velho.

Testes: node --test tools/nexus-build/preview.test.mjs tools/nexus-build/quality.test.mjs (6 ok),
vitest src/lib/nexus/v35.test.ts (2 ok), tsc sem erros, vite build ok, execução completa do runner contra servidor simulado.
