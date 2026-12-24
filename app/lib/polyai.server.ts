// Thin client for the PolyAI Agents API and Chat API.
// Docs: https://docs.poly.ai/api-reference/agents/introduction
//       https://docs.poly.ai/api-reference/chat
// Every merchant gets their own agent inside TalkCX's PolyAI workspace,
// duplicated from a template agent that Barny maintains in Agent Studio.

const AGENTS_BASE =
  process.env.POLY_AGENTS_API_BASE || "https://api.uk.poly.ai";
const CHAT_BASE =
  process.env.POLY_CHAT_API_BASE || "https://api.uk-1.platform.polyai.app";

function apiKey() {
  const key = process.env.POLY_API_KEY;
  if (!key) throw new Error("POLY_API_KEY is not set");
  return key;
}

// The Chat API uses its own key and a connector token (sent as X-TOKEN),
// both issued by PolyAI. Falls back to the Agents key if no chat key is set.
function chatHeaders(connectorToken?: string | null): Record<string, string> {
  const key = process.env.POLY_CHAT_API_KEY || process.env.POLY_API_KEY;
  if (!key) throw new Error("POLY_CHAT_API_KEY is not set");
  const token = connectorToken || process.env.POLY_CHAT_CONNECTOR_TOKEN;
  return { "X-API-KEY": key, ...(token ? { "X-TOKEN": token } : {}) };
}

// CHAT_MODE=mock answers storefront chat with canned replies, so the widget
// and app proxy can be tested before PolyAI issues the chat key.
export const chatIsMocked = () => process.env.CHAT_MODE === "mock";

export class PolyApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: string,
  ) {
    super(message);
  }
}

async function call<T>(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "X-API-KEY": extraHeaders["X-API-KEY"] ?? apiKey(),
      "Content-Type": "application/json",
      Accept: "application/json",
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new PolyApiError(
      `PolyAI ${method} ${path} failed with ${res.status}`,
      res.status,
      text.slice(0, 1000),
    );
  }
  return (text ? JSON.parse(text) : {}) as T;
}

const agents = <T>(method: string, path: string, body?: unknown) =>
  call<T>(AGENTS_BASE, method, path, body);

export interface AgentSummary {
  accountId: string;
  agentId: string;
  agentName: string;
}

export function duplicateAgent(templateAgentId: string, newAgentName: string) {
  return agents<AgentSummary>(
    "POST",
    `/v1/agents/${encodeURIComponent(templateAgentId)}/duplicate`,
    { newAgentName: newAgentName.slice(0, 100) },
  );
}

export function deleteAgent(agentId: string) {
  return agents<unknown>("DELETE", `/v1/agents/${encodeURIComponent(agentId)}`);
}

export function createBranch(agentId: string, branchName: string) {
  return agents<{ branchId: string }>(
    "POST",
    `/v1/agents/${encodeURIComponent(agentId)}/branches`,
    { branchName },
  );
}

export function mergeBranch(agentId: string, branchId: string, message: string) {
  return agents<unknown>(
    "POST",
    `/v1/agents/${encodeURIComponent(agentId)}/branches/${encodeURIComponent(branchId)}/merge`,
    { deploymentMessage: message },
  );
}

export function createKnowledgeTopic(
  agentId: string,
  branchId: string,
  topic: { name: string; content: string; exampleQueries?: string[] },
) {
  return agents<{ id: string }>(
    "POST",
    `/v1/agents/${encodeURIComponent(agentId)}/branches/${encodeURIComponent(branchId)}/knowledge-base/topics`,
    {
      name: topic.name.slice(0, 200),
      content: topic.content,
      isActive: true,
      ...(topic.exampleQueries?.length
        ? { exampleQueries: { queries: topic.exampleQueries.slice(0, 100) } }
        : {}),
    },
  );
}

export function patchBehavior(agentId: string, branchId: string, behavior: string) {
  return agents<unknown>(
    "PATCH",
    `/v1/agents/${encodeURIComponent(agentId)}/branches/${encodeURIComponent(branchId)}/behavior`,
    { behavior },
  );
}

export function getBehavior(agentId: string, branchId: string) {
  return agents<{ behavior: string }>(
    "GET",
    `/v1/agents/${encodeURIComponent(agentId)}/branches/${encodeURIComponent(branchId)}/behavior`,
  );
}

export function addWebsiteSource(agentId: string, name: string, sourceUrl: string) {
  return agents<unknown>(
    "POST",
    `/v1/agents/${encodeURIComponent(agentId)}/knowledge-base/sources/websites`,
    {
      name,
      sourceUrl,
      pageLimit: 50,
      syncInterval: 7 * 24 * 3600,
      targetEnvSandbox: true,
      targetEnvPrerelease: true,
      targetEnvLive: true,
    },
  );
}

export function createSecret(agentId: string, name: string, value: string) {
  return agents<unknown>(
    "POST",
    `/v1/agents/${encodeURIComponent(agentId)}/secrets`,
    { name, value, description: "Created by the TalkCX Shopify app" },
  );
}

export function addMcpServer(
  agentId: string,
  branchId: string,
  server: { providerId: string; url: string; header: string; secretName: string },
) {
  return agents<{ id: string }>(
    "POST",
    `/v1/agents/${encodeURIComponent(agentId)}/branches/${encodeURIComponent(branchId)}/mcp-servers`,
    {
      providerId: server.providerId,
      url: server.url,
      auth: { header: server.header, secretName: server.secretName },
      timeout: 15,
    },
  );
}

export function publish(agentId: string, environment: string, message: string) {
  return agents<unknown>(
    "POST",
    `/v1/agents/${encodeURIComponent(agentId)}/deployments/publish`,
    { environment, deploymentMessage: message },
  );
}

// ---- Chat API (storefront chat widget) ----

const chatPath = (agentId: string, action: string) =>
  `/v1/${encodeURIComponent(process.env.POLY_ACCOUNT_ID || "")}/${encodeURIComponent(agentId)}/chat/${action}`;

type ChatReply = { conversation_id: string; response: string; end_conversation?: boolean };

function mockReply(conversationId: string, message?: string): ChatReply {
  return {
    conversation_id: conversationId,
    response: message
      ? `(Test mode) You said: "${message.slice(0, 200)}". The live AI agent will answer here once the chat key is connected.`
      : "(Test mode) Hi! I'm the TalkCX shop assistant. How can I help?",
  };
}

export function chatCreate(
  agentId: string,
  attributes: Record<string, string>,
  connectorToken?: string | null,
) {
  if (chatIsMocked()) return Promise.resolve(mockReply(`mock-${Date.now()}`));
  return call<ChatReply>(
    CHAT_BASE,
    "POST",
    chatPath(agentId, "create"),
    { channel: "webchat", integration_attributes: attributes },
    chatHeaders(connectorToken),
  );
}

export function chatRespond(
  agentId: string,
  conversationId: string,
  message: string,
  connectorToken?: string | null,
) {
  if (chatIsMocked()) return Promise.resolve(mockReply(conversationId, message));
  return call<ChatReply>(
    CHAT_BASE,
    "POST",
    chatPath(agentId, "respond"),
    { conversation_id: conversationId, message },
    chatHeaders(connectorToken),
  );
}
