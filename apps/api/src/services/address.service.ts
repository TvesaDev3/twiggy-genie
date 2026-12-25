
import { prisma } from "../lib/prisma.js";
import type {
  CreateAddressInput,
  UpdateAddressInput,
} from "../schemas/address.schema.js";

export async function getAddresses(userId: string) {
  return prisma.userAddress.findMany({
    where: { userId },
    orderBy: [
      { isDefault: "desc" },
      { createdAt: "desc" },
    ],
  });
}

export async function createAddress(
  userId: string,
  input: CreateAddressInput,
) {
  return prisma.$transaction(async (tx) => {
    const existingCount = await tx.userAddress.count({
      where: { userId },
    });

    const shouldBeDefault =
      input.isDefault || existingCount === 0;

    if (shouldBeDefault) {
      await tx.userAddress.updateMany({
        where: {
          userId,
          isDefault: true,
        },
        data: {
          isDefault: false,
        },
      });
    }

    return tx.userAddress.create({
      data: {
        userId,
        addressLine1: input.addressLine1,
        city: input.city,
        isDefault: shouldBeDefault,

        ...(input.label !== undefined && {
          label: input.label,
        }),

        ...(input.addressLine2 !== undefined && {
          addressLine2: input.addressLine2,
        }),

        ...(input.state !== undefined && {
          state: input.state,
        }),

        ...(input.postalCode !== undefined && {
          postalCode: input.postalCode,
        }),

        ...(input.latitude !== undefined && {
          latitude: input.latitude,
        }),

        ...(input.longitude !== undefined && {
          longitude: input.longitude,
        }),
      },
    });
  });
}

export async function updateAddress(
  userId: string,
  addressId: string,
  input: UpdateAddressInput,
) {
  return prisma.$transaction(async (tx) => {
    const existingAddress = await tx.userAddress.findFirst({
      where: {
        id: addressId,
        userId,
      },
      select: { id: true },
    });

    if (!existingAddress) {
      throw new Error("ADDRESS_NOT_FOUND");
    }

    return tx.userAddress.update({
      where: { id: addressId },
      data: {
        ...(input.label !== undefined && {
          label: input.label,
        }),

        ...(input.addressLine1 !== undefined && {
          addressLine1: input.addressLine1,
        }),

        ...(input.addressLine2 !== undefined && {
          addressLine2: input.addressLine2,
        }),

        ...(input.city !== undefined && {
          city: input.city,
        }),

        ...(input.state !== undefined && {
          state: input.state,
        }),

        ...(input.postalCode !== undefined && {
          postalCode: input.postalCode,
        }),

        ...(input.latitude !== undefined && {
          latitude: input.latitude,
        }),

        ...(input.longitude !== undefined && {
          longitude: input.longitude,
        }),
      },
    });
  });
}

export async function setDefaultAddress(
  userId: string,
  addressId: string,
) {
  return prisma.$transaction(async (tx) => {
    const address = await tx.userAddress.findFirst({
      where: {
        id: addressId,
        userId,
      },
      select: { id: true },
    });

    if (!address) {
      throw new Error("ADDRESS_NOT_FOUND");
    }

    await tx.userAddress.updateMany({
      where: {
        userId,
        isDefault: true,
      },
      data: {
        isDefault: false,
      },
    });

    return tx.userAddress.update({
      where: { id: addressId },
      data: { isDefault: true },
    });
  });
}

export async function deleteAddress(
  userId: string,
  addressId: string,
) {
  return prisma.$transaction(async (tx) => {
    const address = await tx.userAddress.findFirst({
      where: {
        id: addressId,
        userId,
      },
      select: {
        id: true,
        isDefault: true,
      },
    });

    if (!address) {
      throw new Error("ADDRESS_NOT_FOUND");
    }

    await tx.userAddress.delete({
      where: { id: addressId },
    });

    if (address.isDefault) {
      const replacement = await tx.userAddress.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });

      if (replacement) {
        await tx.userAddress.update({
          where: { id: replacement.id },
          data: { isDefault: true },
        });
      }
    }

    return {
      success: true,
      deletedAddressId: addressId,
    };
  });
}
