
import { z } from "zod";

const allergenSchema = z.enum([
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
]);

export const evalTokenSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),

  allergens: z.array(allergenSchema).default([]),

  city: z.string().trim().min(1).max(100),

  budget: z.number().int().positive().optional(),
});

export type EvalTokenInput = z.infer<typeof evalTokenSchema>;
