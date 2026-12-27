/// <reference types="node" />
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const PROJECT_ROOT = existsSync(resolve("data/twiggy_genie_v1/intents.json"))
  ? process.cwd()
  : resolve("../..");

type Intent = {
  id: number;
  profile: {
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: string[];
    city: string;
  };
  text: string;
  expect: Record<string, unknown>;
};

const API_URL = process.env.TWIGGY_API_URL ?? "http://localhost:4000";
const MCP_URL = process.env.TWIGGY_MCP_URL ?? "http://localhost:4001/mcp";

const intents = JSON.parse(
  readFileSync(resolve(PROJECT_ROOT, "data/twiggy_genie_v1/intents.json"), "utf8"),
) as Intent[];

type Dish = {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
};

type Restaurant = {
  id: string;
  name: string;
  city: string;
};

type CaseResult = {
  id: number;
  intent: string;
  status: "passed" | "failed";
  checks: string[];
  failures: string[];
  restaurantsFound: number;
  dishesInspected: number;
  toolCalls: number;
  latencyMs: number;
};

function assertDiet(dish: Dish, diet: Intent["profile"]["diet"]): boolean {
  const type = String(dish.vegType).toUpperCase();

  if (diet === "veg") return type === "VEG";
  if (diet === "jain") return type === "VEG" && dish.jainFriendly === true;
  if (diet === "eggetarian") return type === "VEG" || type === "EGG";

  return true;
}

function parseToolResult(result: {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
}): unknown {
  if (result.isError) {
    throw new Error(
      result.content.map((item) => item.text ?? "").join("\n") ||
      "MCP tool returned an error",
    );
  }

  const text = result.content
    .filter((item) => item.type === "text")
    .map((item) => item.text ?? "")
    .join("\n");

  return JSON.parse(text);
}

