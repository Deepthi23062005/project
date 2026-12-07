import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { getActiveOfficerContext } from "../lib/officerAccess";
import User from "../models/User";

declare global {
  namespace Express {
    interface Request {
      authenticatedUserId?: string;
      authenticatedUserRole?: "citizen" | "worker" | "officer" | "admin";
      authenticatedDepartmentId?: string;
      authenticatedJurisdiction?: string;
    }
  }
}

const sessionCookieName = "vv_session";
const sessionSecret = process.env.SESSION_SECRET;

export function getSessionUserId(req: Request): string | null {
  if (!sessionSecret || sessionSecret.length < 32) return null;
  const cookieHeader = req.get("cookie");
  const cookie = cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookieName}=`));
  const token = cookie?.slice(sessionCookieName.length + 1);
  if (!token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;

  const expected = createHmac("sha256", sessionSecret).update(payload).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    const session: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      typeof session === "object" &&
      session !== null &&
      "sub" in session &&
      typeof session.sub === "string" &&
      "exp" in session &&
      typeof session.exp === "number" &&
      session.exp > Math.floor(Date.now() / 1000)
    ) {
      return session.sub;
    }
  } catch {
    return null;
  }
  return null;
}

export async function requireAuthenticated(req: Request, res: Response, next: NextFunction) {
  const userId = getSessionUserId(req);
  if (!userId) {
    res.status(401).json({ message: "Please login to continue." });
    return;
  }
  const user = await User.findById(userId).select("_id role active").lean();
  if (!user) {
    res.status(401).json({ message: "Your session is no longer valid." });
    return;
  }
  if (user.active === false) {
    res.status(403).json({ message: "This account has been deactivated. Contact an administrator." });
    return;
  }
  if (user.role !== "citizen" && user.role !== "worker" && user.role !== "officer" && user.role !== "admin") {
    res.status(403).json({ message: "Your account role is not recognized. Contact an administrator." });
    return;
  }
  req.authenticatedUserId = userId;
  req.authenticatedUserRole = user.role;
  if (user.role === "officer") {
    const context = await getActiveOfficerContext(userId);
    if (!context) {
      res.status(403).json({ message: "Your officer account is not linked to an active, verified department jurisdiction." });
      return;
    }
    req.authenticatedDepartmentId = context.department._id.toString();
    req.authenticatedJurisdiction = context.officer.jurisdiction;
  }
  next();
}

export function requireRole(...roles: Array<"citizen" | "worker" | "officer" | "admin">) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authenticatedUserRole || !roles.includes(req.authenticatedUserRole)) {
      res.status(403).json({ message: "You are not authorized to perform this action." });
      return;
    }
    next();
  };
}
