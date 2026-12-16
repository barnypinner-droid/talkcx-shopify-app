// Mandatory GDPR webhook, sent 48 hours after a store uninstalls the app.
// Deletes the store's PolyAI agent and everything the app holds for the store.
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { deleteAgent } from "../lib/polyai.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);
  console.log(`Received ${topic} for ${shop}`);

  const row = await db.shopAgent.findUnique({ where: { shop } });
  if (row?.agentId) {
    await deleteAgent(row.agentId).catch((e) =>
      console.error(`Could not delete PolyAI agent ${row.agentId} for ${shop}`, e),
    );
  }
  await db.shopAgent.deleteMany({ where: { shop } });
  await db.session.deleteMany({ where: { shop } });
  return new Response();
};
