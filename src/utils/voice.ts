// Voice synthesis and speech recognition utilities

// Helper to check speech recognition support
export function isSpeechRecognitionSupported(): boolean {
  return typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
}

// Helper to check speech synthesis support
export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

// Text-to-speech speaker
export function speakText(
  text: string,
  options?: {
    rate?: number;
    pitch?: number;
    voiceName?: string;
    onEnd?: () => void;
    onError?: (err: any) => void;
  }
): SpeechSynthesisUtterance | null {
  if (!isSpeechSynthesisSupported()) {
    console.warn("Speech synthesis not supported in this browser.");
    options?.onError?.(new Error("Speech synthesis not supported"));
    return null;
  }

  // Cancel any ongoing speech first
  window.speechSynthesis.cancel();

  // Clean markdown syntax from text for cleaner voice output
  const cleanedText = text
    .replace(/```[\s\S]*?```/g, "Code block omitted.")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[#*_~>]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\n+/g, " ")
    .trim();

  if (!cleanedText) return null;

  const utterance = new SpeechSynthesisUtterance(cleanedText);
  utterance.rate = options?.rate || 1.0;
  utterance.pitch = options?.pitch || 1.0;

  // Try to pick a natural sounding voice
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    if (options?.voiceName) {
      const selected = voices.find((v) => v.name === options.voiceName);
      if (selected) utterance.voice = selected;
    } else {
      // Default to Google or natural English/Indic voice if available
      const preferred = voices.find(
        (v) =>
          v.name.includes("Natural") ||
          v.name.includes("Google") ||
          v.lang.startsWith("en") ||
          v.lang.startsWith("hi")
      );
      if (preferred) utterance.voice = preferred;
    }
  }

  utterance.onend = () => {
    options?.onEnd?.();
  };

  utterance.onerror = (e) => {
    console.warn("Speech error:", e);
    options?.onError?.(e);
  };

  window.speechSynthesis.speak(utterance);
  return utterance;
}

export function stopSpeaking() {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

// Speech recognition helper
export function createSpeechRecognizer(callbacks: {
  onResult: (transcript: string, isFinal: boolean) => void;
  onError: (error: string) => void;
  onEnd: () => void;
}) {
  if (!isSpeechRecognitionSupported()) {
    callbacks.onError("Speech recognition is not supported in this browser.");
    return null;
  }

  const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const recognition = new SpeechRecognitionClass();

  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = "en-US"; // or browser default

  recognition.onresult = (event: any) => {
    let interimTranscript = "";
    let finalTranscript = "";

    for (let i = event.resultIndex; i < event.results.length; ++i) {
      if (event.results[i].isFinal) {
        finalTranscript += event.results[i][0].transcript;
      } else {
        interimTranscript += event.results[i][0].transcript;
      }
    }

    const transcript = finalTranscript || interimTranscript;
    callbacks.onResult(transcript, Boolean(finalTranscript));
  };

  recognition.onerror = (event: any) => {
    let errorMsg = "Microphone error. Please check your permissions.";
    if (event.error === "not-allowed") {
      errorMsg = "Microphone permission denied. Please enable microphone access.";
    } else if (event.error === "no-speech") {
      errorMsg = "No speech detected. Please try speaking again.";
    } else if (event.error === "network") {
      errorMsg = "Network error during speech recognition.";
    }
    callbacks.onError(errorMsg);
  };

  recognition.onend = () => {
    callbacks.onEnd();
  };

  return recognition;
}
