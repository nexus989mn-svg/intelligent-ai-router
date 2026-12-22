import { Component, type ReactNode } from "react";
import { custom } from "./custom";

/** Seção com componente aprendido. Se ele falhar, some sozinho e o resto do site continua de pé. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn("componente aprendido falhou:", err);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function CustomSection({ id, component, props }: { id: string; component: string; props?: Record<string, unknown> }) {
  const C = custom[component];
  if (!C) return null;
  return (
    <section id={id} className="kit-custom">
      <Guard>
        <C {...(props ?? {})} />
      </Guard>
    </section>
  );
}
