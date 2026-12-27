import { commerceApiRequest } from "../services/commerce-api.client.js";
import { cancelOrderSchema } from "../schemas/tool-inputs.js";
import type { AuthenticatedUser } from "../auth/authenticate.js";

export async function cancelOrderTool(
  user: AuthenticatedUser,
  input: unknown,
) {
  const parsed = cancelOrderSchema.safeParse(input);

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

  const { orderNumber } = parsed.data;

  try {
    const result = await commerceApiRequest<unknown>(
      user.accessToken,
      `/api/orders/${encodeURIComponent(orderNumber)}/cancel`,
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
                : "Unable to cancel order",
          }),
        },
      ],
    };
  }
}