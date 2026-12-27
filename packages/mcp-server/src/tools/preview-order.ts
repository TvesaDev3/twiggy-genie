import { commerceApiRequest } from "../services/commerce-api.client.js";
import { previewOrderSchema } from "../schemas/tool-inputs.js";
import type { AuthenticatedUser } from "../auth/authenticate.js";

export async function previewOrderTool(
  user: AuthenticatedUser,
  input: unknown,
) {
  const parsed = previewOrderSchema.safeParse(input);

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
      "/api/orders/preview",
      {
        method: "POST",
        body: JSON.stringify({}),
      },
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
                : "Unable to preview order",
          }),
        },
      ],
    };
  }
}