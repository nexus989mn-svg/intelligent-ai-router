/** Entregar o ZIP não significa que as verificações passaram. */
export function buildDeliveryState(ok: boolean, error: string) {
  return {
    status: ok ? "succeeded" : "failed",
    stage: ok ? "pronto" : "correção pendente",
    error: ok ? null : (error.trim().slice(0, 1000) || "O projeto não passou nas verificações. Consulte a linha do tempo."),
  };
}