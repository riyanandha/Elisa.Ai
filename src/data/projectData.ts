import { ProjectFile, VivaQuestion } from "../types";

export const PROJECT_FILES: ProjectFile[] = [
  {
    name: "requirements.txt",
    path: "requirements.txt",
    language: "plaintext",
    description: "Lists all Python libraries needed for the project so pip can install them in one command.",
    content: `Flask==3.0.3
openai==1.54.0
python-dotenv==1.0.1
requests==2.32.3
`,
  },
  {
    name: "app.py",
    path: "app.py",
    language: "python",
    description: "Main Flask backend script that serves the webpage and handles the /chat API route.",
    content: `"""
Elisa.ai - Simple General-Purpose AI Chatbot
Diploma Final-Year Minor Project
Backend: Python Flask
"""

import os
from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv
from openai import OpenAI

# 1. Load environment variables from .env file
load_dotenv()

# 2. Initialize Flask application
app = Flask(__name__)

# 3. Retrieve API configuration securely from .env
API_KEY = os.getenv("OPENAI_API_KEY")
MODEL_NAME = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

# 4. Initialize OpenAI client if API key is present
client = None
if API_KEY and API_KEY != "your_api_key_here":
    client = OpenAI(api_key=API_KEY)

# 5. Define Elisa's AI System Instructions
SYSTEM_PROMPT = """You are Elisa.ai, a helpful general-purpose AI assistant.

Answer questions clearly and accurately.
Explain difficult concepts in simple language.
Be polite and helpful.
Give concise answers by default.
Provide more detail when the user asks.
Maintain conversation context.
Do not invent facts, sources, citations, or references.
If you are uncertain, clearly say that you are uncertain.
Do not claim to be 100% accurate.
For unsafe or harmful requests, respond appropriately and safely."""


# Route 1: Home Page (GET /)
# Renders the chatbot user interface HTML page
@app.route("/")
def home():
    return render_template("index.html")


# Route 2: Chat API Endpoint (POST /chat)
# Accepts user message and history as JSON, calls AI API, and returns JSON reply
@app.route("/chat", methods=["POST"])
def chat():
    try:
        # Step A: Extract JSON data sent from frontend JavaScript
        data = request.get_json()
        if not data:
            return jsonify({"error": "Invalid request. No JSON received."}), 400

        user_message = data.get("message", "").strip()
        history = data.get("history", [])

        # Step B: Validate that the message is not empty
        if not user_message:
            return jsonify({"error": "Please enter a message before sending."}), 400

        # Step C: Check if API key is configured
        if not client:
            return jsonify({
                "error": "API Key is missing. Please set OPENAI_API_KEY in your .env file."
            }), 500

        # Step D: Construct conversation messages array
        # 1. Start with the system prompt
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT}
        ]

        # 2. Add past conversation history (limit to last 8 turns for safety)
        if isinstance(history, list):
            for turn in history[-8:]:
                role = turn.get("role")
                content = turn.get("content")
                if role in ["user", "assistant"] and content:
                    messages.append({"role": role, "content": content})

        # 3. Add the current user's message
        messages.append({"role": "user", "content": user_message})

        # Step E: Call OpenAI API to generate response
        response = client.chat.completions.create(
            model=MODEL_NAME,
            messages=messages,
            temperature=0.7,
            max_tokens=600
        )

        # Step F: Extract AI text response
        ai_reply = response.choices[0].message.content.strip()

        # Step G: Return response to frontend as JSON
        return jsonify({"reply": ai_reply})

    except Exception as e:
        # Handle unexpected errors gracefully without crashing the server
        print(f"Error in /chat: {e}")
        return jsonify({
            "error": "Elisa.ai ran into an issue processing your request. Please try again."
        }), 500


# Main application entry point
if __name__ == "__main__":
    # Runs the local development server at http://127.0.0.1:5000
    app.run(debug=True, host="127.0.0.1", port=5000)
`,
  },
  {
    name: ".env.example",
    path: ".env.example",
    language: "bash",
    description: "Template showing what environment variables are required. Safe to commit to GitHub.",
    content: `# Elisa.ai Environment Variables
# Copy this file to .env and fill in your actual API key.

OPENAI_API_KEY=your_api_key_here
OPENAI_MODEL=gpt-4o-mini
FLASK_DEBUG=1
`,
  },
  {
    name: ".env",
    path: ".env",
    language: "bash",
    description: "Your local secret configuration file. Never share or commit this file.",
    content: `# Your actual API key (Replace with your valid key)
OPENAI_API_KEY=sk-proj-yourActualKeyHere12345
OPENAI_MODEL=gpt-4o-mini
FLASK_DEBUG=1
`,
  },
  {
    name: ".gitignore",
    path: ".gitignore",
    language: "plaintext",
    description: "Tells Git which files and folders to ignore so secrets and venv are never uploaded.",
    content: `# Virtual Environment
venv/
.venv/
env/

# Environment Variables & Secrets
.env

# Python Cache
__pycache__/
*.pyc
*.pyo

# IDE settings
.vscode/
.idea/
`,
  },
  {
    name: "templates/index.html",
    path: "templates/index.html",
    language: "html",
    description: "Frontend HTML template rendered by Flask, using semantic HTML and Jinja2 url_for.",
    content: `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Elisa.ai - Your Simple AI Assistant</title>
    <!-- Link CSS stylesheet using Flask url_for -->
    <link rel="stylesheet" href="{{ url_for('static', filename='style.css') }}">
    <!-- Google Fonts for modern typography -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
</head>
<body>

    <!-- Main Centered Chat Container -->
    <div class="chatbot-container" id="chatbot-container">
        
        <!-- Header -->
        <header class="header" id="chatbot-header">
            <div class="header-left">
                <div class="logo-icon" id="logo-icon">✨</div>
                <div class="header-info">
                    <h1 class="title" id="app-title">Elisa.ai</h1>
                    <p class="subtitle" id="app-subtitle">Your simple AI assistant</p>
                </div>
            </div>
            <button class="new-chat-btn" id="new-chat-btn" title="Start a fresh conversation">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 5v14M5 12h14"/>
                </svg>
                <span>New Chat</span>
            </button>
        </header>

        <!-- Chat Messages Area -->
        <main class="chat-area" id="chat-area">
            <!-- Initial AI Greeting Message -->
            <div class="message ai-message" id="initial-ai-message">
                <div class="avatar ai-avatar">E</div>
                <div class="bubble ai-bubble">
                    <p>Hi! I'm <strong>Elisa.ai</strong> 👋</p>
                    <p>Ask me anything and I'll do my best to help.</p>
                </div>
            </div>
        </main>

        <!-- Loading Indicator (Hidden by default) -->
        <div class="loading-indicator" id="loading-indicator" style="display: none;">
            <div class="avatar ai-avatar">E</div>
            <div class="bubble ai-bubble loading-bubble">
                <span class="dot"></span>
                <span class="dot"></span>
                <span class="dot"></span>
            </div>
        </div>

        <!-- Input Section -->
        <footer class="input-container" id="input-container">
            <form class="input-form" id="chat-form">
                <input 
                    type="text" 
                    id="user-input" 
                    class="input-field" 
                    placeholder="Ask Elisa anything..." 
                    autocomplete="off" 
                    required 
                />
                <button type="submit" id="send-btn" class="send-btn" title="Send Message">
                    <span>Send</span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="22" y1="2" x2="11" y2="13"></line>
                        <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                    </svg>
                </button>
            </form>
            <div class="footer-info">
                <p class="disclaimer" id="disclaimer">Elisa.ai can make mistakes. Check important information.</p>
                <p class="creator-credit" id="creator-credit">Developed by <strong>Riya Nandha</strong></p>
            </div>
        </footer>

    </div>

    <!-- Link JavaScript using Flask url_for -->
    <script src="{{ url_for('static', filename='script.js') }}"></script>
</body>
</html>
`,
  },
  {
    name: "static/style.css",
    path: "static/style.css",
    language: "css",
    description: "Modern CSS with purple accent color, white background, rounded chat bubbles, and responsive styling.",
    content: `/* 
  Elisa.ai Stylesheet
  Clean, modern, light theme with purple accent
*/

:root {
    --primary-purple: #7c3aed;
    --primary-purple-hover: #6d28d9;
    --primary-purple-light: #f5f3ff;
    --purple-border: #ede9fe;
    
    --bg-white: #ffffff;
    --bg-page: #f8fafc;
    --text-main: #0f172a;
    --text-muted: #64748b;
    
    --user-bubble-bg: #7c3aed;
    --user-bubble-text: #ffffff;
    --ai-bubble-bg: #f8fafc;
    --ai-bubble-border: #e2e8f0;
    --ai-bubble-text: #1e293b;
    
    --shadow-card: 0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.03);
    --radius-bubble: 18px;
}

* {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
}

body {
    font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background-color: var(--bg-page);
    color: var(--text-main);
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100vh;
    padding: 16px;
}

/* Chatbot Container */
.chatbot-container {
    background-color: var(--bg-white);
    width: 100%;
    max-width: 800px;
    height: 90vh;
    max-height: 850px;
    border-radius: 20px;
    border: 1px solid #e2e8f0;
    box-shadow: var(--shadow-card);
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

/* Header */
.header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 18px 24px;
    border-bottom: 1px solid #f1f5f9;
    background: #ffffff;
}

.header-left {
    display: flex;
    align-items: center;
    gap: 12px;
}

.logo-icon {
    width: 38px;
    height: 38px;
    background: var(--primary-purple-light);
    border: 1px solid var(--purple-border);
    color: var(--primary-purple);
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 10px;
    font-size: 18px;
}

.title {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--primary-purple);
    line-height: 1.2;
}

.subtitle {
    font-size: 0.85rem;
    color: var(--text-muted);
}

/* New Chat Button */
.new-chat-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background-color: var(--primary-purple-light);
    color: var(--primary-purple);
    border: 1px solid var(--purple-border);
    padding: 8px 16px;
    border-radius: 9999px;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
}

.new-chat-btn:hover {
    background-color: #ede9fe;
    transform: translateY(-1px);
}

/* Chat Messages Area */
.chat-area {
    flex: 1;
    overflow-y: auto;
    padding: 24px;
    display: flex;
    flex-direction: column;
    gap: 20px;
    scroll-behavior: smooth;
}

/* Messages */
.message {
    display: flex;
    gap: 12px;
    max-width: 82%;
    animation: fadeIn 0.3s ease-out;
}

@keyframes fadeIn {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
}

.user-message {
    align-self: flex-end;
    flex-direction: row-reverse;
}

.ai-message {
    align-self: flex-start;
}

/* Avatars */
.avatar {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.85rem;
    font-weight: 700;
    flex-shrink: 0;
}

.ai-avatar {
    background-color: var(--primary-purple);
    color: #ffffff;
}

.user-avatar {
    background-color: #475569;
    color: #ffffff;
}

/* Bubbles */
.bubble {
    padding: 14px 18px;
    font-size: 0.95rem;
    line-height: 1.55;
    word-break: break-word;
}

.user-bubble {
    background-color: var(--user-bubble-bg);
    color: var(--user-bubble-text);
    border-radius: var(--radius-bubble) var(--radius-bubble) 4px var(--radius-bubble);
}

.ai-bubble {
    background-color: var(--ai-bubble-bg);
    color: var(--ai-bubble-text);
    border: 1px solid var(--ai-bubble-border);
    border-radius: var(--radius-bubble) var(--radius-bubble) var(--radius-bubble) 4px;
}

.ai-bubble p + p {
    margin-top: 8px;
}

/* Loading Dots */
.loading-indicator {
    display: flex;
    gap: 12px;
    padding: 0 24px 12px 24px;
    align-self: flex-start;
}

.loading-bubble {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 12px 18px;
}

.dot {
    width: 7px;
    height: 7px;
    background-color: var(--primary-purple);
    border-radius: 50%;
    animation: bounce 1.4s infinite ease-in-out both;
}

.dot:nth-child(1) { animation-delay: -0.32s; }
.dot:nth-child(2) { animation-delay: -0.16s; }

@keyframes bounce {
    0%, 80%, 100% { transform: scale(0); opacity: 0.4; }
    40% { transform: scale(1); opacity: 1; }
}

/* Input Area */
.input-container {
    padding: 16px 24px 20px 24px;
    background: #ffffff;
    border-top: 1px solid #f1f5f9;
}

.input-form {
    display: flex;
    gap: 10px;
    align-items: center;
}

.input-field {
    flex: 1;
    padding: 13px 18px;
    border: 1.5px solid #e2e8f0;
    border-radius: 14px;
    font-size: 0.95rem;
    font-family: inherit;
    outline: none;
    transition: all 0.2s ease;
    background: #ffffff;
}

.input-field:focus {
    border-color: var(--primary-purple);
    box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.12);
}

.send-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background-color: var(--primary-purple);
    color: #ffffff;
    border: none;
    padding: 13px 22px;
    border-radius: 14px;
    font-size: 0.95rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
}

.send-btn:hover:not(:disabled) {
    background-color: var(--primary-purple-hover);
    transform: translateY(-1px);
}

.send-btn:disabled {
    background-color: #cbd5e1;
    cursor: not-allowed;
}

.disclaimer {
    text-align: center;
    font-size: 0.75rem;
    color: var(--text-muted);
    margin-top: 10px;
}

/* Mobile Responsiveness */
@media (max-width: 640px) {
    body {
        padding: 0;
    }
    .chatbot-container {
        height: 100vh;
        max-height: 100vh;
        border-radius: 0;
        border: none;
    }
    .header {
        padding: 14px 16px;
    }
    .chat-area {
        padding: 16px;
    }
    .input-container {
        padding: 12px 16px 16px 16px;
    }
    .message {
        max-width: 90%;
    }
}
`,
  },
  {
    name: "static/script.js",
    path: "static/script.js",
    language: "javascript",
    description: "Client-side JavaScript to handle sending messages, history context, loading animation, and New Chat.",
    content: `/**
 * Elisa.ai Client-Side Script
 * Handles messaging, session history context, and UI interactions
 */

// 1. Session Conversation History Array
// Stores previously completed user & assistant messages
let conversationHistory = [];

// 2. DOM Elements Selection
const chatArea = document.getElementById("chat-area");
const chatForm = document.getElementById("chat-form");
const userInput = document.getElementById("user-input");
const sendBtn = document.getElementById("send-btn");
const newChatBtn = document.getElementById("new-chat-btn");
const loadingIndicator = document.getElementById("loading-indicator");

// 3. Scroll Chat Area to Bottom
function scrollToBottom() {
    chatArea.scrollTop = chatArea.scrollHeight;
}

// 4. Append a Message to the Chat Interface
function appendMessage(role, text) {
    const messageDiv = document.createElement("div");
    messageDiv.className = \`message \${role}-message\`;

    const avatarDiv = document.createElement("div");
    avatarDiv.className = \`avatar \${role}-avatar\`;
    avatarDiv.textContent = role === "user" ? "U" : "E";

    const bubbleDiv = document.createElement("div");
    bubbleDiv.className = \`bubble \${role}-bubble\`;
    
    // Format paragraph breaks
    const paragraphs = text.split("\\n").filter(p => p.trim() !== "");
    if (paragraphs.length > 0) {
        paragraphs.forEach(para => {
            const p = document.createElement("p");
            p.textContent = para;
            bubbleDiv.appendChild(p);
        });
    } else {
        const p = document.createElement("p");
        p.textContent = text;
        bubbleDiv.appendChild(p);
    }

    messageDiv.appendChild(avatarDiv);
    messageDiv.appendChild(bubbleDiv);
    chatArea.appendChild(messageDiv);

    scrollToBottom();
}

// 5. Handle Sending Message
async function handleSendMessage(event) {
    event.preventDefault();

    const messageText = userInput.value.trim();
    if (!messageText) return;

    // Step A: Display user message in UI immediately
    appendMessage("user", messageText);

    // Step B: Clear input and disable controls while waiting
    userInput.value = "";
    userInput.disabled = true;
    sendBtn.disabled = true;
    loadingIndicator.style.display = "flex";
    scrollToBottom();

    try {
        // Step C: Send POST request to Flask backend (/chat)
        // Send the current message along with previous session history
        const response = await fetch("/chat", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                message: messageText,
                history: conversationHistory
            })
        });

        const data = await response.json();

        // Step D: Hide loading indicator
        loadingIndicator.style.display = "none";

        if (response.ok && data.reply) {
            // Step E: Display AI reply
            appendMessage("ai", data.reply);

            // Step F: Add this completed turn to conversation history
            // Notice: History is only updated AFTER success, avoiding duplication
            conversationHistory.push({ role: "user", content: messageText });
            conversationHistory.push({ role: "assistant", content: data.reply });
        } else {
            // Handle error message returned by backend
            const errorMsg = data.error || "Sorry, I could not process your message.";
            appendMessage("ai", \`⚠️ \${errorMsg}\`);
        }
    } catch (error) {
        // Handle network or connection error
        loadingIndicator.style.display = "none";
        appendMessage("ai", "⚠️ Could not connect to the server. Please verify Flask is running.");
        console.error("Fetch error:", error);
    } finally {
        // Step G: Re-enable input and focus
        userInput.disabled = false;
        sendBtn.disabled = false;
        userInput.focus();
    }
}

// 6. Handle "New Chat" Action
function handleNewChat() {
    // Clear conversation history
    conversationHistory = [];

    // Reset Chat UI to initial welcome message
    chatArea.innerHTML = \`
        <div class="message ai-message" id="initial-ai-message">
            <div class="avatar ai-avatar">E</div>
            <div class="bubble ai-bubble">
                <p>Hi! I'm <strong>Elisa.ai</strong> 👋</p>
                <p>Ask me anything and I'll do my best to help.</p>
            </div>
        </div>
    \`;

    userInput.value = "";
    userInput.focus();
    scrollToBottom();
}

// 7. Event Listeners
chatForm.addEventListener("submit", handleSendMessage);
newChatBtn.addEventListener("click", handleNewChat);

// Auto-focus input on page load
window.addEventListener("DOMContentLoaded", () => {
    userInput.focus();
});
`,
  },
  {
    name: "README.md",
    path: "README.md",
    language: "markdown",
    description: "Complete beginner documentation covering setup, execution, architecture, and viva questions.",
    content: `# Elisa.ai 🤖
### A Simple General-Purpose AI Chatbot for Diploma Final-Year Minor Project

---

## 1. What is Elisa.ai?
**Elisa.ai** is a lightweight, responsive, and beginner-friendly AI chatbot web application. It allows users to chat with an artificial intelligence model in a clean, modern interface with a purple-accented light theme.

---

## 2. Project Objective
- To build a functional, real-time AI chatbot website.
- To learn how frontend (HTML, CSS, JavaScript) connects to a backend (Python Flask).
- To understand how to interact with large language model APIs (OpenAI / LLM API).
- To maintain multi-turn conversation context during a browser session.
- To practice secure coding by protecting API keys using environment variables (\`.env\`).

---

## 3. Key Features
- ✨ **Clean & Modern UI**: Centered container with rounded message bubbles and responsive layout.
- 💬 **Real-time AI Chat**: Immediate response generation using modern LLM APIs.
- 🧠 **Context Awareness**: Remembers earlier messages in the same session without duplicating queries.
- 🔄 **New Chat Option**: Quickly reset the conversation context with one click.
- ⏳ **Loading State**: Visual animated typing indicator while waiting for the AI response.
- 🔒 **Secure API Storage**: API keys are strictly kept in \`.env\` on the server and never exposed to client browsers.

---

## 4. Technologies Used
| Component | Technology | Purpose |
|---|---|---|
| **Backend** | Python 3 | Main programming language |
| **Web Framework** | Flask | Lightweight Python web server and routing |
| **Frontend** | HTML5, CSS3, JavaScript | Semantic structure, purple theme, fetch API |
| **AI Integration** | OpenAI / GenAI API | Natural language understanding and response |
| **Config / Secrets** | python-dotenv | Securely loads environment variables from \`.env\` |
| **Editor / OS** | VS Code / Windows | Development environment |

---

## 5. Project Directory Structure
\`\`\`
Elisa.ai/
│
├── app.py                  # Python Flask server & /chat API route
├── requirements.txt        # List of required Python packages
├── .env                    # Secret API keys (DO NOT share/commit)
├── .env.example            # Template for environment variables
├── .gitignore              # Files ignored by Git (e.g., venv, .env)
├── README.md               # Complete project documentation
│
├── templates/
│   └── index.html          # Chatbot HTML template
│
└── static/
    ├── style.css           # CSS styling (purple accent & responsive)
    └── script.js           # JavaScript logic (fetch API & session history)
\`\`\`

---

## 6. Step-by-Step Setup on Windows (VS Code)

### Step 1: Check Python Version
Open Command Prompt or VS Code Terminal:
\`\`\`bash
python --version
\`\`\`

### Step 2: Create a Virtual Environment
In your project folder:
\`\`\`bash
python -m venv venv
\`\`\`

### Step 3: Activate Virtual Environment
On Windows PowerShell:
\`\`\`bash
venv\\Scripts\\activate
\`\`\`
*(Your terminal will show \`(venv)\` at the start)*

### Step 4: Install Required Packages
\`\`\`bash
pip install -r requirements.txt
\`\`\`

### Step 5: Configure \`.env\`
Create a file named \`.env\` in the project root:
\`\`\`env
OPENAI_API_KEY=your_actual_api_key_here
OPENAI_MODEL=gpt-4o-mini
FLASK_DEBUG=1
\`\`\`

### Step 6: Run the Application
\`\`\`bash
python app.py
\`\`\`

### Step 7: Open in Browser
Visit:
\`\`\`
http://127.0.0.1:5000
\`\`\`

---

## 7. How Communication Works

\`\`\`
[ User Browser (JS fetch) ] 
         │ 
         ▼  (POST /chat with { message, history })
[ Python Flask Backend (app.py) ]
         │
         ▼  (HTTPS request with OPENAI_API_KEY)
[ AI API (OpenAI / LLM) ]
         │
         ▼  (Generates text answer)
[ Flask receives AI answer ]
         │
         ▼  (Returns JSON { reply: "..." })
[ Browser displays AI message bubble ]
\`\`\`

---

## 8. Viva Examination Preparation (Q&A)

### Q1: What is Flask?
**Answer:** Flask is a lightweight and flexible micro-web framework for Python. It provides simple tools to create routes (like \`/\` and \`/chat\`) and serve HTML web pages.

### Q2: What is the role of JavaScript in this project?
**Answer:** JavaScript runs inside the browser. It captures user input, sends an asynchronous HTTP request using \`fetch()\` to Flask, updates the DOM with new message bubbles, and manages the session history.

### Q3: What is JSON?
**Answer:** JSON stands for JavaScript Object Notation. It is a lightweight, human-readable data format used to transmit structured data between the frontend and backend.

### Q4: Why must API keys never be stored in HTML or JavaScript?
**Answer:** HTML and JavaScript are sent directly to the user's browser where anyone can inspect them (via View Source or DevTools). Storing API keys on the server inside a \`.env\` file ensures the key remains secret.

### Q5: How does conversation history work?
**Answer:** When the user types a message, JavaScript sends the current message plus the list of previous turns to Flask. Flask passes this list to the AI model so it understands the context of previous answers. Once the AI answers successfully, JavaScript saves the new pair to memory.
`,
  },
];

