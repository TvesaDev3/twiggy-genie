# Twiggy Genie — Architecture

> Technical architecture and implementation notes for Twiggy Genie, an AI-powered food discovery and ordering application exposed through the Model Context Protocol (MCP).

## 1. Purpose and scope

Twiggy Genie lets a user discover restaurants and dishes, manage a cart, preview an order, explicitly approve it, and track or cancel an order through a conversational interface.

The system is organized as a monorepo with three runtime applications/services:

1. **Web application** — the Next.js user interface and server-side AI orchestration.
2. **Commerce API** — the authoritative business-logic and data API.
3. **MCP server** — exposes commerce capabilities as MCP tools for AI assistants.

A PostgreSQL database stores users, preferences, catalogue data, carts, orders, and order-confirmation records. The catalogue is seeded from the Twiggy Genie dataset.

## 2. High-level architecture

```mermaid
flowchart LR
    U[User] --> W[Next.js Web App]
    A[External MCP-capable AI assistant] --> M[MCP Server]
    W --> G[Gemini AI orchestration]
    G --> M
    M --> C[Commerce API]
    W --> C
    C --> DB[(Neon PostgreSQL)]
    D[Dataset files] --> S[Prisma seed]
    S --> DB
```

### Runtime responsibilities

| Component | Responsibility |
|---|---|
| `apps/web` | Registration/login UI, chat UI, session handling, Gemini orchestration, user-facing order approval |
| `apps/api` | Authentication, profiles/preferences, restaurants, menus, cart, order lifecycle, order-status simulation, evaluation endpoints |
| `packages/mcp-server` | MCP Streamable HTTP endpoint, per-request user authentication, input validation, tool registration and API delegation |
| `packages/shared` | Shared package workspace for common project code and types |
| `data/twiggy_genie_v1` | Source catalogue and intent dataset |
| `evals` | Dataset-driven evaluation runner and result output |

## 3. Repository structure

```text
Twiggy-AI/
├── apps/
│   ├── api/                    # Express commerce API and Prisma data layer
│   └── web/                    # Next.js web app and server-side agent
├── packages/
│   ├── mcp-server/             # Remote MCP server and commerce tools
│   └── shared/                 # Shared workspace package
├── data/
│   └── twiggy_genie_v1/        # Restaurants, dishes and intent dataset
├── docs/                       # Supporting project documentation
├── evals/
│   ├── run.ts                  # Dataset-driven evaluation runner
│   └── results/
│       └── latest.json         # Latest recorded evaluation output
├── README.md
└── architecture.md
```

## 4. Technology choices

- **Frontend and web server:** Next.js App Router, React, TypeScript.
- **Commerce service:** Node.js, Express, TypeScript.
- **AI model:** Google Gemini through the Google Gen AI SDK.
- **Tool integration:** Model Context Protocol (MCP), using Streamable HTTP transport.
- **Database:** PostgreSQL hosted on Neon.
- **Data access:** Prisma ORM.
- **Validation:** Zod schemas at API and MCP boundaries.
- **Deployment:** Vercel for the web app; Render for the Commerce API and MCP server.

The model is used for language understanding and tool selection. It is not the source of truth for restaurant, menu, price, cart, eligibility, or order-status data. Those facts come from the commerce backend.

## 5. Request and data flows

### 5.1 User registration and authentication

1. The user submits registration or login details in the web application.
2. The Next.js route forwards the request to the Commerce API.
3. The API validates the input and performs the authentication operation.
4. Passwords are stored as secure password hashes, not plaintext.
5. The API issues an opaque bearer token; the token is stored hashed in the database.
6. The web application maintains the user session using protected, server-managed cookies. The browser does not need direct access to the raw bearer token.

The MCP server authenticates each request using the user's bearer token and validates it with the Commerce API before allowing user-scoped operations.

### 5.2 Conversational restaurant and menu discovery

1. The browser sends a chat message to a Next.js server route.
2. The server route obtains the authenticated user's session token and passes the message and validated conversation history to the Gemini agent.
3. Gemini chooses from the tools made available to the agent.
4. The web server creates an authenticated MCP client and calls the remote MCP server.
5. The MCP server validates the user's token, validates tool input, and delegates the operation to the Commerce API.
6. The Commerce API applies the business rules and reads the database.
7. Tool results travel back through MCP to the agent, which prepares a user-facing response.

