import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "twiggy_session";

export const SESSION_MAX_AGE = 24 * 60 * 60;

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }

  return createHash("sha256").update(secret).digest();
}

export function encryptSessionToken(token: string): string {
  if (!token || token.length > 512) {
    throw new Error("Invalid session token.");
  }

  const iv = randomBytes(12);

  const cipher = createCipheriv(
    ALGORITHM,
    getEncryptionKey(),
    iv,
  );

  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptSessionToken(
  encryptedSession: string,
): string | null {
  try {
    const parts = encryptedSession.split(".");

    if (parts.length !== 3) {
      return null;
    }

    const [ivEncoded, tagEncoded, dataEncoded] = parts;

    if (!ivEncoded || !tagEncoded || !dataEncoded) {
      return null;
    }

    const iv = Buffer.from(ivEncoded, "base64url");
    const authTag = Buffer.from(tagEncoded, "base64url");
    const encrypted = Buffer.from(dataEncoded, "base64url");

    if (
      iv.length !== 12 ||
      authTag.length !== 16 ||
      encrypted.length === 0 ||
      encrypted.length > 512
    ) {
      return null;
    }

    const decipher = createDecipheriv(
      ALGORITHM,
      getEncryptionKey(),
      iv,
    );

    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    const token = decrypted.toString("utf8");

    if (!token || token.length > 512) {
      return null;
    }

    return token;
  } catch {
    return null;
  }
}

export async function getSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();

  const sessionCookie = cookieStore.get(
    SESSION_COOKIE_NAME,
  )?.value;

  if (!sessionCookie) {
    return null;
  }

  return decryptSessionToken(sessionCookie);
}


export const PENDING_ORDER_COOKIE_NAME = "twiggy_pending_order";

export interface PendingOrderCookie {
  confirmationId: string;
  expiresAt: string;
  requiresAdditionalConfirmation: boolean;
  userTokenHash: string;
  approvalStage: "awaiting_user" | "awaiting_additional";
}

function getPendingOrderEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }

  return createHash("sha256")
    .update(secret)
    .update(":twiggy-pending-order:v1")
    .digest();
}

export function encryptPendingOrder(
  pendingOrder: PendingOrderCookie,
): string {
  const expiresAt = Date.parse(pendingOrder.expiresAt);

  if (
    !pendingOrder.confirmationId ||
    pendingOrder.confirmationId.length > 256 ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now() ||
    expiresAt > Date.now() + 10 * 60 * 1000
  ) {
    throw new Error("Invalid or expired pending order confirmation.");
  }

  const iv = randomBytes(12);

  const cipher = createCipheriv(
    ALGORITHM,
    getPendingOrderEncryptionKey(),
    iv,
  );

  cipher.setAAD(Buffer.from("twiggy-pending-order:v1"));

  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(pendingOrder), "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptPendingOrder(
  encryptedValue: string,
): PendingOrderCookie | null {
  try {
    if (!encryptedValue || encryptedValue.length > 2048) {
      return null;
    }

    const parts = encryptedValue.split(".");

    if (parts.length !== 3) {
      return null;
    }

    const [ivEncoded, tagEncoded, dataEncoded] = parts;

    if (!ivEncoded || !tagEncoded || !dataEncoded) {
      return null;
    }

    const iv = Buffer.from(ivEncoded, "base64url");
    const authTag = Buffer.from(tagEncoded, "base64url");
    const encrypted = Buffer.from(dataEncoded, "base64url");

    if (
      iv.length !== 12 ||
      authTag.length !== 16 ||
      encrypted.length === 0
    ) {
      return null;
    }

    const decipher = createDecipheriv(
      ALGORITHM,
      getPendingOrderEncryptionKey(),
      iv,
    );

    decipher.setAAD(Buffer.from("twiggy-pending-order:v1"));
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    const parsed: unknown = JSON.parse(decrypted.toString("utf8"));

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("confirmationId" in parsed) ||
      !("expiresAt" in parsed) ||
      !("requiresAdditionalConfirmation" in parsed)
    ) {
      return null;
    }

    const pending = parsed as PendingOrderCookie;
    const expiresAt = Date.parse(pending.expiresAt);

    if (
      typeof pending.confirmationId !== "string" ||
      !pending.confirmationId ||
      pending.confirmationId.length > 256 ||
      typeof pending.requiresAdditionalConfirmation !== "boolean" ||
      typeof pending.userTokenHash !== "string" ||
      pending.userTokenHash.length !== 64 ||
      (
        pending.approvalStage !== "awaiting_user" &&
        pending.approvalStage !== "awaiting_additional"
      ) ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now()
    ) {
      return null;
    }

    return pending;
  } catch {
    return null;
  }
}
