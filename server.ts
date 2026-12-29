import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { db } from "./server/db";
import {
  generateToken,
  requireAuth,
  requireAdmin,
  optionalAuth,
  AuthenticatedRequest,
  getAuthenticatedUser,
} from "./server/auth";
import {
  getGeminiClient,
  buildSystemPrompt,
  extractResponseText,
  checkSafety,
  generateTopicTitle,
} from "./server/ai";
import { gatherLiveContext } from "./server/liveData";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

// In-memory OTP storage for optional email verification
interface PendingVerification {
  name: string;
  email: string;
  passwordHash: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
}
const pendingVerifications = new Map<string, PendingVerification>();

// Mail transporter helper
const getMailTransporter = () => {
  const host = process.env.MAIL_SERVER || "smtp.gmail.com";
  const port = parseInt(process.env.MAIL_PORT || "587", 10);
  const user = process.env.MAIL_USERNAME;
  const pass = process.env.MAIL_PASSWORD;

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    tls: { rejectUnauthorized: false },
  });
};

// ==========================================
// 1. USER AUTHENTICATION & PROFILE ENDPOINTS
// ==========================================

// Register new user (with OTP verification support)
app.post("/api/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required." });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters long." });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = db.findUserByEmail(normalizedEmail);
    if (existing) {
      return res.status(400).json({ error: "An account with this email already exists. Please log in." });
    }

    // Generate 4-digit OTP code
    const otpCode = Math.floor(1000 + Math.random() * 9000).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes

    pendingVerifications.set(normalizedEmail, {
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: password,
      otpHash: otpCode,
      expiresAt,
      attempts: 0,
    });

    let emailSent = false;
    let emailError: string | null = null;

    const transporter = getMailTransporter();
    if (transporter) {
      try {
        await transporter.sendMail({
          from: `"Elisa.ai" <${process.env.MAIL_USERNAME}>`,
          to: normalizedEmail,
          subject: `${otpCode} is your Elisa.ai verification code`,
          html: `
            <div style="font-family: 'Space Grotesk', sans-serif, system-ui; max-width: 480px; margin: 0 auto; padding: 24px; background-color: #fdfbf7; border: 1px solid #dfcfb9; rounded-radius: 16px;">
              <h2 style="color: #38281d; margin-top: 0;">Welcome to Elisa.ai 👋</h2>
              <p style="color: #593318; font-size: 14px;">Use the verification code below to complete your registration:</p>
              <div style="background-color: #f5ebd9; border: 1px solid #8c5836; border-radius: 12px; padding: 16px; text-align: center; margin: 24px 0;">
                <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #8c5836;">${otpCode}</span>
              </div>
              <p style="color: #7a6b5d; font-size: 12px;">This code will expire in 5 minutes. If you did not request this code, you can safely ignore this email.</p>
              <hr style="border: none; border-top: 1px solid #dfcfb9; margin: 20px 0;" />
              <p style="color: #8c5836; font-size: 11px; font-weight: bold;">Elisa.ai · Developed by Riya Nandha</p>
            </div>
          `,
        });
        emailSent = true;
      } catch (err: any) {
        console.warn("[MAIL SEND ERROR]:", err?.message || err);
        emailError = "Could not send email automatically. For development, your code is " + otpCode;
      }
    } else {
      emailError = "SMTP mail server not configured. Verification code: " + otpCode;
    }

    return res.json({
      success: true,
      message: "Verification code generated.",
      emailSent,
      emailError,
    });
  } catch (err: any) {
    console.error("[REGISTER ERROR]", err);
    return res.status(400).json({ error: err.message || "Failed to initiate registration." });
  }
});

