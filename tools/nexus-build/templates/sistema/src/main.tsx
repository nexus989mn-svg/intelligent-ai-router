import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./ErrorBoundary";
import "./styles.css";

const rootEl = document.getElementById("root")!;
ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);

// Rede de segurança final: se, depois de montar, nada visível apareceu (rota não bateu, render vazio…),
// mostra um aviso em vez de deixar a tela branca muda. Só age quando o #root está mesmo vazio.
setTimeout(() => {
  try {
    const visible = rootEl.innerText.trim().length > 0 || rootEl.querySelector("img,svg,canvas,input,button,a");
    if (!visible) {
      rootEl.innerHTML =
        '<div role="alert" style="box-sizing:border-box;min-height:100vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:32px;background:#0b1220;color:#f8fafc;font:15px/1.6 system-ui,sans-serif">' +
        "A tela não carregou. Peça para a Nexus reconstruir este sistema." +
        "</div>";
    }
  } catch {
    /* nunca deixa o aviso quebrar a página */
  }
}, 2500);
