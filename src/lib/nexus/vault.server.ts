// V42 — cofre das chaves de cada usuário (IA e GitHub).
// AES-256-GCM com chave do servidor. A chave nunca volta para o navegador: a tela só vê os 4 últimos.
// Chave do cofre: NEXUS_VAULT_KEY (recomendado, 32+ caracteres). Sem ela, deriva da service role
// (versão "k0") para funcionar já; cada cifra guarda a versão para continuar lendo depois da troca.

const enc = new TextEncoder();
const dec = new TextDecoder();

function env(name: string): string | undefined {
  const rt = (globalThis as any).__nexusRuntimeEnvironment;
  return (rt && typeof rt[name] === "string" ? rt[name] : undefined) ?? process.env[name];
}

async function keyFor(version: "k1" | "k0") {
  const base = version === "k1" ? env("NEXUS_VAULT_KEY") : env("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || base.length < 16) throw new Error(version === "k1" ? "NEXUS_VAULT_KEY ausente" : "Cofre sem chave do servidor");
  const raw = await crypto.subtle.importKey("raw", enc.encode(base), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("nexus-vault-v42"), info: enc.encode(`user-secrets:${version}`) },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Cifra com a chave atual. Formato: versão.iv.cifra (base64). `bind` amarra a cifra ao dono (não dá para copiar para outra conta). */
export async function seal(plain: string, bind: string): Promise<string> {
  const version = env("NEXUS_VAULT_KEY") && env("NEXUS_VAULT_KEY")!.length >= 16 ? "k1" : "k0";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(bind) }, await keyFor(version), enc.encode(plain)));
  return `${version}.${b64(iv)}.${b64(ct)}`;
}

export async function open(sealed: string, bind: string): Promise<string> {
  const [version, iv, ct] = sealed.split(".");
  if ((version !== "k1" && version !== "k0") || !iv || !ct) throw new Error("Cifra inválida");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: enc.encode(bind) }, await keyFor(version), unb64(ct));
  return dec.decode(pt);
}

export const last4 = (s: string) => (s.length > 8 ? s.slice(-4) : "••••");

/** Amarração da cifra: dono + tipo + provedor (trocar a linha de conta ou de provedor invalida). */
export const bindOf = (userId: string, kind: string, slug: string) => `${userId}:${kind}:${slug}`;