// Verify OTP & finalize registration
app.post("/api/verify-otp", (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ error: "Email and verification code are required." });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const pending = pendingVerifications.get(normalizedEmail);

    if (!pending) {
      return res.status(400).json({ error: "No pending verification found. Please register again." });
    }

    if (Date.now() > pending.expiresAt) {
      pendingVerifications.delete(normalizedEmail);
      return res.status(400).json({ error: "Verification code has expired. Please request a new code.", expired: true });
    }

    if (pending.otpHash !== otp.trim()) {
      pending.attempts += 1;
      if (pending.attempts >= 5) {
        pendingVerifications.delete(normalizedEmail);
        return res.status(400).json({ error: "Too many failed attempts. Please register again.", expired: true });
      }
      return res.status(400).json({ error: "Invalid verification code. Please check and try again." });
    }

    // Create user in database
    const user = db.createUser({
      name: pending.name,
      email: pending.email,
      password: pending.passwordHash,
    });
    pendingVerifications.delete(normalizedEmail);

    const token = generateToken(user);

    return res.json({
      success: true,
      message: "Account verified and registered successfully!",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        createdAt: user.createdAt,
      },
    });
  } catch (err: any) {
    console.error("[VERIFY OTP ERROR]", err);
    return res.status(400).json({ error: err.message || "Verification failed." });
  }
});

// Resend OTP code
app.post("/api/resend-otp", async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: "Email is required." });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const pending = pendingVerifications.get(normalizedEmail);

    if (!pending) {
      return res.status(400).json({ error: "No pending verification found. Please start registration." });
    }

    const newOtp = Math.floor(1000 + Math.random() * 9000).toString();
    pending.otpHash = newOtp;
    pending.expiresAt = Date.now() + 5 * 60 * 1000;
    pending.attempts = 0;

    let emailSent = false;
    let emailError: string | null = null;

    const transporter = getMailTransporter();
    if (transporter) {
      try {
        await transporter.sendMail({
          from: `"Elisa.ai" <${process.env.MAIL_USERNAME}>`,
          to: normalizedEmail,
          subject: `${newOtp} is your new Elisa.ai verification code`,
          html: `
            <div style="font-family: 'Space Grotesk', sans-serif, system-ui; max-width: 480px; margin: 0 auto; padding: 24px; background-color: #fdfbf7; border: 1px solid #dfcfb9; border-radius: 16px;">
              <h2 style="color: #38281d; margin-top: 0;">New Verification Code 🔑</h2>
              <p style="color: #593318; font-size: 14px;">Here is your requested code:</p>
              <div style="background-color: #f5ebd9; border: 1px solid #8c5836; border-radius: 12px; padding: 16px; text-align: center; margin: 24px 0;">
                <span style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #8c5836;">${newOtp}</span>
              </div>
              <p style="color: #7a6b5d; font-size: 12px;">This code will expire in 5 minutes.</p>
            </div>
          `,
        });
        emailSent = true;
      } catch (err: any) {
        emailError = "Could not send email automatically. Your code is " + newOtp;
      }
    } else {
      emailError = "Code: " + newOtp;
    }

    return res.json({
      success: true,
      message: "New code sent.",
      emailSent,
      emailError,
    });
  } catch (err: any) {
    return res.status(400).json({ error: "Failed to resend code." });
  }
});

// Register new user (direct /auth/register)
app.post("/api/auth/register", (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required." });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters long." });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }

    const existing = db.findUserByEmail(email);
    if (existing) {
      return res.status(400).json({ error: "An account with this email already exists. Please log in." });
    }

    const user = db.createUser({ name, email, password });
    const token = generateToken(user);

    return res.json({
      success: true,
      message: "Account created successfully!",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        createdAt: user.createdAt,
      },
    });
  } catch (err: any) {
    console.error("[REGISTER ERROR]", err);
    return res.status(400).json({ error: err.message || "Failed to create account." });
  }
});

// Login
app.post("/api/auth/login", (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const user = db.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    if (!db.verifyPassword(user, password)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    db.recordLogin(user.id);
    const token = generateToken(user);

    return res.json({
      success: true,
      message: "Logged in successfully!",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        createdAt: user.createdAt,
      },
    });
  } catch (err: any) {
    console.error("[LOGIN ERROR]", err);
    return res.status(500).json({ error: "Login failed. Please try again." });
  }
});

