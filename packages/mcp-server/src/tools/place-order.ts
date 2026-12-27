import { commerceApiRequest } from "../services/commerce-api.client.js";
import { placeOrderSchema } from "../schemas/tool-inputs.js";
import type { AuthenticatedUser } from "../auth/authenticate.js";

export async function placeOrderTool(
  user: AuthenticatedUser,
  input: unknown,
) {
  const parsed = placeOrderSchema.safeParse(input);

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

  const { confirmationId, additionalApproval } = parsed.data;

  try {
    const result = await commerceApiRequest<unknown>(
      user.accessToken,
      "/api/orders/place",
      {
        method: "POST",
        body: JSON.stringify({
          confirmationId,
          additionalApproval,
        }),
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
                : "Unable to place order",
          }),
        },
      ],
    };
  }
}