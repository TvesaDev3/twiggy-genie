
import type { Prisma } from "../../generated/prisma/client.js";
import type {
  Diet,
  VegType,
  Allergen,
} from "../../generated/prisma/enums.js";

const allowedVegTypes: Record<Diet, VegType[]> = {
  VEG: ["VEG"],
  JAIN: ["VEG"],
  EGGETARIAN: ["VEG", "EGG"],
  NONVEG: ["VEG", "EGG", "NONVEG"],
};

export function buildEligibleDishWhere(
  diet: Diet,
  excludedAllergens: Allergen[],
  maxDishPrice?: number,
): Prisma.DishWhereInput {
  return {
    vegType: {
      in: allowedVegTypes[diet],
    },

    ...(diet === "JAIN" ? { jainFriendly: true } : {}),

    ...(excludedAllergens.length > 0
      ? {
          NOT: {
            allergens: {
              hasSome: excludedAllergens,
            },
          },
        }
      : {}),

    ...(maxDishPrice !== undefined
      ? {
          price: {
            lte: maxDishPrice,
          },
        }
      : {}),
  };
}
