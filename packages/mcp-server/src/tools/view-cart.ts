import { commerceApiRequest } from "../services/commerce-api.client.js";
import { viewCartSchema } from "../schemas/tool-inputs.js";
import type { AuthenticatedUser } from "../auth/authenticate.js";

export async function viewCartTool(
  user: AuthenticatedUser,
  input: unknown,
) {
  const parsed = viewCartSchema.safeParse(input);

  if (!parsed.success) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            error: "INVALID_INPUT",
            details: parsed.error.issues,
          }),
        },
      ],
    };
  }

  try {
    const result = await commerceApiRequest<unknown>(
      user.accessToken,
      "/api/cart",
      { method: "GET" },
    );

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            error:
              error instanceof Error
                ? error.message
                : "Unable to retrieve cart",
          }),
        },
      ],
    };
  }
}