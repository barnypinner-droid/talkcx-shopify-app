import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useLoaderData, useNavigation, useRevalidator } from "react-router";
import { useEffect } from "react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { BOOKING_LINK } from "../lib/plans";
import { activePlan } from "../lib/billing.server";
import { getOrCreateShopAgent, provisionShop } from "../lib/provision.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, billing, admin } = await authenticate.admin(request);
  const plan = await activePlan(billing as never);
  let row = await getOrCreateShopAgent(session.shop, admin.graphql.bind(admin));

  if (plan && row.plan !== plan.key) {
    row = await prisma.shopAgent.update({
      where: { shop: session.shop },
      data: { plan: plan.key, ...(row.status === "uninstalled" ? { status: row.agentId ? "live" : "not_started" } : {}) },
    });
  }

  // First visit after choosing a plan: build the agent in the background.
  if (plan && row.status === "not_started") {
    void provisionShop(session.shop, admin.graphql.bind(admin));
    row = { ...row, status: "provisioning" };
  }

  const handle = session.shop.replace(".myshopify.com", "");
  return {
    shop: session.shop,
    plan: plan ? { name: plan.name.replace("TalkCX ", ""), tokens: plan.tokens } : null,
    status: row.status,
    lastError: row.lastError,
    phoneRequested: row.phoneRequested,
    emailRequested: row.emailRequested,
    bookingLink: BOOKING_LINK,
    chatTestMode: process.env.CHAT_MODE === "mock",
    themeEditorUrl: `https://admin.shopify.com/store/${handle}/themes/current/editor?context=apps&activateAppId=${process.env.SHOPIFY_API_KEY}/chat`,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin, billing } = await authenticate.admin(request);
  const intent = String((await request.formData()).get("intent"));
  if (intent === "retry") {
    if (!(await activePlan(billing as never))) return { error: "Choose a plan first." };
    await prisma.shopAgent.update({
      where: { shop: session.shop },
      data: { status: "not_started" },
    });
    void provisionShop(session.shop, admin.graphql.bind(admin));
  }
  if (intent === "phone" || intent === "email") {
    await prisma.shopAgent.update({
      where: { shop: session.shop },
      data: intent === "phone" ? { phoneRequested: true } : { emailRequested: true },
    });
  }
  return null;
};

const STATUS_TEXT: Record<string, { tone: "success" | "info" | "critical" | "neutral"; label: string }> = {
  not_started: { tone: "neutral", label: "Not set up" },
  provisioning: { tone: "info", label: "Setting up" },
  live: { tone: "success", label: "Live" },
  failed: { tone: "critical", label: "Needs attention" },
  uninstalled: { tone: "neutral", label: "Not set up" },
};

export default function Index() {
  const data = useLoaderData<typeof loader>();
  const nav = useNavigation();
  const revalidator = useRevalidator();
  const status = STATUS_TEXT[data.status] ?? STATUS_TEXT.not_started;

  // Refresh while the agent is being built.
  useEffect(() => {
    if (data.status !== "provisioning") return;
    const t = setInterval(() => revalidator.revalidate(), 4000);
    return () => clearInterval(t);
  }, [data.status, revalidator]);

  return (
    <s-page heading="TalkCX AI agent">
      <s-button slot="primary-action" href={data.bookingLink} target="_blank">
        Book your onboarding call
      </s-button>

      <s-section heading="1. Choose a plan">
        {data.plan ? (
          <s-paragraph>
            You&apos;re on <s-text type="strong">{data.plan.name}</s-text> with{" "}
            {data.plan.tokens.toLocaleString("en-GB")} tokens a month.{" "}
            <s-link href="/app/plans">Change plan</s-link>
          </s-paragraph>
        ) : (
          <s-stack direction="block" gap="base">
            <s-paragraph>Pick a plan to start your free trial. Your AI agent is built straight after.</s-paragraph>
            <s-button href="/app/plans" variant="primary">See plans</s-button>
          </s-stack>
        )}
      </s-section>

      <s-section heading="2. Your AI agent">
        <s-stack direction="block" gap="base">
          <s-stack direction="inline" gap="small">
            <s-text>Status:</s-text>
            <s-badge tone={status.tone}>{status.label}</s-badge>
          </s-stack>
          {data.status === "provisioning" && (
            <s-paragraph>
              We&apos;re reading your store&apos;s policies and website and building your agent. This takes about a minute.
            </s-paragraph>
          )}
          {data.status === "live" && (
            <s-paragraph>
              Your agent knows your policies and website, and can look up orders and products in your store.
            </s-paragraph>
          )}
          {data.chatTestMode && (
            <s-banner tone="warning">
              Chat is in test mode: the chat bubble on your store gives sample replies until the live chat connection is switched on.
            </s-banner>
          )}
          {data.status === "failed" && (
            <s-banner tone="critical" heading="Setup did not finish">
              <s-paragraph>{data.lastError}</s-paragraph>
              <Form method="post">
                <input type="hidden" name="intent" value="retry" />
                <s-button type="submit" {...(nav.state !== "idle" ? { loading: true } : {})}>
                  Try again
                </s-button>
              </Form>
            </s-banner>
          )}
        </s-stack>
      </s-section>

      <s-section heading="3. Turn on chat in your store">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Switch on the TalkCX chat in your theme. You can change the colour, title and position there.
          </s-paragraph>
          <s-button href={data.themeEditorUrl} target="_top" {...(data.status !== "live" ? { disabled: true } : {})}>
            Open theme editor
          </s-button>
        </s-stack>
      </s-section>

      <s-section heading="4. Add phone and email">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            We connect your phone number and support inbox with you on a short onboarding call, so the
            same agent answers calls and emails.
          </s-paragraph>
          <s-stack direction="inline" gap="base">
            <Form method="post">
              <input type="hidden" name="intent" value="phone" />
              <s-button type="submit" {...(data.phoneRequested ? { disabled: true } : {})}>
                {data.phoneRequested ? "Phone requested" : "I want phone"}
              </s-button>
            </Form>
            <Form method="post">
              <input type="hidden" name="intent" value="email" />
              <s-button type="submit" {...(data.emailRequested ? { disabled: true } : {})}>
                {data.emailRequested ? "Email requested" : "I want email"}
              </s-button>
            </Form>
            <s-button href={data.bookingLink} target="_blank" variant="primary">
              Book onboarding call
            </s-button>
          </s-stack>
        </s-stack>
      </s-section>

      <s-section slot="aside" heading="Need help?">
        <s-paragraph>
          Email <s-link href="mailto:info@talkcx.co.uk">info@talkcx.co.uk</s-link> or{" "}
          <s-link href={data.bookingLink} target="_blank">book a call</s-link>.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
