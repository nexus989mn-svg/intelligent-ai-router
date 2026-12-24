# Nexus IA V60

Pacote com os 3 arquivos da V59.3 e mais tudo abaixo. O jogo 3D ficou de fora: ele espera o visual de verdade ser aprovado.

## 1. Copiar pelo link (site, sistema, jogo e modo livre)
- Pedido com "copia" e um link (ex.: "copia esse sistema https://..."). Não precisa mais cadastrar referência.
- **Sistema:** o Analista de sistema abre as telas abertas do original e guarda menu, tabelas, colunas, formulários e números do painel. Também mede o visual de verdade: fundo, cartões, cor de destaque, fonte, cantos e menu lateral ou no topo. A Nexus remonta com o banco dela, usando as mesmas cores e a mesma fonte, e compara as duas versões medindo o visual de cada uma. O servidor do original não dá para copiar. Tela com login ela não acessa.
- **Jogo e modo livre:** baixa os arquivos, inclusive o que o código carrega enquanto roda (imagens, fases, sons). Se a cópia abrir com erro, a conferência avisa.

## 2. Gerador 3D grátis (copiadora 3D)
- Ordem: primeiro o gerador 3D da própria Nexus, travado em "só grátis" (nunca Meshy nem Tripo pagos). Se ele falhar, as filas grátis do Hugging Face (Hunyuan3D, TRELLIS, TripoSR).
- Ela confere a malha (vazia, achatada, sem textura), otimiza para web e salva em .glb.
- Nova seção "model3d" no site: o produto em 3D gira com a rolagem e dá para arrastar.
- Opcional: o secret HF_TOKEN no GitHub (conta grátis do Hugging Face) aumenta a fila.

## 3. Textura de várias vistas sem GPU (painel 3D)
- A frente é a foto real. Costas e laterais são geradas pela IA de imagem grátis.
- Cada parte do modelo é pintada pela vista que olha para ela, com emendas misturadas. Fica no lugar da "foto esticada" antiga, que vira só reserva.

## 4. App Android grátis
- No chat do projeto: "gera o APK" ou "transforma em app".
- Sai o APK para baixar e instalar, mais as artes e os textos da Play Store (ícone 512, destaque, prints e modelo de política de privacidade).
- Play Store: quando você tiver a conta de desenvolvedor, coloque nos Secrets do Lovable ANDROID_KEYSTORE_B64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS e ANDROID_KEY_PASSWORD. A partir daí sai também o AAB assinado.

Testes: 58 de 58 do motor e 235 de 235 do app.
Precisa publicar o app no Lovable, porque mudaram arquivos de src/.
