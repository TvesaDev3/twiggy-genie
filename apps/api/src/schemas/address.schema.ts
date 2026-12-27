
import { z } from "zod";

const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
}).refine(
  (value) =>
    (value.latitude === undefined) ===
    (value.longitude === undefined),
  {
    message: "Latitude and longitude must be provided together",
  },
);

export const createAddressSchema = z.object({
  label: z.string().trim().min(1).max(50).optional(),

  addressLine1: z.string().trim().min(3).max(200),

  addressLine2: z.string().trim().max(200).optional(),

  city: z.string().trim().min(1).max(100),

  state: z.string().trim().min(1).max(100).optional(),

  postalCode: z.string().trim().min(3).max(12).optional(),

  latitude: z.number().min(-90).max(90).optional(),

  longitude: z.number().min(-180).max(180).optional(),

  isDefault: z.boolean().default(false),
}).refine(
  (value) =>
    (value.latitude === undefined) ===
    (value.longitude === undefined),
  {
    message: "Latitude and longitude must be provided together",
    path: ["latitude"],
  },
);

export const updateAddressSchema = z.object({
  label: z.string().trim().min(1).max(50).nullable().optional(),

  addressLine1: z.string().trim().min(3).max(200).optional(),

  addressLine2: z.string().trim().max(200).nullable().optional(),

  city: z.string().trim().min(1).max(100).optional(),

  state: z.string().trim().min(1).max(100).nullable().optional(),

  postalCode: z.string().trim().min(3).max(12).nullable().optional(),

  latitude: z.number().min(-90).max(90).nullable().optional(),

  longitude: z.number().min(-180).max(180).nullable().optional(),
}).refine(
  (value) => Object.keys(value).length > 0,
  {
    message: "At least one field must be provided",
  },
).refine(
  (value) => {
    const hasLatitude = value.latitude !== undefined;
    const hasLongitude = value.longitude !== undefined;

    return hasLatitude === hasLongitude;
  },
  {
    message: "Latitude and longitude must be updated together",
  },
);

export type CreateAddressInput = z.infer<
  typeof createAddressSchema
>;

export type UpdateAddressInput = z.infer<
  typeof updateAddressSchema
>;
