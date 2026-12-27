
import { Router } from "express";
import { z } from "zod";
import { authenticateBearerToken } from "../middleware/auth.middleware.js";
import { searchRestaurants } from "../services/restaurant.service.js";
import { getRestaurantMenu } from "../services/menu.service.js";

const router = Router();


const allergenSchema = z.enum([
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
]);

const searchQuerySchema = z.object({
  city: z.string().trim().min(1).max(100).optional(),

  cuisine: z.string().trim().min(1).max(100).optional(),

  minRating: z.coerce.number().min(0).max(5).optional(),

  openNow: z.enum(["true", "false"]).optional(),

  maxPrice: z.coerce.number().int().positive().optional(),

  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),

  allergens: z
    .string()
    .optional()
    .transform((value) =>
      value
        ? value.split(",").map((item) => item.trim().toLowerCase())
        : [],
    )
    .pipe(z.array(allergenSchema)),
});


const restaurantIdSchema = z.string().regex(/^R\d{3}$/, {
  message: "Invalid restaurant ID",
});

// Search restaurants.
router.get("/", authenticateBearerToken, async (req, res) => {
  const parsed = searchQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid search parameters",
      details: parsed.error.issues,
    });
  }

  try {
    const restaurants = await searchRestaurants(
    {
        ...(parsed.data.city !== undefined && {
        city: parsed.data.city,
        }),

        ...(parsed.data.cuisine !== undefined && {
        cuisine: parsed.data.cuisine,
        }),

        ...(parsed.data.minRating !== undefined && {
        minRating: parsed.data.minRating,
        }),

        ...(parsed.data.maxPrice !== undefined && {
        maxPrice: parsed.data.maxPrice,
        }),

        ...(parsed.data.diet !== undefined && {
        diet: parsed.data.diet,
        }),

        ...(parsed.data.allergens.length > 0 && {
        allergens: parsed.data.allergens,
        }),

        ...(parsed.data.openNow !== undefined && {
        openNow: parsed.data.openNow === "true",
        }),
    },
  res.locals.userId as string,
);

    return res.status(200).json({
      count: restaurants.length,
      restaurants,
    });
  } catch (error) {
    if (error instanceof Error &&
        error.message === "USER_PREFERENCE_NOT_FOUND") {
      return res.status(404).json({
        error: "User preferences not found",
      });
    }

    console.error("Restaurant search failed:", error);

    return res.status(500).json({
      error: "Could not search restaurants",
    });
  }
});

// Retrieve a restaurant's user-filtered menu.
router.get("/:restaurantId/menu", authenticateBearerToken, async (req, res) => {
  const parsedId = restaurantIdSchema.safeParse(req.params.restaurantId);

  if (!parsedId.success) {
    return res.status(400).json({
      error: "Invalid restaurant ID",
    });
  }

  try {
    const result = await getRestaurantMenu(
      parsedId.data,
      res.locals.userId as string,
    );

    if (!result) {
      return res.status(404).json({
        error: "Restaurant not found",
      });
    }

    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof Error &&
        error.message === "USER_PREFERENCE_NOT_FOUND") {
      return res.status(404).json({
        error: "User preferences not found",
      });
    }

    console.error("Menu retrieval failed:", error);

    return res.status(500).json({
      error: "Could not retrieve restaurant menu",
    });
  }
});

export default router;
