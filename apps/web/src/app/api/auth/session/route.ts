
import { connection, NextResponse } from "next/server";

import { commerceApiRequest } from "@/lib/commerce-api";
import {
  getSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/session";

interface ProfileResponse {
  profile: unknown;
}

export async function GET() {
  await connection();
  
  try {
    const token = await getSessionToken();

    if (!token) {
      const response = NextResponse.json({
        authenticated: false,
        user: null,
      });

      response.cookies.delete(SESSION_COOKIE_NAME);
      return response;
    }

    const result = await commerceApiRequest<ProfileResponse>(
      "/api/profile/me",
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );

    if (!result.ok) {
      if (result.status === 401 || result.status === 403) {
        const response = NextResponse.json({
          authenticated: false,
          user: null,
        });

        response.cookies.delete(SESSION_COOKIE_NAME);
        return response;
      }

      return NextResponse.json(
        {
          error: "SESSION_VALIDATION_FAILED",
          message: "Unable to validate your session.",
        },
        { status: 503 },
      );
    }

    if (!result.data?.profile) {
      return NextResponse.json(
        { error: "INVALID_PROFILE_RESPONSE" },
        { status: 502 },
      );
    }

    return NextResponse.json({
      authenticated: true,
      user: result.data.profile,
    });
  } catch (error) {
    console.error(
      "Session validation failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      {
        error: "SESSION_VALIDATION_FAILED",
        message: "Unable to validate your session.",
      },
      { status: 500 },
    );
  }
}