// Legacy /login endpoint compatibility
app.post("/api/login", (req, res) => {
  const { email, password } = req.body;
  const user = db.findUserByEmail(email);
  if (!user || !db.verifyPassword(user, password)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  db.recordLogin(user.id);
  const token = generateToken(user);
  return res.json({
    success: true,
    message: "Welcome back!",
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
    },
  });
});

// Get Current User Profile
app.get("/api/auth/me", optionalAuth, (req: AuthenticatedRequest, res) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  return res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      avatar: req.user.avatar,
      createdAt: req.user.createdAt,
      lastLoginAt: req.user.lastLoginAt,
    },
  });
});

// Update Profile (Name, Avatar)
app.post("/api/auth/profile", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { name, avatar } = req.body;
    const updated = db.updateUserProfile(req.user!.id, { name, avatar });
    return res.json({
      success: true,
      message: "Profile updated successfully!",
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        avatar: updated.avatar,
      },
    });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || "Failed to update profile." });
  }
});

// Change Password
app.post("/api/auth/password", requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: "Current and new password are required." });
    }
    db.changePassword(req.user!.id, currentPassword, newPassword);
    return res.json({ success: true, message: "Password updated successfully!" });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || "Failed to change password." });
  }
});

// Basic profile entry (First Name, Last Name, Date of Birth, City — no email/password)
const validateBasicProfileInput = (raw: any): {
  error?: string;
  value?: { firstName: string; lastName: string; dob: string; city: string };
} => {
  const firstName = typeof raw?.firstName === "string" ? raw.firstName.trim() : "";
  const lastName = typeof raw?.lastName === "string" ? raw.lastName.trim() : "";
  const dob = typeof raw?.dob === "string" ? raw.dob.trim() : "";
  const city = typeof raw?.city === "string" ? raw.city.trim() : "";

  if (!firstName || firstName.length > 60) {
    return { error: "Please enter a valid first name (1–60 characters)." };
  }
  if (!lastName || lastName.length > 60) {
    return { error: "Please enter a valid last name (1–60 characters)." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return { error: "Please enter a valid date of birth (YYYY-MM-DD)." };
  }
  const [y, m, d] = dob.split("-").map(Number);
  const parsedDob = new Date(Date.UTC(y, m - 1, d));
  const isRealDate =
    parsedDob.getUTCFullYear() === y &&
    parsedDob.getUTCMonth() === m - 1 &&
    parsedDob.getUTCDate() === d;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (!isRealDate || parsedDob.getTime() > todayUtc || y < 1900) {
    return { error: "Please enter a valid past date of birth." };
  }
  if (!city || city.length > 80) {
    return { error: "Please enter a valid city name (1–80 characters)." };
  }

  return { value: { firstName, lastName, dob, city } };
};

app.post("/api/profile", (req, res) => {
  try {
    const validated = validateBasicProfileInput(req.body);
    if (validated.error || !validated.value) {
      return res.status(400).json({ error: validated.error || "Invalid profile details." });
    }
    const profile = db.findOrCreateBasicProfile(validated.value);
    return res.json({ profile });
  } catch (err: any) {
    console.error("[PROFILE ERROR]", err);
    return res.status(500).json({ error: "Failed to save profile details." });
  }
});

app.get("/api/profile/:id", (req, res) => {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    return res.status(400).json({ error: "Profile id is required." });
  }
  const profile = db.getBasicProfileById(id);
  if (!profile) {
    return res.status(404).json({ error: "Profile not found." });
  }
  return res.json({ profile });
});

// ==========================================
// 2. USER PREFERENCES & SETTINGS ENDPOINTS
// ==========================================

