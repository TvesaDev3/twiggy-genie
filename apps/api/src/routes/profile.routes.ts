
import { Router } from "express";

import {
  authenticateBearerToken,
} from "../middleware/auth.middleware.js";

import {
  getUserProfile,
} from "../services/profile.service.js";

import {
  getAddresses,
  createAddress,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
} from "../services/address.service.js";

import {
  createAddressSchema,
  updateAddressSchema,
} from "../schemas/address.schema.js";

const router = Router();

router.use(authenticateBearerToken);

// Get the authenticated user's profile.
router.get("/me", async (_req, res) => {
  try {
    const userId = res.locals.userId as string;

    const profile = await getUserProfile(userId);

    if (!profile) {
      return res.status(404).json({
        error: "USER_PROFILE_NOT_FOUND",
      });
    }

    return res.status(200).json({ profile });
  } catch (error) {
    console.error("Profile retrieval failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Could not retrieve user profile",
    });
  }
});

// List addresses.
router.get("/addresses", async (_req, res) => {
  try {
    const userId = res.locals.userId as string;
    const addresses = await getAddresses(userId);

    return res.status(200).json({ addresses });
  } catch (error) {
    console.error("Address retrieval failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Could not retrieve addresses",
    });
  }
});

// Create an address.
router.post("/addresses", async (req, res) => {
  const parsed = createAddressSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "INVALID_ADDRESS",
      details: parsed.error.issues,
    });
  }

  try {
    const userId = res.locals.userId as string;
    const address = await createAddress(userId, parsed.data);

    return res.status(201).json({
      message: "Address created successfully",
      address,
    });
  } catch (error) {
    console.error("Address creation failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Could not create address",
    });
  }
});

// Update an address.
router.patch("/addresses/:addressId", async (req, res) => {
  const parsed = updateAddressSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "INVALID_ADDRESS",
      details: parsed.error.issues,
    });
  }

  try {
    const userId = res.locals.userId as string;
    const { addressId } = req.params;

    if (!addressId) {
      return res.status(400).json({
        error: "INVALID_ADDRESS_ID",
      });
    }

    const address = await updateAddress(
      userId,
      addressId,
      parsed.data,
    );

    return res.status(200).json({
      message: "Address updated successfully",
      address,
    });
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message : "INTERNAL_ERROR";

    if (errorCode === "ADDRESS_NOT_FOUND") {
      return res.status(404).json({
        error: "ADDRESS_NOT_FOUND",
      });
    }

    console.error("Address update failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Could not update address",
    });
  }
});

// Set default address.
router.patch("/addresses/:addressId/default", async (req, res) => {
  try {
    const userId = res.locals.userId as string;
    const { addressId } = req.params;

    if (!addressId) {
      return res.status(400).json({
        error: "INVALID_ADDRESS_ID",
      });
    }

    const address = await setDefaultAddress(userId, addressId);

    return res.status(200).json({
      message: "Default address updated successfully",
      address,
    });
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message : "INTERNAL_ERROR";

    if (errorCode === "ADDRESS_NOT_FOUND") {
      return res.status(404).json({
        error: "ADDRESS_NOT_FOUND",
      });
    }

    console.error("Default address update failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Could not update default address",
    });
  }
});

// Delete an address.
router.delete("/addresses/:addressId", async (req, res) => {
  try {
    const userId = res.locals.userId as string;
    const { addressId } = req.params;

    if (!addressId) {
      return res.status(400).json({
        error: "INVALID_ADDRESS_ID",
      });
    }

    const result = await deleteAddress(userId, addressId);

    return res.status(200).json({
      message: "Address deleted successfully",
      ...result,
    });
  } catch (error) {
    const errorCode =
      error instanceof Error ? error.message : "INTERNAL_ERROR";

    if (errorCode === "ADDRESS_NOT_FOUND") {
      return res.status(404).json({
        error: "ADDRESS_NOT_FOUND",
      });
    }

    console.error("Address deletion failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Could not delete address",
    });
  }
});

export default router;
