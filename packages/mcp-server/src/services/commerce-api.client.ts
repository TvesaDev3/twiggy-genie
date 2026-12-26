
import { env } from "../config/env.js";

export type Diet =
  | "veg"
  | "jain"
  | "eggetarian"
  | "nonveg";

export type Allergen =
  | "dairy"
  | "egg"
  | "gluten"
  | "peanut"
  | "shellfish"
  | "soy"
  | "tree_nut";

export interface UserProfile {
  id: string;
  displayName: string | null;
  createdAt: string;
  preference: {
    diet: Diet;
    allergens: Allergen[];
    city: string;
    budget: number | null;
  } | null;
}

interface ProfileResponse {
  profile: UserProfile;
}

interface ApiErrorResponse {
  error?: string;
  message?: string;
}

export class CommerceApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = "CommerceApiError";
  }
}

export async function commerceApiRequest<T>(
  accessToken: string,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (!accessToken || /\s/.test(accessToken)) {
    throw new CommerceApiError(
      "A valid bearer token is required",
      401,
      "UNAUTHENTICATED",
    );
  }

  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("Commerce API path must start with one slash");
  }

  const headers = new Headers(options.headers);

  headers.set("Accept", "application/json");
  headers.set("Authorization", `Bearer ${accessToken}`);

  if (options.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;

  try {
    response = await fetch(`${env.commerceApiUrl}${path}`, {
      ...options,
      headers,
      cache: "no-store",
      signal: options.signal ?? AbortSignal.timeout(15_000),
    });
  } catch {
    throw new CommerceApiError(
      "Unable to connect to the Commerce API",
      503,
      "COMMERCE_API_UNAVAILABLE",
    );
  }

  const responseText = await response.text();

  let data: unknown = null;

  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      throw new CommerceApiError(
        "Commerce API returned an invalid response",
        502,
        "INVALID_API_RESPONSE",
      );
    }
  }

  if (!response.ok) {
    const errorData = (
      data && typeof data === "object"
        ? data
        : {}
    ) as ApiErrorResponse;

    throw new CommerceApiError(
      errorData.message ?? "Commerce API request failed",
      response.status,
      errorData.error ?? "COMMERCE_API_ERROR",
    );
  }

  return data as T;
}

export async function validateAccessToken(
  accessToken: string,
): Promise<UserProfile> {
  const result = await commerceApiRequest<ProfileResponse>(
    accessToken,
    "/api/profile/me",
    { method: "GET" },
  );

  if (!result?.profile?.id) {
    throw new CommerceApiError(
      "Commerce API returned an invalid user profile",
      502,
      "INVALID_PROFILE_RESPONSE",
    );
  }

  return result.profile;
}
