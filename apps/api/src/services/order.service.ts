
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { buildEligibleDishWhere } from "./dish-eligibility.service.js";

const CONFIRMATION_TTL_MS = 5 * 60 * 1000;
const DELIVERY_FEE = 0;
const AVERAGE_DELIVERY_SPEED_KMH = 25;
const EARTH_RADIUS_KM = 6371;

function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_KM * c;
}

function calculateTravelTimeMinutes(
  distanceKm: number,
): number {
  return Math.ceil(
    (distanceKm / AVERAGE_DELIVERY_SPEED_KMH) * 60,
  );
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function createCartFingerprint(
  items: Array<{
    dishId: string;
    quantity: number;
    unitPrice: number;
  }>,
): string {
  const canonicalItems = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }));

  return createHash("sha256")
    .update(JSON.stringify(canonicalItems))
    .digest("hex");
}

export async function previewOrder(userId: string) {
  return prisma.$transaction(
    async (tx) => {
      const [cart, preference, address] = await Promise.all([
        tx.cart.findUnique({
          where: { userId },
          include: {
            restaurant: {
              select: {
                id: true,
                name: true,
                city: true,
                isOpen: true,
                latitude: true,
                longitude: true,
              },
            },
            items: {
              include: {
                dish: {
                  select: {
                    id: true,
                    name: true,
                    restaurantId: true,
                    vegType: true,
                    jainFriendly: true,
                    allergens: true,
                    price: true,
                    prepMinutes: true,
                  },
                },
              },
              orderBy: { createdAt: "asc" },
            },
          },
        }),
        tx.userPreference.findUnique({
          where: { userId },
          select: {
            diet: true,
            allergens: true,
            city: true,
            defaultBudget: true,
          },
        }),
        tx.userAddress.findFirst({
          where: { userId, isDefault: true },
          orderBy: { createdAt: "asc" },
        }),
      ]);

      if (!preference) {
        throw new Error("USER_PREFERENCE_NOT_FOUND");
      }

      if (!cart || cart.items.length === 0 || !cart.restaurant) {
        throw new Error("CART_EMPTY");
      }

      if (!cart.restaurant.isOpen) {
        throw new Error("RESTAURANT_CLOSED");
      }

      if (
        cart.restaurant.city.toLowerCase() !==
          preference.city.toLowerCase() ||
        (address &&
          address.city.toLowerCase() !==
            preference.city.toLowerCase())
      ) {
        throw new Error("RESTAURANT_OUTSIDE_USER_CITY");
      }

      const eligibleWhere = buildEligibleDishWhere(
        preference.diet,
        preference.allergens,
      );

      let subtotal = 0;
      let maxPrepMinutes = 0;
      let travelTimeMinutes: number | null = null;
      let estimatedDeliveryMinutes: number | null = null;

      if (
      address?.latitude != null &&
      address.longitude != null
      ) {
      const distanceKm = calculateDistanceKm(
        cart.restaurant.latitude,
        cart.restaurant.longitude,
        address.latitude,
        address.longitude,
      );

      travelTimeMinutes = calculateTravelTimeMinutes(distanceKm);
      }

      for (const item of cart.items) {
        const dish = item.dish;

        if (
          dish.restaurantId !== cart.restaurant.id ||
          dish.price !== item.unitPrice
        ) {
          throw new Error("CART_PRICE_OR_RESTAURANT_CHANGED");
        }

        const stillEligible = await tx.dish.findFirst({
          where: {
            id: dish.id,
            ...eligibleWhere,
          },
          select: { id: true },
        });

        if (!stillEligible) {
          throw new Error("DISH_NOT_FOUND_OR_NOT_ELIGIBLE");
        }

        subtotal += item.unitPrice * item.quantity;
        maxPrepMinutes = Math.max(
          maxPrepMinutes,
          dish.prepMinutes,
        );
      }

      if (travelTimeMinutes !== null) {
        estimatedDeliveryMinutes = maxPrepMinutes + travelTimeMinutes;
      }

      if (
        preference.defaultBudget !== null &&
        subtotal + DELIVERY_FEE > preference.defaultBudget
      ) {
        throw new Error("BUDGET_EXCEEDED");
      }

      const fingerprint = createCartFingerprint(
        cart.items.map((item) => ({
          dishId: item.dishId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      );

      const rawConfirmationId = randomBytes(32).toString("base64url");
      const expiresAt = new Date(
        Date.now() + CONFIRMATION_TTL_MS,
      );

      await tx.orderConfirmation.create({
        data: {
          tokenHash: hashToken(rawConfirmationId),
          userId,
          cartId: cart.id,
          cartVersion: cart.version,
          cartFingerprint: fingerprint,
          subtotal,
          deliveryFee: DELIVERY_FEE,
          total: subtotal + DELIVERY_FEE,
          expiresAt,
        },
      });

      return {
        restaurant: {
          id: cart.restaurant.id,
          name: cart.restaurant.name,
          city: cart.restaurant.city,
        },
        items: cart.items.map((item) => ({
          dishId: item.dishId,
          name: item.dish.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.unitPrice * item.quantity,
        })),
        subtotal,
        deliveryFee: DELIVERY_FEE,
        total: subtotal + DELIVERY_FEE,
        preparationMinutes: maxPrepMinutes,
        travelTimeMinutes,
        estimatedDeliveryMinutes,
        deliveryAddress: address
          ? {
              addressLine1: address.addressLine1,
              addressLine2: address.addressLine2,
              city: address.city,
              state: address.state,
              postalCode: address.postalCode,
            }
          : null,
        deliveryCity: preference.city,
        confirmationId: rawConfirmationId,
        confirmationExpiresAt: expiresAt,
        requiresAdditionalConfirmation: subtotal + DELIVERY_FEE > 2000,
        message:
          "Review the order details and explicitly confirm before placing the order.",
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}


export async function placeOrder(
  userId: string,
  confirmationId: string,
  additionalApproval = false,
) {
  if (!confirmationId || /\s/.test(confirmationId)) {
    throw new Error("INVALID_CONFIRMATION");
  }

  const tokenHash = hashToken(confirmationId);

  return prisma.$transaction(
    async (tx) => {
      const confirmation = await tx.orderConfirmation.findFirst({
        where: {
          tokenHash,
          userId,
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
      });

      if (!confirmation) {
        throw new Error("INVALID_OR_EXPIRED_CONFIRMATION");
      }

      const [cart, preference, address] = await Promise.all([
        tx.cart.findUnique({
          where: { userId },
          include: {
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
                    restaurantId: true,
                    vegType: true,
                    jainFriendly: true,
                    allergens: true,
                    price: true,
                    prepMinutes: true,
                  },
                },
              },
              orderBy: { createdAt: "asc" },
            },
          },
        }),
        tx.userPreference.findUnique({
          where: { userId },
          select: {
            diet: true,
            allergens: true,
            city: true,
            defaultBudget: true,
          },
        }),
        tx.userAddress.findFirst({
          where: { userId, isDefault: true },
          orderBy: { createdAt: "asc" },
        }),
      ]);

      if (!preference) {
        throw new Error("USER_PREFERENCE_NOT_FOUND");
      }

      if (!cart || cart.items.length === 0 || !cart.restaurant) {
        throw new Error("CART_EMPTY");
      }

      if (
        cart.id !== confirmation.cartId ||
        cart.version !== confirmation.cartVersion
      ) {
        throw new Error("CART_CHANGED_AFTER_PREVIEW");
      }

      if (!cart.restaurant.isOpen) {
        throw new Error("RESTAURANT_CLOSED");
      }

      if (
        cart.restaurant.city.toLowerCase() !==
          preference.city.toLowerCase() ||
        (address &&
          address.city.toLowerCase() !==
            preference.city.toLowerCase())
      ) {
        throw new Error("RESTAURANT_OUTSIDE_USER_CITY");
      }

      const eligibleWhere = buildEligibleDishWhere(
        preference.diet,
        preference.allergens,
      );

      let subtotal = 0;

      for (const item of cart.items) {
        if (
          item.dish.restaurantId !== cart.restaurant.id ||
          item.dish.price !== item.unitPrice
        ) {
          throw new Error("CART_PRICE_OR_RESTAURANT_CHANGED");
        }

        const eligibleDish = await tx.dish.findFirst({
          where: {
            id: item.dishId,
            ...eligibleWhere,
          },
          select: { id: true },
        });

        if (!eligibleDish) {
          throw new Error("DISH_NOT_FOUND_OR_NOT_ELIGIBLE");
        }

        subtotal += item.unitPrice * item.quantity;
      }

      const total = subtotal + DELIVERY_FEE;

      if (
        preference.defaultBudget !== null &&
        total > preference.defaultBudget
      ) {
        throw new Error("BUDGET_EXCEEDED");
      }

      if (
        subtotal !== confirmation.subtotal ||
        DELIVERY_FEE !== confirmation.deliveryFee ||
        total !== confirmation.total
      ) {
        throw new Error("CONFIRMATION_TOTAL_MISMATCH");
      }

      if (total > 2000 && additionalApproval !== true) {
        throw new Error("ADDITIONAL_CONFIRMATION_REQUIRED");
      }

      const fingerprint = createCartFingerprint(
        cart.items.map((item) => ({
          dishId: item.dishId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      );

      if (fingerprint !== confirmation.cartFingerprint) {
        throw new Error("CART_CONTENT_CHANGED");
      }

      const consumed = await tx.orderConfirmation.updateMany({
        where: {
          id: confirmation.id,
          userId,
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          consumedAt: new Date(),
        },
      });

      if (consumed.count !== 1) {
        throw new Error("CONFIRMATION_ALREADY_USED");
      }

      const orderNumber =
        `TWG-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`;

      const addressSnapshot = address
        ? [
            address.addressLine1,
            address.addressLine2,
            address.city,
            address.state,
            address.postalCode,
          ]
            .filter(Boolean)
            .join(", ")
        : null;

      const order = await tx.order.create({
        data: {
          orderNumber,
          userId,
          restaurantId: cart.restaurant.id,
          status: "PLACED",
          subtotal,
          deliveryFee: DELIVERY_FEE,
          total,
          deliveryAddressId: address?.id ?? null,
          deliveryAddressSnapshot: addressSnapshot,
          deliveryCity: preference.city,
          deliveryLatitude: address?.latitude ?? null,
          deliveryLongitude: address?.longitude ?? null,
          items: {
            create: cart.items.map((item) => ({
              dishId: item.dishId,
              dishName: item.dish.name,
              vegType: item.dish.vegType,
              allergens: item.dish.allergens,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              lineTotal: item.unitPrice * item.quantity,
            })),
          },
          statusHistory: {
            create: {
              status: "PLACED",
              note: "Order placed successfully.",
            },
          },
        },
        include: {
          restaurant: {
            select: {
              id: true,
              name: true,
              city: true,
            },
          },
          items: true,
          statusHistory: {
            orderBy: { createdAt: "asc" },
          },
        },
      });

      await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: { orderId: order.id },
      });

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

      return order;
    },
    {
      isolationLevel: "Serializable",
    },
  );
}


export async function trackOrder(
  userId: string,
  orderNumber: string,
) {
  const order = await prisma.order.findFirst({
    where: {
      orderNumber,
      userId,
    },
    include: {
      restaurant: {
        select: {
          id: true,
          name: true,
          city: true,
        },
      },
      items: {
        orderBy: {
          createdAt: "asc",
        },
      },
      statusHistory: {
        orderBy: {
          createdAt: "asc",
        },
      },
    },
  });

  if (!order) {
    throw new Error("ORDER_NOT_FOUND");
  }

  return {
    orderNumber: order.orderNumber,
    status: order.status,
    restaurant: order.restaurant,
    items: order.items.map((item) => ({
      dishId: item.dishId,
      name: item.dishName,
      vegType: item.vegType,
      allergens: item.allergens,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    currency: order.currency,
    deliveryAddress: order.deliveryAddressSnapshot,
    deliveryCity: order.deliveryCity,
    placedAt: order.placedAt,
    acceptedAt: order.acceptedAt,
    deliveredAt: order.deliveredAt,
    cancelledAt: order.cancelledAt,
    statusHistory: order.statusHistory.map((entry) => ({
      status: entry.status,
      note: entry.note,
      createdAt: entry.createdAt,
    })),
  };
}

export async function advanceOrderStatus(
  userId: string,
  orderNumber: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const order = await tx.order.findFirst({
        where: {
          orderNumber,
          userId,
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
        },
      });

      if (!order) {
        throw new Error("ORDER_NOT_FOUND");
      }

      let nextStatus:
        | "ACCEPTED"
        | "PREPARING"
        | "OUT_FOR_DELIVERY"
        | "DELIVERED";

      switch (order.status) {
        case "PLACED":
          nextStatus = "ACCEPTED";
          break;

        case "ACCEPTED":
          nextStatus = "PREPARING";
          break;

        case "PREPARING":
          nextStatus = "OUT_FOR_DELIVERY";
          break;

        case "OUT_FOR_DELIVERY":
          nextStatus = "DELIVERED";
          break;

        case "DELIVERED":
          throw new Error("ORDER_ALREADY_DELIVERED");

        case "CANCELLED":
          throw new Error("ORDER_ALREADY_CANCELLED");

        default:
          throw new Error("INVALID_ORDER_TRANSITION");
      }

      const now = new Date();

      const updateResult = await tx.order.updateMany({
        where: {
          id: order.id,
          status: order.status,
        },
        data: {
          status: nextStatus,
          ...(nextStatus === "ACCEPTED" && {
            acceptedAt: now,
          }),
          ...(nextStatus === "DELIVERED" && {
            deliveredAt: now,
          }),
        },
      });

      if (updateResult.count !== 1) {
        throw new Error("ORDER_STATUS_CONFLICT");
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: nextStatus,
          note: `Order status updated to ${nextStatus}`,
        },
      });

      return {
        orderNumber: order.orderNumber,
        previousStatus: order.status,
        status: nextStatus,
        updatedAt: now,
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}

export async function cancelOrder(
  userId: string,
  orderNumber: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const order = await tx.order.findFirst({
        where: {
          orderNumber,
          userId,
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
        },
      });

      if (!order) {
        throw new Error("ORDER_NOT_FOUND");
      }

      if (order.status === "CANCELLED") {
        throw new Error("ORDER_ALREADY_CANCELLED");
      }

      if (order.status === "DELIVERED") {
        throw new Error("ORDER_ALREADY_DELIVERED");
      }

      if (
        order.status !== "PLACED" &&
        order.status !== "ACCEPTED"
      ) {
        throw new Error("ORDER_CANNOT_BE_CANCELLED");
      }

      const now = new Date();

      const updateResult = await tx.order.updateMany({
        where: {
          id: order.id,
          status: order.status,
        },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
        },
      });

      if (updateResult.count !== 1) {
        throw new Error("ORDER_STATUS_CONFLICT");
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: "CANCELLED",
          note: "Order cancelled by customer.",
        },
      });

      return {
        orderNumber: order.orderNumber,
        previousStatus: order.status,
        status: "CANCELLED" as const,
        cancelledAt: now,
      };
    },
    {
      isolationLevel: "Serializable",
    },
  );
}
