// Keeps our record of the store's plan in step with Shopify billing.
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { planByName } from "../lib/plans";
import { notifyBarny } from "../lib/notify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);
  const sub = (payload as { app_subscription?: { name?: string; status?: string } })
    .app_subscription;
  console.log(`Received ${topic} for ${shop}: ${sub?.name} ${sub?.status}`);

  const plan = planByName(sub?.name);
  if (plan) {
    const before = await db.shopAgent.findUnique({ where: { shop } });
    const active = sub?.status === "ACTIVE";
    await db.shopAgent.updateMany({
      where: { shop },
      data: { plan: active ? plan.key : null },
    });
    // Shopify can resend webhooks, so only alert when the plan actually changes.
    const info = { shop, shopName: before?.shopName, email: before?.contactEmail, plan: plan.name };
    if (active && before?.plan !== plan.key) await notifyBarny("plan_started", info);
    if (sub?.status === "CANCELLED" && before?.plan) await notifyBarny("plan_cancelled", info);
  }
  return new Response();
};
