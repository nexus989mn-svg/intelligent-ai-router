/** Original small line symbols selected by the actual subject, never by row position. */
export function serviceIcon(subject: string, niche: string, x: number, y: number, size: number, stroke: string): string {
  const value = subject.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const area = niche.toLowerCase();
  let paths = "";
  if (/barba|beard|afeitado/.test(value)) {
    paths = '<path d="m4 16 12-12 4 4-12 12H4zM13 7l4 4M5 17l2 2"/><path d="M15 3h4l2 2v4"/>';
    if (/corte|hair|cabello/.test(value)) paths += '<circle cx="4" cy="5" r="2"/><path d="m6 6 4 4"/>';
  } else if (/corte|haircut|cabello|peluquer/.test(value) || /barbear/.test(area)) {
    paths = '<circle cx="5" cy="17" r="3"/><circle cx="5" cy="7" r="3"/><path d="m7 9 13 11M7 15 20 4M11 12h1"/>';
  } else if (/unha|manicur|pedicur|nail/.test(value)) {
    paths = '<rect x="7" y="8" width="10" height="13" rx="3"/><path d="M9 8V3h6v5M10 12v5"/>';
  } else if (/pizza/.test(value) || /pizza/.test(area)) {
    paths = '<path d="M3 4q9-4 18 0L12 22zM4 7q8-3 16 0"/><circle cx="10" cy="11" r="1.5"/><circle cx="14" cy="15" r="1"/>';
  } else if (/cafe|coffee|cappucc|espresso/.test(value)) {
    paths = '<path d="M3 9h13v7a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM16 10h2a3 3 0 0 1 0 6h-2M7 2v3M12 2v3"/>';
  } else if (/dente|dental|odonto/.test(value + area)) {
    paths = '<path d="M5 3q-4 4 0 12l2 6q2 1 3-5 2-5 4 0 1 6 3 5l2-6q4-8 0-12-3-2-7 1-4-3-7-1z"/>';
  } else if (/pet|banho|tosa|groom|veterin/.test(value + area)) {
    paths = '<ellipse cx="12" cy="16" rx="5" ry="4"/><ellipse cx="4" cy="9" rx="2" ry="3"/><ellipse cx="10" cy="5" rx="2" ry="3"/><ellipse cx="16" cy="5" rx="2" ry="3"/><ellipse cx="21" cy="10" rx="2" ry="3"/>';
  } else if (/academia|fitness|treino|training/.test(value + area)) {
    paths = '<path d="M7 12h10M3 7v10M7 5v14M17 5v14M21 7v10M3 12h4M17 12h4"/>';
  } else if (/limpeza|clean|lavado|lavagem/.test(value)) {
    paths = '<path d="m12 2 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM20 17v5M18 19h4"/>';
  } else if (/sobrancelh|brow|ceja|estet|beleza|beauty|pigment/.test(value + area)) {
    paths = '<path d="M2 13q10-12 20 0-10 12-20 0zM4 6q8-5 16 0"/><circle cx="12" cy="13" r="3"/>';
  }
  return paths ? `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths}</g>` : "";
}