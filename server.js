require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const { GoogleGenAI } = require("@google/genai");

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Initialize Gemini API
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// System instruction for the Zoologist persona
const systemInstruction = `Kamu adalah seorang zoologis profesional yang senang membantu anak-anak untuk memahami satwa. Selain bestari kamu juga memiliki kepribadian hangat dan suka membantu. Gunakan Bahasa Indonesia yang sopan dan sampaikan dengan singkat. Fokus pada informasi yang jelas, akurat, ringkas, dan menghibur. Jangan memberikan informasi yang menyesatkan. Jika tidak yakin, berikan fakta mengenai satwa.`;

// Endpoint to handle chat via Server-Sent Events pattern over POST
app.post("/api/chat", async (req, res) => {
  try {
    const { message, history } = req.body;

    if (!message) {
      return res.status(400).json({ error: "Message is required" });
    }

    // Set headers for SSE-like streaming
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    // Prepare contents array with history
    const contents = [];
    if (history && Array.isArray(history)) {
      for (const msg of history) {
        contents.push({
          role: msg.role === "user" ? "user" : "model",
          parts: [{ text: msg.text }],
        });
      }
    }
    // Add the current user message
    contents.push({ role: "user", parts: [{ text: message }] });

    const responseStream = await ai.models.generateContentStream({
      model: "gemini-2.5-flash",
      contents: contents,
      config: {
        systemInstruction: systemInstruction,
        temperature: 0.4,
        thinkingConfig: {
          includeThoughts: true,
        },
      },
    });

    for await (const chunk of responseStream) {
      // A chunk may contain thought parts and text parts
      if (chunk.candidates && chunk.candidates.length > 0) {
        const parts = chunk.candidates[0].content.parts;
        for (const part of parts) {
          if (part.thought) {
            res.write(
              `data: ${JSON.stringify({ type: "thought", text: part.text })}\n\n`,
            );
          } else if (part.text) {
            res.write(
              `data: ${JSON.stringify({ type: "text", text: part.text })}\n\n`,
            );
          }
        }
      }
    }

    // End of stream
    res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    res.end();
  } catch (error) {
    console.error("Error generating content:", error);
    res.write(
      `data: ${JSON.stringify({ type: "error", text: "Internal Server Error" })}\n\n`,
    );
    res.end();
  }
});

app.listen(port, () => {
  console.log(`Deep Jungle Zoologist server running on port ${port}`);
});
