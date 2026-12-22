# Nexus IA — V41: modo livre (terceiro caminho)

Site e sistema continuam EXATAMENTE como na V40. O modo livre só entra quando o pedido não é site nem sistema:
app, jogo, ferramenta, editor, simulador, calculadora… (a Nexus reconhece sozinha no chat, ou escolha
"Qualquer coisa (app, jogo, ferramenta)" em Criar projeto).

Como funciona:
1. Questionário e plano, como nos outros tipos.
2. A IA mais forte DESENHA o projeto em peças pequenas (lógica separada da interface) e escreve os
   roteiros de uso. A Nexus confere o desenho (arquivos seguros, sem dependência em círculo, lógica com
   teste, peça final "app") e recusa o que vier errado.
3. Uma peça por vez: a IA escreve, a Nexus instala, compila e roda os testes daquela peça; só então segue.
   Peça que não passa nem depois do conserto para a construção (nada é construído em cima de peça quebrada).
4. No fim, a Nexus USA o projeto como uma pessoa, seguindo os roteiros, no celular (CPU 4x mais lenta) e no
   computador: clica, digita, confere o que aparece na tela, mede travamento e erro. O que falhar volta para
   a IA com o passo exato e o que estava na tela, até passar.
5. Peças que passaram em tudo entram no kit (Biblioteca → Código → Kit aprendido) e viram ponto de partida
   para peças parecidas nos próximos projetos.

Nada funcional foi removido. Não precisa rodar SQL.
