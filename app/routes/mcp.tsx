// Minimal MCP server (streamable HTTP, JSON responses) that each merchant's
// PolyAI agent connects to. PolyAI sends the per-shop token in X-TalkCX-Token.
import type { ActionFunctionArgs } from "react-router";
import prisma from "../db.server";
import { unauthenticated } from "../shopify.server";
import { MCP_HEADER } from "../lib/provision.server";
import { TOOLS, getOrderStatus, searchProducts } from "../lib/mcp-tools.server";

type RpcRequest = {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const loader = () =>
  new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });

export const action = async ({ request }: ActionFunctionArgs) => {
  const token = request.headers.get(MCP_HEADER) || "";
  const shopAgent = token
    ? await prisma.shopAgent.findUnique({ where: { mcpToken: token } })
    : null;
  if (!shopAgent || shopAgent.status === "uninstalled") {
    return json({ error: "unauthorized" }, 401);
  }

  let payload: RpcRequest | RpcRequest[];
  try {
    payload = await request.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }

  const handle = async (msg: RpcRequest) => {
    const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
    const fail = (code: number, message: string) => ({
      jsonrpc: "2.0",
      id: msg.id ?? null,
      error: { code, message },
    });

    switch (msg.method) {
      case "initialize":
        return reply({
          protocolVersion:
            (msg.params?.protocolVersion as string | undefined) || "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "talkcx-shopify", version: "1.0.0" },
        });
      case "ping":
        return reply({});
      case "tools/list":
        return reply({ tools: TOOLS });
      case "tools/call": {
        const name = msg.params?.name as string;
        const args = (msg.params?.arguments || {}) as Record<string, string>;
        try {
          const { admin } = await unauthenticated.admin(shopAgent.shop);
          const graphql = admin.graphql.bind(admin) as Parameters<typeof getOrderStatus>[0];
          let text: string;
          if (name === "get_order_status") text = await getOrderStatus(graphql, args);
          else if (name === "search_products") text = await searchProducts(graphql, args);
          else return fail(-32602, `Unknown tool ${name}`);
          return reply({ content: [{ type: "text", text }], isError: false });
        } catch (e) {
          console.error("MCP tool failed", shopAgent.shop, name, e);
          return reply({
            content: [{ type: "text", text: "The shop's system couldn't be reached. Offer to pass the question to the team by email." }],
            isError: true,
          });
        }
      }
      default:
        if (msg.method?.startsWith("notifications/")) return null;
        return fail(-32601, `Method not found: ${msg.method}`);
    }
  };

  if (Array.isArray(payload)) {
    const out = (await Promise.all(payload.map(handle))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const out = await handle(payload);
  return out ? json(out) : new Response(null, { status: 202 });
};
