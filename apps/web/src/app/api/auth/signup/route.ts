import { NextRequest, NextResponse } from "next/server";

import { commerceApiRequest } from "@/lib/commerce-api";
import {
  encryptSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE,
  PENDING_ORDER_COOKIE_NAME,
} from "@/lib/session";


interface SignupResponse {
  message: string;
  user: {
    id: string;
    email: string;
    displayName: string;
  };
  token: string;
  expiresAt: string;
}

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();

    const result = await commerceApiRequest<SignupResponse>(
      "/api/auth/signup",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );

    if (!result.ok) {
      return NextResponse.json(
        result.data,
        { status: result.status },
      );
    }

    const { token, user, expiresAt } = result.data;

    if (!token || !user?.id || !expiresAt) {
      return NextResponse.json(
        { error: "INVALID_AUTH_RESPONSE" },
        { status: 502 },
      );
    }

    const response = NextResponse.json(
      {
        message: "Account created successfully",
        user,
      },
      { status: 201 },
    );

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: encryptSessionToken(token),
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE,
    });

    response.cookies.delete(PENDING_ORDER_COOKIE_NAME);

    return response;
  } catch (error) {
    console.error(
      "Signup route failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      { error: "SIGNUP_FAILED", message: "Unable to create account." },
      { status: 500 },
    );
  }
}