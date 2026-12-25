import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthProvider";
import { RequireAuth } from "./auth/RequireAuth";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Painel from "./pages/Painel";
import Lista from "./pages/Lista";
import Formulario from "./pages/Formulario";
import CustomPage from "./pages/Custom";
import { spec } from "./app/spec";
import { ToastProvider } from "./ui/bits";

// Endereço base real em que a prévia está sendo servida.
// O build fixa BASE_URL no caminho do job, mas o ajuste é servido no endereço fixo do projeto (id/chave da raiz).
// Se usássemos só BASE_URL, o roteador não acharia a rota no endereço servido e a tela ficava branca.
// Por isso descobrimos o base pela própria URL (/.../preview/<id>/<chave>/) e caímos em BASE_URL fora da prévia.
function liveBasename() {
  if (typeof window !== "undefined") {
    const m = window.location.pathname.match(/^(.*\/preview\/[^/]+\/[^/]+)(?:\/|$)/);
    if (m?.[1]) return m[1];
  }
  return import.meta.env.BASE_URL.replace(/\/$/, "") || "/";
}

// Rotas montadas a partir do app.json: painel, telas de cada cadastro (formulário por cima ou em página) e telas sob medida.
export default function App() {
  document.title = spec.app?.name ?? "Sistema";
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter basename={liveBasename()}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              element={
                <RequireAuth>
                  <Layout />
                </RequireAuth>
              }
            >
              <Route index element={<Painel />} />
              <Route path="p/:page" element={<CustomPage />} />
              <Route path=":entity" element={<Lista />} />
              <Route path=":entity/:id" element={spec.theme.form === "page" ? <Formulario /> : <Lista />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
