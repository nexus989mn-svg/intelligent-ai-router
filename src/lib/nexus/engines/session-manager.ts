// Session Manager — utilitários puros para ciclo de vida de sessões.
// Persistência real fica a cargo do consumidor (tabela nexus_sessions).

export interface SessionSnapshot {
  tool: string;
  profile: string;
  cookies?: unknown;
  storage?: unknown;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
  status?: "active" | "expired" | "needs_auth";
}

export function isExpired(s: SessionSnapshot, now = new Date()): boolean {
  if (!s.expiresAt) return false;
  return new Date(s.expiresAt).getTime() <= now.getTime();
}

export function needsAuth(s: SessionSnapshot): boolean {
  return s.status === "needs_auth" || isExpired(s);
}

export function touch(s: SessionSnapshot): SessionSnapshot {
  return { ...s, lastUsedAt: new Date().toISOString(), status: "active" };
}
