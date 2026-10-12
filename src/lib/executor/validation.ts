// Nexus Executor — validação de entrada da API.
import { z } from "zod";
import { EXECUTOR_ACTIONS } from "./types";

export const CustomerSchema = z
  .object({
    name: z.string().min(2).max(120).optional(),
    phone: z.string().min(8).max(30).optional(),
    email: z.string().email().max(160).optional(),
    notes: z.string().max(1000).optional(),
  })
  .passthrough();

export const CreateTaskSchema = z.object({
  /** Aceita o UUID interno, o slug ou o nome exato cadastrado da empresa. */
  company_id: z.string().trim().min(1).max(160),
  website_id: z.string().uuid().optional(),
  website_url: z.string().url().max(1000).nullable().optional(),
  action: z.enum(EXECUTOR_ACTIONS).default("book"),
  service: z.string().max(160).nullable().optional(),
  date: z.string().max(40).nullable().optional(),
  time: z.string().max(20).nullable().optional(),
  customer: CustomerSchema.default({}),
  instructions: z.string().max(2000).nullable().optional(),
  callback_url: z.string().url().max(500).nullable().optional(),
  conversation_id: z.string().max(120).nullable().optional(),
  /** Idioma de quem chamou (pt-BR | en | es). */
  language: z.string().max(20).nullable().optional(),
});

export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;

export const CallbackSchema = z.object({
  status: z.string().min(3).max(40).optional(),
  current_action: z.string().max(200).nullable().optional(),
  current_url: z.string().max(1000).nullable().optional(),
  live_url: z.string().max(500).nullable().optional(),
  browser_session_id: z.string().max(120).nullable().optional(),
  evidence: z.record(z.any()).nullable().optional(),
  result: z.record(z.any()).nullable().optional(),
  error: z.string().max(4000).nullable().optional(),
});

export const LogSchema = z.object({
  level: z.enum(["debug", "info", "warn", "error"]).default("info"),
  message: z.string().min(1).max(4000),
  action: z.string().max(200).nullable().optional(),
  metadata: z.record(z.any()).nullable().optional(),
});

export const ScreenshotSchema = z.object({
  label: z.string().max(120).nullable().optional(),
  /** PNG/JPEG em base64 (sem prefixo data:). */
  data_base64: z.string().min(64),
});

/** Normaliza telefone para dígitos (mantém + inicial). */
export function normalizePhone(v?: string): string | undefined {
  if (!v) return undefined;
  const trimmed = v.trim();
  const plus = trimmed.startsWith("+") ? "+" : "";
  const digits = trimmed.replace(/\D/g, "");
  return digits ? plus + digits : undefined;
}
