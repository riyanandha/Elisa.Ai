import fs from "fs";
import path from "path";
import crypto from "crypto";

export interface DBUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: "user" | "admin";
  avatar?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface DBSession {
  id: string;
  userId: string;
  userEmail: string;
  title: string;
  personality: string;
  createdAt: number;
  updatedAt: number;
}

export interface DBMessageAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  dataUrl?: string;
  extractedText?: string;
}

export interface DBMessage {
  id: string;
  sessionId: string;
  userId: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  attachments?: DBMessageAttachment[];
  mode?: string;
  createdAt: number;
}

export interface DBUserSettings {
  userId: string;
  theme: "light" | "dark" | "system";
  defaultPersonality: string;
  autoSpeech: boolean;
  enterToSend: boolean;
  speechVoice?: string;
  speechRate?: number;
}

export interface DBAuditLog {
  id: string;
  timestamp: string;
  event: string;
  userId?: string;
  details?: string;
}

export interface DBBasicProfile {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  dob: string;
  city: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface DBData {
  users: DBUser[];
  profiles: DBBasicProfile[];
  sessions: DBSession[];
  messages: DBMessage[];
  settings: DBUserSettings[];
  auditLogs: DBAuditLog[];
  serverStartTime: number;
}

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "elisa_db.json");

// Helper to hash password with salt
export function hashPassword(password: string, salt: string = "elisa_salt_2026"): string {
  return crypto.createHash("sha256").update(`${password}:${salt}`).digest("hex");
}

class Database {
  private data: DBData = {
    users: [],
    profiles: [],
    sessions: [],
    messages: [],
    settings: [],
    auditLogs: [],
    serverStartTime: Date.now(),
  };

  private saveTimeout: NodeJS.Timeout | null = null;

  constructor() {
    this.init();
  }

