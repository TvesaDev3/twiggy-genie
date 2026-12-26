import { commerceApiRequest } from "../services/commerce-api.client.js";
import { addToCartSchema } from "../schemas/tool-inputs.js";
import type { AuthenticatedUser } from "../auth/authenticate.js";

export async function addToCartTool(
  user: AuthenticatedUser,
  input: unknown,
) {
  const parsed = addToCartSchema.safeParse(input);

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

  const { dishId, quantity } = parsed.data;

  try {
    const result = await commerceApiRequest<unknown>(
      user.accessToken,
      "/api/cart/items",
      {
        method: "POST",
        body: JSON.stringify({ dishId, quantity }),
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
                : "Unable to add dish to cart",
          }),
        },
      ],
    };
  }
}