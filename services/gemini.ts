
import { GoogleGenAI, Type } from "@google/genai";
import { Order, OrderStatus } from "../types";

// Always initialize the client with process.env.API_KEY directly
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

function normalizeGeminiError(err: unknown): Error {
  // The SDK sometimes throws errors where message is a JSON string (as seen in the alert screenshot).
  const fallback = err instanceof Error ? err : new Error("Gemini request failed.");
  const rawMessage = (err as any)?.message ?? (err as any)?.toString?.() ?? "";

  try {
    const parsed = typeof rawMessage === "string" ? JSON.parse(rawMessage) : null;
    const reason =
      parsed?.error?.details?.[0]?.reason ??
      parsed?.error?.details?.[0]?.metadata?.reason ??
      parsed?.error?.status ??
      null;
    const msg = parsed?.error?.message ?? null;

    if (reason === "API_KEY_INVALID" || msg?.toLowerCase?.().includes("api key not valid")) {
      return new Error("Invalid Gemini API key. Please set a valid GEMINI_API_KEY in .env.local and restart the dev server.");
    }
    if (msg) return new Error(msg);
  } catch {
    // ignore JSON parse
  }

  // Also check non-JSON cases
  if (typeof rawMessage === "string" && rawMessage.toLowerCase().includes("api key not valid")) {
    return new Error("Invalid Gemini API key. Please set a valid GEMINI_API_KEY in .env.local and restart the dev server.");
  }

  return fallback;
}

export const getOrderInsights = async (orders: Order[]) => {
  if (!process.env.API_KEY) return "AI insights currently unavailable.";

  try {
    const summary = orders.map(o => `${o.orderNo}: ${o.status}`).join(", ");
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Analyze these production orders and provide a 2-sentence summary of bottlenecks: ${summary}`,
    });
    return response.text || "No insights available.";
  } catch (error) {
    const e = normalizeGeminiError(error);
    console.error("Gemini Error:", e);
    return e.message || "Error generating AI insights.";
  }
};

export const parsePurchaseOrder = async (base64Data: string, mimeType: string) => {
  if (!process.env.API_KEY) throw new Error("API Key missing");

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          {
            inlineData: {
              data: base64Data,
              mimeType: mimeType,
            },
          },
          {
            text:
              "Extract details from this document. Return:\n" +
              "- customerName (buyer / bill-to party)\n" +
              "- orderDate (invoice/po date if present; otherwise empty)\n" +
              "- deliveryDate (delivery/dispatch date if present; otherwise empty)\n" +
              "- lineItems[] (ALL rows you can find) with: productName, shade (or design/code), quantity (number), unit (Kg/Mtrs/Pieces/KGS)\n" +
              "If a field is missing, return empty string (or 0 for quantity).",
          }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            customerName: { type: Type.STRING },
            orderDate: { type: Type.STRING },
            deliveryDate: { type: Type.STRING },
            lineItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  productName: { type: Type.STRING },
                  shade: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  unit: { type: Type.STRING },
                },
                required: ["productName", "shade", "quantity", "unit"],
              },
            },
          },
          required: ["customerName", "orderDate", "deliveryDate", "lineItems"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}");
    // Backward compatibility: if older shape is returned, wrap it as single line item.
    if (parsed && !Array.isArray(parsed.lineItems)) {
      const productName = parsed.productName ?? "";
      const shade = parsed.shade ?? "";
      const quantity = typeof parsed.quantity === "number" ? parsed.quantity : 0;
      const unit = parsed.unit ?? "";
      parsed.lineItems = [{ productName, shade, quantity, unit }];
    }
    if (parsed && typeof parsed.orderDate !== "string") parsed.orderDate = "";
    if (parsed && typeof parsed.deliveryDate !== "string") parsed.deliveryDate = "";
    return parsed;
  } catch (error) {
    const e = normalizeGeminiError(error);
    console.error("PO Extraction Error:", e);
    throw e;
  }
};
