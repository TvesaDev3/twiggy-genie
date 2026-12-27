
import { createHash } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { prisma } from "../lib/prisma.js";

export async function authenticateBearerToken(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      return res.status(401).json({
        error: "Missing or invalid authorization header",
      });
    }

    const token = authorization.slice("Bearer ".length).trim();

    if (!token || /\s/.test(token)) {
      return res.status(401).json({
        error: "Invalid bearer token",
      });
    }

    // Hash the supplied token before looking it up.
    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const apiToken = await prisma.apiToken.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (!apiToken) {
      return res.status(401).json({
        error: "Invalid, expired, or revoked token",
      });
    }

    // Make the authenticated user ID available to downstream handlers.
    res.locals.userId = apiToken.userId;

    // Update token usage information.
    await prisma.apiToken.update({
      where: {
        id: apiToken.id,
      },
      data: {
        lastUsedAt: new Date(),
      },
    });

    return next();
  } catch (error) {
    console.error("Bearer authentication failed:", error);

    return res.status(500).json({
      error: "Authentication could not be completed",
    });
  }
}
