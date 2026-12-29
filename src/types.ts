export type PersonalityMode =
  | "default"
  | "study"
  | "coding"
  | "creative"
  | "expert"
  | "friendly"
  | "medical";

export interface PersonalityConfig {
  id: PersonalityMode;
  name: string;
  badge: string;
  iconName: string;
  description: string;
  systemPromptAddition: string;
}

export interface MessageAttachment {
  id: string;
  name: string;
  type: string; // "application/pdf" | "image/png" | "image/jpeg" | "text/plain" etc.
  size: number;
  dataUrl?: string; // base64 representation
  extractedText?: string;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  attachments?: MessageAttachment[];
  mode?: PersonalityMode;
  isError?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  personality?: PersonalityMode;
  createdAt: number;
  updatedAt: number;
  userEmail?: string | null;
  userId?: string | null;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin";
  avatar?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface BasicProfile {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  dob: string;
  city: string;
  createdAt: string;
  lastSeenAt?: string;
}

export interface UserSettings {
  userId: string;
  theme: "light" | "dark" | "system";
  defaultPersonality: PersonalityMode;
  autoSpeech: boolean;
  enterToSend: boolean;
  speechVoice?: string;
  speechRate?: number;
}

export interface AdminStats {
  totalUsers: number;
  activeUsers24h: number;
  totalConversations: number;
  totalMessages: number;
  serverUptime: number;
  recentUsers: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    createdAt: string;
    conversationsCount: number;
  }>;
  recentConversations: Array<{
    id: string;
    title: string;
    userEmail: string;
    updatedAt: number;
    messageCount: number;
    personality: string;
  }>;
}

export interface ProjectFile {
  name: string;
  path: string;
  language: string;
  description: string;
  content: string;
}

export interface VivaQuestion {
  id: string;
  topic: string;
  question: string;
  simpleAnswer: string;
  keyPoints: string[];
}

