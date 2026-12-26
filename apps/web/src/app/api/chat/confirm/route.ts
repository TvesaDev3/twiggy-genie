
import { createHash } from "node:crypto";
import {
  connection,
  NextRequest,
  NextResponse,
} from "next/server";

import {
  decryptPendingOrder,
  encryptPendingOrder,
  getSessionToken,
  PENDING_ORDER_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/lib/session";

import { createMcpClient } from "@/lib/mcp-client";

interface ConfirmRequestBody {
  approve?: unknown;
  additionalApproval?: unknown;
}

function getCookieOptions(expiresAt: string) {
  const remainingSeconds = Math.floor(
    (Date.parse(expiresAt) - Date.now()) / 1000,
  );

  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.max(0, remainingSeconds),
  };
}

function parseMcpResult(result: unknown): {
  success: boolean;
  data?: unknown;
  error?: string;
} {
  if (
    typeof result !== "object" ||
    result === null ||
    !("content" in result) ||
    !Array.isArray(result.content)
  ) {
    return {
      success: false,
      error: "Invalid response from the ordering service.",
    };
  }

  const textBlock = result.content.find(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      "type" in item &&
      item.type === "text" &&
      "text" in item &&
      typeof item.text === "string",
  );

  if (!textBlock || !("text" in textBlock)) {
    return {
      success: false,
      error: "The ordering service returned an invalid response.",
    };
  }

  let data: unknown;

  try {
    data = JSON.parse(textBlock.text);
  } catch {
    return {
      success: false,
      error: "Unable to read the ordering service response.",
    };
  }

  if ("isError" in result && result.isError === true) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "message" in data &&
      typeof data.message === "string"
        ? data.message
        : typeof data === "object" &&
            data !== null &&
            "error" in data &&
            typeof data.error === "string"
          ? data.error
          : "Unable to place your order.";

    return {
      success: false,
      error: message,
    };
  }

  return {
    success: true,
    data,
  };
}

export async function POST(request: NextRequest) {
  await connection();

  const response = (body: unknown, status = 200) =>
    NextResponse.json(body, { status });

  try {
    // Protect the browser-facing approval endpoint against
    // cross-origin requests.
    const origin = request.headers.get("origin");

    if (origin && origin !== request.nextUrl.origin) {
      return response(
        {
          error: "INVALID_ORIGIN",
          message: "This request is not allowed.",
        },
        403,
      );
    }

    const token = await getSessionToken();

    if (!token) {
      const unauthenticated = response(
        {
          error: "UNAUTHENTICATED",
          message: "Please log in again.",
        },
        401,
      );

      unauthenticated.cookies.delete(SESSION_COOKIE_NAME);
      unauthenticated.cookies.delete(PENDING_ORDER_COOKIE_NAME);

      return unauthenticated;
    }

    let body: ConfirmRequestBody;

    try {
      body = (await request.json()) as ConfirmRequestBody;
    } catch {
      return response(
        {
          error: "INVALID_JSON",
          message: "The request body must be valid JSON.",
        },
        400,
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      body.approve !== true ||
      (
        body.additionalApproval !== undefined &&
        typeof body.additionalApproval !== "boolean"
      )
    ) {
      return response(
        {
          error: "INVALID_APPROVAL",
          message: "A valid explicit approval is required.",
        },
        400,
      );
    }

    const encryptedPendingOrder = request.cookies.get(
      PENDING_ORDER_COOKIE_NAME,
    )?.value;

    const pendingOrder = encryptedPendingOrder
      ? decryptPendingOrder(encryptedPendingOrder)
      : null;

    if (!pendingOrder) {
      const expired = response(
        {
          error: "NO_PENDING_ORDER",
          message: "Your order preview is missing or expired. Please preview your order again.",
        },
        409,
      );

      expired.cookies.delete(PENDING_ORDER_COOKIE_NAME);

      return expired;
    }

    // Ensure this confirmation belongs to the current session.
    const currentUserTokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    if (pendingOrder.userTokenHash !== currentUserTokenHash) {
      const invalid = response(
        {
          error: "CONFIRMATION_SESSION_MISMATCH",
          message: "This order confirmation does not belong to your current session.",
        },
        403,
      );

      invalid.cookies.delete(PENDING_ORDER_COOKIE_NAME);

      return invalid;
    }

    const additionalApproval = body.additionalApproval === true;

    // High-value orders require two separate approval interactions.
    if (
      pendingOrder.requiresAdditionalConfirmation &&
      pendingOrder.approvalStage === "awaiting_user"
    ) {
      if (additionalApproval) {
        return response(
          {
            error: "INVALID_APPROVAL_STAGE",
            message: "The additional approval must be a separate confirmation.",
          },
          400,
        );
      }

      const updatedPendingOrder = {
        ...pendingOrder,
        approvalStage: "awaiting_additional" as const,
      };

      const approvalResponse = response({
        success: true,
        requiresAdditionalApproval: true,
        message:
          "Your order exceeds ₹2,000. Please provide a separate additional approval to place it.",
      });

      approvalResponse.cookies.set(
        PENDING_ORDER_COOKIE_NAME,
        encryptPendingOrder(updatedPendingOrder),
        getCookieOptions(updatedPendingOrder.expiresAt),
      );

      return approvalResponse;
    }

    if (
      pendingOrder.requiresAdditionalConfirmation &&
      pendingOrder.approvalStage !== "awaiting_additional"
    ) {
      return response(
        {
          error: "INVALID_APPROVAL_STAGE",
          message: "The order approval stage is invalid.",
        },
        409,
      );
    }

    if (
      !pendingOrder.requiresAdditionalConfirmation &&
      (
        pendingOrder.approvalStage !== "awaiting_user" ||
        additionalApproval
      )
    ) {
      return response(
        {
          error: "INVALID_APPROVAL_STAGE",
          message: "The order approval stage is invalid.",
        },
        409,
      );
    }

    if (
      pendingOrder.requiresAdditionalConfirmation &&
      !additionalApproval
    ) {
      return response(
        {
          error: "ADDITIONAL_APPROVAL_REQUIRED",
          message: "A separate additional approval is required.",
        },
        400,
      );
    }

    // Only this server-side route can invoke place_order for Genie.
    const { client } = await createMcpClient(token);

    try {
      const toolResult = await client.callTool({
        name: "place_order",
        arguments: {
          confirmationId: pendingOrder.confirmationId,
          additionalApproval,
        },
      });

      const parsedResult = parseMcpResult(toolResult);

      if (!parsedResult.success) {
        return response(
          {
            error: "ORDER_PLACEMENT_FAILED",
            message: parsedResult.error,
          },
          400,
        );
      }

      const orderData = parsedResult.data;

      const successResponse = response({
        success: true,
        message: "Your order has been placed successfully.",
        order: orderData,
      });

      // Clear the pending confirmation only after successful placement.
      successResponse.cookies.delete(PENDING_ORDER_COOKIE_NAME);

      return successResponse;
    } finally {
      await client.close().catch(() => undefined);
    }
  } catch (error) {
    console.error(
      "Order confirmation failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return response(
      {
        error: "CONFIRMATION_FAILED",
        message: "Unable to process your order confirmation. Please try again.",
      },
      500,
    );
  }
}
