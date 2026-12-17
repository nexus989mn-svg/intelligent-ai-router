# OmniRoute para o Render grátis, com a memória guardada na Nexus.
# Usa a imagem oficial e só acrescenta o script que baixa/salva a pasta de dados.
FROM cheaperinference/omniroute:latest

# Render grátis tem 512 MB de RAM e não permite swap. Para caber:
# - heap do Node limitado (OMNIROUTE_MEMORY_MB);
# - geração jovem do V8 menor (--max-semi-space-size=2) = coleta de lixo mais frequente;
# - MALLOC_ARENA_MAX=2 evita que a memória nativa se espalhe em várias "arenas";
# - tarefas de fundo e cópias automáticas do SQLite desligadas (a memória fica na Nexus).
ENV OMNIROUTE_MEMORY_MB=320 \
    NODE_OPTIONS="--max-semi-space-size=2" \
    MALLOC_ARENA_MAX=2 \
    OMNIROUTE_DISABLE_BACKGROUND_SERVICES=true \
    DISABLE_SQLITE_AUTO_BACKUP=true \
    PORT=20128 \
    HOSTNAME=0.0.0.0 \
    DATA_DIR=/app/data \
    REQUIRE_API_KEY=true

COPY --chown=node:node nexus-memory.mjs /app/nexus-memory.mjs

EXPOSE 20128
# O ENTRYPOINT da imagem oficial continua (ajusta memória e permissões) e chama isto:
CMD ["node", "/app/nexus-memory.mjs"]
