
import { prisma } from "../lib/prisma.js";
import { buildEligibleDishWhere } from "./dish-eligibility.service.js";

const cartInclude = {
  restaurant: {
    select: {
      id: true,
      name: true,
      city: true,
      isOpen: true,
    },
  },
  items: {
    include: {
      dish: {
        select: {
          id: true,
          name: true,
          vegType: true,
          allergens: true,
          price: true,
          prepMinutes: true,
        },
      },
    },
    orderBy: {
      createdAt: "asc" as const,
    },
  },
} as const;

export async function getCart(userId: string) {
  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: cartInclude,
  });

  if (!cart) {
    return {
      id: null,
      restaurant: null,
      version: 0,
      items: [],
      subtotal: 0,
      itemCount: 0,
    };
  }

  const subtotal = cart.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );

  return {
    ...cart,
    subtotal,
    itemCount: cart.items.reduce(
      (sum, item) => sum + item.quantity,
      0,
    ),
  };
}

export async function addDishToCart(
  userId: string,
  dishId: string,
  quantity: number,
) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw new Error("INVALID_QUANTITY");
  }

  return prisma.$transaction(
    async (tx) => {
      const preference = await tx.userPreference.findUnique({
        where: { userId },
        select: {
          diet: true,
          allergens: true,
          city: true,
        },
      });

      if (!preference) {
        throw new Error("USER_PREFERENCE_NOT_FOUND");
      }

      const dish = await tx.dish.findFirst({
        where: {
          id: dishId,
          ...buildEligibleDishWhere(
            preference.diet,
            preference.allergens,
          ),
        },
        include: {
          restaurant: {
            select: {
              id: true,
              name: true,
              city: true,
              isOpen: true,
            },
          },
        },
      });

      if (!dish) {
        throw new Error("DISH_NOT_FOUND_OR_NOT_ELIGIBLE");
      }

      if (
        dish.restaurant.city.toLowerCase() !==
        preference.city.toLowerCase()
        ) {
        throw new Error("RESTAURANT_OUTSIDE_USER_CITY");
      }

      if (!dish.restaurant.isOpen) {
        throw new Error("RESTAURANT_CLOSED");
      }

      const cart = await tx.cart.upsert({
        where: { userId },
        create: { userId },
        update: {},
        select: {
          id: true,
          restaurantId: true,
        },
      });

      if (
        cart.restaurantId !== null &&
        cart.restaurantId !== dish.restaurantId
      ) {
        throw new Error("DIFFERENT_RESTAURANT_IN_CART");
      }

      if (cart.restaurantId === null) {
        await tx.cart.update({
          where: { id: cart.id },
          data: {
            restaurantId: dish.restaurantId,
          },
        });
      }

      const existingItem = await tx.cartItem.findUnique({
        where: {
            cartId_dishId: {
            cartId: cart.id,
            dishId: dish.id,
            },
        },
        select: {
            quantity: true,
        },
        });

        const newQuantity = (existingItem?.quantity ?? 0) + quantity;

        if (newQuantity > 20) {
        throw new Error("MAX_ITEM_QUANTITY_EXCEEDED");
        }

        await tx.cartItem.upsert({
        where: {
            cartId_dishId: {
            cartId: cart.id,
            dishId: dish.id,
            },
        },
        create: {
            cartId: cart.id,
            dishId: dish.id,
            quantity: newQuantity,
            unitPrice: dish.price,
        },
        update: {
            quantity: newQuantity,
            unitPrice: dish.price,
        },
        });

      await tx.cart.update({
        where: { id: cart.id },
        data: {
          version: {
            increment: 1,
          },
        },
      });

      return cart.id;
    },
    {
      isolationLevel: "Serializable",
    },
  ).then((cartId) =>
    getCart(userId).then((cart) => ({
      ...cart,
      id: cartId,
    })),
  );
}


export async function updateCartItemQuantity(
  userId: string,
  cartItemId: string,
  quantity: number,
) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 20) {
    throw new Error("INVALID_QUANTITY");
  }

  await prisma.$transaction(
    async (tx) => {
      const cart = await tx.cart.findUnique({
        where: { userId },
        select: { id: true },
      });

      if (!cart) {
        throw new Error("CART_NOT_FOUND");
      }

      const item = await tx.cartItem.findFirst({
        where: {
          id: cartItemId,
          cartId: cart.id,
        },
        select: {
          id: true,
          quantity: true,
        },
      });

      if (!item) {
        throw new Error("CART_ITEM_NOT_FOUND");
      }

      if (item.quantity === quantity) {
        return;
      }

      if (quantity === 0) {
        await tx.cartItem.delete({
          where: { id: item.id },
        });

        const remainingItems = await tx.cartItem.count({
          where: { cartId: cart.id },
        });

        await tx.cart.update({
          where: { id: cart.id },
          data: {
            ...(remainingItems === 0 ? { restaurantId: null } : {}),
            version: { increment: 1 },
          },
        });

        return;
      }

      await tx.cartItem.update({
        where: { id: item.id },
        data: { quantity },
      });

      await tx.cart.update({
        where: { id: cart.id },
        data: {
          version: { increment: 1 },
        },
      });
    },
    {
      isolationLevel: "Serializable",
    },
  );

  return getCart(userId);
}

export async function removeCartItem(
  userId: string,
  cartItemId: string,
) {
  return updateCartItemQuantity(userId, cartItemId, 0);
}

export async function clearCart(userId: string) {
  await prisma.$transaction(
    async (tx) => {
      const cart = await tx.cart.findUnique({
        where: { userId },
        select: {
          id: true,
          restaurantId: true,
          _count: {
            select: { items: true },
          },
        },
      });

      if (!cart) {
        return;
      }

      if (cart._count.items === 0 && cart.restaurantId === null) {
        return;
      }

      await tx.cartItem.deleteMany({
        where: { cartId: cart.id },
      });

      await tx.cart.update({
        where: { id: cart.id },
        data: {
          restaurantId: null,
          version: { increment: 1 },
        },
      });
    },
    {
      isolationLevel: "Serializable",
    },
  );

  return getCart(userId);
}