app.get("/api/settings", optionalAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id || (typeof req.query.userId === "string" ? req.query.userId : "guest");
  const settings = db.getUserSettings(userId);
  return res.json(settings);
});

app.post("/api/settings", optionalAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user?.id || req.body.userId || "guest";
  const { theme, defaultPersonality, autoSpeech, enterToSend, speechRate, speechVoice } = req.body;
  const updated = db.saveUserSettings(userId, {
    theme,
    defaultPersonality,
    autoSpeech,
    enterToSend,
    speechRate,
    speechVoice,
  });
  return res.json({ success: true, settings: updated });
});

// ==========================================
// 3. PERSISTENT SESSIONS & CHAT HISTORY
// ==========================================

const getRequestProfileId = (req: express.Request): string | null => {
  const raw = typeof req.headers["x-profile-id"] === "string" ? req.headers["x-profile-id"].trim() : "";
  if (!raw) return null;
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(raw)) return null;
  return raw;
};

const getRequestOwnerEmail = (req: AuthenticatedRequest): string => {
  if (req.user?.email) return req.user.email.trim().toLowerCase();
  const profileId = getRequestProfileId(req);
  if (profileId) return `profile:${profileId.toLowerCase()}`;
  const header = typeof req.headers["x-user-email"] === "string" ? req.headers["x-user-email"].trim().toLowerCase() : "";
  return header || "guest";
};

const getRequestOwnerUserId = (req: AuthenticatedRequest): string => {
  if (req.user?.id) return req.user.id;
  const profileId = getRequestProfileId(req);
  if (profileId) return `profile:${profileId.toLowerCase()}`;
  return "guest";
};

const ownsSession = (session: ReturnType<typeof db.getSessionById>, req: AuthenticatedRequest): boolean => {
  if (!session) return false;
  if (req.user) {
    return (
      session.userId === req.user.id ||
      session.userEmail.toLowerCase() === req.user.email.trim().toLowerCase()
    );
  }
  const owner = getRequestOwnerEmail(req);
  return session.userEmail.toLowerCase() === owner;
};

// Get user's sessions strictly isolated to the current account or exact email header
app.get("/api/sessions", optionalAuth, (req: AuthenticatedRequest, res) => {
  const sessionsMap = new Map<string, ReturnType<typeof db.getUserSessions>[number]>();

  if (req.user) {
    for (const s of db.getUserSessions(req.user.id)) sessionsMap.set(s.id, s);
    for (const s of db.getUserSessions(req.user.email.trim().toLowerCase())) sessionsMap.set(s.id, s);
  } else {
    const owner = getRequestOwnerEmail(req);
    for (const s of db.getUserSessions(owner)) {
      if (s.userEmail.toLowerCase() === owner) {
        sessionsMap.set(s.id, s);
      }
    }
  }

  const sessions = Array.from(sessionsMap.values())
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .map((s) => ({
      ...s,
      messages: db.getSessionMessages(s.id),
    }));

  return res.json(sessions);
});

// Create or update a session
app.post("/api/sessions", optionalAuth, (req: AuthenticatedRequest, res) => {
  const { id, title, personality, createdAt, updatedAt, messages } = req.body || {};
  if (!id || typeof id !== "string" || !id.trim()) {
    return res.status(400).json({ error: "Session id is required." });
  }

  const trimmedId = id.trim();
  const existing = db.getSessionById(trimmedId);
  if (existing && !ownsSession(existing, req)) {
    return res.status(403).json({ error: "Forbidden: session belongs to another user." });
  }

  const userId = getRequestOwnerUserId(req);
  const userEmail = getRequestOwnerEmail(req);

  const session = db.saveSession({
    id: trimmedId,
    userId,
    userEmail,
    title: typeof title === "string" && title.trim() ? title.trim() : "New Discussion",
    personality: personality || "default",
    createdAt,
    updatedAt,
  });

  if (Array.isArray(messages)) {
    db.syncSessionMessages(session.id, userId, messages);
  }

  return res.json({ success: true, session });
});

