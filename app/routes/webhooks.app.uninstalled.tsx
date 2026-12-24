import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { notifyBarny } from "../lib/notify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, session, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Webhook requests can trigger multiple times and after an app has already been uninstalled.
  if (session) {
    await db.session.deleteMany({ where: { shop } });
  }

  // Stop the storefront chat and order lookups straight away. The PolyAI agent
  // itself is deleted when Shopify sends shop/redact 48 hours later, so a
  // quick reinstall keeps the merchant's setup.
  const before = await db.shopAgent.findUnique({ where: { shop } });
  await db.shopAgent.updateMany({
    where: { shop },
    data: { status: "uninstalled", plan: null },
  });
  if (before && before.status !== "uninstalled") {
    await notifyBarny("uninstalled", { shop, shopName: before.shopName, email: before.contactEmail });
  }

  return new Response();
};
