// Storefront chat endpoint, reached through the Shopify app proxy at
// https://<store>/apps/talkcx/chat. Shopify signs every proxied request.
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import { chatCreate, chatRespond } from "../lib/polyai.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

async function shopAgentFor(request: Request) {
  await authenticate.public.appProxy(request);
  const shop = new URL(request.url).searchParams.get("shop") || "";
  const row = shop ? await prisma.shopAgent.findUnique({ where: { shop } }) : null;
  return row && row.status === "live" && row.agentId ? row : null;
}

// GET tells the widget whether chat is switched on for this store.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const row = await shopAgentFor(request);
  return json({ enabled: Boolean(row) });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const row = await shopAgentFor(request);
  if (!row) return json({ error: "Chat isn't set up for this store yet." }, 404);

  const body = (await request.json().catch(() => ({}))) as {
    conversationId?: string;
    message?: string;
  };
  const message = (body.message || "").toString().slice(0, 1000).trim();

  try {
    if (!body.conversationId) {
      const created = await chatCreate(row.agentId!, {
        source: "shopify_storefront",
        shop: row.shop,
      }, row.chatToken);
      if (!message) {
        return json({ conversationId: created.conversation_id, reply: created.response });
      }
      const first = await chatRespond(row.agentId!, created.conversation_id, message, row.chatToken);
      return json({
        conversationId: created.conversation_id,
        reply: first.response,
        ended: Boolean(first.end_conversation),
      });
    }
    if (!message) return json({ error: "Empty message" }, 400);
    const res = await chatRespond(row.agentId!, body.conversationId, message, row.chatToken);
    return json({
      conversationId: res.conversation_id,
      reply: res.response,
      ended: Boolean(res.end_conversation),
    });
  } catch (e) {
    console.error("Chat proxy failed", row.shop, e);
    return json({ error: "Sorry, chat is unavailable right now." }, 502);
  }
};
