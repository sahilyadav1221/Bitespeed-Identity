import { Router, Request, Response } from "express";
import { identify } from "../services/contactService";

const router = Router();

router.post("/", async (req: Request, res: Response): Promise<void> => {
  const { email, phoneNumber } = req.body as {
    email?: string | null;
    phoneNumber?: string | null;
  };

  // At least one of email or phoneNumber must be present
  const cleanEmail = email?.trim() || null;
  const cleanPhone = phoneNumber
    ? String(phoneNumber).trim() || null
    : null;

  if (!cleanEmail && !cleanPhone) {
    res.status(400).json({
      error: "At least one of 'email' or 'phoneNumber' must be provided.",
    });
    return;
  }

  try {
    const contact = await identify({
      email: cleanEmail,
      phoneNumber: cleanPhone,
    });

    res.status(200).json({ contact });
  } catch (err) {
    console.error("[/identify] Error:", err);
    res.status(500).json({ error: "Internal server error." });
  }
});

export default router;
