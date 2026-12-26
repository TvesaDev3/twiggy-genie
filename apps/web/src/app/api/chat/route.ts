
import { connection, NextRequest, NextResponse } from "next/server";

import { runGenieAgent } from "@/lib/genie-agent";
import {
  decryptPendingOrder,
  encryptPendingOrder,
  getSessionToken,
  PENDING_ORDER_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  type PendingOrderCookie,
} from "@/lib/session";

import { createHash } from "node:crypto";

interface ChatRequestBody {
  message?: unknown;
  history?: unknown;
}

interface ChatMessage {
  role: "user" | "model";
  text: string;
}

function parseHistory(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.slice(-20).flatMap((item): ChatMessage[] => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("role" in item) ||
      !("text" in item)
    ) {
      return [];
    }

    const role = item.role;
    const text = item.text;

    if (
      (role !== "user" && role !== "model") ||
      typeof text !== "string" ||
      !text.trim() ||
      text.length > 8_000
    ) {
      return [];
    }

    return [{ role, text }];
  });
}

function safePreview(
  preview: Record<string, unknown>,
): Record<string, unknown> {
  const {
    confirmationId: _confirmationId,
    ...safe
  } = preview;

  return safe;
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

export async function POST(request: NextRequest) {
  await connection();

  try {
    const token = await getSessionToken();

    if (!token) {
      const response = NextResponse.json(
        {
          error: "UNAUTHENTICATED",
          message: "Please log in to use Twiggy Genie.",
        },
        { status: 401 },
      );

      response.cookies.delete(SESSION_COOKIE_NAME);
      response.cookies.delete(PENDING_ORDER_COOKIE_NAME);

      return response;
    }

    let body: ChatRequestBody;

    try {
      body = await request.json() as ChatRequestBody;
    } catch {
      return NextResponse.json(
        {
          error: "INVALID_JSON",
          message: "The request body must be valid JSON.",
        },
        { status: 400 },
      );
    }

    if (
      typeof body.message !== "string" ||
      !body.message.trim() ||
      body.message.length > 8_000
    ) {
      return NextResponse.json(
        {
          error: "INVALID_MESSAGE",
          message: "Message must contain between 1 and 8,000 characters.",
        },
        { status: 400 },
      );
    }

    const history = parseHistory(body.history);

    const pendingCookie = request.cookies.get(
      PENDING_ORDER_COOKIE_NAME,
    )?.value;

    const currentUserTokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const decryptedPendingOrder = pendingCookie
      ? decryptPendingOrder(pendingCookie)
      : null;

    const previousPendingOrder =
      decryptedPendingOrder?.userTokenHash === currentUserTokenHash
        ? decryptedPendingOrder
        : null;

    const agentHistory = history.map((message) => ({
      role: message.role,
      parts: [{ text: message.text }],
    }));

    const result = await runGenieAgent(
      token,
      body.message.trim(),
      agentHistory,
    );

    const response = NextResponse.json({
      message: result.text,
      toolEvents: result.toolEvents,
      pendingOrder: result.pendingConfirmation
        ? {
            preview: safePreview(result.pendingConfirmation.preview),
            expiresAt: result.pendingConfirmation.expiresAt,
            requiresAdditionalConfirmation:
              result.pendingConfirmation.requiresAdditionalConfirmation,
          }
        : null,
    });

    if (result.pendingConfirmation) {
      const pendingOrder: PendingOrderCookie = {
        confirmationId: result.pendingConfirmation.confirmationId,
        expiresAt: result.pendingConfirmation.expiresAt,
        requiresAdditionalConfirmation:
          result.pendingConfirmation.requiresAdditionalConfirmation,
        userTokenHash: createHash("sha256").update(token).digest("hex"),
        approvalStage: "awaiting_user",
      };

      response.cookies.set(
        PENDING_ORDER_COOKIE_NAME,
        encryptPendingOrder(pendingOrder),
        getCookieOptions(pendingOrder.expiresAt),
      );
    } else if (previousPendingOrder && pendingCookie) {
    // Reuse only a valid pending confirmation belonging to this user.
    response.cookies.set(
        PENDING_ORDER_COOKIE_NAME,
        pendingCookie,
        getCookieOptions(previousPendingOrder.expiresAt),
    );
    } else {
    // Remove expired, invalid, or previous-user confirmations.
    response.cookies.delete(PENDING_ORDER_COOKIE_NAME);
    }

    return response;
  } catch (error) {
    console.error(
      "Genie chat route failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      {
        error: "CHAT_FAILED",
        message: "Twiggy Genie couldn't process that message. Please try again.",
      },
      { status: 500 },
    );
  }
}
