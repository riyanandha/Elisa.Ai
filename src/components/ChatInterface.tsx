import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  RotateCcw,
  Copy,
  Check,
  PanelLeft,
  PanelLeftClose,
  Paperclip,
  Mic,
  Volume2,
  VolumeX,
  Square,
  Sparkles,
  ChevronDown,
  FileText,
  X,
  Send,
  Code2,
  GraduationCap,
  BrainCircuit,
  Smile,
  HeartPulse,
  Bot,
  Plus,
  ShieldCheck,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Message, ChatSession, PersonalityMode, MessageAttachment, BasicProfile } from "../types";
import { PERSONALITIES } from "../data/personalities";
import { HistorySidebar } from "./HistorySidebar";
import { ProjectHubModal } from "./ProjectHubModal";
import { VivaModal } from "./VivaModal";
import { useToast } from "./Toast";
import {
  speakText,
  stopSpeaking,
  createSpeechRecognizer,
  isSpeechRecognitionSupported,
} from "../utils/voice";

const INITIAL_MESSAGES: Message[] = [];

const extractNodeText = (node: React.ReactNode): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
};

const ElisaLogo: React.FC<{ className?: string }> = ({ className = "w-9 h-9" }) => (
  <div
    className={`relative ${className} rounded-xl overflow-hidden shadow-sm flex items-center justify-center bg-gradient-to-tr from-[#8c5836] to-[#b88661] border border-[#dfcfb9] text-white font-bold shrink-0`}
  >
    <span>E</span>
  </div>
);

const ElisaAvatarIcon: React.FC = () => (
  <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#8c5836] to-[#b88661] flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-xs border border-[#dfcfb9]">
    E
  </div>
);

interface ChatInterfaceProps {
  userEmail?: string | null;
  userName?: string | null;
  userProfile?: BasicProfile | null;
  onSwitchProfile?: () => void;
}

