# TalkCX AI Agent for Shopify

A Shopify app that gives a store a PolyAI customer-service agent. It answers
order status, returns, delivery and product questions from the store's own
data by chat, with phone and email added on an onboarding call.

## What happens when a merchant installs it

1. **Plans** (`app/routes/app.plans.tsx`): Starter £100 (690 tokens), Growth
   £200 (1,380), Pro £300 (2,070) a month, billed through Shopify with a
   14-day trial. 1 token = 30s phone, 1 chat or 1 email. Plans live in
   `app/lib/plans.ts`.
2. **Agent build** (`app/lib/provision.server.ts`), straight after a plan is
   chosen, through the PolyAI Agents API:
   - duplicates the template agent (`POLY_TEMPLATE_AGENT_ID`) into a new agent
     named `Shopify - <store>` in the TalkCX workspace;
   - on a setup branch, adds store context to the agent's behaviour and one
     knowledge-base topic per store policy (refund, shipping, privacy, terms,
     contact);
   - connects the app's MCP server (`/mcp`) so the agent can call
     `get_order_status` (order number + email must both match) and
     `search_products`;
   - merges the branch, publishes to live, and adds the storefront as a
     weekly-crawled website source.
3. **Storefront chat** (`extensions/talkcx-chat`): a theme app embed. The
   widget talks to `/apps/talkcx/chat` (Shopify app proxy, signed requests),
   which relays to the PolyAI Chat API (`app/routes/proxy.chat.tsx`).
4. **Phone and email**: the merchant ticks "I want phone/email" and books the
   onboarding call (booking link). TalkCX connects the number and inbox in
   Agent Studio by hand.
5. **Uninstall**: chat and order lookups stop at once; the PolyAI agent is
   deleted when Shopify sends `shop/redact` 48 hours later. Mandatory GDPR
   webhooks are handled (the app stores no customer data).

## One-off setup

1. **PolyAI template agent.** In Agent Studio (TalkCX workspace, UK) create an
   agent "TalkCX Shopify template": greeting, tone, webchat channel, and rules
   such as "never promise refunds, quote the policy". Its ID goes in
   `POLY_TEMPLATE_AGENT_ID`. Every merchant agent is a copy of it.
2. **API key.** Agent Studio > API Keys. Put it in `.env` as `POLY_API_KEY`,
   with the workspace ID in `POLY_ACCOUNT_ID`. Never commit `.env`.
3. **Shopify CLI** on the Mac: `npm install -g @shopify/cli`.
4. In this folder: `npm install`, then `shopify app config link` and choose
   "create a new app" in the TalkCX partner organisation.
5. `shopify app dev`, pick (or create) a development store, open the install
   link, choose a plan (test charges are free), and watch the agent build.
6. In the store's theme editor, turn on **App embeds > TalkCX AI chat**.

## Before submitting to the App Store

- Host it (any Node host with a persistent database, e.g. Fly.io or Render
  with Postgres; switch `prisma/schema.prisma` to Postgres), set the env vars,
  set `BILLING_TEST=false`, then `shopify app deploy`.
- Partner Dashboard > API access: request **protected customer data** access
  for the order email (needed by `get_order_status`).
- Check GBP billing works for UK merchants; otherwise set
  `BILLING_CURRENCY=USD`.
- Listing: app name, description, screenshots, privacy policy URL
  (talkcx.co.uk), support email, demo video.
- Usage over the plan's tokens is not metered yet (overage planned at 15p a
  token).

Built from Shopify's React Router app template.

## Testing before the PolyAI chat key arrives

- `npm run check:polyai` checks the PolyAI settings in `.env` (key length, account, template agent, chat key) and prints only status codes, never keys.
- Set `CHAT_MODE=mock` in `.env` to test the storefront chat bubble and app proxy end to end with sample replies. The dashboard shows a "test mode" banner while it's on.
- When PolyAI issues the Chat API key and connector token, put them in `POLY_CHAT_API_KEY` and `POLY_CHAT_CONNECTOR_TOKEN`, clear `CHAT_MODE`, and run `npm run check:polyai` again. If PolyAI issues a token per agent instead, save it on the store's `ShopAgent.chatToken` and it's sent as `X-TOKEN` for that store.
