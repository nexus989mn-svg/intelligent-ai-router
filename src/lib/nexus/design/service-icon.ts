/** Original small line symbols selected by the actual subject, never by row position. */
export function serviceIcon(subject: string, niche: string, x: number, y: number, size: number, stroke: string): string {
  const value = subject.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const area = niche.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const scissors = '<circle cx="5" cy="17" r="3"/><circle cx="5" cy="7" r="3"/><path d="m7 9 13 11M7 15 20 4M11 12h1"/>';
  const razor = '<path d="M2 9h12q2 0 2 2v1H4q-2 0-2-2z"/><circle cx="16" cy="11" r="1"/><path d="m17 11 5-4v2l-5 4"/>';
  let paths = "";
  if (/sobrancelh|brow|ceja/.test(value)) {
    paths = '<path d="M3 9q9-6 18 0"/><path d="M4 15q8 6 16 0-8-6-16 0z"/><circle cx="12" cy="15" r="2"/>';
  } else if (/pigment|tintura|color|dye|tinte|luzes|mecha|highlight|reflejo|reflexo|platin|nevou|frost/.test(value)) {
    paths = /nevou|platin|frost/.test(value)
      ? '<path d="M12 2v20M3 7l18 10M21 7 3 17"/><path d="m9 3 3 2 3-2M9 21l3-2 3 2"/>'
      : '<path d="M12 3q6 8 6 12a6 6 0 0 1-12 0q0-4 6-12z"/><path d="M9 15a3 3 0 0 0 3 3"/>';
  } else if (/progressiv|alisa|relax|hidrat|keratin|botox|straighten|treatment|tratamiento/.test(value)) {
    paths = '<path d="M5 3v18M10 3v18M15 3v18M20 3v18"/><path d="M3 8q2-2 4 0t4 0 4 0 4 0 4 0" opacity=".6"/>';
  } else if (/navalh|razor|navaja|pezinho|pe zinho|acabamento|contorno|alinhamento|lineup|perfilado/.test(value)) {
    paths = razor;
  } else if (/barba|beard|afeitado/.test(value)) {
    paths = '<path d="M5 4v6q0 8 7 11 7-3 7-11V4"/><path d="M8 12q4 2 8 0M9 4v4M15 4v4"/>';
    if (/corte|cabelo|hair|cabello|\+/.test(value)) paths += '<circle cx="21" cy="4" r="1.5"/>';
  } else if (/infantil|kids|crianca|nino|child/.test(value)) {
    paths = '<circle cx="12" cy="13" r="7"/><circle cx="9.5" cy="12" r=".8"/><circle cx="14.5" cy="12" r=".8"/><path d="M9.5 15.5q2.5 2 5 0M8 6q4-4 8 0"/>';
  } else if (/desenho|design|freestyle|risco|tribal/.test(value)) {
    paths = '<path d="m3 21 3-1 13-13-2-2L4 18z"/><path d="m15 5 2 2M3 12q4-6 8-2t8-4"/>';
  } else if (/degrad|fade|disfarc|low|mid|high/.test(value)) {
    paths = '<rect x="4" y="3" width="16" height="4" rx="1"/><rect x="4" y="10" width="16" height="4" rx="1" opacity=".6"/><rect x="4" y="17" width="16" height="4" rx="1" opacity=".3"/>';
  } else if (/maquina|clipper|maquinin/.test(value)) {
    paths = '<rect x="7" y="7" width="10" height="15" rx="3"/><path d="M6 4h12M7 2v2M10 2v2M13 2v2M16 2v2M7 7h10"/>';
  } else if (/corte|haircut|cabelo|cabello|peluquer|social|tesoura/.test(value)) {
    paths = scissors;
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
  } else if (/limpeza|clean|lavado|lavagem|pele|skin|facial/.test(value)) {
    paths = '<path d="m12 2 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM20 17v5M18 19h4"/>';
  } else if (/estet|beleza|beauty/.test(value + area)) {
    paths = '<path d="M2 13q10-12 20 0-10 12-20 0zM4 6q8-5 16 0"/><circle cx="12" cy="13" r="3"/>';
  } else if (/barbear|barber|sal[aã]o|cabelei/.test(area)) {
    paths = scissors;
  }
  return paths ? `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths}</g>` : "";
}
