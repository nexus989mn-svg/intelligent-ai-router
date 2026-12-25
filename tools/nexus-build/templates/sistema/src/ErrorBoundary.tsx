import { Component, type ReactNode } from "react";

/** Rede de segurança: se qualquer tela quebrar ao renderizar, mostra o erro em vez de deixar a página branca.
 *  Assim o dono (e a Nexus) sempre veem a causa, e dá para pedir a reconstrução. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: unknown) {
    // aparece no console da prévia e na conferência do build
    console.error("Erro ao renderizar o sistema:", error, info);
  }
  render() {
    if (this.state.error) {
      const msg = String(this.state.error?.stack || this.state.error?.message || this.state.error);
      return (
        <div
          role="alert"
          style={{
            boxSizing: "border-box",
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            justifyContent: "center",
            padding: "32px",
            background: "#0b1220",
            color: "#f8fafc",
            font: "14px/1.5 system-ui, sans-serif",
          }}
        >
          <h1 style={{ margin: 0, fontSize: 20 }}>A tela encontrou um erro</h1>
          <p style={{ margin: 0, color: "#94a3b8" }}>
            Copie a mensagem abaixo e mande no chat para a Nexus reconstruir:
          </p>
          <pre
            style={{
              margin: 0,
              maxWidth: "min(900px, 100%)",
              maxHeight: "50vh",
              overflow: "auto",
              whiteSpace: "pre-wrap",
              background: "#111c2e",
              border: "1px solid #ef4444",
              borderRadius: 10,
              padding: 14,
              color: "#fca5a5",
            }}
          >
            {msg}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}
