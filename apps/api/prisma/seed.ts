
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { z } from "zod";

// Load the API workspace environment before importing Prisma.
dotenv.config({
  path: fileURLToPath(new URL("../.env", import.meta.url)),
});

const datasetDirectory = new URL(
  "../../../data/twiggy_genie_v1/",
  import.meta.url,
);

const RestaurantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int(),
});

const DishSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int(),
  allergens: z.array(
    z.enum([
      "dairy",
      "egg",
      "gluten",
      "peanut",
      "shellfish",
      "soy",
      "tree_nut",
    ]),
  ),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number(),
});

const RestaurantsSchema = z.array(RestaurantSchema);
const DishesSchema = z.array(DishSchema);

type RestaurantInput = z.infer<typeof RestaurantSchema>;
type DishInput = z.infer<typeof DishSchema>;

const vegTypeMap = {
  veg: "VEG",
  egg: "EGG",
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

function mapRestaurant(restaurant: RestaurantInput) {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: restaurant.description,
    latitude: restaurant.lat,
    longitude: restaurant.lng,
    rating: restaurant.rating,
    openHours: restaurant.open_hours,
    isOpen: restaurant.is_open,
    priceBand: restaurant.price_band,
  };
}

function mapDish(dish: DishInput) {
  return {
    id: dish.id,
    restaurantId: dish.restaurant_id,
    name: dish.name,
    vegType: vegTypeMap[dish.veg_type],
    jainFriendly: dish.jain_friendly,
    spiceLevel: dish.spice_level,
    allergens: dish.allergens.map((allergen) => allergenMap[allergen]),
    price: dish.price,
    prepMinutes: dish.prep_minutes,
    rating: dish.rating,
  };
}

function validateDataset(
  restaurants: RestaurantInput[],
  dishes: DishInput[],
) {
  if (restaurants.length !== 120) {
    throw new Error(
      `Expected 120 restaurants, found ${restaurants.length}.`,
    );
  }

  if (dishes.length !== 3000) {
    throw new Error(
      `Expected 3000 dishes, found ${dishes.length}.`,
    );
  }

  const restaurantIds = new Set(restaurants.map((item) => item.id));
  const dishIds = new Set(dishes.map((item) => item.id));

  if (restaurantIds.size !== restaurants.length) {
    throw new Error("Duplicate restaurant IDs found in the dataset.");
  }

  if (dishIds.size !== dishes.length) {
    throw new Error("Duplicate dish IDs found in the dataset.");
  }

  for (const dish of dishes) {
    if (!restaurantIds.has(dish.restaurant_id)) {
      throw new Error(
        `Dish ${dish.id} references unknown restaurant ${dish.restaurant_id}.`,
      );
    }
  }

  const dishesPerRestaurant = new Map<string, number>();

  for (const dish of dishes) {
    dishesPerRestaurant.set(
      dish.restaurant_id,
      (dishesPerRestaurant.get(dish.restaurant_id) ?? 0) + 1,
    );
  }

  for (const restaurant of restaurants) {
    const count = dishesPerRestaurant.get(restaurant.id) ?? 0;

    if (count !== 25) {
      throw new Error(
        `Restaurant ${restaurant.id} has ${count} dishes; expected 25.`,
      );
    }
  }
}

async function main() {
  const restaurantsPath = fileURLToPath(
    new URL("restaurants.json", datasetDirectory),
  );

  const dishesPath = fileURLToPath(
    new URL("dishes.json", datasetDirectory),
  );

  const [restaurantsText, dishesText] = await Promise.all([
    readFile(restaurantsPath, "utf8"),
    readFile(dishesPath, "utf8"),
  ]);

  const restaurants = RestaurantsSchema.parse(
    JSON.parse(restaurantsText),
  );

  const dishes = DishesSchema.parse(
    JSON.parse(dishesText),
  );

  validateDataset(restaurants, dishes);

  console.log("Dataset validation successful.");
  console.log(`Restaurants: ${restaurants.length}`);
  console.log(`Dishes: ${dishes.length}`);

  // Import Prisma only after environment variables are loaded.
  const { prisma } = await import("../src/lib/prisma.js");

  try {
    await prisma.$transaction(
     async (tx) => {
        const restaurantRows = restaurants.map(mapRestaurant);

        const restaurantResult = await tx.restaurant.createMany({
            data: restaurantRows,
            skipDuplicates: true,
        });

        // Insert dishes in batches to keep database requests manageable.
        let insertedDishes = 0;

        const batchSize = 500;

        for (let index = 0; index < dishes.length; index += batchSize) {
            const batch = dishes
            .slice(index, index + batchSize)
            .map(mapDish);

            const result = await tx.dish.createMany({
            data: batch,
            skipDuplicates: true,
            });

            insertedDishes += result.count;
        }

        // Confirm that all expected source IDs exist after insertion.
        const [restaurantCount, dishCount] = await Promise.all([
            tx.restaurant.count({
            where: {
                id: { in: restaurants.map((item) => item.id) },
            },
            }),
            tx.dish.count({
            where: {
                id: { in: dishes.map((item) => item.id) },
            },
            }),
        ]);

        if (
            restaurantCount !== restaurants.length ||
            dishCount !== dishes.length
        ) {
            throw new Error(
            `Seed verification failed. Restaurants: ${restaurantCount}/${restaurants.length}; ` +
                `dishes: ${dishCount}/${dishes.length}.`,
            );
        }

        console.log("\nSeed operation completed.");
        console.log(`New restaurants inserted: ${restaurantResult.count}`);
        console.log(`New dishes inserted: ${insertedDishes}`);
        console.log(`Verified restaurants: ${restaurantCount}`);
        console.log(`Verified dishes: ${dishCount}`);
        },
        {
        maxWait: 10_000,
        timeout: 120_000,
        },
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Database seeding failed:", error);
  process.exitCode = 1;
});
