const COMMERCE_API_URL = process.env.COMMERCE_API_URL;

if (!COMMERCE_API_URL) {
  throw new Error("COMMERCE_API_URL is not configured.");
}

export async function commerceApiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ ok: true; status: number; data: T } | {
  ok: false;
  status: number;
  data: unknown;
}> {
  const response = await fetch(
    `${COMMERCE_API_URL}${path}`,
    {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    },
  );

  const text = await response.text();

  let data: unknown;

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: "Invalid response from Commerce API." };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      data,
    };
  }

  return {
    ok: true,
    status: response.status,
    data: data as T,
  };
}