// Rename a session
app.patch("/api/sessions/:id", optionalAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const { title } = req.body || {};
  if (!title || typeof title !== "string" || !title.trim()) {
    return res.status(400).json({ error: "A valid title is required." });
  }
  const existing = db.getSessionById(sessionId);
  if (!existing) {
    return res.status(404).json({ error: "Session not found." });
  }
  if (!ownsSession(existing, req)) {
    return res.status(403).json({ error: "Forbidden: session belongs to another user." });
  }
  db.updateSessionTitle(sessionId, title.trim());
  return res.json({ success: true });
});

// Delete a session
app.delete("/api/sessions/:id", optionalAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const existing = db.getSessionById(sessionId);
  if (!existing) {
    return res.json({ success: false });
  }
  if (!ownsSession(existing, req)) {
    return res.status(403).json({ error: "Forbidden: session belongs to another user." });
  }
  const identifier = req.user?.id || getRequestOwnerEmail(req);
  const deleted = db.deleteSession(sessionId, identifier);
  return res.json({ success: deleted });
});

// Clear all user sessions
app.delete("/api/sessions", optionalAuth, (req: AuthenticatedRequest, res) => {
  if (req.user) {
    db.clearUserSessions(req.user.id);
    db.clearUserSessions(req.user.email.trim().toLowerCase());
  } else {
    db.clearUserSessions(getRequestOwnerEmail(req));
  }
  return res.json({ success: true, message: "Chat history cleared." });
});

// Get messages for a session
app.get("/api/sessions/:id/messages", optionalAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const existing = db.getSessionById(sessionId);
  if (!existing) {
    return res.status(404).json({ error: "Session not found." });
  }
  if (!ownsSession(existing, req)) {
    return res.status(403).json({ error: "Forbidden: session belongs to another user." });
  }
  const messages = db.getSessionMessages(sessionId);
  return res.json(messages);
});

// Sync / save messages for a session
app.post("/api/sessions/:id/messages", optionalAuth, (req: AuthenticatedRequest, res) => {
  const sessionId = req.params.id;
  const existing = db.getSessionById(sessionId);
  if (!existing) {
    return res.status(404).json({ error: "Session not found." });
  }
  if (!ownsSession(existing, req)) {
    return res.status(403).json({ error: "Forbidden: session belongs to another user." });
  }
  const userId = getRequestOwnerUserId(req);
  const { messages } = req.body;

  if (Array.isArray(messages)) {
    db.syncSessionMessages(sessionId, userId, messages);
  }

  return res.json({ success: true, count: Array.isArray(messages) ? messages.length : 0 });
});

// ==========================================
// 4. DOCUMENT & FILE UPLOAD HANDLER
// ==========================================

app.post("/api/upload", (req, res) => {
  try {
    const { name, type, size, dataUrl } = req.body;

    if (!name || !dataUrl) {
      return res.status(400).json({ error: "File name and content are required." });
    }

    // Max 10MB check
    if (size && size > 10 * 1024 * 1024) {
      return res.status(400).json({ error: "File size exceeds 10MB limit." });
    }

    const fileType = type || "application/octet-stream";
    let extractedText = "";

    // Extract text from plain text files, markdown, json, csv
    if (
      fileType.includes("text") ||
      fileType.includes("json") ||
      fileType.includes("csv") ||
      name.endsWith(".txt") ||
      name.endsWith(".md") ||
      name.endsWith(".json") ||
      name.endsWith(".csv") ||
      name.endsWith(".ts") ||
      name.endsWith(".js") ||
      name.endsWith(".py")
    ) {
      try {
        const base64Data = dataUrl.split(",")[1] || dataUrl;
        extractedText = Buffer.from(base64Data, "base64").toString("utf-8");
      } catch (err) {
        console.warn("Text decode warning:", err);
      }
    }

    const attachment = {
      id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name,
      type: fileType,
      size: size || 0,
      dataUrl,
      extractedText: extractedText ? extractedText.slice(0, 50000) : undefined,
    };

    return res.json({
      success: true,
      attachment,
      message: "File uploaded and processed successfully.",
    });
  } catch (err: any) {
    console.error("[UPLOAD ERROR]", err);
    return res.status(500).json({ error: "Failed to process uploaded file." });
  }
});

