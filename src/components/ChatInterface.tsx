import React, { useState, useRef, useEffect } from "react";
import { RotateCcw, Sparkles, Copy, Check, Code2, BookOpen } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Message } from "../types";

interface ChatInterfaceProps {
  onOpenProjectHub: () => void;
  onOpenViva: () => void;
}

const INITIAL_MESSAGES: Message[] = [
  {
    id: "init-1",
    role: "assistant",
    content: "Hi! I'm Elisa.ai 👋\nAsk me anything and I'll do my best to help.",
    timestamp: "Just now",
  },
];

const SUGGESTED_PROMPTS = [
  "Explain what an API is in simple words",
  "How does a Python Flask route work?",
  "What is the difference between GET and POST?",
  "Explain what JSON is with an example",
];

export const ChatInterface: React.FC<ChatInterfaceProps> = ({ onOpenProjectHub, onOpenViva }) => {
  const [messages, setMessages] = useState<Message[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleNewChat = () => {
    setMessages([
      {
        id: `init-${Date.now()}`,
        role: "assistant",
        content: "Hi! I'm Elisa.ai 👋\nAsk me anything and I'll do my best to help.",
        timestamp: "Just now",
      },
    ]);
    setInput("");
    setErrorMsg(null);
    inputRef.current?.focus();
  };

  const handleSendMessage = async (textToSend?: string) => {
    const messageText = (textToSend !== undefined ? textToSend : input).trim();
    if (!messageText || isLoading) return;

    setErrorMsg(null);

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: messageText,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const historyPayload = messages
      .filter((m) => m.id !== "init-1" && !m.id.startsWith("init-"))
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: messageText,
          history: historyPayload,
        }),
      });

      const data = await response.json();

      if (response.ok && data.reply) {
        const aiMessage: Message = {
          id: `ai-${Date.now()}`,
          role: "assistant",
          content: data.reply,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        setMessages((prev) => [...prev, aiMessage]);
      } else {
        const errorText = data.error || "I could not process your request. Please try again.";
        setErrorMsg(errorText);
        const aiErrorMessage: Message = {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `⚠️ ${errorText}`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        setMessages((prev) => [...prev, aiErrorMessage]);
      }
    } catch (err: any) {
      console.error("Chat error:", err);
      const networkError = "Could not connect to the backend server. Please verify the service is running.";
      setErrorMsg(networkError);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `⚠️ ${networkError}`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setIsLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const completedTurnCount = Math.floor(
    messages.filter((m) => !m.id.startsWith("init-") && !m.id.startsWith("err-")).length / 2
  );

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col h-[94vh] max-h-[890px] bg-[#ececec] rounded-2xl shadow-[0_10px_35px_rgba(0,0,0,0.12)] border border-stone-300/70 overflow-hidden font-['Space_Grotesk'] antialiased">
      
      {/* Hidden SVG Noise Filter for artistic texture */}
      <svg style={{ width: 0, height: 0, position: "absolute" }} aria-hidden="true">
        <filter id="noise">
          <feTurbulence type="turbulence" baseFrequency="0.9" numOctaves={2} seed={1} stitchTiles="stitch" result="turbulence" />
          <feDisplacementMap in="SourceGraphic" in2="turbulence" scale={30} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>

      {/* Top Banner / Student Navigation Bar */}
      <div className="bg-[#2b262d] text-white px-4 sm:px-6 py-2 text-xs flex flex-wrap items-center justify-between border-b border-stone-800 gap-2 tracking-wide">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-2 py-0.5 rounded font-semibold bg-[#e581a2] text-white text-[11px] uppercase tracking-wider">
            Diploma Minor Project
          </span>
          <span className="text-stone-300 text-xs hidden sm:inline">
            Computer Engineering Final Year • Elisa.ai
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenProjectHub}
            id="view-python-files-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 hover:text-white font-medium transition cursor-pointer text-xs border border-stone-700"
            title="View app.py, index.html, static files & requirements.txt"
          >
            <Code2 className="w-3.5 h-3.5 text-[#e581a2]" />
            <span>Python Files & Setup</span>
          </button>
          <button
            onClick={onOpenViva}
            id="view-viva-guide-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 hover:text-white font-medium transition cursor-pointer text-xs border border-stone-700"
            title="Prepare for your Diploma viva examination"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#e581a2]" />
            <span>Viva Guide</span>
          </button>
        </div>
      </div>

      {/* Header with Warm Noise Gradient Card Header */}
      <header className="flex items-center justify-between px-6 sm:px-8 py-4 bg-white/95 backdrop-blur-md border-b border-stone-200/90" id="main-header">
        <div className="flex items-center gap-3.5">
          {/* Noise gradient icon */}
          <div className="relative w-11 h-11 rounded-xl overflow-hidden shadow-md flex items-center justify-center bg-[#e581a2] group cursor-pointer">
            <div
              className="absolute inset-0 w-[120%] h-[120%] -translate-x-[10%] -translate-y-[10%] noise-filtered"
              style={{
                background: "radial-gradient(circle at 50% 100%, #f3ecde 20%, #e581a2 40% 50%, #fce3ec 55%) no-repeat center / cover",
              }}
            />
            <span className="relative z-10 text-white font-bold text-xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.25)]">
              E
            </span>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-stone-800 leading-none" id="header-title">
                Elisa.ai
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-[#fce3ec] text-[#b34065] border border-[#f5b8cc]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#e581a2] mr-1.5 animate-pulse"></span>
                Active • Real-Time Web
              </span>
            </div>
            <p className="text-xs text-stone-500 font-light tracking-wide mt-0.5" id="header-subtitle">
              Less but better • Your simple AI assistant
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {completedTurnCount > 0 && (
            <span className="text-xs text-[#a03857] bg-[#fce3ec]/80 border border-[#f5b8cc] px-3 py-1 rounded font-medium hidden sm:inline-flex items-center gap-1.5">
              <span className="text-stone-500 font-light">Context:</span>
              <strong className="font-semibold">{completedTurnCount} turn{completedTurnCount > 1 ? "s" : ""}</strong>
            </span>
          )}
          <button
            onClick={handleNewChat}
            id="new-chat-btn"
            className="px-4 py-2 text-xs uppercase tracking-wider font-semibold text-[#c7557a] bg-[#fdf5f8] border border-[#e581a2]/40 rounded hover:bg-[#fce3ec] transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
            title="Clear context and start a new conversation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
        </div>
      </header>

      {/* Messages Scroll Area */}
      <main className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6 bg-[#ececec]" id="messages-container">
        
        {/* Artistic Hero Badge on start */}
        {messages.length === 1 && (
          <div className="w-full max-w-md mx-auto mb-6 p-6 rounded-2xl bg-white/90 border border-stone-300 shadow-[0_8px_24px_rgba(0,0,0,0.06)] relative overflow-hidden group">
            {/* Background noise ambient glow */}
            <div
              className="absolute -right-8 -bottom-8 w-40 h-40 rounded-full opacity-60 pointer-events-none noise-filtered"
              style={{
                background: "radial-gradient(circle at 50% 100%, #f3ecde 20%, #e581a2 40% 50%, #fce3ec 55%)",
              }}
            />
            <div className="relative z-10 space-y-2">
              <h2 className="text-2xl font-bold tracking-tight text-[#e581a2] drop-shadow-xs">
                Less<br />but better
              </h2>
              <p className="text-xs text-stone-500 font-light tracking-wider leading-relaxed">
                Everything you need, nothing more. Ask Elisa anything to start learning.
              </p>
            </div>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-3.5 max-w-[88%] sm:max-w-[80%] ${
                isUser ? "ml-auto justify-end" : "mr-auto"
              } group`}
            >
              {/* Avatar (Left for AI) */}
              {!isUser && (
                <div className="w-8 h-8 rounded-full bg-[#fce3ec] border border-[#f5b8cc] flex items-center justify-center text-[#c7557a] shrink-0 text-xs font-bold shadow-2xs">
                  AI
                </div>
              )}

              {/* Message Bubble */}
              <div className="flex flex-col gap-1 max-w-full">
                <div
                  className={`px-5 py-4 text-[14.5px] leading-relaxed relative transition-all ${
                    isUser
                      ? "bg-[#e581a2] text-white rounded-2xl rounded-tr-none shadow-[0_4px_16px_rgba(229,129,162,0.3)] font-normal tracking-wide"
                      : "bg-white border border-stone-200/90 text-stone-800 rounded-2xl rounded-tl-none shadow-[0_4px_14px_rgba(0,0,0,0.04)]"
                  }`}
                >
                  {isUser ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div className="prose prose-sm max-w-none text-stone-800 space-y-2 font-normal">
                      <ReactMarkdown
                        components={{
                          p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed text-[14.5px] text-stone-700 font-normal">{children}</p>,
                          strong: ({ children }) => <strong className="font-semibold text-stone-900">{children}</strong>,
                          code: ({ inline, children }: any) =>
                            inline ? (
                              <code className="px-1.5 py-0.5 rounded bg-[#fce3ec] text-[#b34065] text-[13px] font-mono border border-[#f5b8cc]">
                                {children}
                              </code>
                            ) : (
                              <pre className="p-3.5 my-2.5 rounded-xl bg-[#242026] text-stone-100 text-xs font-mono overflow-x-auto border border-stone-800">
                                <code>{children}</code>
                              </pre>
                            ),
                          ul: ({ children }) => <ul className="list-disc ml-4 space-y-1 my-2 text-stone-700">{children}</ul>,
                          ol: ({ children }) => <ol className="list-decimal ml-4 space-y-1 my-2 text-stone-700">{children}</ol>,
                          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                        }}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  )}

                  {/* Copy Button */}
                  {!isUser && (
                    <button
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="absolute top-2.5 right-2.5 p-1.5 rounded bg-stone-100/90 hover:bg-stone-200 text-stone-500 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {/* Timestamp */}
                <span
                  className={`text-[10px] text-stone-400 px-1 font-light tracking-wider ${
                    isUser ? "text-right" : "text-left"
                  }`}
                >
                  {msg.timestamp}
                </span>
              </div>

              {/* Avatar (Right for User) */}
              {isUser && (
                <div className="w-8 h-8 rounded-full bg-stone-300 text-stone-700 flex items-center justify-center shrink-0 text-xs font-bold shadow-2xs">
                  ME
                </div>
              )}
            </div>
          );
        })}

        {/* Loading Bubble */}
        {isLoading && (
          <div className="flex items-start gap-3.5 mr-auto opacity-90 animate-fadeIn">
            <div className="w-8 h-8 rounded-full bg-[#fce3ec] border border-[#f5b8cc] flex items-center justify-center text-[#c7557a] shrink-0 text-xs font-bold">
              AI
            </div>
            <div className="bg-white border border-stone-200 px-5 py-3.5 rounded-2xl rounded-tl-none shadow-xs flex items-center gap-2.5">
              <span className="text-xs text-stone-500 font-medium tracking-wide">Elisa is generating</span>
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#e581a2] animate-bounce" style={{ animationDelay: "-0.32s" }}></span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#e581a2] animate-bounce" style={{ animationDelay: "-0.16s" }}></span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#e581a2] animate-bounce"></span>
              </div>
            </div>
          </div>
        )}

        {/* Suggested Quick Prompts */}
        {messages.length === 1 && (
          <div className="pt-1 pb-2 max-w-2xl mx-auto w-full">
            <p className="text-xs font-medium text-stone-500 uppercase tracking-widest mb-2.5 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#e581a2]" />
              <span>Suggested prompts for testing:</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SUGGESTED_PROMPTS.map((prompt, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSendMessage(prompt)}
                  className="text-left text-xs text-stone-700 bg-white/90 hover:bg-[#fdf5f8] border border-stone-300/80 hover:border-[#e581a2] p-3 rounded-xl transition duration-200 flex items-center justify-between group cursor-pointer shadow-xs"
                >
                  <span className="group-hover:text-[#c7557a] font-medium tracking-tight">{prompt}</span>
                  <span className="text-stone-400 group-hover:text-[#e581a2] ml-2">→</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </main>

      {/* Input Section */}
      <footer className="p-4 sm:p-6 bg-white/95 border-t border-stone-200/90" id="chat-footer">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="max-w-3xl mx-auto bg-white border border-stone-300/90 rounded-2xl shadow-[0_8px_20px_rgba(0,0,0,0.06)] p-1.5 sm:p-2 flex items-center gap-2 transition focus-within:border-[#e581a2] focus-within:ring-2 focus-within:ring-[#e581a2]/20"
          id="chat-form"
        >
          <input
            ref={inputRef}
            type="text"
            id="user-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isLoading}
            placeholder="Ask Elisa anything..."
            className="flex-1 px-4 py-3 text-stone-800 text-[14.5px] focus:outline-none placeholder:text-stone-400 bg-transparent disabled:opacity-60 font-['Space_Grotesk']"
          />

          <button
            type="submit"
            id="send-btn"
            disabled={!input.trim() || isLoading}
            className="bg-[#e581a2] hover:bg-[#d8688d] text-white px-6 py-3 rounded-xl font-semibold text-xs tracking-wider uppercase transition-all shadow-[0_4px_12px_rgba(229,129,162,0.35)] hover:shadow-[0_6px_16px_rgba(229,129,162,0.45)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer active:scale-95 shrink-0"
          >
            <span>Send</span>
          </button>
        </form>

        {/* Footer info with Riya Nandha & Minimalist Disclaimer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 mt-3 pt-1 border-t border-stone-100 text-stone-400">
          <p className="text-[10px] uppercase tracking-widest font-normal" id="disclaimer">
            Elisa.ai can make mistakes. Check important information.
          </p>
          <p className="text-xs text-stone-600 font-normal tracking-wide flex items-center gap-1.5" id="developer-credit">
            <span>Developed by</span>
            <span className="font-bold text-[#c7557a] bg-[#fce3ec] border border-[#f5b8cc] px-2 py-0.5 rounded text-[11px]">
              Riya Nandha
            </span>
          </p>
        </div>
      </footer>

    </div>
  );
};
