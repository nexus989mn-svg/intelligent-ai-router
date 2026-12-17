# OmniRoute para o Render grátis, com a memória guardada na Nexus.
# Usa a imagem oficial e só acrescenta o script que baixa/salva a pasta de dados.
FROM cheaperinference/omniroute:latest

# Render grátis tem 512 MB de RAM: limita o heap do Node para caber.
ENV OMNIROUTE_MEMORY_MB=320 \
    PORT=20128 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/app/data \
    REQUIRE_API_KEY=true

COPY --chown=node:node nexus-memory.mjs /app/nexus-memory.mjs

EXPOSE 20128
# O ENTRYPOINT da imagem oficial continua (ajusta memória e permissões) e chama isto:
CMD ["node", "/app/nexus-memory.mjs"]
