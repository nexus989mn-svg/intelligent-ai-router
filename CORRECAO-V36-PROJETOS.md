# Nexus IA V36 — processo de estúdio no "Criar projeto"

1. Questionário antes do plano: até 3 rodadas no formato da skill grill-me, com 3 conceitos visuais na 1ª rodada.
   O plano só sai depois das respostas (ou de "pode seguir"); a construção só depois de aprovar o plano.
   Respostas no chat comum continuam no modo projeto enquanto a entrevista/plano estiver aberta.
2. Estudo com o código real: referências e projetos aprovados guardam os trechos de animação (gsap, ScrollTrigger,
   keyframes, transições) e a IA recebe esse código para aprender a técnica (trava contra cópia segue ativa).
   Referências antigas (ex.: barbearia) precisam ser enviadas de novo para ganhar esses trechos.
3. Conferência no navegador refeita: responsividade em 360/390/768/1440 (nada estourando), menu do celular
   (abre em tela cheia e fecha), entrada animada no topo, movimento ao longo da página toda (mín. 8 elementos e
   3 trechos), tela vazia detectada quadro a quadro (cena fixa não conta mais como buraco), mín. 2 cenas
   ScrollTrigger e hover. Telefone formatado não é mais marcado como erro.
4. Puter liberado: a leitura de cota (que mostrava zerado com o Puter respondendo) não bloqueia mais; só pausa se o
   Puter recusar por crédito. O plano sempre usa o Claude do Puter.

Testes: node --test (6 ok), vitest v35.test.ts (4 ok), tsc ok, vite build ok, conferência visual testada em um site
ruim (10 problemas achados) e em um site bom (nenhum), execução completa do runner com servidor simulado.
