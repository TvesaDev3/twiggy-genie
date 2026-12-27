
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import type { EvalTokenInput } from "../schemas/eval-token.schema.js";

const TOKEN_TTL_HOURS = 24;

const dietMap = {
  veg: "VEG",
  jain: "JAIN",
  eggetarian: "EGGETARIAN",
  nonveg: "NONVEG",
} as const;

const allergenMap = {
  dairy: "DAIRY",
  egg: "EGG",
  gluten: "GLUTEN",
  peanut: "PEANUT",
  shellfish: "SHELLFISH",
  soy: "SOY",
  tree_nut: "TREE_NUT",
} as const;

export async function createEvalToken(input: EvalTokenInput) {
  // Generate a high-entropy bearer token.
  const token = randomBytes(32).toString("base64url");

  // Store only its SHA-256 hash in the database.
  const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

  const expiresAt = new Date(
    Date.now() + TOKEN_TTL_HOURS * 60 * 60 * 1000,
  );

  const user = await prisma.user.create({
    data: {
      preference: {
        create: {
          diet: dietMap[input.diet],
          allergens: input.allergens.map(
            (allergen) => allergenMap[allergen],
          ),
          city: input.city,
          defaultBudget: input.budget ?? null,
        },
      },
      cart: {
        create: {},
      },
      apiTokens: {
        create: {
          tokenHash,
          expiresAt,
        },
      },
    },
    select: {
      id: true,
    },
  });

  // Return the raw token only once. Never log it.
  return {
    token,
    userId: user.id,
    expiresAt,
  };
}