  private init() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }

      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, "utf-8");
        if (raw.trim()) {
          this.data = JSON.parse(raw);
        }
      } else {
        this.seedInitialData();
        this.saveSync();
      }

      // Ensure data arrays exist
      this.data.users = this.data.users || [];
      this.data.profiles = this.data.profiles || [];
      this.data.sessions = this.data.sessions || [];
      this.data.messages = this.data.messages || [];
      this.data.settings = this.data.settings || [];
      this.data.auditLogs = this.data.auditLogs || [];
      this.data.serverStartTime = this.data.serverStartTime || Date.now();

      // Ensure default admin exists
      this.ensureAdminUser();
    } catch (err) {
      console.error("[DATABASE] Error initializing database:", err);
      this.seedInitialData();
    }
  }

  private seedInitialData() {
    this.data = {
      users: [],
      profiles: [],
      sessions: [],
      messages: [],
      settings: [],
      auditLogs: [],
      serverStartTime: Date.now(),
    };
  }

  private ensureAdminUser() {
    const adminEmail = (process.env.ADMIN_EMAIL || "admin@elisa.ai").toLowerCase();
    const existingAdmin = this.data.users.find((u) => u.email.toLowerCase() === adminEmail);
    if (!existingAdmin) {
      const adminPass = process.env.ADMIN_PASSWORD || "admin12345";
      const adminUser: DBUser = {
        id: "user-admin-001",
        name: "Elisa Administrator",
        email: adminEmail,
        passwordHash: hashPassword(adminPass),
        role: "admin",
        avatar: "avatar-purple",
        createdAt: new Date().toISOString(),
      };
      this.data.users.push(adminUser);
      this.saveSync();
      console.log(`[DATABASE] Seeded default administrator account: ${adminEmail}`);
    }
  }

  private scheduleSave() {
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
    }
    this.saveTimeout = setTimeout(() => {
      this.saveSync();
    }, 300);
  }

  private saveSync() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tempFile = `${DB_FILE}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(this.data, null, 2), "utf-8");
      fs.renameSync(tempFile, DB_FILE);
    } catch (err) {
      console.error("[DATABASE] Failed to write database to disk:", err);
    }
  }

  // --- USER OPERATIONS ---
  public findUserByEmail(email: string): DBUser | undefined {
    if (!email) return undefined;
    const lower = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === lower);
  }

  public findUserById(id: string): DBUser | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  public createUser(user: { name: string; email: string; password: string; role?: "user" | "admin"; avatar?: string }): DBUser {
    const existing = this.findUserByEmail(user.email);
    if (existing) {
      throw new Error("An account with this email address already exists.");
    }

    const newUser: DBUser = {
      id: `usr_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      name: user.name.trim(),
      email: user.email.trim().toLowerCase(),
      passwordHash: hashPassword(user.password),
      role: user.role || (user.email.toLowerCase() === (process.env.ADMIN_EMAIL || "admin@elisa.ai").toLowerCase() ? "admin" : "user"),
      avatar: user.avatar || "avatar-purple",
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };

    this.data.users.push(newUser);
    this.createDefaultSettings(newUser.id);
    this.logAudit("USER_REGISTER", newUser.id, `User ${newUser.email} registered`);
    this.scheduleSave();
    return newUser;
  }

  public verifyPassword(user: DBUser, passwordAttempt: string): boolean {
    return user.passwordHash === hashPassword(passwordAttempt);
  }

  public recordLogin(userId: string) {
    const user = this.findUserById(userId);
    if (user) {
      user.lastLoginAt = new Date().toISOString();
      this.logAudit("USER_LOGIN", user.id, `User ${user.email} logged in`);
      this.scheduleSave();
    }
  }

  public updateUserProfile(userId: string, updates: { name?: string; avatar?: string }): DBUser {
    const user = this.findUserById(userId);
    if (!user) throw new Error("User not found.");

    if (updates.name && updates.name.trim()) {
      user.name = updates.name.trim();
    }
    if (updates.avatar) {
      user.avatar = updates.avatar;
    }
    this.scheduleSave();
    return user;
  }

  public changePassword(userId: string, oldPassword: string, newPassword: string): boolean {
    const user = this.findUserById(userId);
    if (!user) throw new Error("User not found.");
    if (!this.verifyPassword(user, oldPassword)) {
      throw new Error("Current password is incorrect.");
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error("New password must be at least 6 characters.");
    }
    user.passwordHash = hashPassword(newPassword);
    this.logAudit("PASSWORD_CHANGE", user.id, "User updated password");
    this.scheduleSave();
    return true;
  }

  public listUsers(): Array<Omit<DBUser, "passwordHash">> {
    return this.data.users.map(({ passwordHash, ...rest }) => rest);
  }

  // --- BASIC PROFILE OPERATIONS (No email/password) ---
  public findOrCreateBasicProfile(input: {
    firstName: string;
    lastName: string;
    dob: string;
    city: string;
  }): DBBasicProfile {
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    const dob = input.dob.trim();
    const city = input.city.trim();

    const existing = this.data.profiles.find(
      (p) =>
        p.firstName.toLowerCase() === firstName.toLowerCase() &&
        p.lastName.toLowerCase() === lastName.toLowerCase() &&
        p.dob === dob &&
        p.city.toLowerCase() === city.toLowerCase()
    );

    const nowIso = new Date().toISOString();
    if (existing) {
      existing.lastSeenAt = nowIso;
      this.scheduleSave();
      return existing;
    }

    const profile: DBBasicProfile = {
      id: `prof_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`.trim(),
      dob,
      city,
      createdAt: nowIso,
      lastSeenAt: nowIso,
    };
    this.data.profiles.push(profile);
    this.logAudit("PROFILE_CREATE", profile.id, `Profile created for ${profile.fullName}`);
    this.scheduleSave();
    return profile;
  }

  public getBasicProfileById(id: string): DBBasicProfile | undefined {
    if (!id) return undefined;
    return this.data.profiles.find((p) => p.id === id);
  }

  // --- SESSIONS OPERATIONS ---
  public getUserSessions(userIdOrEmail: string): DBSession[] {
    const lower = userIdOrEmail.toLowerCase();
    return this.data.sessions
      .filter((s) => s.userId === userIdOrEmail || s.userEmail.toLowerCase() === lower)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public getSessionById(sessionId: string): DBSession | undefined {
    return this.data.sessions.find((s) => s.id === sessionId);
  }

  public saveSession(session: {
    id: string;
    userId: string;
    userEmail: string;
    title: string;
    personality?: string;
    createdAt?: number;
    updatedAt?: number;
  }): DBSession {
    const existingIndex = this.data.sessions.findIndex((s) => s.id === session.id);
    const now = Date.now();

    if (existingIndex >= 0) {
      const existing = this.data.sessions[existingIndex];
      const updated: DBSession = {
        ...existing,
        title: session.title || existing.title,
        personality: session.personality || existing.personality,
        updatedAt: session.updatedAt || now,
      };
      this.data.sessions[existingIndex] = updated;
      this.scheduleSave();
      return updated;
    } else {
      const newSession: DBSession = {
        id: session.id,
        userId: session.userId,
        userEmail: session.userEmail.toLowerCase(),
        title: session.title || "New Discussion",
        personality: session.personality || "default",
        createdAt: session.createdAt || now,
        updatedAt: session.updatedAt || now,
      };
      this.data.sessions.push(newSession);
      this.scheduleSave();
      return newSession;
    }
  }

  public updateSessionTitle(sessionId: string, newTitle: string): boolean {
    const session = this.getSessionById(sessionId);
    if (!session) return false;
    session.title = newTitle.trim();
    session.updatedAt = Date.now();
    this.scheduleSave();
    return true;
  }

  public deleteSession(sessionId: string, userIdOrEmail: string): boolean {
    const lower = userIdOrEmail.toLowerCase();
    const session = this.data.sessions.find(
      (s) => s.id === sessionId && (s.userId === userIdOrEmail || s.userEmail.toLowerCase() === lower)
    );
    if (!session) return false;

    this.data.sessions = this.data.sessions.filter((s) => s.id !== sessionId);
    this.data.messages = this.data.messages.filter((m) => m.sessionId !== sessionId);
    this.scheduleSave();
    return true;
  }

  public clearUserSessions(userIdOrEmail: string) {
    const lower = userIdOrEmail.toLowerCase();
    const userSessionIds = new Set(
      this.data.sessions
        .filter((s) => s.userId === userIdOrEmail || s.userEmail.toLowerCase() === lower)
        .map((s) => s.id)
    );

    this.data.sessions = this.data.sessions.filter((s) => !userSessionIds.has(s.id));
    this.data.messages = this.data.messages.filter((m) => !userSessionIds.has(m.sessionId));
    this.scheduleSave();
  }

  // --- MESSAGES OPERATIONS ---
  public getSessionMessages(sessionId: string): DBMessage[] {
    return this.data.messages
      .filter((m) => m.sessionId === sessionId)
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  public saveMessage(message: {
    id: string;
    sessionId: string;
    userId: string;
    role: "user" | "assistant";
    content: string;
    timestamp: string;
    attachments?: DBMessageAttachment[];
    mode?: string;
  }): DBMessage {
    const newMsg: DBMessage = {
      id: message.id,
      sessionId: message.sessionId,
      userId: message.userId,
      role: message.role,
      content: message.content,
      timestamp: message.timestamp,
      attachments: message.attachments,
      mode: message.mode,
      createdAt: Date.now(),
    };

    this.data.messages.push(newMsg);
    this.scheduleSave();
    return newMsg;
  }

  public syncSessionMessages(sessionId: string, userId: string, messages: any[]): void {
    if (!sessionId || !Array.isArray(messages)) return;
    // Replace messages for session while preserving exact chronological order
    this.data.messages = this.data.messages.filter((m) => m.sessionId !== sessionId);
    const baseTime = Date.now();
    messages.forEach((m, index) => {
      if (!m || typeof m !== "object") return;
      this.data.messages.push({
        id: typeof m.id === "string" && m.id ? m.id : `msg_${baseTime}_${index}_${Math.random().toString(36).substring(2, 6)}`,
        sessionId,
        userId,
        role: m.role === "user" ? "user" : "assistant",
        content: typeof m.content === "string" ? m.content : String(m.content ?? ""),
        timestamp: typeof m.timestamp === "string" && m.timestamp ? m.timestamp : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        attachments: Array.isArray(m.attachments) ? m.attachments : undefined,
        mode: typeof m.mode === "string" ? m.mode : undefined,
        createdAt: baseTime + index,
      });
    });
    this.scheduleSave();
  }

  // --- SETTINGS OPERATIONS ---
  public createDefaultSettings(userId: string): DBUserSettings {
    const existing = this.data.settings.find((s) => s.userId === userId);
    if (existing) return existing;

    const defaultSettings: DBUserSettings = {
      userId,
      theme: "light",
      defaultPersonality: "default",
      autoSpeech: false,
      enterToSend: true,
      speechRate: 1.0,
    };
    this.data.settings.push(defaultSettings);
    this.scheduleSave();
    return defaultSettings;
  }

  public getUserSettings(userId: string): DBUserSettings {
    const settings = this.data.settings.find((s) => s.userId === userId);
    if (!settings) {
      return this.createDefaultSettings(userId);
    }
    return settings;
  }

  public saveUserSettings(userId: string, updates: Partial<DBUserSettings>): DBUserSettings {
    const current = this.getUserSettings(userId);
    const updated: DBUserSettings = {
      ...current,
      ...updates,
      userId,
    };

    const index = this.data.settings.findIndex((s) => s.userId === userId);
    if (index >= 0) {
      this.data.settings[index] = updated;
    } else {
      this.data.settings.push(updated);
    }
    this.scheduleSave();
    return updated;
  }

  // --- ADMIN & ANALYTICS ---
  public getAdminStats() {
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;

    const activeUsers24h = this.data.users.filter((u) => {
      if (!u.lastLoginAt) return false;
      const t = new Date(u.lastLoginAt).getTime();
      return t >= oneDayAgo;
    }).length;

    const recentUsers = this.data.users
      .slice(-10)
      .reverse()
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        createdAt: u.createdAt,
        conversationsCount: this.data.sessions.filter(
          (s) => s.userId === u.id || s.userEmail.toLowerCase() === u.email.toLowerCase()
        ).length,
      }));

    const recentConversations = this.data.sessions
      .slice(-10)
      .reverse()
      .map((s) => ({
        id: s.id,
        title: s.title,
        userEmail: s.userEmail,
        updatedAt: s.updatedAt,
        personality: s.personality || "default",
        messageCount: this.data.messages.filter((m) => m.sessionId === s.id).length,
      }));

    return {
      totalUsers: this.data.users.length,
      activeUsers24h: Math.max(activeUsers24h, 1),
      totalConversations: this.data.sessions.length,
      totalMessages: this.data.messages.length,
      serverUptime: Math.floor((now - this.data.serverStartTime) / 1000),
      recentUsers,
      recentConversations,
    };
  }

  public logAudit(event: string, userId?: string, details?: string) {
    this.data.auditLogs.push({
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      event,
      userId,
      details,
    });
    if (this.data.auditLogs.length > 500) {
      this.data.auditLogs = this.data.auditLogs.slice(-400);
    }
  }
}

export const db = new Database();
