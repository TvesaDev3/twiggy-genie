
import { z } from "zod";

export const dietSchema = z.enum([
  "veg",
  "jain",
  "eggetarian",
  "nonveg",
]);

export const allergenSchema = z.enum([
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
]);

export const searchRestaurantsSchema = z.object({
  city: z.string().trim().min(1).max(100).optional(),

  cuisine: z.string().trim().min(1).max(100).optional(),

  minRating: z.number().min(0).max(5).optional(),

  openNow: z.boolean().optional(),

  maxPrice: z.number().int().positive().optional(),

  diet: dietSchema.optional(),

  allergens: z.array(allergenSchema).max(7).optional(),
});

export const getMenuSchema = z.object({
  restaurantId: z.string().regex(/^R\d{3}$/),
});

export const addToCartSchema = z.object({
  dishId: z.string().regex(/^D\d{4}$/),

  quantity: z.number().int().min(1).max(20).default(1),
});

export const viewCartSchema = z.object({});

export const previewOrderSchema = z.object({});

export const placeOrderSchema = z.object({
  confirmationId: z.string().min(1).max(256),

  additionalApproval: z.boolean().default(false),
});

export const trackOrderSchema = z.object({
  orderNumber: z.string().regex(/^TWG-\d+-[A-F0-9]+$/),
});

export const cancelOrderSchema = z.object({
  orderNumber: z.string().regex(/^TWG-\d+-[A-F0-9]+$/),
});
