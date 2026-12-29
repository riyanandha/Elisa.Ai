import React, { useState } from "react";
import { ChatInterface } from "./components/ChatInterface";
import { ProfileLoginPage } from "./components/ProfileLoginPage";
import { ToastProvider } from "./components/Toast";
import { BasicProfile } from "./types";

const PROFILE_STORAGE_KEY = "elisa_user_profile";

const loadStoredProfile = (): BasicProfile | null => {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.id === "string" &&
      parsed.id.trim() &&
      typeof parsed.firstName === "string" &&
      parsed.firstName.trim() &&
      typeof parsed.lastName === "string" &&
      typeof parsed.dob === "string" &&
      typeof parsed.city === "string" &&
      parsed.city.trim()
    ) {
      return {
        id: parsed.id,
        firstName: parsed.firstName,
        lastName: parsed.lastName,
        fullName: parsed.fullName || `${parsed.firstName} ${parsed.lastName}`.trim(),
        dob: parsed.dob,
        city: parsed.city,
        createdAt: parsed.createdAt || new Date().toISOString(),
        lastSeenAt: parsed.lastSeenAt,
      };
    }
    return null;
  } catch {
    return null;
  }
};

export default function App() {
  const [userProfile, setUserProfile] = useState<BasicProfile | null>(() => loadStoredProfile());

  const handleProfileComplete = (profile: BasicProfile) => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore storage errors
    }
    setUserProfile(profile);
  };

  const handleSwitchProfile = () => {
    try {
      localStorage.removeItem(PROFILE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setUserProfile(null);
  };

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#fdfbf7] text-[#38281d] font-['Space_Grotesk'] antialiased selection:bg-[#f5ebd9] selection:text-[#8c5836]">
        {userProfile ? (
          <ChatInterface
            userProfile={userProfile}
            onSwitchProfile={handleSwitchProfile}
          />
        ) : (
          <ProfileLoginPage onComplete={handleProfileComplete} />
        )}
      </div>
    </ToastProvider>
  );
}