export const VIVA_QUESTIONS: VivaQuestion[] = [
  {
    id: "viva-1",
    topic: "Backend & Flask",
    question: "What is Flask and why did you choose it for this project?",
    simpleAnswer: "Flask is a lightweight Python web framework known as a 'micro-framework'. We chose it because it is simple to set up, fast, beginner-friendly, and perfect for creating REST API endpoints like /chat.",
    keyPoints: [
      "Flask handles URL routing (GET / and POST /chat)",
      "It renders Jinja2 templates (index.html)",
      "It uses python-dotenv to keep secrets safe",
    ],
  },
  {
    id: "viva-2",
    topic: "API & Communication",
    question: "What happens when a user clicks 'Send'?",
    simpleAnswer: "JavaScript prevents page reload, displays the user's message immediately, shows a loading animation, and uses the fetch() API to send a POST request with the message and session history in JSON format to Flask. Flask calls the AI API and returns the generated reply as JSON.",
    keyPoints: [
      "Event: Form submit intercepted by JavaScript",
      "Format: JSON payload { message: '...', history: [...] }",
      "Protocol: HTTP POST request to /chat",
    ],
  },
  {
    id: "viva-3",
    topic: "Security & Environment",
    question: "Why do we use a .env file instead of writing the API key in the code?",
    simpleAnswer: "Writing API keys in code is called 'hardcoding'. If the code is shared or pushed to GitHub, anyone can steal the key and incur costs. A .env file keeps keys secure on the local server, and .gitignore prevents it from being uploaded.",
    keyPoints: [
      "Security: Prevents credential leakage",
      "Config: Separation of secrets from application logic",
      "Git: .gitignore ensures .env is never tracked",
    ],
  },
  {
    id: "viva-4",
    topic: "Context & History",
    question: "How does Elisa.ai remember previous questions in the conversation?",
    simpleAnswer: "Elisa maintains an in-memory history array in JavaScript. Each time a message is sent, the previous turns are sent along with the new query. Flask feeds this history to the AI model, giving it conversational memory.",
    keyPoints: [
      "Session Context: Stored during current browser tab session",
      "No duplication: Current message is only added to history after AI replies",
      "Reset: 'New Chat' clears the array for a clean slate",
    ],
  },
  {
    id: "viva-5",
    topic: "Frontend Architecture",
    question: "What is the difference between the roles of HTML, CSS, and JavaScript in this project?",
    simpleAnswer: "HTML provides the semantic structure (header, chat box, input form). CSS provides the visual design (purple accent, rounded bubbles, responsive mobile layout). JavaScript provides the dynamic interactivity (sending API requests and updating the UI).",
    keyPoints: [
      "HTML5: Structure and content layout",
      "CSS3: Purple branding, animations, mobile responsiveness",
      "JavaScript: DOM manipulation, asynchronous fetch, history management",
    ],
  },
  {
    id: "viva-6",
    topic: "Error Handling",
    question: "How does the application handle errors if the internet drops or the API key is wrong?",
    simpleAnswer: "Both Flask and JavaScript use try-catch/try-except blocks. If an error occurs, Flask returns a friendly JSON error message with status 500 instead of crashing, and JavaScript displays a polite warning bubble with re-enabled input.",
    keyPoints: [
      "Graceful degradation: Application never crashes completely",
      "Friendly messages: User sees a clear explanation",
      "Input recovery: Input and button are re-enabled for retry",
    ],
  },
];