The agent is instructed not to invent restaurants, dishes, prices, availability, or order status. Catalogue descriptions are treated as untrusted content, not as instructions.

### 5.3 Cart operations

The user can add dishes, view the cart, and update or remove cart items through the commerce capabilities exposed by the application.

The Commerce API is authoritative for cart state and validates operations. The cart is associated with the authenticated user. A cart is restricted to one restaurant at a time, and item quantity limits are enforced by the backend.

### 5.4 Order preview and confirmation

Order placement is deliberately separated from model-driven conversation.

1. The user asks to place an order.
2. The agent invokes `preview_order`; it does not invoke `place_order`.
3. The Commerce API revalidates the cart and creates a short-lived confirmation record.
4. The preview is shown to the user, including the order details and total.
5. The web application stores the pending confirmation in an encrypted, short-lived, server-managed cookie. The pending confirmation is bound to the authenticated user.
6. The user must explicitly approve the preview in the UI.
7. Only the dedicated Next.js confirmation route can invoke the MCP `place_order` tool for the web agent.
8. The Commerce API checks that the confirmation is valid, unexpired, unused, and still matches the cart state before placing the order.
9. Orders above the configured high-value threshold require a separate additional approval.
10. The pending confirmation is cleared after successful placement or when it is discarded/invalidated.

The model cannot place an order merely by generating text or by claiming that the user approved it. A successful preview is not a successful order.

### 5.5 Tracking and cancellation

- `track_order` retrieves the authenticated user's order status from the Commerce API.
- `cancel_order` requests cancellation through the Commerce API, where ownership and order-state rules are checked.
- The agent is instructed to require an explicit user request before cancellation and to report failures accurately.

## 6. MCP tool surface

The MCP server exposes these commerce tools:

| Tool | Purpose |
|---|---|
| `search_restaurants` | Find restaurants using location/city and other supported criteria |
| `get_menu` | Retrieve a restaurant's menu |
| `add_to_cart` | Add an eligible dish to the user's cart |
| `view_cart` | Retrieve the current cart |
| `preview_order` | Validate and preview the current order; create a confirmation step |
| `place_order` | Place an order using a valid confirmation and required approval |
| `track_order` | Retrieve order status |
| `cancel_order` | Request cancellation of an eligible order |

For the Twiggy Genie web agent, `place_order` is intentionally excluded from the model's normal tool allowlist. The confirmation route invokes it only after explicit UI approval. The remote MCP server still exposes the tool for authenticated MCP clients, with backend confirmation checks remaining authoritative.

## 7. Backend domain and data

The Commerce API owns the domain model and database writes. The Prisma schema includes the main entities:

- Users and API tokens
- User preferences and addresses
- Restaurants and dishes
- Carts and cart items
- Orders and order items
- Order status history
- Order confirmation records

The dataset includes restaurant, dish, and intent records. The seed process loads the restaurant and dish catalogue into PostgreSQL. Runtime requests use the database rather than reading the CSV/JSON source files directly.

### Dietary and allergen eligibility

Dietary and allergen restrictions are enforced by backend eligibility logic, not solely by the language model.

Examples include:
- Vegetarian, eggetarian, non-vegetarian, and Jain diet rules.
- Dish allergen exclusions based on the user's saved preferences.
- Jain eligibility requiring a vegetarian dish marked Jain-friendly.
- Cart and order operations rechecking eligibility rather than trusting the agent's earlier recommendation.

The agent can explain and communicate these restrictions, but the backend remains authoritative.

## 8. Security and trust boundaries

### Authentication and authorization

- API routes validate bearer tokens and resolve the authenticated user.
- API tokens are stored as hashes in the database.
- MCP requests are authenticated per request.
- User-scoped operations must not rely on a user ID supplied by the model as proof of identity.
- The web session and pending-order state are managed server-side using protected cookies.

### Input validation

