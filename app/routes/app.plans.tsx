import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { BILLING_CURRENCY, PLANS, TRIAL_DAYS, planAmount, planByKey } from "../lib/plans";
import { IS_TEST_BILLING, activePlan } from "../lib/billing.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { billing } = await authenticate.admin(request);
  const current = await activePlan(billing as never);
  return {
    current: current?.key ?? null,
    plans: PLANS.map((p) => ({ ...p, amount: planAmount(p) })),
    currency: BILLING_CURRENCY,
    trialDays: TRIAL_DAYS,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { billing } = await authenticate.admin(request);
  const form = await request.formData();
  const plan = planByKey(String(form.get("plan")));
  if (!plan) return { error: "Unknown plan" };
  // Redirects the merchant to Shopify's approval page; they return to the app home.
  await billing.request({ plan: plan.name as never, isTest: IS_TEST_BILLING });
  return null;
};

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);

export default function Plans() {
  const { current, plans, currency, trialDays } = useLoaderData<typeof loader>();
  const nav = useNavigation();
  const pending = nav.state !== "idle" ? nav.formData?.get("plan") : null;

  return (
    <s-page heading="Choose your plan">
      <s-section>
        <s-paragraph>
          Every plan includes an AI agent that answers your customers by chat, with phone and email
          added on your onboarding call. It answers order status, returns, delivery and product
          questions straight from your Shopify store. {trialDays > 0 ? `${trialDays}-day free trial.` : ""}
        </s-paragraph>
        <s-paragraph>
          <s-text tone="neutral">
            1 token = 30 seconds of phone, or 1 chat, or 1 email. Use your tokens on any channel.
            Prices exclude VAT.
          </s-text>
        </s-paragraph>
      </s-section>
      {plans.map((plan) => (
        <s-section key={plan.key} heading={plan.name.replace("TalkCX ", "")}>
          <s-stack direction="block" gap="base">
            <s-heading>{money(plan.amount, currency)} a month</s-heading>
            <s-paragraph>
              {plan.tokens.toLocaleString("en-GB")} tokens a month. {plan.example}.
            </s-paragraph>
            {current === plan.key ? (
              <s-badge tone="success">Your current plan</s-badge>
            ) : (
              <Form method="post">
                <input type="hidden" name="plan" value={plan.key} />
                <s-button
                  type="submit"
                  variant="primary"
                  {...(pending === plan.key ? { loading: true } : {})}
                >
                  {current ? `Switch to ${plan.name.replace("TalkCX ", "")}` : "Start free trial"}
                </s-button>
              </Form>
            )}
          </s-stack>
        </s-section>
      ))}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
