
import { NextRequest, NextResponse } from "next/server";

import { commerceApiRequest } from "@/lib/commerce-api";
import {
  getSessionToken,
  SESSION_COOKIE_NAME,
  PENDING_ORDER_COOKIE_NAME,
} from "@/lib/session";

export async function POST(request: NextRequest) {
  try {
    const token = await getSessionToken();

    if (token) {
      const result = await commerceApiRequest(
        "/api/auth/logout",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!result.ok && result.status !== 401) {
        console.error(
          "Commerce API logout failed:",
          result.status,
        );
      }
    }

    const response = NextResponse.json({
      message: "Logged out successfully.",
    });

    response.cookies.delete(SESSION_COOKIE_NAME);
    response.cookies.delete(PENDING_ORDER_COOKIE_NAME);

    return response;
  } catch (error) {
    console.error(
      "Logout route failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    // Clear the browser session even if token revocation fails.
    const response = NextResponse.json({
      message: "Logged out locally.",
    });

    response.cookies.delete(SESSION_COOKIE_NAME);
    response.cookies.delete(PENDING_ORDER_COOKIE_NAME);

    return response;
  }
}
