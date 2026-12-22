import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { entityOf, normalize, rowTitle, validate } from "../app/spec";
import { get, remove, save } from "../app/store";
import type { Entity, Field } from "../app/types";
import { Skeleton, useToast } from "../ui/bits";
import { Icon } from "../ui/Icon";
import { useRefRows } from "./Lista";

/** Formulário de qualquer entidade (usado no painel lateral, na janela ou em página). */
export function FormBody({ e, id, onDone }: { e: Entity; id?: string; onDone: () => void }) {
  const editing = id && id !== "novo" ? id : undefined;
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!editing);
  const [confirmDel, setConfirmDel] = useState(false);
  const refRows = useRefRows(e.fields.filter((f) => f.type === "ref").map((f) => f.ref!));
  const toast = useToast();

  useEffect(() => {
    if (!editing) return;
    get(e.key, editing).then(
      (r) => {
        if (r) setValues(r);
        setLoaded(true);
      },
      (err) => setFail((err as Error).message),
    );
  }, [e.key, editing]);
  const set = (k: string, v: unknown) => setValues((s) => ({ ...s, [k]: v }));

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const errs = validate(e, values);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setFail(null);
    try {
      await save(e.key, normalize(e, values), editing);
      toast(editing ? "Alterações salvas" : `${e.singular} cadastrado`);
      onDone();
    } catch (err) {
      setFail((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function del() {
    if (!editing) return;
    if (!confirmDel) return setConfirmDel(true);
    try {
      await remove(e.key, editing);
      toast(`${e.singular} excluído`);
      onDone();
    } catch (err) {
      setFail((err as Error).message);
    }
  }

  const input = (f: Field) => {
    const v = values[f.key];
    const common = { id: `f-${f.key}`, "aria-invalid": Boolean(errors[f.key]), "aria-describedby": errors[f.key] ? `e-${f.key}` : undefined };
    switch (f.type) {
      case "longtext": return <textarea {...common} rows={4} value={String(v ?? "")} onChange={(x) => set(f.key, x.target.value)} />;
      case "number": return <input {...common} type="number" inputMode="decimal" value={v === undefined || v === null ? "" : String(v)} onChange={(x) => set(f.key, x.target.value)} />;
      case "money":
        return (
          <span className="affix"><i>R$</i><input {...common} type="number" inputMode="decimal" step="0.01" min="0" value={v === undefined || v === null ? "" : String(v)} onChange={(x) => set(f.key, x.target.value)} /></span>
        );
      case "date": return <input {...common} type="date" value={String(v ?? "").slice(0, 10)} onChange={(x) => set(f.key, x.target.value)} />;
      case "datetime": return <input {...common} type="datetime-local" value={String(v ?? "").slice(0, 16)} onChange={(x) => set(f.key, x.target.value)} />;
      case "boolean":
        return (
          <span className="switch">
            <input {...common} type="checkbox" role="switch" checked={Boolean(v)} onChange={(x) => set(f.key, x.target.checked)} />
            <i aria-hidden="true" />
          </span>
        );
      case "email": return <input {...common} type="email" autoComplete="email" value={String(v ?? "")} onChange={(x) => set(f.key, x.target.value)} />;
      case "phone": return <input {...common} type="tel" autoComplete="tel" placeholder="(11) 90000-0000" value={String(v ?? "")} onChange={(x) => set(f.key, x.target.value)} />;
      case "select":
        return (
          <select {...common} value={String(v ?? "")} onChange={(x) => set(f.key, x.target.value)}>
            <option value="">Escolha…</option>
            {f.options?.map((o) => <option key={o}>{o}</option>)}
          </select>
        );
      case "ref": {
        const re = entityOf(f.ref);
        const rows = (f.ref && refRows[f.ref]) || [];
        return (
          <select {...common} value={String(v ?? "")} onChange={(x) => set(f.key, x.target.value)}>
            <option value="">{rows.length ? "Escolha…" : `Cadastre ${re?.label.toLowerCase() ?? "antes"}`}</option>
            {re && rows.map((r) => <option key={r.id} value={r.id}>{rowTitle(re, r)}</option>)}
          </select>
        );
      }
      default: return <input {...common} type="text" value={String(v ?? "")} onChange={(x) => set(f.key, x.target.value)} />;
    }
  };

  if (!loaded)
    return (
      <div className="form-grid">
        {e.fields.slice(0, 4).map((f) => <Skeleton key={f.key} h={64} />)}
      </div>
    );
  return (
    <form className="form-grid" onSubmit={submit} noValidate>
      {e.fields.map((f) => (
        <label key={f.key} htmlFor={`f-${f.key}`} className={`field${f.type === "longtext" ? " span-2" : ""}${f.type === "boolean" ? " field-inline" : ""}`}>
          <span className="field-label">{f.label}{f.required ? <b aria-hidden="true"> *</b> : ""}</span>
          {input(f)}
          {errors[f.key] && <small id={`e-${f.key}`} className="error">{errors[f.key]}</small>}
        </label>
      ))}
      {fail && <p className="error span-2" role="alert">Não salvou: {fail}</p>}
      <div className="actions span-2">
        <button className="btn" disabled={busy}><Icon name="check" size={18} />{busy ? "Salvando…" : "Salvar"}</button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>Cancelar</button>
        {editing && (
          <button type="button" className={`btn ${confirmDel ? "btn-danger" : "btn-ghost danger-text"}`} onClick={del} onBlur={() => setConfirmDel(false)}>
            <Icon name="trash" size={18} />{confirmDel ? "Confirmar exclusão" : "Excluir"}
          </button>
        )}
      </div>
    </form>
  );
}

/** Formulário em página inteira (quando a descrição pede form: "page"). */
export default function Formulario() {
  const { entity, id } = useParams();
  const e = entityOf(entity);
  const nav = useNavigate();
  if (!e) return <Navigate to="/" replace />;
  const editing = id && id !== "novo";
  return (
    <section className="page page-narrow">
      <header className="page-head">
        <div>
          <p className="eyebrow"><Link to={`/${e.key}`}>{e.label}</Link></p>
          <h1>{editing ? `Editar ${e.singular.toLowerCase()}` : `Novo ${e.singular.toLowerCase()}`}</h1>
        </div>
      </header>
      <div className="card">
        <FormBody e={e} id={id} onDone={() => nav(`/${e.key}`)} />
      </div>
    </section>
  );
}
