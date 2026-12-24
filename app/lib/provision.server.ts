// Creates and configures a merchant's PolyAI agent.
//
// Steps: duplicate the template agent -> store the MCP token as a secret ->
// on a setup branch: add store context to the behaviour, add knowledge topics
// from the store's policies, connect our MCP server (order status + product
// search) -> merge to main -> publish live -> crawl the storefront website.

import { randomBytes } from "node:crypto";
import prisma from "../db.server";
import * as poly from "./polyai.server";
import { getStoreFacts, type StoreFacts } from "./store-data.server";
import { notifyBarny } from "./notify.server";

type AdminGraphql = Parameters<typeof getStoreFacts>[0];

export const MCP_SECRET_NAME = "talkcx_shopify_mcp_token";

// PolyAI secret names are unique across the whole account, so each store gets
// its own name (a repeat name fails with a 500, not a 409).
export function mcpSecretName(shop: string) {
  const slug = shop.replace(/\.myshopify\.com$/, "").replace(/[^a-z0-9]/gi, "_").toLowerCase();
  return `${MCP_SECRET_NAME}_${slug}`;
}
export const MCP_HEADER = "X-TalkCX-Token";

export async function getOrCreateShopAgent(shop: string, graphql?: AdminGraphql) {
  const existing = await prisma.shopAgent.findUnique({ where: { shop } });
  if (existing) return existing;
  let shopName: string | null = null;
  let contactEmail: string | null = null;
  if (graphql) {
    const facts = await getStoreFacts(graphql).catch(() => null);
    shopName = facts?.name ?? null;
    contactEmail = facts?.contactEmail ?? null;
  }
  const row = await prisma.shopAgent.create({
    data: { shop, shopName, contactEmail, mcpToken: randomBytes(24).toString("hex") },
  });
  await notifyBarny("installed", { shop, shopName, email: contactEmail });
  return row;
}

function storeContext(facts: StoreFacts) {
  return [
    `You are the customer service assistant for ${facts.name}, an online shop (${facts.primaryUrl}).`,
    facts.description ? `About the shop: ${facts.description}` : "",
    `Prices are in ${facts.currencyCode}.`,
    facts.contactEmail
      ? `If you can't help, tell the customer they can email ${facts.contactEmail}.`
      : "",
    "For order status, ask for the order number and the email address used on the order, then use the get_order_status tool. Never reveal order details unless both match.",
    "For product questions, use the search_products tool and only quote prices and details it returns.",
  ]
    .filter(Boolean)
    .join("\n");
}

const POLICY_QUERIES: Record<string, string[]> = {
  refund: ["Can I return this?", "How do refunds work?", "What is your returns policy?"],
  shipping: ["How long does delivery take?", "How much is shipping?", "Do you ship abroad?"],
  privacy: ["What do you do with my data?"],
  terms: ["What are your terms and conditions?"],
  contact: ["How can I contact you?", "What's your email address?"],
};

function queriesFor(title: string) {
  const t = title.toLowerCase();
  for (const [key, q] of Object.entries(POLICY_QUERIES)) {
    if (t.includes(key)) return q;
  }
  return [];
}

export async function provisionShop(shop: string, graphql: AdminGraphql) {
  const row = await getOrCreateShopAgent(shop);
  if (row.status === "provisioning") return row;

  const template = process.env.POLY_TEMPLATE_AGENT_ID;
  const appUrl = process.env.SHOPIFY_APP_URL;
  if (!template || !appUrl) {
    return prisma.shopAgent.update({
      where: { shop },
      data: {
        status: "failed",
        lastError: "POLY_TEMPLATE_AGENT_ID or SHOPIFY_APP_URL is not set on the server",
      },
    });
  }

  await prisma.shopAgent.update({
    where: { shop },
    data: { status: "provisioning", lastError: null },
  });

  let step = "reading store details";
  try {
    const facts = await getStoreFacts(graphql);
    await prisma.shopAgent.update({
      where: { shop },
      data: { shopName: facts.name, contactEmail: facts.contactEmail },
    });

    let agentId = row.agentId;
    if (!agentId) {
      step = "creating the agent";
      const created = await poly.duplicateAgent(
        template,
        `Shopify - ${facts.name} (${facts.myshopifyDomain.replace(".myshopify.com", "")})`,
      );
      agentId = created.agentId;
      await prisma.shopAgent.update({ where: { shop }, data: { agentId } });
    }

    step = "saving the connection secret";
    try {
      await poly.createSecret(agentId, mcpSecretName(shop), row.mcpToken);
    } catch (e) {
      // 409 = secret already exists from an earlier attempt.
      if (!(e instanceof poly.PolyApiError && e.status === 409)) throw e;
    }

    step = "creating a setup branch";
    const { branchId } = await poly.createBranch(agentId, `shopify-setup-${Date.now()}`);

    step = "adding store details to the agent's behaviour";
    const current = await poly.getBehavior(agentId, branchId).catch(() => ({ behavior: "" }));
    await poly.patchBehavior(
      agentId,
      branchId,
      [current.behavior, "## Store", storeContext(facts)].filter(Boolean).join("\n\n"),
    );

    step = "adding store policies to the knowledge base";
    for (const policy of facts.policies) {
      await poly.createKnowledgeTopic(agentId, branchId, {
        name: policy.title,
        content: policy.body.slice(0, 20000),
        exampleQueries: queriesFor(policy.title),
      });
    }

    step = "connecting order and product lookups";
    await poly.addMcpServer(agentId, branchId, {
      providerId: "talkcx-shopify",
      url: `${appUrl.replace(/\/$/, "")}/mcp`,
      header: MCP_HEADER,
      secretName: mcpSecretName(shop),
    });

    step = "merging the setup branch";
    await poly.mergeBranch(agentId, branchId, `Shopify setup for ${facts.myshopifyDomain}`);

    step = "publishing the agent";
    // Merging into main already deploys to live; PolyAI then answers 409
    // DEPLOYMENTS_ALREADY_PUBLISHED, which is fine.
    await poly
      .publish(agentId, "live", `Shopify setup for ${facts.myshopifyDomain}`)
      .catch((e) => {
        if (e instanceof poly.PolyApiError && e.status === 409) return;
        throw e;
      });

    step = "adding the storefront website";
    await poly
      .addWebsiteSource(agentId, `${facts.name} website`, facts.primaryUrl)
      .catch((e) => console.warn("Website source failed (non-fatal)", e));

    return prisma.shopAgent.update({
      where: { shop },
      data: { status: "live", lastError: null },
    });
  } catch (e) {
    const detail =
      e instanceof poly.PolyApiError ? `${e.message}: ${e.body}` : String(e);
    console.error(`Provisioning ${shop} failed while ${step}`, detail);
    return prisma.shopAgent.update({
      where: { shop },
      data: { status: "failed", lastError: `Failed while ${step}. ${detail}`.slice(0, 2000) },
    });
  }
}
