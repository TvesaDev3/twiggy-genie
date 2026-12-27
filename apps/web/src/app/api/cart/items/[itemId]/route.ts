import { connection, NextRequest, NextResponse } from "next/server";
import { commerceApiRequest } from "@/lib/commerce-api";
import { getSessionToken } from "@/lib/session";

type RouteContext = {
  params: Promise<{ itemId: string }>;
};

async function forwardItemRequest(
  request: NextRequest,
  context: RouteContext,
  method: "PATCH" | "DELETE",
) {
  await connection();

  try {
    const token = await getSessionToken();

    if (!token) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 },
      );
    }

    const { itemId } = await context.params;

    if (!/^[a-z0-9]{25}$/i.test(itemId)) {
      return NextResponse.json(
        { error: "Invalid cart item ID" },
        { status: 400 },
      );
    }

    const options: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    };

    if (method === "PATCH") {
      const body: unknown = await request.json();
      options.body = JSON.stringify(body);
    }

    const result = await commerceApiRequest(
      `/api/cart/items/${encodeURIComponent(itemId)}`,
      options,
    );

    return NextResponse.json(result.data, {
      status: result.status,
    });
  } catch (error) {
    console.error(`Cart item ${method} request failed:`, error);

    return NextResponse.json(
      { error: "Unable to process the cart request" },
      { status: 502 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  return forwardItemRequest(request, context, "PATCH");
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext,
) {
  return forwardItemRequest(request, context, "DELETE");
}
