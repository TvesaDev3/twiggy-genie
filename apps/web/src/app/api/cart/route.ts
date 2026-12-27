import { connection, NextResponse } from "next/server";
import { commerceApiRequest } from "@/lib/commerce-api";
import { getSessionToken } from "@/lib/session";

async function forwardCartRequest(method: "GET" | "DELETE") {
  await connection();

  try {
    const token = await getSessionToken();

    if (!token) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 },
      );
    }

    const result = await commerceApiRequest("/api/cart", {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!result.ok) {
      return NextResponse.json(result.data, {
        status: result.status,
      });
    }

    return NextResponse.json(result.data, {
      status: result.status,
    });
  } catch (error) {
    console.error(`Cart ${method} request failed:`, error);

    return NextResponse.json(
      { error: "Unable to communicate with the commerce service" },
      { status: 502 },
    );
  }
}

export async function GET() {
  return forwardCartRequest("GET");
}

export async function DELETE() {
  return forwardCartRequest("DELETE");
}