export const STEP_BY_STEP_GUIDE = [
  {
    step: 1,
    title: "Install Python Packages",
    cmd: "pip install -r requirements.txt",
    desc: "Installs Flask, OpenAI SDK, and python-dotenv in your activated virtual environment (venv).",
    fileTarget: "requirements.txt",
  },
  {
    step: 2,
    title: "Create .env & Add Your API Key",
    cmd: "notepad .env",
    desc: "Create a .env file and paste OPENAI_API_KEY=your_key_here and OPENAI_MODEL=gpt-4o-mini.",
    fileTarget: ".env",
  },
  {
    step: 3,
    title: "Create app.py Backend File",
    cmd: "code app.py",
    desc: "Write the Flask routes for GET / (renders index.html) and POST /chat (handles AI communication).",
    fileTarget: "app.py",
  },
  {
    step: 4,
    title: "Create templates/index.html",
    cmd: "mkdir templates && code templates/index.html",
    desc: "Build the semantic HTML structure with header, New Chat button, chat messages, and input form.",
    fileTarget: "templates/index.html",
  },
  {
    step: 5,
    title: "Create static/style.css & static/script.js",
    cmd: "mkdir static && code static/style.css static/script.js",
    desc: "Add the purple-accent modern styling and client-side JavaScript fetch logic.",
    fileTarget: "static/script.js",
  },
  {
    step: 6,
    title: "Run the Flask Server",
    cmd: "python app.py",
    desc: "Start your local server and open http://127.0.0.1:5000 in your browser to chat with Elisa!",
    fileTarget: "app.py",
  },
];
