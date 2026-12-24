// Tells Barny when a store installs the app, picks or cancels a plan, or
// uninstalls. Posts to the TalkCX CRM's generic webhook, which creates or
// updates the company and contact, logs the event and (for installs and new
// plans) sends a phone notification. Never throws: a failed alert must not
// break the merchant's install.
//
// Set CRM_HOOK_URL to https://<crm>/hooks/generic?key=<HOOK_KEY>.

export type AppEvent = "installed" | "plan_started" | "plan_cancelled" | "uninstalled";

const EVENT_TEXT: Record<AppEvent, string> = {
  installed: "Installed the TalkCX Shopify app",
  plan_started: "Started a TalkCX Shopify plan",
  plan_cancelled: "Cancelled their TalkCX Shopify plan",
  uninstalled: "Uninstalled the TalkCX Shopify app",
};

// "enquiry" makes the CRM send a phone notification; the others are just logged.
const EVENT_OUTCOME: Record<AppEvent, string> = {
  installed: "enquiry",
  plan_started: "enquiry",
  plan_cancelled: "not_now",
  uninstalled: "not_int",
};

export async function notifyBarny(
  event: AppEvent,
  info: { shop: string; shopName?: string | null; email?: string | null; plan?: string | null },
) {
  const url = process.env.CRM_HOOK_URL;
  if (!url) return;
  const handle = info.shop.replace(".myshopify.com", "");
  const note = [
    `${EVENT_TEXT[event]}${info.plan ? ` (${info.plan})` : ""}.`,
    `Store: ${info.shop}`,
    `Admin: https://admin.shopify.com/store/${handle}`,
    event === "plan_started" ? "Next: book their onboarding call (phone and email setup)." : "",
  ]
    .filter(Boolean)
    .join("\n");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        // The CRM needs an email; fall back to a placeholder on the shop's domain.
        email: info.email || `owner@${info.shop}`,
        name: info.shopName ? `${info.shopName} (store owner)` : undefined,
        company: info.shopName || handle,
        website: `https://${info.shop}`,
        source: "Shopify app",
        channel: "Shopify",
        direction: "Inbound",
        outcome: EVENT_OUTCOME[event],
        note,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.warn(`CRM alert for ${event} on ${info.shop} returned ${res.status}`);
  } catch (e) {
    console.warn(`CRM alert for ${event} on ${info.shop} failed`, e);
  }
}
