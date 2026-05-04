const chatForm = document.getElementById("chat-form");
const messageInput = document.getElementById("message-input");
const chatContainer = document.getElementById("chat-container");
const typingIndicator = document.getElementById("typing-indicator");
const sendButton = document.getElementById("send-button");

// Keep track of conversation history
let chatHistory = [];

// Simple markdown to HTML parser for basic formatting
function parseMarkdown(text) {
  let html = text
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.*?)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");
  return html;
}

function appendMessage(role, text) {
  const messageDiv = document.createElement("div");
  messageDiv.className = `message ${role === "user" ? "user-message" : "bot-message"}`;

  const contentDiv = document.createElement("div");
  contentDiv.className = "message-content";
  contentDiv.innerHTML = parseMarkdown(text);

  messageDiv.appendChild(contentDiv);
  chatContainer.appendChild(messageDiv);
  chatContainer.scrollTop = chatContainer.scrollHeight;

  return contentDiv; // Return so we can append text if streaming
}

chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const message = messageInput.value.trim();
  if (!message) return;

  // Add user message to UI
  appendMessage("user", message);
  messageInput.value = "";
  messageInput.disabled = true;
  sendButton.disabled = true;

  // Show thinking indicator
  typingIndicator.style.display = "flex";
  chatContainer.scrollTop = chatContainer.scrollHeight;

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: message,
        history: chatHistory,
      }),
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let done = false;

    let botContentDiv = null;
    let finalResponseText = "";
    let isThinking = true;

    // Parse SSE stream
    let buffer = "";
    while (!done) {
      const { value, done: readerDone } = await reader.read();
      done = readerDone;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop(); // Keep incomplete chunk in buffer

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const dataStr = line.replace("data: ", "");
            try {
              const data = JSON.parse(dataStr);

              if (data.type === "thought") {
                // "include_thoughts" handling
                // We keep the "thinking" animation active
                isThinking = true;
              } else if (data.type === "text") {
                // Once we get actual text, hide thinking indicator
                if (isThinking) {
                  typingIndicator.style.display = "none";
                  botContentDiv = appendMessage("model", "");
                  isThinking = false;
                }
                // Append text chunk
                finalResponseText += data.text;
                botContentDiv.innerHTML = parseMarkdown(finalResponseText);
                chatContainer.scrollTop = chatContainer.scrollHeight;
              } else if (data.type === "done") {
                // End of stream
              } else if (data.type === "error") {
                console.error("Server error:", data.text);
                if (isThinking) typingIndicator.style.display = "none";
                appendMessage(
                  "model",
                  "*Maaf, terjadi kesalahan pada sistem.*",
                );
              }
            } catch (err) {
              console.error("Error parsing SSE data", err, dataStr);
            }
          }
        }
      }
    }

    // Hide indicator just in case (e.g. if response had no thoughts/text)
    typingIndicator.style.display = "none";

    // Update history
    chatHistory.push({ role: "user", text: message });
    if (finalResponseText) {
      chatHistory.push({ role: "model", text: finalResponseText });
    }
  } catch (error) {
    console.error("Error communicating with server:", error);
    typingIndicator.style.display = "none";
    appendMessage("model", "*Maaf, koneksi terputus. Silakan coba lagi.*");
  } finally {
    messageInput.disabled = false;
    sendButton.disabled = false;
    messageInput.focus();
  }
});
