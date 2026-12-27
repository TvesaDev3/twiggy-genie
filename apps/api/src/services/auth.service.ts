
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

import { prisma } from "../lib/prisma.js";
import type {
  SignupInput,
  LoginInput,
} from "../schemas/auth.schema.js";

const scrypt = promisify(scryptCallback);

const TOKEN_TTL_HOURS = 24;

const PASSWORD_KEY_LENGTH = 64;

const dietMap = {
  veg: "VEG",
  jain: "JAIN",
  eggetarian: "EGGETARIAN",
  nonveg: "NONVEG",
} as const;

const allergenMap = {
  dairy: "DAIRY",
  egg: "EGG",
  gluten: "GLUTEN",
  peanut: "PEANUT",
  shellfish: "SHELLFISH",
  soy: "SOY",
  tree_nut: "TREE_NUT",
} as const;

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");

  const derivedKey = (await scrypt(
    password,
    salt,
    PASSWORD_KEY_LENGTH,
  )) as Buffer;

  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}

async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const [algorithm, salt, keyHex] = storedHash.split("$");

  if (
    algorithm !== "scrypt" ||
    !salt ||
    !keyHex ||
    !/^[a-f0-9]{128}$/i.test(keyHex)
  ) {
    return false;
  }

  const expectedKey = Buffer.from(keyHex, "hex");

  const derivedKey = (await scrypt(
    password,
    salt,
    PASSWORD_KEY_LENGTH,
  )) as Buffer;

  return (
    expectedKey.length === derivedKey.length &&
    timingSafeEqual(expectedKey, derivedKey)
  );
}

function createBearerToken() {
  const token = randomBytes(32).toString("base64url");

  const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

  const expiresAt = new Date(
    Date.now() + TOKEN_TTL_HOURS * 60 * 60 * 1000,
  );

  return {
    token,
    tokenHash,
    expiresAt,
  };
}

export async function signup(input: SignupInput) {
  const passwordHash = await hashPassword(input.password);

  const bearerToken = createBearerToken();

  const user = await prisma.user.create({
    data: {
      email: input.email,
      passwordHash,
      displayName: input.displayName,

      preference: {
        create: {
          diet: dietMap[input.diet],
          allergens: input.allergens.map(
            (allergen) => allergenMap[allergen],
          ),
          city: input.city,
          defaultBudget: input.budget ?? null,
        },
      },

      cart: {
        create: {},
      },

      apiTokens: {
        create: {
          tokenHash: bearerToken.tokenHash,
          expiresAt: bearerToken.expiresAt,
        },
      },
    },
    select: {
      id: true,
      email: true,
      displayName: true,
    },
  });

  return {
    user,
    token: bearerToken.token,
    expiresAt: bearerToken.expiresAt,
  };
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: {
      email: input.email,
    },
    select: {
      id: true,
      email: true,
      displayName: true,
      passwordHash: true,
    },
  });

  if (!user?.passwordHash) {
    return null;
  }

  const passwordIsValid = await verifyPassword(
    input.password,
    user.passwordHash,
  );

  if (!passwordIsValid) {
    return null;
  }

  const bearerToken = createBearerToken();

  await prisma.apiToken.create({
    data: {
      userId: user.id,
      tokenHash: bearerToken.tokenHash,
      expiresAt: bearerToken.expiresAt,
    },
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
    },
    token: bearerToken.token,
    expiresAt: bearerToken.expiresAt,
  };
}

export async function logout(userId: string, token: string) {
  const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

  const result = await prisma.apiToken.updateMany({
    where: {
      userId,
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  return {
    success: result.count === 1,
  };
}
