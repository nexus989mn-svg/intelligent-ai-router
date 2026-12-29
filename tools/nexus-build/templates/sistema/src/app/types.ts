// Formato do sistema que a Nexus monta (src/app/app.json). A IA só DESCREVE: dados, visual, painel e telas.
// Banco (SQL com RLS), componentes e validação são da Nexus. Ver tools/nexus-build/engine-app.mjs.
export type FieldType = "text" | "longtext" | "number" | "money" | "date" | "datetime" | "boolean" | "select" | "email" | "phone" | "ref";
export type Field = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  ref?: string;
  list?: boolean;
  search?: boolean;
};
export type Access = "own" | "team" | "admin_write";
export type View = "table" | "cards" | "board" | "calendar";
export type IconName =
  | "home" | "users" | "user" | "box" | "cart" | "calendar" | "clipboard" | "wrench" | "truck" | "cash" | "chart" | "tag"
  | "star" | "file" | "building" | "scissors" | "heart" | "cake" | "car" | "phone" | "mail" | "settings" | "book" | "briefcase"
  | "store" | "utensils" | "dumbbell" | "stethoscope" | "paw" | "graduation" | "shield" | "map" | "layers" | "clock" | "receipt" | "ticket";
export type Entity = {
  key: string;
  label: string;
  singular: string;
  access: Access;
  fields: Field[];
  icon?: IconName;
  views?: View[];
  board?: string; // campo select que vira colunas do quadro
  calendar?: string; // campo de data da agenda
  samples?: Record<string, unknown>[]; // exemplos só para o modo demonstração
};
export type Widget =
  | { type: "kpi"; entity: string; kind: "count" | "sum"; field?: string; label: string }
  | { type: "line"; entity: string; field?: string; label: string }
  | { type: "bars"; entity: string; by: string; field?: string; label: string }
  | { type: "donut"; entity: string; by: string; label: string }
  | { type: "ranking"; entity: string; by: string; field?: string; label: string }
  | { type: "agenda"; entity: string; label: string }
  | { type: "recent"; entity: string; label: string };
export type Design = {
  mode: "dark" | "light";
  accent: string;
  font: string;
  radius: number;
  density: "compact" | "comfortable";
  style: "solid" | "glass" | "minimal" | "vivid";
  layout: "sidebar" | "topbar";
  form: "drawer" | "modal" | "page";
  /** V59.4: sistema copiado pelo link — cores medidas no original */
  copied?: boolean;
  palette?: Partial<Record<"bg" | "surface" | "text" | "muted" | "line" | "side" | "sideText", string>>;
};
export type CustomPage = { key: string; label: string; icon?: IconName; component: string };
export type AppSpec = {
  app: { name: string; tagline: string };
  theme: Design;
  entities: Entity[];
  dashboard: { widgets: Widget[] };
  pages?: CustomPage[];
  /** V63.5: tela inicial (chave de uma tela sob medida ou cadastro). Sem painel, o app abre nela. */
  home?: string;
};
export type Row = Record<string, unknown> & { id: string; created_at?: string };
