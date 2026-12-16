import { ALL_PLAN_NAMES, planByName } from "./plans";

export const IS_TEST_BILLING = process.env.BILLING_TEST !== "false";

type Billing = {
  check: (opts: { plans: string[]; isTest: boolean }) => Promise<{
    hasActivePayment: boolean;
    appSubscriptions: { name: string; status: string }[];
  }>;
};

export async function activePlan(billing: Billing) {
  const result = await billing.check({ plans: ALL_PLAN_NAMES, isTest: IS_TEST_BILLING });
  const sub = result.appSubscriptions.find((s) => planByName(s.name));
  return sub ? planByName(sub.name)! : null;
}
