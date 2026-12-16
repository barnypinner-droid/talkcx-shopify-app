// Keeps our record of the store's plan in step with Shopify billing.
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { planByName } from "../lib/plans";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);
  const sub = (payload as { app_subscription?: { name?: string; status?: string } })
    .app_subscription;
  console.log(`Received ${topic} for ${shop}: ${sub?.name} ${sub?.status}`);

  const plan = planByName(sub?.name);
  if (plan) {
    await db.shopAgent.updateMany({
      where: { shop },
      data: { plan: sub?.status === "ACTIVE" ? plan.key : null },
    });
  }
  return new Response();
};
