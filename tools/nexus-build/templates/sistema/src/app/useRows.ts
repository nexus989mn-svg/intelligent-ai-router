import { useCallback, useEffect, useState } from "react";
import { list, onDemoChange } from "./store";
import type { Row } from "./types";

/** Carrega os registros de uma tabela (com estado de carregando e erro). */
export function useRows(table: string | undefined) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!table) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await list(table));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [table]);
  useEffect(() => {
    void load();
    return onDemoChange(() => void load());
  }, [load]);
  return { rows, loading, error, reload: load };
}
