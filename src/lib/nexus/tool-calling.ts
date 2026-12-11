import { z } from "zod";

const functionSchema = z.object({
  name: z.string().min(1).max(128),
  description: z.string().optional(),
  parameters: z.record(z.unknown()).optional(),
}).passthrough();
export const toolsSchema = z.array(z.object({ type: z.literal("function"), function: functionSchema }).passthrough()).max(128);
export const toolChoiceSchema = z.union([
  z.enum(["auto", "none", "required"]),
  z.object({ type: z.literal("function"), function: z.object({ name: z.string().min(1) }).passthrough() }).passthrough(),
]);
export type Tool = z.infer<typeof toolsSchema>[number];
export type ToolChoice = z.infer<typeof toolChoiceSchema>;
export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type Usage = { prompt_tokens: number; completion_tokens: number; total_tokens: number };
export const chatBodySchema = z.object({
  messages: z.array(z.object({
    role: z.enum(["system", "user", "assistant", "tool"]),
    content: z.union([z.string(), z.null(), z.array(z.unknown())]).optional(),
    tool_calls: z.array(z.object({ id: z.string().min(1), type: z.literal("function"), function: z.object({ name: z.string().min(1), arguments: z.string() }).passthrough() }).passthrough()).optional(),
    tool_call_id: z.string().min(1).optional(),
  }).passthrough().superRefine((m, ctx) => {
    if (m.role === "tool" && (!m.tool_call_id || m.content == null)) ctx.addIssue({ code: "custom", message: "tool messages require tool_call_id and content" });
    if (m.content == null && !(m.role === "assistant" && m.tool_calls?.length)) ctx.addIssue({ code: "custom", message: "content required unless assistant has tool_calls" });
  })).min(1),
  tools: toolsSchema.optional(),
  tool_choice: toolChoiceSchema.optional(),
}).passthrough().superRefine((b, ctx) => {
  const choice = b.tool_choice;
  if ((choice === "required" || typeof choice === "object") && !b.tools?.length) ctx.addIssue({ code: "custom", message: "tool_choice requires tools" });
  if (typeof choice === "object" && !b.tools?.some(t => t.function.name === choice.function.name)) ctx.addIssue({ code: "custom", message: "tool_choice function not present in tools" });
});

export function hasToolContext(req: { tools?: Tool[]; tool_choice?: ToolChoice; messages: { role: string; tool_calls?: unknown[] }[] }) {
  return Boolean(req.tools?.length || req.tool_choice || req.messages.some(m => m.role === "tool" || m.tool_calls?.length));
}

export function normalizeCompletion(raw: any, req: { messages: unknown[]; tools?: Tool[]; tool_choice?: ToolChoice }) {
  const choice = raw?.choices?.[0];
  const message = choice?.message ?? {};
  const calls: ToolCall[] = (message.tool_calls ?? []).map((call: any) => {
    const args = typeof call.function?.arguments === "string" ? call.function.arguments : JSON.stringify(call.function?.arguments ?? {});
    JSON.parse(args);
    if (!call.function?.name || call.type !== "function") throw new Error("Invalid upstream tool call");
    if (req.tools?.length && !req.tools.some(t => t.function.name === call.function.name)) throw new Error("Upstream returned an undeclared tool");
    return { ...call, id: call.id || `call_${crypto.randomUUID()}`, type: "function", function: { ...call.function, arguments: args } };
  });
  if (req.tool_choice === "none" && calls.length) throw new Error("Upstream ignored tool_choice none");
  if ((req.tool_choice === "required" || typeof req.tool_choice === "object") && !calls.length) throw new Error("Upstream ignored required tool_choice");
  const namedChoice = typeof req.tool_choice === "object" ? req.tool_choice.function.name : null;
  if (namedChoice && calls.some(c => c.function.name !== namedChoice)) throw new Error("Upstream ignored named tool_choice");
  const text = typeof message.content === "string" ? message.content : "";
  const prompt = Math.ceil(JSON.stringify({ messages: req.messages, tools: req.tools }).length / 4);
  const completion = Math.ceil((text.length + JSON.stringify(calls).length) / 4);
  const usage: Usage = {
    prompt_tokens: raw?.usage?.prompt_tokens ?? prompt,
    completion_tokens: raw?.usage?.completion_tokens ?? completion,
    total_tokens: raw?.usage?.total_tokens ?? ((raw?.usage?.prompt_tokens ?? prompt) + (raw?.usage?.completion_tokens ?? completion)),
  };
  return { text, toolCalls: calls, finishReason: calls.length ? "tool_calls" : (choice?.finish_reason ?? "stop"), usage };
}
