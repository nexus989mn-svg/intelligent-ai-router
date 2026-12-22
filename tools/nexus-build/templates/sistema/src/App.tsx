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

// Rotas montadas a partir do app.json: painel, telas de cada cadastro (formulário por cima ou em página) e telas sob medida.
export default function App() {
  document.title = spec.app.name;
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "") || "/"}>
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
