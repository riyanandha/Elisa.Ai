import { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { db, DBUser } from "./db";

const JWT_SECRET = process.env.JWT_SECRET || "elisa_jwt_super_secret_key_2026";

export interface TokenPayload {
  userId: string;
  email: string;
  role: "user" | "admin";
  exp: number;
}

export function generateToken(user: DBUser): string {
  const payload: TokenPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
  };
  const str = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", JWT_SECRET).update(str).digest("base64url");
  return `${str}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const [str, signature] = token.split(".");
    if (!str || !signature) return null;

    const expectedSignature = crypto.createHmac("sha256", JWT_SECRET).update(str).digest("base64url");
    if (signature !== expectedSignature) return null;

    const payload: TokenPayload = JSON.parse(Buffer.from(str, "base64url").toString("utf-8"));
    if (payload.exp && Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: DBUser;
  userId?: string;
}

export function getAuthenticatedUser(req: Request): DBUser | null {
  const authHeader = req.headers.authorization;
  let token: string | undefined;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  } else if (typeof req.query?.token === "string") {
    token = req.query.token;
  } else if (req.headers["x-user-email"]) {
    // Fallback for simple email authentication
    const email = String(req.headers["x-user-email"]).trim();
    const user = db.findUserByEmail(email);
    if (user) return user;
  }

  if (token) {
    const payload = verifyToken(token);
    if (payload?.userId) {
      const user = db.findUserById(payload.userId);
      if (user) return user;
    }
  }

  // Fallback: check body email if provided
  if (req.body?.userEmail) {
    const user = db.findUserByEmail(String(req.body.userEmail));
    if (user) return user;
  }

  return null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: "Authentication required. Please sign in." });
  }
  req.user = user;
  req.userId = user.id;
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: "Authentication required." });
  }
  if (user.role !== "admin") {
    return res.status(403).json({ error: "Access denied. Administrator privileges required." });
  }
  req.user = user;
  req.userId = user.id;
  next();
}

export function optionalAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const user = getAuthenticatedUser(req);
  if (user) {
    req.user = user;
    req.userId = user.id;
  }
  next();
}