export const ChatInterface: React.FC<ChatInterfaceProps> = ({
  userEmail: propUserEmail,
  userName: propUserName,
  userProfile,
  onSwitchProfile,
}) => {
  const { showToast } = useToast();

  const [userEmail, setUserEmail] = useState<string | null>(() => {
    return propUserEmail !== undefined ? propUserEmail : localStorage.getItem("elisa_user_email");
  });
  const [userName, setUserName] = useState<string | null>(() => {
    return propUserName !== undefined ? propUserName : localStorage.getItem("elisa_user_name");
  });

  useEffect(() => {
    if (propUserEmail !== undefined) setUserEmail(propUserEmail);
    if (propUserName !== undefined) setUserName(propUserName);
  }, [propUserEmail, propUserName]);

  const normalizedUserEmail = (userEmail || "").trim().toLowerCase() || null;
  const storageKey = userProfile
    ? `elisa_chat_sessions_${userProfile.id}`
    : `elisa_chat_sessions_${normalizedUserEmail || "guest"}`;

  // AI Personality mode
  const [activePersonality, setActivePersonality] = useState<PersonalityMode>("default");
  const [isPersonalityMenuOpen, setIsPersonalityMenuOpen] = useState(false);

  // Modal states
  const [isProjectHubOpen, setIsProjectHubOpen] = useState(false);
  const [isVivaModalOpen, setIsVivaModalOpen] = useState(false);

  const normalizeMessages = useCallback((raw: any): Message[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((m) => m && typeof m === "object")
      .map((m, idx) => ({
        id: typeof m.id === "string" && m.id ? m.id : `msg-${Date.now()}-${idx}`,
        role: m.role === "user" ? "user" : "assistant",
        content: typeof m.content === "string" ? m.content : String(m.content ?? ""),
        timestamp:
          typeof m.timestamp === "string" && m.timestamp
            ? m.timestamp
            : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        attachments: Array.isArray(m.attachments) ? m.attachments : undefined,
        mode: m.mode,
        isError: Boolean(m.isError),
      }));
  }, []);

  const toTimestamp = (value: any): number => {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const parsed = new Date(value).getTime();
      if (Number.isFinite(parsed)) return parsed;
    }
    return Date.now();
  };

  const loadLocalSessions = useCallback(
    (primaryKey: string): ChatSession[] => {
      const merged = new Map<string, ChatSession>();

      try {
        const saved = localStorage.getItem(primaryKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            for (const s of parsed) {
              if (!s || typeof s !== "object" || typeof s.id !== "string" || !s.id) continue;
              const normalized: ChatSession = {
                ...s,
                title: typeof s.title === "string" && s.title.trim() ? s.title : "New Discussion",
                messages: normalizeMessages(s.messages),
                createdAt: toTimestamp(s.createdAt),
                updatedAt: toTimestamp(s.updatedAt),
              };
              merged.set(normalized.id, normalized);
            }
          }
        }
      } catch {
        // ignore corrupted storage entry
      }

      return Array.from(merged.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },
    [normalizeMessages]
  );

  // Sidebar & Sessions
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadLocalSessions(storageKey));

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() => {
    return typeof window !== "undefined" ? window.innerWidth >= 1024 : false;
  });
  const [messages, setMessages] = useState<Message[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [currentlySpeakingId, setCurrentlySpeakingId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);

  // Voice recording
  const [isListening, setIsListening] = useState(false);
  const recognizerRef = useRef<any>(null);

  // Generation abort controller & active session ref
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const writeLocalSessions = useCallback(
    (updatedSessions: ChatSession[]) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(updatedSessions));
      } catch {
        // Retry without heavy base64 attachment dataUrls if storage quota exceeded
        try {
          const compact = updatedSessions.map((s) => ({
            ...s,
            messages: (s.messages || []).map((m) => ({
              ...m,
              attachments: m.attachments?.map(({ dataUrl, ...rest }) => rest),
            })),
          }));
          localStorage.setItem(storageKey, JSON.stringify(compact));
        } catch {
          // ignore localStorage failure
        }
      }
    },
    [storageKey]
  );

  const getAuthHeaders = useCallback(() => {
    const token = localStorage.getItem("elisa_auth_token");
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(userProfile ? { "x-profile-id": userProfile.id } : {}),
      "x-user-email": userProfile ? `profile:${userProfile.id.toLowerCase()}` : normalizedUserEmail || "guest",
    };
  }, [normalizedUserEmail, userProfile]);

  const syncSessionToServer = useCallback(
    (session: ChatSession) => {
      if (!session?.id) return;
      fetch("/api/sessions", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(session),
      }).catch(() => {});
    },
    [getAuthHeaders]
  );

  const persistSessions = useCallback(
    (updatedSessions: ChatSession[], sessionToSync?: ChatSession) => {
      setSessions(updatedSessions);
      writeLocalSessions(updatedSessions);
      if (sessionToSync) {
        syncSessionToServer(sessionToSync);
      }
    },
    [writeLocalSessions, syncSessionToServer]
  );

  const prevStorageKeyRef = useRef<string>(storageKey);

  // Load & merge sessions strictly for the current email/guest key
  useEffect(() => {
    let cancelled = false;
    if (prevStorageKeyRef.current !== storageKey) {
      prevStorageKeyRef.current = storageKey;
      setActiveSessionId(null);
      activeSessionIdRef.current = null;
      setMessages(INITIAL_MESSAGES);
    }

    const localSessions = loadLocalSessions(storageKey);
    setSessions(localSessions);

    fetch("/api/sessions", {
      headers: getAuthHeaders(),
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((serverData) => {
        if (cancelled || !Array.isArray(serverData)) return;
        const merged = new Map<string, ChatSession>();
        for (const ls of localSessions) {
          merged.set(ls.id, ls);
        }
        for (const ss of serverData) {
          if (!ss || typeof ss.id !== "string" || !ss.id) continue;
          const existing = merged.get(ss.id);
          const serverMessages = normalizeMessages(ss.messages);
          const serverUpdatedAt = toTimestamp(ss.updatedAt);
          if (existing) {
            const bestMessages =
              serverMessages.length > existing.messages.length
                ? serverMessages
                : existing.messages.length > 0
                ? existing.messages
                : serverMessages;
            merged.set(ss.id, {
              ...ss,
              ...existing,
              title: existing.updatedAt >= serverUpdatedAt ? existing.title : ss.title || existing.title,
              messages: bestMessages,
              updatedAt: Math.max(existing.updatedAt || 0, serverUpdatedAt),
            });
          } else {
            merged.set(ss.id, {
              id: ss.id,
              title: typeof ss.title === "string" && ss.title.trim() ? ss.title : "New Discussion",
              messages: serverMessages,
              personality: ss.personality,
              createdAt: toTimestamp(ss.createdAt),
              updatedAt: serverUpdatedAt,
              userEmail: ss.userEmail || userEmail || null,
            });
          }
        }
        const sorted = Array.from(merged.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        setSessions(sorted);
        writeLocalSessions(sorted);

        // If user currently has a session open with fewer messages, refresh it
        if (activeSessionIdRef.current) {
          const refreshed = merged.get(activeSessionIdRef.current);
          if (refreshed && refreshed.messages.length > 0) {
            setMessages((curr) => (refreshed.messages.length > curr.length ? refreshed.messages : curr));
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [storageKey, userEmail, loadLocalSessions, getAuthHeaders, normalizeMessages, writeLocalSessions]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast("Copied to clipboard!", "info");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleToggleSpeech = (msgId: string, text: string) => {
    if (currentlySpeakingId === msgId) {
      stopSpeaking();
      setCurrentlySpeakingId(null);
    } else {
      stopSpeaking();
      setCurrentlySpeakingId(msgId);
      speakText(text, {
        rate: 1.0,
        onEnd: () => setCurrentlySpeakingId(null),
        onError: () => setCurrentlySpeakingId(null),
      });
    }
  };

  const handleToggleVoiceInput = () => {
    if (isListening) {
      if (recognizerRef.current) recognizerRef.current.stop();
      setIsListening(false);
      return;
    }

    if (!isSpeechRecognitionSupported()) {
      showToast("Speech recognition is not supported in this browser. Try Chrome.", "error");
      return;
    }

    const recognizer = createSpeechRecognizer({
      onResult: (transcript, isFinal) => {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        if (isFinal) setIsListening(false);
      },
      onError: (err) => {
        showToast(err, "error");
        setIsListening(false);
      },
      onEnd: () => {
        setIsListening(false);
      },
    });

    if (recognizer) {
      try {
        recognizerRef.current = recognizer;
        recognizer.start();
        setIsListening(true);
        showToast("Listening... Speak now", "info");
      } catch {
        showToast("Could not access microphone.", "error");
        setIsListening(false);
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];

    if (file.size > 10 * 1024 * 1024) {
      showToast("File is too large. Max allowed size is 10MB.", "error");
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      const newAttachment: MessageAttachment = {
        id: `att_${Date.now()}`,
        name: file.name,
        type: file.type || "application/octet-stream",
        size: file.size,
        dataUrl,
      };
      setAttachments((prev) => [...prev, newAttachment]);
      showToast(`Attached "${file.name}"`, "success");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleNewChat = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setIsLoadingSession(false);
    setActiveSessionId(null);
    activeSessionIdRef.current = null;
    setMessages(INITIAL_MESSAGES);
    setAttachments([]);
    stopSpeaking();
    setCurrentlySpeakingId(null);
    if (window.innerWidth < 1024) setIsSidebarOpen(false);
  };

  const handleSelectSession = async (sessionId: string) => {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    stopSpeaking();
    setCurrentlySpeakingId(null);
    setAttachments([]);
    setActiveSessionId(sessionId);
    activeSessionIdRef.current = sessionId;

    const localMessages = normalizeMessages(session.messages);
    setMessages(localMessages.length > 0 ? localMessages : INITIAL_MESSAGES);
    if (session.personality) setActivePersonality(session.personality);
    if (window.innerWidth < 1024) setIsSidebarOpen(false);

    // If messages are missing locally (e.g., server-only session), fetch them
    if (localMessages.length === 0) {
      setIsLoadingSession(true);
      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/messages`, {
          headers: getAuthHeaders(),
        });
        if (!res.ok) throw new Error("Failed to load conversation messages.");
        const serverMsgs = normalizeMessages(await res.json());
        if (activeSessionIdRef.current === sessionId && serverMsgs.length > 0) {
          setMessages(serverMsgs);
        }
        if (serverMsgs.length > 0) {
          setSessions((prev) => {
            const next = prev.map((s) => (s.id === sessionId ? { ...s, messages: serverMsgs } : s));
            writeLocalSessions(next);
            return next;
          });
        }
      } catch {
        if (activeSessionIdRef.current === sessionId) {
          showToast("Could not load messages for this conversation.", "error");
        }
      } finally {
        if (activeSessionIdRef.current === sessionId) {
          setIsLoadingSession(false);
        }
      }
    } else {
      setIsLoadingSession(false);
    }
  };

  const handleDeleteSession = (sessionId: string) => {
    const updated = sessions.filter((s) => s.id !== sessionId);
    persistSessions(updated);
    fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    }).catch(() => {});
    if (activeSessionId === sessionId) handleNewChat();
    showToast("Conversation deleted.", "info");
  };

  const handleRenameSession = (sessionId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    const target = sessions.find((s) => s.id === sessionId);
    const updated = sessions.map((s) =>
      s.id === sessionId ? { ...s, title: trimmed, updatedAt: Date.now() } : s
    );
    persistSessions(updated);
    if (target) {
      fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ title: trimmed }),
      })
        .then((res) => {
          if (!res.ok) {
            syncSessionToServer({ ...target, title: trimmed, updatedAt: Date.now() });
          }
        })
        .catch(() => {});
    }
    showToast("Conversation renamed.", "success");
  };

  const handleClearAllSessions = () => {
    persistSessions([]);
    fetch("/api/sessions", {
      method: "DELETE",
      headers: getAuthHeaders(),
    }).catch(() => {});
    handleNewChat();
    showToast("All conversations cleared.", "info");
  };

  const handleSendMessage = async (textOverride?: string) => {
    const messageText = (textOverride !== undefined ? textOverride : input).trim();
    if ((!messageText && attachments.length === 0) || isLoading) return;

    stopSpeaking();
    setCurrentlySpeakingId(null);

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: messageText,
      attachments: attachments.length > 0 ? [...attachments] : undefined,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const currentAttachments = [...attachments];
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput("");
    setAttachments([]);
    setIsLoading(true);

    const now = Date.now();
    let currentId = activeSessionId;
    let activeSessionObj: ChatSession;

    if (!currentId) {
      currentId = `session-${now}`;
      setActiveSessionId(currentId);
      activeSessionIdRef.current = currentId;
      activeSessionObj = {
        id: currentId,
        title: messageText.slice(0, 30) || "New Discussion",
        messages: updatedMessages,
        personality: activePersonality,
        createdAt: now,
        updatedAt: now,
        userEmail: userEmail || null,
      };
    } else {
      const existing = sessions.find((s) => s.id === currentId);
      activeSessionObj = {
        ...(existing || {
          id: currentId,
          title: messageText.slice(0, 30) || "New Discussion",
          createdAt: now,
          userEmail: userEmail || null,
        }),
        messages: updatedMessages,
        personality: activePersonality,
        updatedAt: now,
      };
    }

    const updatedWithUserSessions = [
      activeSessionObj,
      ...sessions.filter((s) => s.id !== currentId),
    ];
    persistSessions(updatedWithUserSessions, activeSessionObj);

    const historyPayload = messages
      .filter((m) => m && typeof m.content === "string" && !m.isError && !(typeof m.id === "string" && m.id.startsWith("init-")))
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // If asking about weather or stays without naming a city, softly try browser geolocation
    let clientCoords: { latitude: number; longitude: number } | undefined;
    const asksLocalLive =
      /\b(weather|temperature|forecast|rain|humidity|accommodation|accomodation|hotel|hotels|hostel|resort|stay|stays|where to stay|places to stay|near me|nearby)\b/i.test(
        messageText
      );
    const hasExplicitCity = /\b(?:in|at|for)\s+[A-Za-z]{2,}/i.test(messageText) && !/\b(?:in|at|for)\s+(?:today|tomorrow|tonight|now|here|me|my)\b/i.test(messageText);

    if (asksLocalLive && !hasExplicitCity && !userProfile?.city && typeof navigator !== "undefined" && navigator.geolocation) {
      clientCoords = await new Promise<{ latitude: number; longitude: number } | undefined>((resolve) => {
        const timer = setTimeout(() => resolve(undefined), 2500);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            clearTimeout(timer);
            resolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            });
          },
          () => {
            clearTimeout(timer);
            resolve(undefined);
          },
          { timeout: 2500, maximumAge: 5 * 60 * 1000 }
        );
      });
    }

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: getAuthHeaders(),
        signal: controller.signal,
        body: JSON.stringify({
          message: messageText,
          history: historyPayload,
          personality: activePersonality,
          attachments: currentAttachments,
          sessionId: currentId,
          location: clientCoords,
          userProfile: userProfile
            ? {
                id: userProfile.id,
                firstName: userProfile.firstName,
                lastName: userProfile.lastName,
                dob: userProfile.dob,
                city: userProfile.city,
              }
            : undefined,
        }),
      });

      const data = await response.json();

      if (response.ok && data.reply) {
        const aiMessage: Message = {
          id: `ai-${Date.now()}`,
          role: "assistant",
          content: data.reply,
          mode: activePersonality,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        const finalMessages = [...updatedMessages, aiMessage];
        if (activeSessionIdRef.current === currentId) {
          setMessages(finalMessages);
        }

        const updatedSession: ChatSession = {
          ...activeSessionObj,
          title: data.title || activeSessionObj.title,
          messages: finalMessages,
          personality: activePersonality,
          updatedAt: Date.now(),
        };
        setSessions((prev) => {
          const next = [updatedSession, ...prev.filter((s) => s.id !== currentId)];
          writeLocalSessions(next);
          return next;
        });
        syncSessionToServer(updatedSession);
      } else {
        const errorMsgObj: Message = {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `⚠️ ${data.error || "I could not generate a response. Please try again."}`,
          isError: true,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        const finalMessages = [...updatedMessages, errorMsgObj];
        if (activeSessionIdRef.current === currentId) {
          setMessages(finalMessages);
        }
        const updatedSession: ChatSession = {
          ...activeSessionObj,
          messages: finalMessages,
          updatedAt: Date.now(),
        };
        setSessions((prev) => {
          const next = [updatedSession, ...prev.filter((s) => s.id !== currentId)];
          writeLocalSessions(next);
          return next;
        });
        syncSessionToServer(updatedSession);
      }
    } catch (err: any) {
      if (err.name === "AbortError") {
        showToast("Generation stopped.", "info");
      } else {
        const errorMsgObj: Message = {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: "⚠️ Network error. Please check your connection and try again.",
          isError: true,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        const finalMessages = [...updatedMessages, errorMsgObj];
        if (activeSessionIdRef.current === currentId) {
          setMessages(finalMessages);
        }
        const updatedSession: ChatSession = {
          ...activeSessionObj,
          messages: finalMessages,
          updatedAt: Date.now(),
        };
        setSessions((prev) => {
          const next = [updatedSession, ...prev.filter((s) => s.id !== currentId)];
          writeLocalSessions(next);
          return next;
        });
        syncSessionToServer(updatedSession);
        showToast("Network error. Please try again.", "error");
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsLoading(false);
    }
  };

  const handleRetry = async (msgIndex: number) => {
    if (isLoading) return;
    // Find the user message immediately preceding this assistant response
    let userMsgIndex = -1;
    for (let i = msgIndex - 1; i >= 0; i--) {
      if (messages[i]?.role === "user") {
        userMsgIndex = i;
        break;
      }
    }
    if (userMsgIndex < 0) return;

    const targetUserMsg = messages[userMsgIndex];
    const keptMessages = messages.slice(0, userMsgIndex + 1);
    const historyPayload = messages
      .slice(0, userMsgIndex)
      .filter((m) => m && typeof m.content === "string" && !m.isError && !(typeof m.id === "string" && m.id.startsWith("init-")))
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    stopSpeaking();
    setCurrentlySpeakingId(null);
    setMessages(keptMessages);
    setIsLoading(true);

    const currentId = activeSessionId || `session-${Date.now()}`;
    if (!activeSessionId) {
      setActiveSessionId(currentId);
      activeSessionIdRef.current = currentId;
    }
    const existingSession = sessions.find((s) => s.id === currentId);
    const baseSession: ChatSession = {
      ...(existingSession || {
        id: currentId,
        title: targetUserMsg.content.slice(0, 30) || "New Discussion",
        createdAt: Date.now(),
        userEmail: userEmail || null,
      }),
      messages: keptMessages,
      personality: activePersonality,
      updatedAt: Date.now(),
    };

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: getAuthHeaders(),
        signal: controller.signal,
        body: JSON.stringify({
          message: targetUserMsg.content,
          history: historyPayload,
          personality: activePersonality,
          attachments: targetUserMsg.attachments,
          sessionId: currentId,
          userProfile: userProfile
            ? {
                id: userProfile.id,
                firstName: userProfile.firstName,
                lastName: userProfile.lastName,
                dob: userProfile.dob,
                city: userProfile.city,
              }
            : undefined,
        }),
      });
      const data = await response.json();
      const nextAssistantMsg: Message =
        response.ok && data.reply
          ? {
              id: `ai-${Date.now()}`,
              role: "assistant",
              content: data.reply,
              mode: activePersonality,
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            }
          : {
              id: `err-${Date.now()}`,
              role: "assistant",
              content: `⚠️ ${data.error || "Could not regenerate response. Please try again."}`,
              isError: true,
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            };
      const finalMessages = [...keptMessages, nextAssistantMsg];
      if (activeSessionIdRef.current === currentId) {
        setMessages(finalMessages);
      }
      const updatedSession: ChatSession = {
        ...baseSession,
        messages: finalMessages,
        updatedAt: Date.now(),
      };
      setSessions((prev) => {
        const next = [updatedSession, ...prev.filter((s) => s.id !== currentId)];
        writeLocalSessions(next);
        return next;
      });
      syncSessionToServer(updatedSession);
    } catch (err: any) {
      if (err.name === "AbortError") {
        showToast("Generation stopped.", "info");
      } else {
        const errorMsgObj: Message = {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: "⚠️ Network error. Please check your connection and try again.",
          isError: true,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        const finalMessages = [...keptMessages, errorMsgObj];
        if (activeSessionIdRef.current === currentId) {
          setMessages(finalMessages);
        }
        showToast("Network error. Please try again.", "error");
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const activePersonalityObj =
    PERSONALITIES.find((p) => p.id === activePersonality) || PERSONALITIES[0];

  const getPersonalityIcon = (id: PersonalityMode) => {
    switch (id) {
      case "study":
        return <GraduationCap className="w-4 h-4 text-[#8c5836]" />;
      case "coding":
        return <Code2 className="w-4 h-4 text-[#8c5836]" />;
      case "creative":
        return <Sparkles className="w-4 h-4 text-[#8c5836]" />;
      case "expert":
        return <BrainCircuit className="w-4 h-4 text-[#8c5836]" />;
      case "friendly":
        return <Smile className="w-4 h-4 text-[#8c5836]" />;
      case "medical":
        return <HeartPulse className="w-4 h-4 text-[#8c5836]" />;
      default:
        return <Bot className="w-4 h-4 text-[#8c5836]" />;
    }
  };

  return (
    <div className="flex h-screen w-full bg-[#fdfbf7] text-[#38281d] overflow-hidden font-['Space_Grotesk']">
      {/* History Sidebar */}
      <HistorySidebar
        isOpen={isSidebarOpen}
        onToggle={() => setIsSidebarOpen(!isSidebarOpen)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        onDeleteSession={handleDeleteSession}
        onRenameSession={handleRenameSession}
        onClearAllSessions={handleClearAllSessions}
        userEmail={userEmail}
        userName={userName}
        userProfile={userProfile}
        onSwitchProfile={onSwitchProfile}
      />

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col h-full min-w-0 bg-[#fdfbf7] relative">
        {/* Header Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-[#dfcfb9] flex items-center justify-between bg-[#fdfbf7]/90 backdrop-blur-md shrink-0 z-10">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 rounded-xl text-[#7a6b5d] hover:text-[#38281d] hover:bg-[#f5ebd9] transition cursor-pointer"
              title="Toggle sidebar"
            >
              {isSidebarOpen ? <PanelLeftClose className="w-5 h-5" /> : <PanelLeft className="w-5 h-5" />}
            </button>

            <div className="flex items-center gap-2.5">
              <ElisaLogo />
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-bold text-[#38281d] tracking-tight leading-none">
                  Elisa<span className="text-[#8c5836]">.ai</span>
                </h1>
              </div>
            </div>
          </div>

          {/* Center / Right controls */}
          <div className="flex items-center gap-1.5 sm:gap-2" />
        </header>

        {/* Messages Thread */}
        <main
          className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 space-y-6"
          id="messages-scroll-container"
        >
          {/* Loading indicator when fetching messages for a selected session */}
          {isLoadingSession && messages.length === 0 && (
            <div className="w-full max-w-2xl mx-auto my-8 p-6 rounded-2xl border border-[#dfcfb9] bg-white/80 text-center text-xs font-semibold text-[#8c5836]">
              Loading conversation...
            </div>
          )}

          {/* Welcome Card if starting fresh */}
          {!isLoadingSession && messages.length === 0 && (
            <div className="w-full max-w-2xl mx-auto my-6 p-6 sm:p-8 rounded-3xl aesthetic-gradient-card border border-[#dfcfb9] shadow-xl text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#8c5836] to-[#b88661] flex items-center justify-center text-white font-bold text-2xl mx-auto shadow-md border border-[#dfcfb9]">
                E
              </div>
              <div>
                <h2 className="text-2xl font-bold aesthetic-title-gradient">
                  Elisa.ai
                </h2>
                {userProfile && (
                  <p className="text-xs text-[#7a6b5d] mt-1.5">
                    Hi, {userProfile.firstName}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Message List */}
          {messages.map((msg, index) => {
            const isUser = msg.role === "user";
            const isSpeaking = currentlySpeakingId === msg.id;

            return (
              <div
                key={msg.id}
                className={`flex items-start gap-3 max-w-[92%] sm:max-w-[85%] md:max-w-[78%] ${
                  isUser ? "ml-auto justify-end" : "mr-auto"
                } group`}
              >
                {!isUser && <ElisaAvatarIcon />}

                <div className="flex flex-col gap-1 max-w-full">
                  <div
                    className={`p-4 sm:p-5 text-[14px] leading-relaxed relative rounded-2xl transition-all ${
                      isUser
                        ? "bg-[#8c5836] text-white rounded-tr-none shadow-md shadow-[#8c5836]/15 font-normal"
                        : "bg-white border border-[#dfcfb9] text-[#38281d] rounded-tl-none shadow-xs"
                    } ${msg.isError ? "border-red-300 bg-red-50 text-red-800" : ""}`}
                  >
                    {/* Attachment Chips */}
                    {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                      <div className="mb-3 flex flex-wrap gap-2">
                        {msg.attachments.map((att, attIdx) => (
                          <div
                            key={att?.id || `att-${attIdx}`}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                              isUser
                                ? "bg-white/20 text-white"
                                : "bg-[#f5ebd9] text-[#593318] border border-[#dfcfb9]"
                            }`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span className="truncate max-w-[140px]">{att?.name || "Attachment"}</span>
                            <span className="text-[10px] opacity-75">
                              ({Math.round((att?.size || 0) / 1024)} KB)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Content */}
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <div className="prose prose-sm max-w-none text-inherit space-y-2">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            a: ({ href, children }) => (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#8c5836] underline hover:text-[#593318] break-all"
                              >
                                {children}
                              </a>
                            ),
                            h1: ({ children }) => (
                              <h1 className="text-base font-bold text-[#38281d] mt-3 mb-1.5 pb-1 border-b border-[#dfcfb9]">
                                {children}
                              </h1>
                            ),
                            h2: ({ children }) => (
                              <h2 className="text-sm font-bold text-[#38281d] mt-2.5 mb-1">
                                {children}
                              </h2>
                            ),
                            h3: ({ children }) => (
                              <h3 className="text-xs font-bold text-[#8c5836] mt-2 mb-0.5">
                                {children}
                              </h3>
                            ),
                            p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed text-[13.5px]">{children}</p>,
                            strong: ({ children }) => <strong className="font-bold text-[#593318]">{children}</strong>,
                            blockquote: ({ children }) => (
                              <blockquote className="border-l-3 border-[#8c5836] pl-3 py-1 my-2 bg-[#f5ebd9]/50 rounded-r text-xs">
                                {children}
                              </blockquote>
                            ),
                            table: ({ children }) => (
                              <div className="overflow-x-auto my-3 rounded-xl border border-[#dfcfb9]">
                                <table className="min-w-full text-left text-xs divide-y divide-[#dfcfb9]">
                                  {children}
                                </table>
                              </div>
                            ),
                            thead: ({ children }) => <thead className="bg-[#f5ebd9] font-bold text-[#38281d]">{children}</thead>,
                            tbody: ({ children }) => <tbody className="divide-y divide-[#f5ebd9]">{children}</tbody>,
                            th: ({ children }) => <th className="px-3 py-2 text-xs font-bold">{children}</th>,
                            td: ({ children }) => <td className="px-3 py-2 text-xs">{children}</td>,
                            pre: ({ children }: any) => {
                              const codeText = extractNodeText(children?.props?.children ?? children);
                              const codeKey = `code-${msg.id}-${codeText.length}-${codeText.slice(0, 16)}`;
                              const isCopied = copiedId === codeKey;
                              return (
                                <div className="relative group/code my-2.5">
                                  <pre className="p-3 rounded-xl bg-[#242026] text-stone-100 text-xs font-mono overflow-x-auto border border-stone-700 [&_code]:bg-transparent [&_code]:text-stone-100 [&_code]:p-0 [&_code]:rounded-none">
                                    {children}
                                  </pre>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(codeKey, codeText)}
                                    className="absolute top-2 right-2 px-2 py-1 bg-black/60 hover:bg-black/85 text-white rounded text-[10px] font-bold opacity-80 sm:opacity-0 sm:group-hover/code:opacity-100 transition flex items-center gap-1 cursor-pointer"
                                  >
                                    {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                    <span>{isCopied ? "Copied" : "Copy"}</span>
                                  </button>
                                </div>
                              );
                            },
                            code: ({ className, children }: any) => {
                              const isBlock = Boolean(className && /language-/.test(className));
                              return isBlock ? (
                                <code className={className}>{children}</code>
                              ) : (
                                <code className="px-1.5 py-0.5 rounded bg-[#f5ebd9] text-[#593318] font-mono text-[12px]">
                                  {children}
                                </code>
                              );
                            },
                            ul: ({ children }) => <ul className="list-disc ml-4 space-y-1 my-1.5">{children}</ul>,
                            ol: ({ children }) => <ol className="list-decimal ml-4 space-y-1 my-1.5">{children}</ol>,
                            li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                          }}
                        >
                          {typeof msg.content === "string" ? msg.content : String(msg.content ?? "")}
                        </ReactMarkdown>
                      </div>
                    )}

                    {/* Actions */}
                    {!isUser && (
                      <div className="flex items-center gap-1 mt-2 pt-2 border-t border-[#dfcfb9]/60 text-[#7a6b5d]">
                        <button
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="p-1 rounded hover:bg-[#f5ebd9] text-[#7a6b5d] hover:text-[#8c5836] transition cursor-pointer"
                          title="Copy text"
                        >
                          {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => handleToggleSpeech(msg.id, msg.content)}
                          className={`p-1 rounded hover:bg-[#f5ebd9] transition cursor-pointer ${
                            isSpeaking ? "text-[#8c5836] animate-pulse" : "text-[#7a6b5d] hover:text-[#8c5836]"
                          }`}
                          title={isSpeaking ? "Stop voice" : "Read aloud"}
                        >
                          {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => handleRetry(index)}
                          className="p-1 rounded hover:bg-[#f5ebd9] text-[#7a6b5d] hover:text-[#8c5836] transition cursor-pointer"
                          title="Retry"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <span
                    className={`text-[10px] text-[#7a6b5d] px-1 ${
                      isUser ? "text-right" : "text-left"
                    }`}
                  >
                    {msg.timestamp}
                  </span>
                </div>
              </div>
            );
          })}

          {/* Typing Indicator */}
          {isLoading && (
            <div className="flex items-start gap-3 mr-auto animate-fadeIn">
              <ElisaAvatarIcon />
              <div className="bg-white border border-[#dfcfb9] px-4 py-3 rounded-2xl rounded-tl-none shadow-xs flex items-center gap-3">
                <span className="text-xs text-[#8c5836] font-semibold">
                  Elisa is generating response
                </span>
                <div className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8c5836] animate-bounce" style={{ animationDelay: "-0.32s" }}></span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8c5836] animate-bounce" style={{ animationDelay: "-0.16s" }}></span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8c5836] animate-bounce"></span>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </main>

        {/* Input Bar */}
        <footer className="p-3 sm:p-4 md:p-6 bg-[#fdfbf7]/95 border-t border-[#dfcfb9] shrink-0">
          <div className="max-w-4xl mx-auto space-y-2">
            {/* Attachment preview */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pb-1">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#f5ebd9] border border-[#dfcfb9] text-xs text-[#593318] shadow-2xs"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span className="truncate max-w-[160px] font-semibold">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachment(att.id)}
                      className="p-0.5 hover:bg-[#dfcfb9] rounded-full cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Listening indicator */}
            {isListening && (
              <div className="p-2.5 rounded-xl bg-[#f5ebd9] border border-[#dfcfb9] text-[#593318] text-xs flex items-center justify-between animate-pulse">
                <div className="flex items-center gap-2">
                  <Mic className="w-4 h-4 text-[#8c5836] animate-bounce" />
                  <span className="font-bold">Listening... Speak into your microphone</span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleVoiceInput}
                  className="px-2 py-0.5 bg-[#8c5836] text-white rounded font-bold text-[10px] cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}

            {/* Input Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="bg-white border border-[#dfcfb9] rounded-2xl shadow-sm p-2 flex items-center gap-2 focus-within:border-[#8c5836] focus-within:ring-2 focus-within:ring-[#8c5836]/20 transition"
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                className="hidden"
                accept=".pdf,.txt,.md,.json,.csv,.doc,.docx,.py,.js,.ts,.tsx,.jsx,.java,.c,.cpp,.php,.html,.css,.sql,.xml,.yaml,.yml,.log,image/*"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2 text-[#7a6b5d] hover:text-[#8c5836] rounded-xl hover:bg-[#f5ebd9] transition cursor-pointer"
                title="Attach Document or Image"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleToggleVoiceInput}
                className={`p-2 rounded-xl transition cursor-pointer ${
                  isListening
                    ? "bg-red-500 text-white animate-pulse"
                    : "text-[#7a6b5d] hover:text-[#8c5836] hover:bg-[#f5ebd9]"
                }`}
                title="Voice Input (Speech-to-text)"
              >
                <Mic className="w-4 h-4" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                disabled={isLoading}
                placeholder=""
                className="flex-1 px-2 py-2 text-sm bg-transparent focus:outline-none placeholder:text-[#7a6b5d]/60 resize-none min-h-[2.5rem] max-h-32 text-[#38281d]"
              />

              {isLoading ? (
                <button
                  type="button"
                  onClick={handleStopGeneration}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center gap-1.5 shadow transition cursor-pointer"
                  title="Stop generating"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={(!input.trim() && attachments.length === 0) || isLoading}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8c5836] via-[#7d4c2b] to-[#60351a] hover:from-[#7a4929] hover:to-[#552e16] text-white font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-[#8c5836]/20 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shrink-0"
                >
                  <span>Send</span>
                  <Send className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {/* Footer note */}
            <div className="flex flex-col sm:flex-row items-center justify-between text-[11px] text-[#7a6b5d] px-1 pt-1 gap-1">
              <span>Elisa can make mistakes.</span>
            </div>
          </div>
        </footer>
      </div>

      {/* Project Hub Modal */}
      <ProjectHubModal
        isOpen={isProjectHubOpen}
        onClose={() => setIsProjectHubOpen(false)}
      />

      {/* Viva Exam Prep Modal */}
      <VivaModal
        isOpen={isVivaModalOpen}
        onClose={() => setIsVivaModalOpen(false)}
      />
    </div>
  );
};
