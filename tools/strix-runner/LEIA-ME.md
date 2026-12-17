# Runner do Strix — Security Lab da Nexus

O Strix precisa de **Docker**, então ele não roda dentro da Nexus (Cloudflare). Este runner fica numa
máquina sua (PC ou VPS), pega os pentests que você colocou na fila em **Funções → Security Lab** e devolve
o relatório para a Nexus.

> Só teste projetos e apps **seus**. A Nexus bloqueia domínios de terceiros conhecidos, mas a
> responsabilidade pelo alvo é de quem coloca na fila.

## 1. Instalar (uma vez)

```bash
# Docker rodando + Node 18+
pipx install strix-agent          # ou: curl -sSL https://strix.ai/install | bash
```

## 2. Configurar

No Lovable, cadastre o secret `NEXUS_RUNNER_TOKEN` (um texto longo e aleatório). Na máquina do runner:

```bash
export NEXUS_URL="https://SEU-APP.lovable.app"
export NEXUS_RUNNER_TOKEN="o mesmo texto do secret"
export STRIX_LLM="..."      # modelo de IA do Strix (veja docs.strix.ai)
export LLM_API_KEY="..."    # chave desse modelo
export STRIX_MAX_BUDGET="0.01"   # opcional: teto de gasto do Strix
```

Use um modelo **gratuito** no Strix se não quiser gastar nada.

## 3. Rodar

```bash
node tools/strix-runner/runner.mjs
```

Ele verifica a fila a cada 15 s. Quando houver pentest, roda `strix -n --target <alvo> --scan-mode <modo>`
e manda o relatório (pasta `strix_runs/`) para a Nexus. O resultado aparece no Security Lab.

Códigos de saída do Strix: `0` sem achados, `2` encontrou vulnerabilidades, `1` erro.
