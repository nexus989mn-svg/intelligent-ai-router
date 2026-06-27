// Knowledge Engine — facade sobre a Memória Central (tabela settings existente).
// NÃO altera o schema de settings; apenas usa um namespace de chave 'nexus.knowledge.*'.

export interface KnowledgeEntry<T = unknown> {
  key: string;
  value: T;
}

export function knowledgeKey(topic: string): string {
  return `nexus.knowledge.${topic.replace(/[^a-zA-Z0-9_.-]/g, "_")}`;
}

// Helpers puros — leitura/escrita real fica no consumidor (server fn admin).
export function packKnowledge<T>(topic: string, value: T): KnowledgeEntry<T> {
  return { key: knowledgeKey(topic), value };
}
