import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { env } from "./config/env.js";
import {
  authenticateBearerToken,
  AuthenticationError,
} from "./auth/authenticate.js";
import { registerTools } from "./tools/index.js";

function sendJson(
  response: ServerResponse,
  status: number,
  body: Record<string, unknown>,
): void {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });

  response.end(JSON.stringify(body));
}

async function handleMcpRequest(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const requestUrl = new URL(
    request.url ?? "/",
    `http://${request.headers.host ?? "localhost"}`,
  );

  if (requestUrl.pathname !== "/mcp") {
    sendJson(response, 404, {
      error: "NOT_FOUND",
      message: "MCP endpoint not found",
    });
    return;
  }

  if (!["POST", "GET", "DELETE"].includes(request.method ?? "")) {
    response.setHeader("Allow", "POST, GET, DELETE");

    sendJson(response, 405, {
      error: "METHOD_NOT_ALLOWED",
      message: "Unsupported HTTP method",
    });
    return;
  }

  const authorization = request.headers.authorization;

  try {
    const user = await authenticateBearerToken(
      typeof authorization === "string" ? authorization : undefined,
    );

    const mcpServer = new McpServer({
      name: "twiggy-genie",
      version: "1.0.0",
    });

    registerTools(mcpServer, user);

    const transport = new StreamableHTTPServerTransport({});

    response.once("close", () => {
      void transport.close();
      void mcpServer.close();
    });

    await mcpServer.connect(transport);

    await transport.handleRequest(request, response);
  } catch (error) {
    if (error instanceof AuthenticationError) {
      response.setHeader("WWW-Authenticate", "Bearer");

      sendJson(response, error.status, {
        error: error.code,
        message: error.message,
      });

      return;
    }

    if (!response.headersSent && !response.writableEnded) {
      sendJson(response, 500, {
        error: "MCP_SERVER_ERROR",
        message: "The MCP request could not be processed",
      });
    }
  }
}

export function createMcpHttpServer() {
  return createServer((request, response) => {
    void handleMcpRequest(request, response);
  });
}

export function startMcpServer(): void {
  const server = createMcpHttpServer();

  server.listen(env.port, "0.0.0.0", () => {
    console.log(`Twiggy MCP server listening on port ${env.port}`);
    console.log(`MCP endpoint: http://localhost:${env.port}/mcp`);
  });

  server.on("error", (error) => {
    console.error("MCP HTTP server error:", error);
    process.exitCode = 1;
  });
}