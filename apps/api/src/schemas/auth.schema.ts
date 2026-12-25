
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

export const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),

  password: z.string().min(12).max(128),

  displayName: z.string().trim().min(1).max(100),

  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),

  allergens: z.array(allergenSchema).max(7).default([]),

  city: z.string().trim().min(1).max(100),

  budget: z.number().int().positive().optional(),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),

  password: z.string().min(1).max(128),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
