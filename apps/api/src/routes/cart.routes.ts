
import { Router } from "express";
import { z } from "zod";
import { authenticateBearerToken } from "../middleware/auth.middleware.js";
import {
  getCart,
  addDishToCart,
  updateCartItemQuantity,
  removeCartItem,
  clearCart,
} from "../services/cart.service.js";

const router = Router();

const addItemSchema = z.object({
  dishId: z.string().regex(/^D\d{4}$/, "Invalid dish ID"),
  quantity: z.number().int().min(1).max(20).default(1),
});

const updateQuantitySchema = z.object({
  quantity: z.number().int().min(0).max(20),
});

const cartItemIdSchema = z.string().cuid();

function handleCartError(error: unknown, res: Parameters<
  Parameters<typeof router.get>[1]
>[1]) {
  if (!(error instanceof Error)) {
    console.error("Unknown cart error:", error);
    return res.status(500).json({ error: "Cart operation failed" });
  }

  const clientErrors: Record<string, { status: number; message: string }> = {
    INVALID_QUANTITY: {
      status: 400,
      message: "Quantity must be between 1 and 20",
    },
    MAX_ITEM_QUANTITY_EXCEEDED: {
      status: 400,
      message: "Maximum quantity per dish is 20",
    },
    USER_PREFERENCE_NOT_FOUND: {
      status: 404,
      message: "User preferences not found",
    },
    DISH_NOT_FOUND_OR_NOT_ELIGIBLE: {
      status: 400,
      message: "Dish not found or it violates your dietary restrictions",
    },
    RESTAURANT_CLOSED: {
      status: 409,
      message: "This restaurant is currently closed",
    },
    DIFFERENT_RESTAURANT_IN_CART: {
      status: 409,
      message: "Your cart already contains items from another restaurant",
    },
    CART_NOT_FOUND: {
      status: 404,
      message: "Cart not found",
    },
    CART_ITEM_NOT_FOUND: {
      status: 404,
      message: "Cart item not found",
    },
    RESTAURANT_OUTSIDE_USER_CITY: {
      status: 409,
      message: "This restaurant is outside your selected city",
    },
  };

  const knownError = clientErrors[error.message];

  if (knownError) {
    return res.status(knownError.status).json({
      error: knownError.message,
    });
  }

  console.error("Cart operation failed:", error);
  return res.status(500).json({ error: "Cart operation failed" });
}

// View the authenticated user's cart.
router.get("/", authenticateBearerToken, async (req, res) => {
  try {
    const cart = await getCart(res.locals.userId as string);
    return res.status(200).json(cart);
  } catch (error) {
    return handleCartError(error, res);
  }
});

// Add a dish to the cart.
router.post("/items", authenticateBearerToken, async (req, res) => {
  const parsed = addItemSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid cart item",
      details: parsed.error.issues,
    });
  }

  try {
    const cart = await addDishToCart(
      res.locals.userId as string,
      parsed.data.dishId,
      parsed.data.quantity,
    );

    return res.status(200).json(cart);
  } catch (error) {
    return handleCartError(error, res);
  }
});

// Update a cart item's quantity.
router.patch("/items/:itemId", authenticateBearerToken, async (req, res) => {
  const parsedId = cartItemIdSchema.safeParse(req.params.itemId);
  const parsedBody = updateQuantitySchema.safeParse(req.body);

  if (!parsedId.success || !parsedBody.success) {
    return res.status(400).json({
      error: "Invalid cart item ID or quantity",
    });
  }

  try {
    const cart = await updateCartItemQuantity(
      res.locals.userId as string,
      parsedId.data,
      parsedBody.data.quantity,
    );

    return res.status(200).json(cart);
  } catch (error) {
    return handleCartError(error, res);
  }
});

// Remove a cart item.
router.delete("/items/:itemId", authenticateBearerToken, async (req, res) => {
  const parsedId = cartItemIdSchema.safeParse(req.params.itemId);

  if (!parsedId.success) {
    return res.status(400).json({
      error: "Invalid cart item ID",
    });
  }

  try {
    const cart = await removeCartItem(
      res.locals.userId as string,
      parsedId.data,
    );

    return res.status(200).json(cart);
  } catch (error) {
    return handleCartError(error, res);
  }
});

// Clear the authenticated user's cart.
router.delete("/", authenticateBearerToken, async (req, res) => {
  try {
    const cart = await clearCart(res.locals.userId as string);
    return res.status(200).json(cart);
  } catch (error) {
    return handleCartError(error, res);
  }
});

export default router;