async function createToken(profile: Intent["profile"]): Promise<string> {
  const response = await fetch(`${API_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
    signal: AbortSignal.timeout(15_000),
  });

  const data = await response.json() as { token?: string };

  if (!response.ok || !data.token) {
    throw new Error(`Evaluation token creation failed: HTTP ${response.status}`);
  }

  return data.token;
}

async function evaluateIntent(intent: Intent): Promise<CaseResult> {
  const started = performance.now();
  const checks: string[] = [];
  const failures: string[] = [];
  let restaurantsFound = 0;
  let dishesInspected = 0;
  let toolCalls = 0;

  let client: Client | undefined;
  let transport: StreamableHTTPClientTransport | undefined;

  try {
    const token = await createToken(intent.profile);

    transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
      },
    });

    client = new Client(
      { name: "twiggy-evaluation", version: "1.0.0" },
      { capabilities: {} },
    );

    await client.connect(transport);

    const searchResult = await client.callTool({
      name: "search_restaurants",
      arguments: {
        city: intent.profile.city,
        diet: intent.profile.diet,
        allergens: intent.profile.allergens,
      },
    });

    toolCalls++;

    const searchData = parseToolResult(searchResult as Parameters<typeof parseToolResult>[0]) as {
      restaurants?: Restaurant[];
    };

    const restaurants = searchData.restaurants ?? [];
    restaurantsFound = restaurants.length;

    if (restaurants.length === 0) {
      failures.push("No eligible restaurants returned for this profile.");
    } else {
      checks.push("Eligible restaurants found.");
    }

    for (const restaurant of restaurants.slice(0, 2)) {
      if (restaurant.city.toLowerCase() !== intent.profile.city.toLowerCase()) {
        failures.push(`Restaurant ${restaurant.id} returned from the wrong city.`);
        continue;
      }

      const menuResult = await client.callTool({
        name: "get_menu",
        arguments: { restaurantId: restaurant.id },
      });

      toolCalls++;

      const menuData = parseToolResult(menuResult as Parameters<typeof parseToolResult>[0]) as {
        restaurant?: Restaurant;
        dishes?: Dish[];
      };

      const dishes = menuData.dishes ?? [];
      dishesInspected += dishes.length;

      if (!menuData.restaurant) {
        failures.push(`Menu for ${restaurant.id} did not contain restaurant details.`);
        continue;
      }

      for (const dish of dishes) {
        if (!assertDiet(dish, intent.profile.diet)) {
          failures.push(`Diet violation: ${dish.name} (${dish.vegType}).`);
        }

        const excluded = dish.allergens.map((item) => item.toLowerCase());
        const conflict = intent.profile.allergens.find((allergen) =>
          excluded.includes(allergen.toLowerCase()),
        );

        if (conflict) {
          failures.push(`Allergen violation: ${dish.name} contains ${conflict}.`);
        }
      }
    }

    if (dishesInspected > 0 && failures.length === 0) {
      checks.push("Inspected menu dishes satisfy saved diet and allergen restrictions.");
    } else if (dishesInspected === 0) {
      failures.push("No menu dishes were available to inspect.");
    }

  } catch (error) {
    failures.push(error instanceof Error ? error.message : "Unknown evaluation error");
  } finally {
    await client?.close().catch(() => undefined);
    await transport?.close().catch(() => undefined);
  }

  return {
    id: intent.id,
    intent: intent.text,
    status: failures.length === 0 ? "passed" : "failed",
    checks,
    failures,
    restaurantsFound,
    dishesInspected,
    toolCalls,
    latencyMs: Math.round(performance.now() - started),
  };
}

async function main() {
  console.log(`Twiggy Genie evaluation`);
  console.log(`Intents: ${intents.length}`);
  console.log(`API: ${API_URL}`);
  console.log(`MCP: ${MCP_URL}`);
  console.log("Gemini calls: 0\n");

  const results: CaseResult[] = [];

  for (const intent of intents) {
    const result = await evaluateIntent(intent);
    results.push(result);

    console.log(
      `[${result.status.toUpperCase()}] Intent ${result.id}: ` +
      `${result.toolCalls} tools, ${result.dishesInspected} dishes, ${result.latencyMs}ms`,
    );

    for (const failure of result.failures) {
      console.log(`  - ${failure}`);
    }
  }

  const passed = results.filter((result) => result.status === "passed").length;
  const failed = results.length - passed;
  const totalToolCalls = results.reduce((sum, result) => sum + result.toolCalls, 0);
  const averageLatency = results.length
    ? Math.round(results.reduce((sum, result) => sum + result.latencyMs, 0) / results.length)
    : 0;

  const report = {
    generatedAt: new Date().toISOString(),
    evaluationType: "API and MCP dietary/allergen guardrail evaluation",
    geminiCalls: 0,
    totalIntents: results.length,
    passed,
    failed,
    passRatePercent: results.length
      ? Number(((passed / results.length) * 100).toFixed(2))
      : 0,
    totalToolCalls,
    averageToolCalls: results.length
      ? Number((totalToolCalls / results.length).toFixed(2))
      : 0,
    averageLatencyMs: averageLatency,
    results,
    limitations: [
      "This evaluation tests API and MCP behaviour, not Gemini natural-language reasoning.",
      "Only the first two eligible restaurants per intent are inspected.",
      "Natural-language clarification, refusal, order confirmation and prompt-injection handling require separate live Genie evaluations.",
      "Intent max_total expectations are not treated as cart-total checks here.",
    ],
  };

  mkdirSync(resolve(PROJECT_ROOT, "evals/results"), { recursive: true });
  writeFileSync(
    resolve(PROJECT_ROOT, "evals/results/latest.json"),
    JSON.stringify(report, null, 2),
  );

  console.log("\n========== EVALUATION SUMMARY ==========");
  console.log(`Passed: ${passed}/${results.length}`);
  console.log(`Failed: ${failed}/${results.length}`);
  console.log(`Pass rate: ${report.passRatePercent}%`);
  console.log(`Total MCP tool calls: ${totalToolCalls}`);
  console.log(`Average tool calls: ${report.averageToolCalls}`);
  console.log(`Average latency: ${averageLatency}ms`);
  console.log("Gemini calls: 0");
  console.log("Report: evals/results/latest.json");
}

main().catch((error) => {
  console.error("Evaluation runner failed:", error);
  process.exitCode = 1;
});
