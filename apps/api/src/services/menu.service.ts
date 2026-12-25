
import { prisma } from "../lib/prisma.js";
import { buildEligibleDishWhere } from "./dish-eligibility.service.js";

export async function getRestaurantMenu(
  restaurantId: string,
  userId: string,
) {
  const preference = await prisma.userPreference.findUnique({
    where: { userId },
    select: {
      diet: true,
      allergens: true,
    },
  });

  if (!preference) {
    throw new Error("USER_PREFERENCE_NOT_FOUND");
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },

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
    },
  });

  if (!restaurant) {
    return null;
  }

  const dishFilter = buildEligibleDishWhere(
    preference.diet,
    preference.allergens,
  );

  const dishes = await prisma.dish.findMany({
    where: {
      restaurantId,
      ...dishFilter,
    },

    select: {
      id: true,
      name: true,
      vegType: true,
      jainFriendly: true,
      spiceLevel: true,
      allergens: true,
      price: true,
      prepMinutes: true,
      rating: true,
    },

    orderBy: [
      { rating: "desc" },
      { price: "asc" },
    ],
  });

  return {
    restaurant,
    dishes,
    suitableDishCount: dishes.length,
  };
}
