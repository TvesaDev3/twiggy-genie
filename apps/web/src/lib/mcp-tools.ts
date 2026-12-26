
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { createMcpClient } from "@/lib/mcp-client";

export interface GenieTool {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties?: Record<string, object>;
    required?: string[];
  };
}

export async function discoverMcpTools(
  accessToken: string,
): Promise<GenieTool[]> {
  const { client, transport } = await createMcpClient(accessToken);

  try {
    const result = await client.listTools();

    return result.tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: tool.inputSchema,
    }));
  } finally {
    await client.close().catch(() => undefined);
    await transport.close().catch(() => undefined);
  }
}

export async function executeMcpTool(
  accessToken: string,
  toolName: string,
  arguments_: Record<string, unknown>,
): Promise<CallToolResult> {
  const { client, transport } = await createMcpClient(accessToken);

  try {
    const result = await client.callTool({
      name: toolName,
      arguments: arguments_,
    });

    return result as CallToolResult;
  } finally {
    await client.close().catch(() => undefined);
    await transport.close().catch(() => undefined);
  }
}
