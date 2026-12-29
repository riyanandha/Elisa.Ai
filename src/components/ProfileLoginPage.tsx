import React, { useState } from "react";
import { User, Calendar, MapPin, ArrowRight, AlertCircle } from "lucide-react";
import { BasicProfile } from "../types";

interface ProfileLoginPageProps {
  onComplete: (profile: BasicProfile) => void;
}

export const ProfileLoginPage: React.FC<ProfileLoginPageProps> = ({ onComplete }) => {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dob, setDob] = useState("");
  const [city, setCity] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const today = new Date().toISOString().split("T")[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const f = firstName.trim();
    const l = lastName.trim();
    const d = dob.trim();
    const c = city.trim();

    if (!f) {
      setError("Please enter your first name.");
      return;
    }
    if (!l) {
      setError("Please enter your last name.");
      return;
    }
    if (!d) {
      setError("Please select your date of birth.");
      return;
    }
    if (d > today) {
      setError("Date of birth cannot be in the future.");
      return;
    }
    if (!c) {
      setError("Please enter your city.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: f,
          lastName: l,
          dob: d,
          city: c,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data?.profile) {
        setError(data?.error || "Could not save your details. Please try again.");
        return;
      }

      onComplete(data.profile as BasicProfile);
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#fdfbf7] text-[#38281d] font-['Space_Grotesk'] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-[#dfcfb9] rounded-3xl shadow-xl shadow-[#8c5836]/10 overflow-hidden">
        {/* Top Accent Header */}
        <div className="px-6 pt-8 pb-6 bg-[#f5ebd9]/60 border-b border-[#dfcfb9] text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#8c5836] to-[#b88661] flex items-center justify-center text-white font-bold text-2xl mx-auto shadow-md border border-[#dfcfb9]">
            E
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#38281d] tracking-tight">
              Elisa<span className="text-[#8c5836]">.ai</span>
            </h1>
            <p className="text-xs text-[#7a6b5d] mt-1">
              Enter your basic details to open your personal chat space
            </p>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-7 space-y-4" noValidate>
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-first-name"
                className="block text-xs font-semibold text-[#593318]"
              >
                First Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#8c5836]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-first-name"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder=""
                  maxLength={60}
                  autoComplete="given-name"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-[#dfcfb9] bg-[#fdfbf7] text-[#38281d] placeholder:text-[#7a6b5d]/55 focus:outline-none focus:ring-2 focus:ring-[#8c5836]/30 focus:border-[#8c5836] transition"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-last-name"
                className="block text-xs font-semibold text-[#593318]"
              >
                Last Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#8c5836]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-last-name"
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder=""
                  maxLength={60}
                  autoComplete="family-name"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-[#dfcfb9] bg-[#fdfbf7] text-[#38281d] placeholder:text-[#7a6b5d]/55 focus:outline-none focus:ring-2 focus:ring-[#8c5836]/30 focus:border-[#8c5836] transition"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-dob"
              className="block text-xs font-semibold text-[#593318]"
            >
              Date of Birth
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-[#8c5836]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="profile-dob"
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                max={today}
                min="1900-01-01"
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-[#dfcfb9] bg-[#fdfbf7] text-[#38281d] focus:outline-none focus:ring-2 focus:ring-[#8c5836]/30 focus:border-[#8c5836] transition"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-city"
              className="block text-xs font-semibold text-[#593318]"
            >
              City
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#8c5836]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="profile-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder=""
                maxLength={80}
                autoComplete="address-level2"
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-[#dfcfb9] bg-[#fdfbf7] text-[#38281d] placeholder:text-[#7a6b5d]/55 focus:outline-none focus:ring-2 focus:ring-[#8c5836]/30 focus:border-[#8c5836] transition"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full mt-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#8c5836] via-[#7d4c2b] to-[#60351a] hover:from-[#7a4929] hover:to-[#552e16] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-md shadow-[#8c5836]/20 transition cursor-pointer"
          >
            <span>{isSubmitting ? "Opening your space..." : "Continue to Elisa.ai"}</span>
            {!isSubmitting && <ArrowRight className="w-4 h-4" />}
          </button>

          <p className="text-[11px] text-center text-[#7a6b5d] pt-1">
            Each person gets a separate saved chat history. Enter the same details anytime to return to your chats.
          </p>
        </form>
      </div>
    </div>
  );
};
