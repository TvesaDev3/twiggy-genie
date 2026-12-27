
import {
  commerceApiRequest,
} from "../services/commerce-api.client.js";

import {
  searchRestaurantsSchema,
} from "../schemas/tool-inputs.js";

import type {
  AuthenticatedUser,
} from "../auth/authenticate.js";

export async function searchRestaurantsTool(
  user: AuthenticatedUser,
  input: unknown,
) {
  const parsed = searchRestaurantsSchema.safeParse(input);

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

  const params = new URLSearchParams();

  const {
    city,
    cuisine,
    minRating,
    openNow,
    maxPrice,
    diet,
    allergens,
  } = parsed.data;

  if (city !== undefined) params.set("city", city);
  if (cuisine !== undefined) params.set("cuisine", cuisine);

  if (minRating !== undefined) {
    params.set("minRating", String(minRating));
  }

  if (openNow !== undefined) {
    params.set("openNow", String(openNow));
  }

  if (maxPrice !== undefined) {
    params.set("maxPrice", String(maxPrice));
  }

  if (diet !== undefined) params.set("diet", diet);

  if (allergens && allergens.length > 0) {
    params.set("allergens", allergens.join(","));
  }

  const query = params.toString();

  try {
    const result = await commerceApiRequest<unknown>(
      user.accessToken,
      `/api/restaurants${query ? `?${query}` : ""}`,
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
                : "Restaurant search failed",
          }),
        },
      ],
    };
  }
}