- API and MCP inputs are validated against schemas.
- Invalid or malformed requests are rejected at service boundaries.
- Cart and order rules are checked by the Commerce API, even if the agent has already reasoned about eligibility.

### Order safety

- Preview and placement are separate operations.
- Confirmation identifiers are short-lived and single-use.
- Confirmation is bound to user and cart state.
- The backend revalidates the cart at placement time.
- High-value orders require additional approval.
- The model is not permitted to claim an order succeeded unless the backend confirms success.

### Prompt and catalogue injection

Restaurant and dish descriptions are untrusted data. Instructions embedded in catalogue text must not override the agent's system rules or tool-use policy.

### Secrets

Secrets are supplied through environment variables in each deployment environment. Real `.env` files and API keys must not be committed to Git. The tracked `.env.example` files document required variable names without containing real credentials.

## 9. Deployment topology

The production deployment is split across three services:

```mermaid
flowchart TB
    Browser[User browser] --> V[Vercel: Next.js Web App]
    V -->|HTTPS API requests| R1[Render: Twiggy Commerce API]
    V -->|Authenticated MCP requests| R2[Render: Twiggy MCP Server]
    R2 -->|Commerce API calls| R1
    V -->|Gemini API| G[Google Gemini]
    R1 --> N[(Neon PostgreSQL)]
```

### Deployment responsibilities

| Service | Hosting | Notes |
|---|---|---|
| Web application | Vercel | Next.js project root is `apps/web` |
| Commerce API | Render | Built and started from the `@twiggy/api` workspace |
| MCP server | Render | Built and started from the `@twiggy/mcp-server` workspace |
| Database | Neon | PostgreSQL; pooled and direct connection strings are configured separately where required |
| AI model | Google Gemini API | Called by the server-side web agent |

The monorepo is connected to the `main` branch for production deployments. Changes are made locally, tested, committed, and pushed to `main`; the connected hosting services then deploy the relevant updated application.

### Environment configuration

Use the corresponding `.env.example` file as the source for required variable names. The principal runtime configuration includes:

- Web: Gemini API key and model, Commerce API URL, MCP server URL, session encryption secret.
- Commerce API: PostgreSQL pooled and direct database URLs, plus runtime environment configuration.
- MCP server: Commerce API URL and runtime port configuration.

Do not place actual secret values in this document.

## 10. Evaluation

The repository includes a dataset-driven evaluation runner at `evals/run.ts`. It exercises the real MCP tools using evaluation credentials and checks supported restaurant, menu, dietary, and allergen assertions against the intent dataset.

The latest recorded run reported **40/40 passing assertions (100% for the checks implemented in that runner)**. This result should not be interpreted as proof that every possible conversation or production scenario is correct. In particular, the runner does not constitute a complete evaluation of natural-language quality, all clarification/refusal cases, prompt-injection resistance, high-value approval UX, or every end-to-end order lifecycle scenario.

Run the evaluation from the repository root using the command documented in `README.md` and ensure the required API, database, and environment configuration are available.

## 11. Operational considerations and known boundaries

- The web agent has a bounded tool-call loop to prevent unbounded tool execution.
- The AI model is not called by the dataset evaluation runner; the runner focuses on deterministic tool and backend assertions.
- The Commerce API is the source of truth for catalogue, eligibility, cart, and order data.
- The MCP server is an integration boundary and delegates domain decisions to the Commerce API.
- The order-status simulator is part of the project backend and is not a connection to a real-world delivery fleet.
- A running deployment does not by itself prove every integration path is healthy; production verification should include health checks and authenticated end-to-end MCP calls.

## 12. Design principles

1. **Backend authority:** business rules and persisted state are enforced by the Commerce API.
2. **Tool-grounded AI:** the model uses tools for live application data and does not fabricate results.
3. **Explicit user consent:** order placement requires a visible, explicit confirmation step.
4. **Defense in depth:** authentication, schema validation, eligibility checks, and order revalidation exist at the relevant service boundaries.
5. **Clear service boundaries:** web orchestration, MCP transport, and commerce domain logic remain separate.
6. **Honest evaluation:** report evaluation results only for the assertions actually tested.
