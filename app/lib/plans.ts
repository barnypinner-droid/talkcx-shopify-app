// TalkCX Shopify plans. Prices agreed with Barny on 16 Dec 2026.
// Costed at PolyAI £0.0568/token + Wren 1-in-5 extra token (= £0.0682 per usable token),
// minus Shopify's 2.9% billing fee, for ~50% profit. Prices are ex VAT.
// 1 token = 30 seconds of phone, or 1 chat, or 1 email.

export const PLAN_STARTER = "TalkCX Starter";
export const PLAN_GROWTH = "TalkCX Growth";
export const PLAN_PRO = "TalkCX Pro";

export type PlanName = typeof PLAN_STARTER | typeof PLAN_GROWTH | typeof PLAN_PRO;

export interface PlanInfo {
  name: PlanName;
  key: "starter" | "growth" | "pro";
  priceGbp: number;
  tokens: number;
  example: string;
}

export const PLANS: PlanInfo[] = [
  {
    name: PLAN_STARTER,
    key: "starter",
    priceGbp: 100,
    tokens: 690,
    example: "About 200 phone minutes + 290 chats or emails",
  },
  {
    name: PLAN_GROWTH,
    key: "growth",
    priceGbp: 200,
    tokens: 1380,
    example: "About 400 phone minutes + 580 chats or emails",
  },
  {
    name: PLAN_PRO,
    key: "pro",
    priceGbp: 300,
    tokens: 2070,
    example: "About 600 phone minutes + 870 chats or emails",
  },
];

export const ALL_PLAN_NAMES = PLANS.map((p) => p.name) as PlanName[];

export function planByKey(key: string | null | undefined) {
  return PLANS.find((p) => p.key === key);
}

export function planByName(name: string | null | undefined) {
  return PLANS.find((p) => p.name === name);
}

export const TRIAL_DAYS = Number(process.env.TRIAL_DAYS || 14);

// Shopify charges app subscriptions in USD unless the merchant is billed in the
// chosen currency. Set BILLING_CURRENCY=USD to fall back to USD prices.
export const BILLING_CURRENCY = (process.env.BILLING_CURRENCY || "GBP").toUpperCase();
const USD_PER_GBP = Number(process.env.USD_PER_GBP || 1.27);

export function planAmount(plan: PlanInfo) {
  return BILLING_CURRENCY === "GBP"
    ? plan.priceGbp
    : Math.round(plan.priceGbp * USD_PER_GBP);
}

export const BOOKING_LINK =
  process.env.BOOKING_LINK || "https://calendar.app.google/L8kcdCoEQL7EJN2VA";
