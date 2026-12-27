import { connection, NextRequest, NextResponse } from "next/server";

import { commerceApiRequest } from "@/lib/commerce-api";
import {
  getSessionToken,
  PENDING_ORDER_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/lib/session";

interface ProfileResponse {
  profile: unknown;
}

export async function DELETE(request: NextRequest) {
  await connection();

  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: "INVALID_ORIGIN", message: "This request is not allowed." },
      { status: 403 },
    );
  }

  let token: string | null;

  try {
    token = await getSessionToken();
  } catch {
    return NextResponse.json(
      { error: "SESSION_VALIDATION_FAILED", message: "Unable to validate your session." },
      { status: 503 },
    );
  }

  if (!token) {
    const unauthenticated = NextResponse.json(
      { error: "UNAUTHENTICATED", message: "Please log in again." },
      { status: 401 },
    );
    unauthenticated.cookies.delete(SESSION_COOKIE_NAME);
    unauthenticated.cookies.delete(PENDING_ORDER_COOKIE_NAME);
    return unauthenticated;
  }

  try {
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
        const unauthenticated = NextResponse.json(
          { error: "UNAUTHENTICATED", message: "Please log in again." },
          { status: 401 },
        );
        unauthenticated.cookies.delete(SESSION_COOKIE_NAME);
        unauthenticated.cookies.delete(PENDING_ORDER_COOKIE_NAME);
        return unauthenticated;
      }

      return NextResponse.json(
        { error: "SESSION_VALIDATION_FAILED", message: "Unable to validate your session." },
        { status: 503 },
      );
    }

    if (!result.data?.profile) {
      return NextResponse.json(
        { error: "INVALID_PROFILE_RESPONSE", message: "Unable to validate your session." },
        { status: 502 },
      );
    }

    const response = NextResponse.json({
      success: true,
      message: "Pending order discarded.",
    });

    response.cookies.delete(PENDING_ORDER_COOKIE_NAME);

    return response;
  } catch {
    return NextResponse.json(
      { error: "SESSION_VALIDATION_FAILED", message: "Unable to validate your session." },
      { status: 503 },
    );
  }
}
