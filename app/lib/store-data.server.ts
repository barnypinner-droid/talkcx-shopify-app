// Reads what the agent needs to know about a store from the Admin API.

type AdminGraphql = (
  query: string,
  options?: { variables?: Record<string, unknown> },
) => Promise<Response>;

export interface StoreFacts {
  name: string;
  myshopifyDomain: string;
  primaryUrl: string;
  contactEmail: string | null;
  currencyCode: string;
  description: string | null;
  policies: { title: string; body: string; url: string | null }[];
}

export function stripHtml(html: string) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export async function getStoreFacts(graphql: AdminGraphql): Promise<StoreFacts> {
  const res = await graphql(`#graphql
    query TalkcxStoreFacts {
      shop {
        name
        myshopifyDomain
        contactEmail
        currencyCode
        description
        primaryDomain { url }
        shopPolicies { title body url }
      }
    }`);
  const json = (await res.json()) as {
    data?: {
      shop: {
        name: string;
        myshopifyDomain: string;
        contactEmail: string | null;
        currencyCode: string;
        description: string | null;
        primaryDomain: { url: string };
        shopPolicies: { title: string; body: string; url: string | null }[];
      };
    };
  };
  const shop = json.data!.shop;
  return {
    name: shop.name,
    myshopifyDomain: shop.myshopifyDomain,
    primaryUrl: shop.primaryDomain.url,
    contactEmail: shop.contactEmail,
    currencyCode: shop.currencyCode,
    description: shop.description,
    policies: (shop.shopPolicies || [])
      .map((p) => ({ title: p.title, body: stripHtml(p.body || ""), url: p.url }))
      .filter((p) => p.body.length > 0),
  };
}
