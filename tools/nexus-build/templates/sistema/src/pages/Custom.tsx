import { Component, type ReactNode } from "react";
import { Navigate, useParams } from "react-router-dom";
import { spec } from "../app/spec";
import { pages } from "../custom";
import { Empty } from "../ui/bits";

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <div className="card"><Empty title="Esta tela não carregou" text="O resto do sistema continua funcionando." /></div> : this.props.children;
  }
}

export default function CustomPage() {
  const { page } = useParams();
  const meta = spec.pages?.find((p) => p.key === page);
  const C = meta ? pages[meta.component] : undefined;
  if (!meta || !C) return <Navigate to="/" replace />;
  return (
    <section className="page">
      <header className="page-head"><h1>{meta.label}</h1></header>
      <Guard><C /></Guard>
    </section>
  );
}
