# Nexus IA — V40

## 1. A IA não escreve o projeto: a Nexus controla
- Site: o modelo só preenche o plano (JSON) e a Nexus monta com o kit testado (V39, parte 1).
- Sistema: o modelo só DESCREVE (dados, visual, painel, telas). A Nexus gera o banco com segurança (SQL com RLS
  testado num Postgres real) e monta tudo com o kit novo de sistemas.
- Resposta ruim da IA é recusada com a lista de erros e ela refaz (até 3 vezes).

## 2. Kit de sistemas novo (do jeito que a pessoa pedir)
- Estilo: escuro/claro, cor, fonte, cantos, compacto/espaçoso, sólido/vidro/minimalista/vibrante.
- Menu lateral ou no topo; no celular, barra de app embaixo + "Mais".
- Painel por blocos: números com variação, linha, barras, rosca, ranking, agenda, últimos.
- Cada tela: lista, cartões, quadro kanban (arrastar com o dedo) ou agenda do mês.
- Formulário em painel lateral, janela ou página. Busca rápida (Ctrl+K). Avisos "Salvo". Tela vazia ilustrada.
- Demonstração com "Ver com exemplos" (exemplos realistas da descrição, nunca vão para o banco).
- Telas sob medida: só o que o kit não faz; a IA mais forte escreve aquela tela; se não compilar ou quebrar
  no navegador, ela sai e o resto do sistema segue.

## 3. Conferência que reprova travamento
- A Nexus usa o sistema como uma pessoa (celular e computador): navega, cadastra em todas as telas, arrasta no
  quadro, abre a busca, e mede: troca de tela, abrir formulário, salvar, travadas do navegador.
- No celular a CPU é simulada 4x mais lenta. Passou do limite → reprova e ajusta.

## 4. A Nexus aprende (kit que cresce)
- Biblioteca → Código: botão "Virar componente" numa referência de site. A IA forte escreve a peça uma vez,
  um site de teste usa a peça e passa por todos os testes; só então ela entra no kit.
- Telas de sistema que passaram viram exemplo para as próximas parecidas.
- Biblioteca → Código → "Kit aprendido": ligar, desligar ou apagar cada peça.

## 5. A própria Nexus mais leve
- Chat: a formatação das mensagens só é refeita quando o texto muda (antes, cada letra digitada reformatava
  a conversa inteira).
- Fundo animado: no máximo 30 quadros/s (24 no celular), pausa ao rolar, resolução menor no celular.
- Página inicial: o relógio não redesenha mais a página inteira a cada segundo.

Nada funcional foi removido. Não precisa rodar SQL no banco da Nexus.
