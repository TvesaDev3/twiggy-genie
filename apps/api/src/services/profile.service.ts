
import { prisma } from "../lib/prisma.js";

export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      id: true,
      displayName: true,
      createdAt: true,
      preference: {
        select: {
          diet: true,
          allergens: true,
          city: true,
          defaultBudget: true,
        },
      },
    },
  });

  if (!user) {
    return null;
  }

  if (!user.preference) {
    return {
      id: user.id,
      displayName: user.displayName,
      createdAt: user.createdAt,
      preference: null,
    };
  }

  const dietMap = {
    VEG: "veg",
    JAIN: "jain",
    EGGETARIAN: "eggetarian",
    NONVEG: "nonveg",
  } as const;

  const allergenMap = {
    DAIRY: "dairy",
    EGG: "egg",
    GLUTEN: "gluten",
    PEANUT: "peanut",
    SHELLFISH: "shellfish",
    SOY: "soy",
    TREE_NUT: "tree_nut",
  } as const;

  return {
    id: user.id,
    displayName: user.displayName,
    createdAt: user.createdAt,
    preference: {
      diet: dietMap[user.preference.diet],
      allergens: user.preference.allergens.map(
        (allergen) => allergenMap[allergen],
      ),
      city: user.preference.city,
      budget: user.preference.defaultBudget,
    },
  };
}
