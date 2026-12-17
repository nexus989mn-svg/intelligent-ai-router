// Compara versões semver simples (puro).
function parse(v: string): [number, number, number] | null {
  const m = v
    .trim()
    .replace(/^[^\d]*/, "")
    .match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

/** Tamanho do salto até a versão mais nova, ou null se já está em dia. */
export function compareVersions(
  current: string,
  latest: string,
): "major" | "minor" | "patch" | null {
  const a = parse(current);
  const b = parse(latest);
  if (!a || !b || /-/.test(latest)) return null;
  if (b[0] > a[0]) return "major";
  if (b[0] < a[0]) return null;
  if (b[1] > a[1]) return "minor";
  if (b[1] < a[1]) return null;
  if (b[2] > a[2]) return "patch";
  return null;
}
