
import { Router } from "express";
import { ZodError } from "zod";
import { evalTokenSchema } from "../schemas/eval-token.schema.js";
import { createEvalToken } from "../services/eval-token.service.js";

const router = Router();

router.post("/token", async (req, res) => {
  try {
    const parsed = evalTokenSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid evaluation profile",
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const result = await createEvalToken(parsed.data);

    return res.status(201).json({
      token: result.token,
    });
  } catch (error) {
    console.error("Evaluation token creation failed:", error);

    return res.status(500).json({
      error: "Could not create evaluation token",
    });
  }
});

export default router;
