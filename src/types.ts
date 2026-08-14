export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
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
