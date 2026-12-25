
import { Router } from "express";

import {
  signupSchema,
  loginSchema,
} from "../schemas/auth.schema.js";

import {
  signup,
  login,
  logout,
} from "../services/auth.service.js";

import { authenticateBearerToken } from "../middleware/auth.middleware.js";

const router = Router();

router.post("/signup", async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "INVALID_INPUT",
      details: parsed.error.issues,
    });
  }

  try {
    const result = await signup(parsed.data);

    return res.status(201).json({
      message: "Account created successfully",
      user: result.user,
      token: result.token,
      expiresAt: result.expiresAt,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return res.status(409).json({
        error: "EMAIL_ALREADY_REGISTERED",
        message: "An account with this email already exists",
      });
    }

    console.error("Signup failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to create account",
    });
  }
});

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "INVALID_INPUT",
      details: parsed.error.issues,
    });
  }

  try {
    const result = await login(parsed.data);

    if (!result) {
      return res.status(401).json({
        error: "INVALID_CREDENTIALS",
        message: "Email or password is incorrect",
      });
    }

    return res.status(200).json({
      message: "Login successful",
      user: result.user,
      token: result.token,
      expiresAt: result.expiresAt,
    });
  } catch (error) {
    console.error("Login failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to log in",
    });
  }
});

router.post("/logout", authenticateBearerToken, async (req, res) => {
  const userId = res.locals.userId as string;
  const authorization = req.headers.authorization ?? "";
  const token = authorization.slice("Bearer ".length).trim();

  try {
    await logout(userId, token);

    return res.status(200).json({
      message: "Logged out successfully",
    });
  } catch (error) {
    console.error("Logout failed:", error);

    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Unable to log out",
    });
  }
});

export default router;
