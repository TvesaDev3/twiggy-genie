
import {
  CommerceApiError,
  validateAccessToken,
  type UserProfile,
} from "../services/commerce-api.client.js";

export interface AuthenticatedUser {
  accessToken: string;
  profile: UserProfile;
}

export class AuthenticationError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = "AuthenticationError";
  }
}

export async function authenticateBearerToken(
  authorizationHeader: string | undefined,
): Promise<AuthenticatedUser> {
  if (!authorizationHeader) {
    throw new AuthenticationError(
      "Bearer token is required",
      401,
      "UNAUTHENTICATED",
    );
  }

  const match = /^Bearer ([^\s]+)$/i.exec(authorizationHeader);

  if (!match?.[1]) {
    throw new AuthenticationError(
      "Authorization header must contain a valid Bearer token",
      401,
      "INVALID_AUTHORIZATION_HEADER",
    );
  }

  const accessToken = match[1];

  try {
    const profile = await validateAccessToken(accessToken);

    return {
      accessToken,
      profile,
    };
  } catch (error) {
    if (error instanceof CommerceApiError) {
      if (error.status === 401 || error.status === 403) {
        throw new AuthenticationError(
          "Bearer token is invalid or expired",
          401,
          "INVALID_OR_EXPIRED_TOKEN",
        );
      }

      throw new AuthenticationError(
        "Authentication service is temporarily unavailable",
        503,
        "AUTHENTICATION_SERVICE_UNAVAILABLE",
      );
    }

    throw new AuthenticationError(
      "Authentication could not be completed",
      503,
      "AUTHENTICATION_FAILED",
    );
  }
}
