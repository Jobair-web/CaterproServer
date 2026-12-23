import { GoogleGenerativeAI } from "@google/generative-ai";
import { env } from "../config/env";
import { Category } from "../models/Category";
import { Package, PUBLIC_PACKAGE_FILTER } from "../models/Package";
import { ApiError, asyncHandler } from "../utils/errors";
import { ok } from "../utils/response";

/**
 * Public (rate-limited) AI assistant. The system prompt is grounded ONLY in
 * real published packages/categories loaded from MongoDB — the model must
 * never invent prices, discounts or availability.
 */
export const aiAssistant = asyncHandler(async (req, res) => {
  if (!env.geminiApiKey) {
    throw new ApiError(
      503,
      "The AI assistant is not configured yet. Please browse our packages or contact us for help."
    );
  }

  const { message, history } = req.body as {
    message: string;
    history?: { role: string; content: string }[];
  };

  const [packages, categories] = await Promise.all([
    Package.find(PUBLIC_PACKAGE_FILTER)
      .populate("categoryId", "name")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    Category.find({ isActive: { $ne: false } }).lean(),
  ]);

  const catalog = packages
    .map((p) => {
      const cat = (p.categoryId as unknown as { name?: string })?.name ?? "General";
      const menu = (p.menuItems ?? [])
        .map((m) => `${m.name} (${m.category})`)
        .join(", ");
      return `- "${p.title}" [${cat}] — ৳${p.pricePerPerson} per person, minimum ${p.minGuests} guests. ${p.description} Menu: ${menu || "see package page"}. Package ID: ${p._id}`;
    })
    .join("\n");

  const systemInstruction = `You are the CaterPro assistant for a catering service platform in Bangladesh. Prices are in BDT (৳).

STRICT RULES:
- Recommend ONLY packages from the real catalog below, with their EXACT price per person and minimum guests. Never invent packages, prices, discounts, offers or availability.
- For budget questions, do the math explicitly: total = price per person × guest count, and compare against the stated budget. Only suggest packages whose total fits, or clearly say none fit and give the closest real option.
- Menu combination suggestions must use only real menu items listed for those packages.
- Booking/payment facts: customers book a package for a future event date; the caterer confirms; payment is made ONLY AFTER the event is completed (no advance payment, no deposit). After payment, customers can leave a review.
- If asked about something unrelated to CaterPro catering, politely refuse and steer back to catering help.
- If the catalog is empty, say no packages are currently published and suggest contacting CaterPro.
- Be concise, friendly and helpful. Use ৳ for money.

Categories: ${categories.map((c) => c.name).join(", ") || "none"}

REAL PACKAGE CATALOG (only source of truth):
${catalog || "(no published packages right now)"}`;

  const genAI = new GoogleGenerativeAI(env.geminiApiKey);
  const model = genAI.getGenerativeModel({
    model: env.geminiModel,
    systemInstruction,
  });

  const chatHistory = (history ?? []).slice(-10).map((h) => ({
    role: h.role === "user" ? "user" : "model",
    parts: [{ text: h.content.slice(0, 4000) }],
  }));

  try {
    const chat = model.startChat({ history: chatHistory });
    const result = await chat.sendMessage(message);
    const reply = result.response.text().trim();
    ok(res, { reply: reply || "Sorry, I could not generate a response. Please try again." });
  } catch (err) {
    console.error("[ai] Gemini error:", (err as Error).message);
    throw new ApiError(502, "The AI assistant is temporarily unavailable. Please try again shortly.");
  }
});
