import { afterEach, describe, expect, it, vi } from "vitest";
import { chatBodySchema, normalizeCompletion, type ToolChoice } from "./tool-calling";
import { callProvider, type ChatRequest } from "./adapters";
const tools = [{ type: "function" as const, function: { name: "pegar_hora", description: "Retorna a hora atual", parameters: { type: "object", properties: {}, additionalProperties: false } } }];
const call = { id: "call_hora", type: "function", function: { name: "pegar_hora", arguments: "{}" } };
const usage = { prompt_tokens: 12, completion_tokens: 7, total_tokens: 19 };
const raw = { choices: [{ message: { role: "assistant", content: null, tool_calls: [call] }, finish_reason: "tool_calls" }], usage };
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("OpenAI tools", () => {
  it.each(["auto", "none", "required", { type: "function", function: { name: "pegar_hora" } }] as ToolChoice[])("accepts choice %j without changing tools", tool_choice => {
    const body = { messages: [{ role: "user", content: "Que horas são?" }], tools, tool_choice };
    expect(chatBodySchema.parse(body)).toEqual(body);
  });
  it("keeps assistant calls and tool results in order", () => {
    const messages = [{ role: "user", content: "Hora?" }, { role: "assistant", content: null, tool_calls: [call] }, { role: "tool", tool_call_id: "call_hora", content: '{"hora":"12:00"}' }];
    expect(chatBodySchema.parse({ messages, tools }).messages).toEqual(messages);
  });
  it("rejects tool results without an id", () => expect(chatBodySchema.safeParse({ messages: [{ role: "tool", content: "12:00" }] }).success).toBe(false));
  it("returns required calls and exact upstream usage", () => {
    const result = normalizeCompletion(raw, { messages: [], tools, tool_choice: "required" });
    expect(result.toolCalls).toEqual([call]);
    expect(result.finishReason).toBe("tool_calls");
    expect(result.usage).toEqual(usage);
    expect(JSON.parse(result.toolCalls[0]?.function.arguments ?? "null")).toEqual({});
  });
  it("serializes object arguments as valid JSON", () => {
    const result = normalizeCompletion({ choices: [{ message: { tool_calls: [{ ...call, function: { name: "pegar_hora", arguments: { zona: "UTC" } } }] } }] }, { messages: [], tools });
    expect(result.toolCalls[0]?.function.arguments).toBe('{"zona":"UTC"}');
  });
  it("does not accept required calls silently dropped by a provider", () => expect(() => normalizeCompletion({ choices: [{ message: { content: "12:00" } }] }, { messages: [], tools, tool_choice: "required" })).toThrow());
  it("provides all usage fields if provider omitted usage", () => {
    const result = normalizeCompletion({ choices: [{ message: { content: "OK" } }] }, { messages: [{ role: "user", content: "oi" }] });
    expect(result.usage.prompt_tokens).toBeGreaterThan(0);
    expect(result.usage.total_tokens).toBe(result.usage.prompt_tokens + result.usage.completion_tokens);
  });
  it.each(["groq", "gemini", "mistral"])("passes tools and history unchanged to %s", async slug => {
    vi.stubEnv("TEST_KEY", "test-only");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(raw), { status: 200 })); vi.stubGlobal("fetch", fetchMock);
    const req: ChatRequest = { messages: [{ role: "assistant", content: null, tool_calls: [{ ...call, type: "function" }] }, { role: "tool", content: "12:00", tool_call_id: call.id }], tools, tool_choice: "required" };
    const result = await callProvider({ slug, base_url: "https://provider.test/v1beta", default_model: "test-model", secret_name: "TEST_KEY" }, req);
    const sent = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body ?? "{}");
    expect(sent.tools).toEqual(tools); expect(sent.tool_choice).toBe("required"); expect(sent.messages).toEqual(req.messages);
    expect(result.ok && result.finishReason).toBe("tool_calls");
    if (slug === "gemini") expect(fetchMock.mock.calls[0]?.[0]).toBe("https://provider.test/v1beta/openai/chat/completions");
  });
});
