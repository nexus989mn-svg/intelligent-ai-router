// Sessão do WhatsApp Web guardada FORA do servidor (no banco da Nexus, cifrada).
// O disco do Render é apagado quando ele reinicia; com isso o número reconecta sozinho, sem QR.
import { BufferJSON, initAuthCreds } from "baileys";

/** Estado de autenticação do Baileys guardado num objeto JSON (credenciais + chaves). */
export function remoteAuthState(serialized, onChange) {
  const data = serialized ? JSON.parse(serialized, BufferJSON.reviver) : { creds: initAuthCreds(), keys: {} };
  data.keys ??= {};
  let timer = null;
  // salva agrupado (muitas chaves mudam juntas): no máximo 1 envio a cada 2 s
  const persist = () => {
    clearTimeout(timer);
    timer = setTimeout(() => onChange(JSON.stringify(data, BufferJSON.replacer)), 2000);
  };
  const state = {
    creds: data.creds,
    keys: {
      get: async (type, ids) => {
        const out = {};
        for (const id of ids) {
          const v = data.keys[type]?.[id];
          if (v !== undefined) out[id] = v;
        }
        return out;
      },
      set: async (items) => {
        for (const type of Object.keys(items)) {
          data.keys[type] ??= {};
          for (const [id, v] of Object.entries(items[type])) {
            if (v == null) delete data.keys[type][id];
            else data.keys[type][id] = v;
          }
        }
        persist();
      },
    },
  };
  return {
    state,
    saveCreds: async () => persist(),
    flush: () => {
      clearTimeout(timer);
      return JSON.stringify(data, BufferJSON.replacer);
    },
  };
}
