
import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  COMMERCE_API_URL: z
    .string()
    .url()
    .refine(
      (value) => ["http:", "https:"].includes(new URL(value).protocol),
      "COMMERCE_API_URL must use HTTP or HTTPS",
    ),

  PORT: z.coerce.number().int().min(1).max(65535).default(4001),

  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("\n");

  throw new Error(`Invalid MCP server environment:\n${details}`);
}

export const env = Object.freeze({
  commerceApiUrl: parsed.data.COMMERCE_API_URL.replace(/\/+$/, ""),
  port: parsed.data.PORT,
  nodeEnv: parsed.data.NODE_ENV,
});
