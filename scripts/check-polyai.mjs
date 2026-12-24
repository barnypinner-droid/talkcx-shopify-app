// Checks the PolyAI settings in .env without printing any key.
// Run: npm run check:polyai
import { readFileSync, existsSync } from "node:fs";

if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const env = process.env;
const agentsBase = env.POLY_AGENTS_API_BASE || "https://api.uk.poly.ai";
const chatBase = env.POLY_CHAT_API_BASE || "https://api.uk-1.platform.polyai.app";
const account = env.POLY_ACCOUNT_ID;
const template = env.POLY_TEMPLATE_AGENT_ID;
let failed = false;

function report(name, ok, detail) {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed = true;
}

async function get(base, path, headers) {
  const res = await fetch(base + path, { headers: { Accept: "application/json", ...headers } });
  let body = {};
  try { body = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, body };
}

const key = env.POLY_API_KEY || "";
report("POLY_API_KEY set", key.length > 0, `${key.length} characters, expected 342`);
report("POLY_ACCOUNT_ID set", Boolean(account), account);
report("POLY_TEMPLATE_AGENT_ID set", Boolean(template), template);

if (key && account) {
  const r = await get(agentsBase, `/v1/accounts/${account}/agents`, { "X-API-KEY": key });
  const list = Array.isArray(r.body) ? r.body : r.body.agents || r.body.items || [];
  report("Agents API: list agents", r.status === 200, `HTTP ${r.status}, ${list.length} agents`);
}
if (key && template) {
  const r = await get(agentsBase, `/v1/agents/${template}/branches/main/behavior`, { "X-API-KEY": key });
  report("Agents API: read template behaviour", r.status === 200, `HTTP ${r.status}`);
}

if (env.CHAT_MODE === "mock") {
  console.log("INFO Chat is in test mode (CHAT_MODE=mock): the storefront gets canned replies.");
} else if (!env.POLY_CHAT_API_KEY || !env.POLY_CHAT_CONNECTOR_TOKEN) {
  report("Chat API key and connector token set", false,
    "waiting on PolyAI; set CHAT_MODE=mock to test the widget meanwhile");
} else {
  report("Chat API key and connector token set", true);
}

process.exit(failed ? 1 : 0);
