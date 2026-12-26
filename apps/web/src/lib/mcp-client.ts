
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

function getMcpServerUrl(): string {
  const url = process.env.MCP_SERVER_URL;

  if (!url) {
    throw new Error("MCP_SERVER_URL is not configured.");
  }

  return url;
}

export async function createMcpClient(accessToken: string) {
  if (!accessToken || accessToken.length > 512) {
    throw new Error("A valid access token is required.");
  }

  const endpoint = new URL(getMcpServerUrl());

  if (
    endpoint.protocol !== "http:" &&
    endpoint.protocol !== "https:"
  ) {
    throw new Error("MCP_SERVER_URL must use HTTP or HTTPS.");
  }

  const transport = new StreamableHTTPClientTransport(
    endpoint,
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(30_000),
      },
    },
  );

  const client = new Client(
    {
      name: "twiggy-genie-web",
      version: "1.0.0",
    },
    {
      capabilities: {},
    },
  );

  try {
    await client.connect(transport);

    return { client, transport };
  } catch (error) {
    await transport.close().catch(() => undefined);
    throw error;
  }
}
