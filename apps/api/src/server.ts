import express from "express";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

// Load environment variables before initializing Prisma.
dotenv.config({
  path: fileURLToPath(new URL("../../.env", import.meta.url)),
});

// Dynamically import Prisma after environment variables are loaded.
const { prisma } = await import("./lib/prisma.js");

const app = express();

app.use(express.json());

const PORT = Number(process.env.PORT) || 4000;

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "twiggy-api",
  });
});

// Database connectivity health check.
app.get("/health/db", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "ok",
      database: "connected",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    res.status(503).json({
      status: "error",
      database: "disconnected",
    });
  }
});

// Start the API server.
const server = app.listen(PORT, () => {
  console.log(`Twiggy API running on port ${PORT}`);
});

// Graceful shutdown.
let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log("Shutting down Twiggy API...");

  server.close(async (error) => {
    if (error) {
      console.error("Error closing HTTP server:", error);
      process.exitCode = 1;
    }

    try {
      await prisma.$disconnect();
    } catch (disconnectError) {
      console.error("Error disconnecting Prisma:", disconnectError);
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);