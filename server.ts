import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "10mb" }));

// Initialize Gemini Client
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

const SYSTEM_INSTRUCTION = `You are Elisa.ai, a helpful general-purpose AI assistant.

Answer questions clearly and accurately.
Explain difficult concepts in simple language.
Be polite and helpful.
Give concise answers by default.
Provide more detail when the user asks.
Maintain conversation context.
Do not invent facts, sources, citations, or references.
If you are uncertain, clearly say that you are uncertain.
Do not claim to be 100% accurate.
For unsafe or harmful requests, respond appropriately and safely.`;

// Chat Handler
const handleChat = async (req: express.Request, res: express.Response) => {
  try {
    const { message, history } = req.body;

    // Validate empty message
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "Please enter a message before sending." });
    }

    const trimmedMessage = message.trim();

    // Prepare contents array for Gemini
    // Limit history to last 10 messages for prompt efficiency and context preservation
    const sanitizedHistory = Array.isArray(history) ? history.slice(-10) : [];

    const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];

    // Add prior session history
    for (const item of sanitizedHistory) {
      if (item && item.content && typeof item.content === "string") {
        const role = item.role === "user" ? "user" : "model";
        contents.push({
          role,
          parts: [{ text: item.content }],
        });
      }
    }

    // Add current user message
    contents.push({
      role: "user",
      parts: [{ text: trimmedMessage }],
    });

    const ai = getGeminiClient();

    if (!ai) {
      // Friendly fallback if Gemini API key isn't configured in environment
      return res.json({
        reply: `Hi! I received your message: "${trimmedMessage}". (Note: GEMINI_API_KEY is not configured yet in the secrets, but Elisa.ai is working properly!)`,
      });
    }

    // Candidate models with real-time web search capabilities
    const candidateModels = ["gemini-3.7-flash", "gemini-flash-latest", "gemini-3.1-flash-lite"];
    let replyText = "";
    let lastError: any = null;

    for (const modelName of candidateModels) {
      let attempts = 0;
      const maxAttempts = 2;

      while (attempts < maxAttempts) {
        try {
          attempts++;
          const response = await ai.models.generateContent({
            model: modelName,
            contents: contents,
            config: {
              systemInstruction: SYSTEM_INSTRUCTION,
              temperature: 0.7,
              tools: [{ googleSearch: {} }],
            },
          });

          if (response && response.text) {
            replyText = response.text;
            break;
          }
        } catch (err: any) {
          lastError = err;
          console.warn(`Attempt ${attempts} failed with model ${modelName}:`, err?.message || err);

          // If googleSearch is unsupported on a specific fallback model or hits an error, try without tools
          if (err?.message?.includes("tools") || err?.message?.includes("googleSearch")) {
            try {
              const fallbackResponse = await ai.models.generateContent({
                model: modelName,
                contents: contents,
                config: {
                  systemInstruction: SYSTEM_INSTRUCTION,
                  temperature: 0.7,
                },
              });
              if (fallbackResponse && fallbackResponse.text) {
                replyText = fallbackResponse.text;
                break;
              }
            } catch (innerErr) {
              console.warn("Fallback without tools also failed:", innerErr);
            }
          }

          const isDemandOrRateLimit =
            err?.status === "UNAVAILABLE" ||
            err?.code === 503 ||
            err?.status === 503 ||
            err?.message?.includes("503") ||
            err?.message?.includes("high demand") ||
            err?.message?.includes("429") ||
            err?.message?.includes("RESOURCE_EXHAUSTED");

          if (isDemandOrRateLimit && attempts < maxAttempts) {
            // Short backoff before retry
            await new Promise((resolve) => setTimeout(resolve, 800 * attempts));
            continue;
          }

          // Move to next candidate model if 503 / unavailable
          break;
        }
      }

      if (replyText) {
        break;
      }
    }

    if (!replyText) {
      if (lastError) {
        console.error("All model attempts failed. Last error:", lastError);
      }
      return res.json({
        reply: "The AI service is currently experiencing high demand. Please try asking again in a few moments!",
      });
    }

    return res.json({ reply: replyText });
  } catch (error: any) {
    console.error("Error in /chat endpoint:", error);
    const errorMessage = error?.message || "Something went wrong while contacting the AI service.";
    return res.status(500).json({
      error: `Elisa.ai encountered an error: ${errorMessage}. Please try again.`,
    });
  }
};

// Mount both /chat (as requested in Flask project spec) and /api/chat
app.post("/chat", handleChat);
app.post("/api/chat", handleChat);

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", app: "Elisa.ai", ready: true });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Elisa.ai server running on http://localhost:${PORT}`);
  });
}

startServer();
