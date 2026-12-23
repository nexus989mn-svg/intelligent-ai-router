# Nexus V53 — correções achadas no teste

- Carrossel: as setas e os pontinhos usavam a cor --fg, que não existe no kit (o nome é --text). Os pontinhos ficavam invisíveis, e a conferência reclamava de "CSS incompleto", gastando rodadas à toa.
- O site não sai mais com horário nem endereço que o cliente não deu: a pizzaria saiu com "Terça a Domingo das 18h às 23h" inventado. Agora horário/endereço só ficam se estiverem no pedido; senão fica só a cidade.
