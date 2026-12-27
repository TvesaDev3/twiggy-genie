import { connection, NextRequest, NextResponse } from "next/server";
import { commerceApiRequest } from "@/lib/commerce-api";
import { getSessionToken } from "@/lib/session";

export async function POST(request: NextRequest) {
  await connection();

  try {
    const token = await getSessionToken();

    if (!token) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 },
      );
    }

    const body: unknown = await request.json();

    const result = await commerceApiRequest("/api/cart/items", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

    return NextResponse.json(result.data, {
      status: result.status,
    });
  } catch (error) {
    console.error("Add cart item request failed:", error);

    return NextResponse.json(
      { error: "Unable to process the cart request" },
      { status: 502 },
    );
  }
}