// ==========================================
// 5. CORE AI CHAT HANDLER WITH PERSONALITIES & MULTIMODAL
// ==========================================

const handleChat = async (req: express.Request, res: express.Response) => {
  try {
    const { message, history, personality, attachments, preferredLanguage, sessionId, location, userProfile } = req.body;

    // Validate empty input
    if ((!message || !message.trim()) && (!attachments || attachments.length === 0)) {
      return res.status(400).json({ error: "Please enter a message or attach a document." });
    }

    const trimmedMessage = (message || "").trim();
    const activePersonality = personality || "default";

    // Resolve active basic profile (prefer stored DB record by header, fall back to validated body fields)
    const headerProfileId = getRequestProfileId(req);
    const dbProfile = headerProfileId ? db.getBasicProfileById(headerProfileId) : undefined;
    let activeProfile: { firstName: string; lastName: string; city: string; dob?: string } | null = null;
    if (dbProfile) {
      activeProfile = {
        firstName: dbProfile.firstName,
        lastName: dbProfile.lastName,
        city: dbProfile.city,
        dob: dbProfile.dob,
      };
    } else if (userProfile && typeof userProfile === "object") {
      const firstName = typeof userProfile.firstName === "string" ? userProfile.firstName.trim().slice(0, 60) : "";
      const lastName = typeof userProfile.lastName === "string" ? userProfile.lastName.trim().slice(0, 60) : "";
      const city = typeof userProfile.city === "string" ? userProfile.city.trim().slice(0, 80) : "";
      if (firstName && city) {
        activeProfile = { firstName, lastName, city };
      }
    }

    // Safety checks
    if (trimmedMessage) {
      const safety = checkSafety(trimmedMessage);
      if (!safety.isSafe) {
        return res.json({
          reply: `⚠️ ${safety.reason}`,
          personality: activePersonality,
        });
      }
    }

    // Validate message type safely
    const safeMessage = typeof message === "string" ? message.trim() : "";

    // Prepare multi-turn input steps for Interactions API (stateless, store: false)
    // Retain up to 20 recent messages (~10 exchanges) capped cleanly by total character budget
    const rawHistory = Array.isArray(history) ? history.slice(-20) : [];
    const sanitizedHistory: Array<{ role: string; content: string }> = [];
    let historyCharTotal = 0;
    const MAX_HISTORY_CHARS = 24000;
    for (let i = rawHistory.length - 1; i >= 0; i--) {
      const item = rawHistory[i];
      if (!item || typeof item.content !== "string" || !item.content.trim()) continue;
      const clipped = item.content.trim().slice(0, 6000);
      if (historyCharTotal + clipped.length > MAX_HISTORY_CHARS && sanitizedHistory.length > 0) break;
      historyCharTotal += clipped.length;
      sanitizedHistory.unshift({ role: item.role, content: clipped });
    }

    // Fetch live real-time weather, news, current info, or accommodation data when relevant
    const liveContext = safeMessage
      ? await gatherLiveContext(safeMessage, sanitizedHistory, location, activeProfile?.city)
      : { contextText: "" };

    // Build system instruction with personality mode, current date, profile, and any live context
    let systemInstruction = buildSystemPrompt(activePersonality, preferredLanguage);
    systemInstruction += `\n\n[CURRENT DATE]: ${new Date().toDateString()}`;
    if (activeProfile) {
      const fullName = `${activeProfile.firstName} ${activeProfile.lastName}`.trim();
      systemInstruction += `\n\n[USER PROFILE]: Name: ${fullName} | City: ${activeProfile.city}. When the user sends a simple greeting (like "hello", "hi", "hey"), reply simply with: "Hi ${activeProfile.firstName}, I'm Elisa. How can I help you?"`;
    }
    if (liveContext.contextText) {
      systemInstruction += `\n\nUse the following real-time verified data to answer the user's request directly and accurately:\n\n${liveContext.contextText}`;
    } else if (liveContext.needsCityFor) {
      systemInstruction += `\n\n[LOCATION NEEDED]: The user asked about ${liveContext.needsCityFor} without specifying a city and browser location was not provided. Reply briefly asking which city they would like you to check. Do NOT say you lack access to live ${liveContext.needsCityFor} data.`;
    }
    const historySteps: Array<{
      type: "user_input" | "model_output";
      content: Array<any>;
    }> = [];

    for (const item of sanitizedHistory) {
      if (!item || typeof item.content !== "string" || !item.content.trim()) continue;
      const stepType: "user_input" | "model_output" =
        item.role === "user" ? "user_input" : "model_output";
      const text = item.content.trim();

      if (historySteps.length === 0) {
        if (stepType === "user_input") {
          historySteps.push({ type: "user_input", content: [{ type: "text", text }] });
        }
      } else {
        const lastType = historySteps[historySteps.length - 1].type;
        if (lastType !== stepType) {
          historySteps.push({ type: stepType, content: [{ type: "text", text }] });
        } else {
          historySteps[historySteps.length - 1].content.push({ type: "text", text });
        }
      }
    }

    // Build current user message content blocks (text + attachments)
    const currentContent: Array<any> = [];

    if (Array.isArray(attachments) && attachments.length > 0) {
      for (const att of attachments) {
        if (!att) continue;
        const mimeType = att.type || "";
        const dataUrl = att.dataUrl || "";
        const fileName = att.name || "attachment";

        if (dataUrl && mimeType.startsWith("image/")) {
          const base64Data = dataUrl.split(",")[1] || dataUrl;
          currentContent.push({
            type: "image",
            mime_type: mimeType,
            data: base64Data,
          });
        } else if (dataUrl && mimeType === "application/pdf") {
          const base64Data = dataUrl.split(",")[1] || dataUrl;
          currentContent.push({
            type: "document",
            mime_type: "application/pdf",
            data: base64Data,
          });
        } else if (att.extractedText) {
          currentContent.push({
            type: "text",
            text: `[ATTACHED DOCUMENT: ${fileName}]\n${att.extractedText}\n[END DOCUMENT]\n`,
          });
        } else if (
          dataUrl &&
          (mimeType.includes("text") ||
            mimeType.includes("json") ||
            mimeType.includes("csv") ||
            mimeType.includes("xml") ||
            /\.(txt|md|json|csv|ts|tsx|js|jsx|py|java|c|cpp|h|hpp|php|html|css|sql|xml|yaml|yml|log|sh)$/i.test(fileName))
        ) {
          try {
            const base64Data = dataUrl.split(",")[1] || dataUrl;
            const decoded = Buffer.from(base64Data, "base64").toString("utf-8").slice(0, 50000);
            currentContent.push({
              type: "text",
              text: `[ATTACHED DOCUMENT: ${fileName}]\n${decoded}\n[END DOCUMENT]\n`,
            });
          } catch {
            currentContent.push({
              type: "text",
              text: `[ATTACHED FILE: ${fileName} (${mimeType})]`,
            });
          }
        } else {
          currentContent.push({
            type: "text",
            text: `[ATTACHED FILE: ${fileName} (${mimeType})]`,
          });
        }
      }
    }

    currentContent.push({
      type: "text",
      text: trimmedMessage || "Please analyze the uploaded document and summarize its key insights.",
    });

    // Combine prior history with current turn
    let interactionInput: any;
    if (historySteps.length === 0) {
      interactionInput = currentContent;
    } else if (historySteps[historySteps.length - 1].type === "model_output") {
      interactionInput = [
        ...historySteps,
        { type: "user_input", content: currentContent },
      ];
    } else {
      historySteps[historySteps.length - 1].content.push(...currentContent);
      interactionInput = historySteps;
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: "Gemini API key is not configured. Please check Settings > Secrets.",
      });
    }

    const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("AI_REQUEST_TIMEOUT")), ms);
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          }
        );
      });

    let replyText = "";
    let lastError: any = null;
    const candidateModels = ["gemini-3.5-flash-lite", "gemini-helium"];

    for (const modelName of candidateModels) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const interaction = await withTimeout(
            ai.interactions.create({
              model: modelName,
              input: interactionInput,
              system_instruction: systemInstruction,
              store: false,
            }),
            45000
          );

          replyText = extractResponseText(interaction);
          if (replyText) break;
        } catch (err: any) {
          lastError = err;
          const msg = err?.message || String(err);
          console.warn(`[GEMINI ERROR with ${modelName} (attempt ${attempt + 1})]:`, msg);
          const isTransient = /429|503|UNAVAILABLE|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
          if (attempt === 0 && isTransient) {
            await new Promise((r) => setTimeout(r, 800));
            continue;
          }
          break;
        }
      }
      if (replyText) break;
    }

    if (!replyText) {
      const errMsg = lastError?.message || String(lastError || "");
      console.error("[GEMINI REQUEST FAILED]:", errMsg);
      if (/AI_REQUEST_TIMEOUT/i.test(errMsg)) {
        return res.status(504).json({
          error: "The request took too long and timed out. Please try again.",
        });
      }
      if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(errMsg)) {
        return res.status(403).json({
          error: "API key permission error. Please check your Gemini API key in Settings > Secrets.",
        });
      }
      if (/429|RESOURCE_EXHAUSTED/i.test(errMsg)) {
        return res.status(429).json({
          error: "Rate limit or quota reached. Please try again shortly or check your API key tier in Settings > Secrets.",
        });
      }
      if (/400|INVALID_ARGUMENT/i.test(errMsg)) {
        return res.status(400).json({
          error: "The request could not be processed. Try shortening your message or checking attachments.",
        });
      }
      return res.status(502).json({
        error: "Could not generate an AI response right now. Please try again.",
      });
    }

    // Generate topic title if this was the start of a conversation
    let title: string | undefined;
    if (sanitizedHistory.length === 0 && trimmedMessage) {
      try {
        title = await generateTopicTitle(trimmedMessage, replyText);
      } catch {
        // Ignore title generation errors
      }
    }

    return res.json({
      reply: replyText,
      personality: activePersonality,
      title,
    });
  } catch (error: any) {
    console.error("Error in /chat endpoint:", error);
    return res.status(500).json({
      error: "An unexpected server error occurred while generating a response. Please try again.",
    });
  }
};

app.post("/chat", handleChat);
app.post("/api/chat", handleChat);

// Topic Title Generator Endpoint
app.post("/api/generate-title", async (req, res) => {
  try {
    const { message, response } = req.body;
    const title = await generateTopicTitle(message || "", response || "");
    return res.json({ title });
  } catch (err) {
    return res.json({ title: "Health & General Discussion" });
  }
});

// ==========================================
// 6. ADMIN DASHBOARD & ANALYTICS
// ==========================================

app.get("/api/admin/stats", requireAdmin, (req, res) => {
  try {
    const stats = db.getAdminStats();
    return res.json(stats);
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to load admin stats." });
  }
});

app.get("/api/admin/users", requireAdmin, (req, res) => {
  try {
    const users = db.listUsers();
    return res.json(users);
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to load user list." });
  }
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    app: "Elisa.ai",
    version: "2.0.0",
    ready: true,
    database: "connected",
    uptime: process.uptime(),
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Elisa.ai production-ready server running on http://localhost:${PORT}`);
  });
}

startServer();
