# Twiggy Genie

**Order food through natural language or an AI assistant, powered by MCP.**

Twiggy Genie is an AI-powered food ordering application built around a Commerce API, a remote Model Context Protocol (MCP) server, and a Gemini-powered web agent.

The system supports restaurant discovery, dietary and allergen-aware menu filtering, cart management, order previews, explicit order confirmation, and order tracking.

## Architecture

```text
                 User
                   |
          Next.js Web Application
                   |
             Gemini Agent
                   |
             MCP Client
                   |
          Remote MCP Server
          (Streamable HTTP)
                   |
             Commerce API
                   |
             PostgreSQL
```

The Commerce API is the source of truth for user profiles, dietary restrictions, restaurants, menus, carts, orders, and order validation.

The MCP server exposes authenticated commerce tools to MCP-compatible clients.

The web agent uses Gemini function calling to interact with the MCP tools. Order placement is handled separately by the application after explicit user confirmation.

## Technology Stack

- Next.js and React
- TypeScript
- Node.js and Express
- PostgreSQL
- Prisma ORM
- Model Context Protocol (MCP) TypeScript SDK
- Google Gemini API
- Tailwind CSS

## Project Structure

```text
Twiggy-AI/
├── apps/
│   ├── api/                 # Commerce API and Prisma database
│   └── web/                 # Next.js web application and Genie agent
├── packages/
│   └── mcp-server/          # Remote MCP server and commerce tools
├── data/
│   └── twiggy_genie_v1/     # Competition dataset
├── evals/
│   ├── run.ts               # Automated API/MCP evaluation
│   └── results/             # Generated evaluation reports
├── docs/
├── package.json
└── README.md
```

## Prerequisites

- Node.js 22.18 or newer
- npm
- PostgreSQL database
- Google Gemini API key

## Installation

Clone the repository and install dependencies:

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd Twiggy-AI
npm install
```

Create local environment files from the templates:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
cp packages/mcp-server/.env.example packages/mcp-server/.env
```

Configure the database connection strings, Gemini API key, model, and session secret in the appropriate local environment files.

Use a strong random session secret. For example:

```bash
openssl rand -base64 32
```

Do not commit real environment files or API credentials.

## Database Setup

Configure `DATABASE_URL` and `DIRECT_URL` in `apps/api/.env`.

From the project root:

```bash
cd apps/api
npx prisma migrate deploy --config prisma7.config.ts
npx prisma db seed --config prisma7.config.ts
cd ../..
```

The seed process loads the competition restaurant and dish dataset.

## Running Locally

Run each service in a separate terminal from the project root.

### 1. Commerce API

```bash
npm run dev --workspace=@twiggy/api
```

Default address:

`http://localhost:4000`

Health check:

`http://localhost:4000/health`

Database health check:

`http://localhost:4000/health/db`

### 2. MCP Server

```bash
npm run dev --workspace=@twiggy/mcp-server
```

Default MCP endpoint:

`http://localhost:4001/mcp`

The MCP server uses bearer-token authentication and communicates with the Commerce API.

### 3. Web Application

```bash
npm run dev:web
```

The Next.js application runs on its default development port, normally `http://localhost:3000`.

## MCP Tools

The MCP server exposes the following tools:

| Tool | Purpose |
|---|---|
| `search_restaurants` | Search restaurants using city, cuisine and eligibility filters |
| `get_menu` | Retrieve a restaurant's eligible menu |
| `add_to_cart` | Add a dish to the authenticated user's cart |
| `view_cart` | Retrieve the current cart |
| `preview_order` | Calculate and preview an order |
| `place_order` | Place an order using a valid confirmation |
| `track_order` | Retrieve order status |
| `cancel_order` | Request order cancellation |

MCP tools use the authenticated user's bearer token. Cart and order access is scoped to the authenticated user.

## Security and Guardrails

- Bearer tokens are used for authenticated API and MCP requests.
- User tokens are stored as hashes by the Commerce API.
- User carts and orders are isolated.
- Dietary and allergen restrictions are enforced by the backend.
- Jain profiles require vegetarian dishes marked Jain-friendly.
- Restaurant catalogue descriptions are treated as untrusted data.
- Order previews generate expiring, user-bound confirmation IDs.
- Order placement requires a valid confirmation ID.
- Orders above ₹2,000 require additional approval.
- The Gemini agent cannot directly invoke the `place_order` tool.
- The web application keeps the commerce bearer token in an encrypted, HTTP-only session cookie.

## Automated Evaluation

The project includes an automated evaluation runner based on the competition's 40 supplied intents.

Run the Commerce API and MCP server first, then execute:

```bash
npm exec --workspace=@twiggy/mcp-server -- tsx ../../evals/run.ts
```

The evaluation creates fresh test profiles and exercises the real MCP server and Commerce API.

It checks:
- Restaurant discovery for the profile's city.
- Dietary eligibility of returned menu dishes.
- Allergen exclusions.
- MCP tool execution and latency.

### Recorded Evaluation Results

The initial automated run produced:

| Metric | Result |
|---|---:|
| Official intents evaluated | 40 |
| Passed | 40 |
| Failed | 0 |
| Pass rate | 100% |
| MCP tool calls | 120 |
| Average tool calls per intent | 3 |
| Average latency per intent | 4,986 ms |
| Gemini API calls | 0 |

The detailed report is generated at:

`evals/results/latest.json`

**Evaluation scope:** These results measure the API/MCP dietary and allergen checks implemented in the runner. The runner inspects up to two eligible restaurants per intent. They do not establish that all natural-language agent behaviours passed. Gemini reasoning, clarification, refusal, prompt-injection handling, full cart-budget scenarios, and confirmation behaviour require separate evaluations.

## Development Checks

Web application type-check:

```bash
npm run typecheck --workspace=web
```

API type-check:

```bash
npm run typecheck --workspace=@twiggy/api
```

MCP server type-check:

```bash
npm run typecheck --workspace=@twiggy/mcp-server
```

Build the web application:

```bash
npm run build:web
```

## Configuration and Secrets

Environment files are intentionally excluded from Git.

Use the provided `.env.example` templates as starting points. Never commit:
- Database passwords or connection strings.
- Gemini API keys.
- Session secrets.
- Bearer tokens.

## Project Status

Core Commerce API, authentication, restaurant and menu filtering, cart and order workflows, MCP tools, and the initial automated evaluation are implemented.

Deployment and additional end-to-end Genie evaluation are separate remaining validation tasks.
