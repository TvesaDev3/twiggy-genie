
import { prisma } from "../lib/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type {
  Diet,
  Allergen,
} from "../../generated/prisma/enums.js";
import { buildEligibleDishWhere } from "./dish-eligibility.service.js";

export type DietInput = "veg" | "jain" | "eggetarian" | "nonveg";

export type AllergenInput =
  | "dairy"
  | "egg"
  | "gluten"
  | "peanut"
  | "shellfish"
  | "soy"
  | "tree_nut";

export interface RestaurantSearchInput {
  city?: string;
  cuisine?: string;
  minRating?: number;
  openNow?: boolean;
  maxPrice?: number;
  diet?: DietInput;
  allergens?: AllergenInput[];
}

const dietMap: Record<DietInput, Diet> = {
  veg: "VEG",
  jain: "JAIN",
  eggetarian: "EGGETARIAN",
  nonveg: "NONVEG",
};

const allergenMap: Record<AllergenInput, Allergen> = {
  dairy: "DAIRY",
  egg: "EGG",
  gluten: "GLUTEN",
  peanut: "PEANUT",
  shellfish: "SHELLFISH",
  soy: "SOY",
  tree_nut: "TREE_NUT",
};

export async function searchRestaurants(
  input: RestaurantSearchInput,
  userId: string,
) {
  const preference = await prisma.userPreference.findUnique({
    where: { userId },
    select: {
      city: true,
      diet: true,
      allergens: true,
    },
  });

  if (!preference) {
    throw new Error("USER_PREFERENCE_NOT_FOUND");
  }

  const city = input.city?.trim() || preference.city;

  const diet = input.diet
    ? dietMap[input.diet]
    : preference.diet;

  // Search restrictions can add allergens, never remove saved ones.
  const requestedAllergens = (input.allergens ?? []).map(
    (allergen) => allergenMap[allergen],
  );

  const excludedAllergens: Allergen[] = [
    ...new Set([
      ...preference.allergens,
      ...requestedAllergens,
    ]),
  ];

  // maxPrice currently means maximum individual dish price.
  const dishFilter = buildEligibleDishWhere(
    diet,
    excludedAllergens,
    input.maxPrice,
  );

  const where: Prisma.RestaurantWhereInput = {
    city: {
      equals: city,
      mode: "insensitive",
    },

    ...(input.cuisine
      ? {
          cuisine: {
            contains: input.cuisine.trim(),
            mode: "insensitive",
          },
        }
      : {}),

    ...(input.minRating !== undefined
      ? {
          rating: {
            gte: input.minRating,
          },
        }
      : {}),

    ...(input.openNow ? { isOpen: true } : {}),

    // Only restaurants with at least one eligible dish.
    dishes: {
      some: dishFilter,
    },
  };

  const restaurants = await prisma.restaurant.findMany({
    where,

    select: {
      id: true,
      name: true,
      city: true,
      cuisine: true,
      description: true,
      rating: true,
      openHours: true,
      isOpen: true,
      priceBand: true,

      _count: {
        select: {
          dishes: {
            where: dishFilter,
          },
        },
      },
    },

    orderBy: [
      { rating: "desc" },
      { name: "asc" },
    ],

    take: 50,
  });

  return restaurants.map((restaurant) => ({
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: restaurant.description,
    rating: restaurant.rating,
    openHours: restaurant.openHours,
    isOpen: restaurant.isOpen,
    priceBand: restaurant.priceBand,
    suitableDishCount: restaurant._count.dishes,
  }));
}
