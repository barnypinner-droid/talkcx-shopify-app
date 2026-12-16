// Tools the merchant's PolyAI agent can call through our MCP server.

type AdminGraphql = (
  query: string,
  options?: { variables?: Record<string, unknown> },
) => Promise<Response>;

export const TOOLS = [
  {
    name: "get_order_status",
    description:
      "Look up a customer's order. Needs the order number (e.g. 1001 or #1001) AND the email address used on the order. Returns payment and delivery status, tracking links and items. Returns nothing unless both match.",
    inputSchema: {
      type: "object",
      properties: {
        order_number: { type: "string", description: "Order number, e.g. 1001" },
        email: { type: "string", description: "Email address used on the order" },
      },
      required: ["order_number", "email"],
    },
  },
  {
    name: "search_products",
    description:
      "Search the shop's products by keyword. Returns up to 5 products with prices, variants, whether they are in stock, and a link.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "What the customer is looking for" },
      },
      required: ["query"],
    },
  },
];

async function gql<T>(graphql: AdminGraphql, query: string, variables: Record<string, unknown>) {
  const res = await graphql(query, { variables });
  const json = (await res.json()) as { data?: T; errors?: unknown };
  if (!json.data) throw new Error(`Shopify query failed: ${JSON.stringify(json.errors)}`);
  return json.data;
}

export async function getOrderStatus(
  graphql: AdminGraphql,
  args: { order_number?: string; email?: string },
) {
  const number = String(args.order_number || "").replace(/[^0-9A-Za-z-]/g, "");
  const email = String(args.email || "").trim().toLowerCase();
  if (!number || !email) {
    return "I need both the order number and the email address used on the order.";
  }
  const data = await gql<{
    orders: {
      nodes: {
        name: string;
        email: string | null;
        createdAt: string;
        cancelledAt: string | null;
        displayFinancialStatus: string | null;
        displayFulfillmentStatus: string;
        fulfillments: {
          displayStatus: string | null;
          trackingInfo: { company: string | null; number: string | null; url: string | null }[];
        }[];
        lineItems: { nodes: { title: string; quantity: number }[] };
      }[];
    };
  }>(
    graphql,
    `#graphql
    query TalkcxOrder($q: String!) {
      orders(first: 5, query: $q) {
        nodes {
          name
          email
          createdAt
          cancelledAt
          displayFinancialStatus
          displayFulfillmentStatus
          fulfillments(first: 10) {
            displayStatus
            trackingInfo(first: 5) { company number url }
          }
          lineItems(first: 20) { nodes { title quantity } }
        }
      }
    }`,
    { q: `name:#${number}` },
  );
  const order = data.orders.nodes.find(
    (o) => (o.email || "").toLowerCase() === email,
  );
  if (!order) {
    return "No order matches that order number and email address. Ask the customer to check both.";
  }
  const lines = [
    `Order ${order.name}, placed ${order.createdAt.slice(0, 10)}.`,
    order.cancelledAt ? `This order was cancelled on ${order.cancelledAt.slice(0, 10)}.` : "",
    `Payment: ${order.displayFinancialStatus ?? "unknown"}. Delivery: ${order.displayFulfillmentStatus}.`,
    `Items: ${order.lineItems.nodes.map((l) => `${l.quantity} x ${l.title}`).join(", ")}.`,
  ];
  for (const f of order.fulfillments) {
    for (const t of f.trackingInfo) {
      lines.push(
        `Shipment ${f.displayStatus ?? ""}: ${t.company ?? "carrier"} ${t.number ?? ""} ${t.url ?? ""}`.trim(),
      );
    }
  }
  return lines.filter(Boolean).join("\n");
}

export async function searchProducts(graphql: AdminGraphql, args: { query?: string }) {
  const query = String(args.query || "").slice(0, 100);
  if (!query) return "What product is the customer looking for?";
  const data = await gql<{
    products: {
      nodes: {
        title: string;
        description: string;
        onlineStoreUrl: string | null;
        status: string;
        variants: { nodes: { title: string; price: string; availableForSale: boolean }[] };
      }[];
    };
  }>(
    graphql,
    `#graphql
    query TalkcxProducts($q: String!) {
      products(first: 5, query: $q) {
        nodes {
          title
          description(truncateAt: 300)
          onlineStoreUrl
          status
          variants(first: 10) { nodes { title price availableForSale } }
        }
      }
    }`,
    { q: `${query} status:active` },
  );
  if (!data.products.nodes.length) return `No products found for "${query}".`;
  return data.products.nodes
    .map((p) => {
      const variants = p.variants.nodes
        .map(
          (v) =>
            `${v.title === "Default Title" ? "" : v.title + " "}${v.price}${v.availableForSale ? "" : " (out of stock)"}`.trim(),
        )
        .join("; ");
      return `${p.title}: ${variants}${p.onlineStoreUrl ? ` - ${p.onlineStoreUrl}` : ""}\n${p.description}`;
    })
    .join("\n\n");
}
