
import { Router } from "express";
import { authenticateBearerToken } from "../middleware/auth.middleware.js";
import { previewOrder,placeOrder,trackOrder,advanceOrderStatus,cancelOrder } from "../services/order.service.js";

const router = Router();

router.use(authenticateBearerToken);

// POST /api/orders/preview
router.post("/preview", async (req, res) => {
  const userId = res.locals.userId as string;

  try {
    const preview = await previewOrder(userId);

    return res.status(200).json(preview);
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message : "INTERNAL_ERROR";

    const errorResponses: Record<
      string,
      { status: number; message: string }
    > = {
      USER_PREFERENCE_NOT_FOUND: {
        status: 404,
        message: "User preferences not found",
      },
      CART_EMPTY: {
        status: 400,
        message: "Your cart is empty",
      },
      RESTAURANT_CLOSED: {
        status: 409,
        message: "This restaurant is currently closed",
      },
      RESTAURANT_OUTSIDE_USER_CITY: {
        status: 409,
        message: "This restaurant is outside your selected city",
      },
      CART_PRICE_OR_RESTAURANT_CHANGED: {
        status: 409,
        message: "Cart prices or restaurant details have changed. Review your cart.",
      },
      DISH_NOT_FOUND_OR_NOT_ELIGIBLE: {
        status: 400,
        message: "One or more dishes no longer satisfy your dietary preferences",
      },
      BUDGET_EXCEEDED: {
        status: 400,
        message: "Your cart exceeds your default budget",
      },
    };

    const response = errorResponses[errorCode];

    if (response) {
      return res.status(response.status).json({
        error: errorCode,
        message: response.message,
      });
    }

    console.error("Order preview failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to preview your order",
    });
  }
});


router.post("/place", async (req, res) => {
  const userId = res.locals.userId as string;

  const confirmationId =
    typeof req.body?.confirmationId === "string"
      ? req.body.confirmationId
      : "";
  
  const additionalApproval =
    req.body?.additionalApproval === true;

  if (!confirmationId) {
    return res.status(400).json({
      error: "CONFIRMATION_ID_REQUIRED",
      message: "A valid confirmation ID is required",
    });
  }

  try {
    const order = await placeOrder(userId, confirmationId,additionalApproval);

    return res.status(201).json({
      message: "Order placed successfully",
      order,
    });
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message : "INTERNAL_ERROR";

    const errorResponses: Record<
      string,
      { status: number; message: string }
    > = {
      INVALID_CONFIRMATION: {
        status: 400,
        message: "Invalid confirmation ID",
      },
      INVALID_OR_EXPIRED_CONFIRMATION: {
        status: 400,
        message: "Confirmation ID is invalid, expired, or already used",
      },
      CONFIRMATION_ALREADY_USED: {
        status: 409,
        message: "This confirmation has already been used",
      },
      CART_CHANGED_AFTER_PREVIEW: {
        status: 409,
        message: "Your cart changed after preview. Please preview again.",
      },
      CART_CONTENT_CHANGED: {
        status: 409,
        message: "Your cart contents changed. Please preview again.",
      },
      CONFIRMATION_TOTAL_MISMATCH: {
        status: 409,
        message: "Order total changed. Please preview again.",
      },
      CART_PRICE_OR_RESTAURANT_CHANGED: {
        status: 409,
        message: "Cart prices or restaurant details changed. Please review your cart.",
      },
      CART_EMPTY: {
        status: 400,
        message: "Your cart is empty",
      },
      RESTAURANT_CLOSED: {
        status: 409,
        message: "This restaurant is currently closed",
      },
      RESTAURANT_OUTSIDE_USER_CITY: {
        status: 409,
        message: "This restaurant is outside your selected city",
      },
      DISH_NOT_FOUND_OR_NOT_ELIGIBLE: {
        status: 400,
        message: "One or more dishes no longer satisfy your dietary preferences",
      },
      BUDGET_EXCEEDED: {
        status: 400,
        message: "Your cart exceeds your default budget",
      },
      USER_PREFERENCE_NOT_FOUND: {
        status: 404,
        message: "User preferences not found",
      },
      ADDITIONAL_CONFIRMATION_REQUIRED: {
        status: 400,
        message: "This order exceeds ₹2,000 and requires explicit additional approval.",
      },
    };

    const response = errorResponses[errorCode];

    if (response) {
      return res.status(response.status).json({
        error: errorCode,
        message: response.message,
      });
    }

    console.error("Order placement failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to place your order",
    });
  }
});


router.get("/:orderNumber", async (req, res) => {
  const userId = res.locals.userId as string;
  const { orderNumber } = req.params;

  if (!orderNumber || !/^TWG-\d+-[A-F0-9]+$/.test(orderNumber)) {
    return res.status(400).json({
      error: "INVALID_ORDER_NUMBER",
      message: "Invalid order number",
    });
  }

  try {
    const order = await trackOrder(userId, orderNumber);

    return res.status(200).json(order);
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message : "INTERNAL_ERROR";

    if (errorCode === "ORDER_NOT_FOUND") {
      return res.status(404).json({
        error: "ORDER_NOT_FOUND",
        message: "Order not found",
      });
    }

    console.error("Order tracking failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to track order",
    });
  }
});

router.post("/:orderNumber/simulate-next", async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(404).json({
      error: "NOT_FOUND",
      message: "This endpoint is unavailable",
    });
  }

  const userId = res.locals.userId as string;
  const { orderNumber } = req.params;

  if (!orderNumber || !/^TWG-\d+-[A-F0-9]+$/.test(orderNumber)) {
    return res.status(400).json({
      error: "INVALID_ORDER_NUMBER",
      message: "Invalid order number",
    });
  }

  try {
    const result = await advanceOrderStatus(userId, orderNumber);

    return res.status(200).json(result);
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message : "INTERNAL_ERROR";

    const statusMap: Record<string, number> = {
      ORDER_NOT_FOUND: 404,
      ORDER_ALREADY_DELIVERED: 409,
      ORDER_ALREADY_CANCELLED: 409,
      INVALID_ORDER_TRANSITION: 409,
      ORDER_STATUS_CONFLICT: 409,
    };

    const statusCode = statusMap[errorCode];

    if (statusCode) {
      return res.status(statusCode).json({
        error: errorCode,
        message: "Unable to advance order status",
      });
    }

    console.error("Order status simulation failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to update order status",
    });
  }
});

router.post("/:orderNumber/cancel", async (req, res) => {
  const userId = res.locals.userId as string;
  const { orderNumber } = req.params;

  if (!orderNumber || !/^TWG-\d+-[A-F0-9]+$/.test(orderNumber)) {
    return res.status(400).json({
      error: "INVALID_ORDER_NUMBER",
      message: "Invalid order number",
    });
  }

  try {
    const result = await cancelOrder(userId, orderNumber);

    return res.status(200).json(result);
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message : "INTERNAL_ERROR";

    const statusMap: Record<string, number> = {
      ORDER_NOT_FOUND: 404,
      ORDER_ALREADY_CANCELLED: 409,
      ORDER_ALREADY_DELIVERED: 409,
      ORDER_CANNOT_BE_CANCELLED: 409,
      ORDER_STATUS_CONFLICT: 409,
    };

    const statusCode = statusMap[errorCode];

    if (statusCode) {
      return res.status(statusCode).json({
        error: errorCode,
        message: "Unable to cancel order",
      });
    }

    console.error("Order cancellation failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to cancel order",
    });
  }
});

export default router;
