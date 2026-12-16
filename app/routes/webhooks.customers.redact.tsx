// Mandatory GDPR webhook (customer erasure). The app stores no customer personal data: order
// lookups are read live from Shopify and not saved. Conversation transcripts
// are held by PolyAI in TalkCX's workspace; TalkCX handles any request for them
// manually (info@talkcx.co.uk).
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);
  const customer = (payload as { customer?: { id?: number } }).customer;
  console.log(`Received ${topic} for ${shop}, customer ${customer?.id ?? "unknown"}`);
  return new Response();
};
