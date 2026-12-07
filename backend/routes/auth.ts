// ------------------------------------------------------------
// routes/auth.ts
// Contains signup, login, logout, profile, self-deletion, and admin account-management API routes.
// ------------------------------------------------------------

import { createHmac, timingSafeEqual } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { isTrustedFrontendOrigin } from "../config";
import { getActiveOfficerContext } from "../lib/officerAccess";
import Department from "../models/Department";
import User from "../models/User";
import type { ApiResponse, LoginBody, ProfileUpdateBody, SignupBody } from "../../shared/types";

const router = Router();
const sessionCookieName = "vv_session";
const sessionDurationMs = 8 * 60 * 60 * 1000;
const sessionSecret = process.env.SESSION_SECRET;
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};

declare global {
  namespace Express {
    interface Request {
      authenticatedUserId?: string;
    }
  }
}

function isAuthConfigured(): boolean {
  return Boolean(sessionSecret && sessionSecret.length >= 32);
}

function createSessionToken(userId: string): string {
  if (!sessionSecret) throw new Error("SESSION_SECRET is not configured.");

  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      exp: Math.floor((Date.now() + sessionDurationMs) / 1000),
    })
  ).toString("base64url");
  const signature = createHmac("sha256", sessionSecret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function getSessionUserId(req: Request): string | null {
  if (!sessionSecret) return null;

  const cookieHeader = req.get("cookie");
  const cookie = cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookieName}=`));
  const token = cookie?.slice(sessionCookieName.length + 1);
  if (!token) return null;

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;

  const expectedSignature = createHmac("sha256", sessionSecret).update(payload).digest();
  const actualSignature = Buffer.from(signature, "base64url");
  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  try {
    const session: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      typeof session === "object" &&
      session !== null &&
      "sub" in session &&
      typeof session.sub === "string" &&
      /^[0-9a-fA-F]{24}$/.test(session.sub) &&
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

async function requireAuthenticated(
  req: Request,
  res: Response<ApiResponse>,
  next: NextFunction
): Promise<void> {
  if (!isAuthConfigured()) {
    res.status(503).json({ message: "Authentication is not configured on the server." });
    return;
  }

  const userId = getSessionUserId(req);
  if (!userId) {
    res.status(401).json({ message: "Please login to continue." });
    return;
  }

  try {
    const user = await User.findById(userId).select("role active").lean();
    if (!user) {
      res.clearCookie(sessionCookieName, cookieOptions);
      res.status(401).json({ message: "Your session is no longer valid. Please login again." });
      return;
    }
    if (user.active === false) {
      res.status(403).json({ message: "This account has been deactivated. Contact an administrator." });
      return;
    }
    if (user.role === "officer" && !(await getActiveOfficerContext(userId))) {
      res.status(403).json({ message: "Your officer account is not linked to an active, verified department jurisdiction." });
      return;
    }

    req.authenticatedUserId = userId;
    next();
  } catch (err) {
    console.error("Authentication error:", err);
    res.status(500).json({ message: "Could not verify your session. Please try again." });
  }
}

async function requireAdmin(
  req: Request,
  res: Response<ApiResponse>,
  next: NextFunction
): Promise<void> {
  if (!isAuthConfigured()) {
    res.status(503).json({ message: "Admin authentication is not configured on the server." });
    return;
  }

  const userId = getSessionUserId(req);
  if (!userId) {
    res.status(401).json({ message: "Please login to continue." });
    return;
  }

  try {
    const user = await User.findById(userId).select("role active").exec();
    if (!user) {
      res.status(401).json({ message: "Your session is no longer valid. Please login again." });
      return;
    }
    if (user.role !== "admin") {
      res.status(403).json({ message: "Only an authorized admin can manage accounts." });
      return;
    }
    if (user.active === false) {
      res.status(403).json({ message: "This account has been deactivated." });
      return;
    }
    next();
  } catch (err) {
    console.error("Admin authentication error:", err);
    res.status(500).json({ message: "Could not verify admin access. Please try again." });
  }
}

function isProfileUpdateBody(value: unknown): value is ProfileUpdateBody {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;

  const body = value as Record<string, unknown>;
  return (
    Object.keys(body).length === 3 &&
    typeof body.name === "string" &&
    typeof body.email === "string" &&
    typeof body.dept === "string"
  );
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === 11000;
}

// Request<{}, ApiResponse, SignupBody> means:
//   {}          -> no URL params
//   ApiResponse -> the type of data we send back
//   SignupBody  -> the type of data in req.body
// Now TypeScript knows req.body.name exists, and checks what we send in res.json()

// ===================== SIGNUP =====================
router.post(
  "/signup",
  async (req: Request<{}, ApiResponse, Partial<SignupBody>>, res: Response<ApiResponse>) => {
    try {
      // Partial<> = fields might be missing, because the browser could send anything
      const { name, email, dept, password } = req.body;

      // 1. Check that all fields are filled
      if (!name || !email || !dept || !password) {
        res.status(400).json({ message: "Please fill in all fields." });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ message: "Password must be at least 6 characters." });
        return;
      }

      // 2. Check if the email is already registered
      const existingUser = await User.findOne({ email: email.toLowerCase() });
      if (existingUser) {
        res.status(400).json({ message: "This email is already registered. Please login." });
        return;
      }

      // 3. Hash (scramble) the password before saving it
      //    Bun.password is built into Bun - it uses the strong "argon2" algorithm
      const hashedPassword = await Bun.password.hash(password);

      // 4. Save the new user in MongoDB
      const user = await User.create({ name, email, dept, password: hashedPassword });
      // 5. Send a success reply (never send the password back!)
      res.status(201).json({
        message: "Signup successful! You can now login.",
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          dept: user.dept,
          role: "citizen",
          isAdmin: false,
        },
      });
    } catch (err) {
      console.error("Signup error:", err);
      res.status(500).json({ message: "Something went wrong. Please try again." });
    }
  }
);

// ===================== LOGIN =====================
router.post(
  "/login",
  async (req: Request<{}, ApiResponse, Partial<LoginBody>>, res: Response<ApiResponse>) => {
    try {
      const { email, password, loginAs } = req.body;

      // 1. Check that both fields are filled
      if (!email || !password) {
        res.status(400).json({ message: "Please enter email and password." });
        return;
      }
      if (loginAs !== undefined && loginAs !== "officer") {
        res.status(400).json({ message: "The selected sign-in option is invalid." });
        return;
      }
      if (!isAuthConfigured()) {
        res.status(503).json({
          message: "Login is not configured. Set a SESSION_SECRET of at least 32 characters.",
        });
        return;
      }

      // 2. Find the user by email
      const user = await User.findOne({ email: email.toLowerCase() });
      if (!user) {
        res.status(401).json({ message: "Invalid email or password." });
        return;
      }

      // 3. Compare the typed password with the saved hash
      const isMatch = await Bun.password.verify(password, user.password);
      if (!isMatch) {
        res.status(401).json({ message: "Invalid email or password." });
        return;
      }
      if (user.active === false) {
        res.status(403).json({ message: "This account has been deactivated. Contact an administrator." });
        return;
      }
      if (user.role === "officer") {
        if (loginAs !== "officer") {
          res.status(403).json({ message: "Choose Department Officer sign-in to access this account." });
          return;
        }
        if (!(await getActiveOfficerContext(user._id.toString()))) {
          res.status(403).json({ message: "This officer account is not linked to an active, verified department jurisdiction." });
          return;
        }
      } else if (loginAs === "officer") {
        res.status(401).json({ message: "Invalid email or password." });
        return;
      }

      res.cookie(sessionCookieName, createSessionToken(user._id.toString()), {
        ...cookieOptions,
        maxAge: sessionDurationMs,
      });

      // 4. Success!
      res.json({
        message: `Welcome back, ${user.name}!`,
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          dept: user.dept,
          role: user.role,
          isAdmin: user.role === "admin",
          departmentId: user.departmentId?.toString(),
          jurisdiction: user.jurisdiction,
          isDemoAccount: user.isDemoAccount,
          active: user.active,
        },
      });
    } catch (err) {
      console.error("Login error:", err);
      res.status(500).json({ message: "Something went wrong. Please try again." });
    }
  }
);

// ===================== LOGOUT =====================
router.post("/logout", (_req, res: Response<ApiResponse>) => {
  res.clearCookie(sessionCookieName, cookieOptions);
  res.json({ message: "Logged out." });
});

// ===================== PROFILE =====================
router.get("/profile", requireAuthenticated, async (req, res: Response<ApiResponse>) => {
  const userId = req.authenticatedUserId;
  if (!userId) {
    res.status(401).json({ message: "Please login to continue." });
    return;
  }

  try {
    const user = await User.findById(userId).select("_id name email dept role departmentId jurisdiction isDemoAccount active").exec();
    if (!user) {
      res.clearCookie(sessionCookieName, cookieOptions);
      res.status(401).json({ message: "Your account no longer exists. Please login again." });
      return;
    }
    res.json({
      message: "Profile loaded.",
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        dept: user.dept,
        role: user.role,
        isAdmin: user.role === "admin",
        departmentId: user.departmentId?.toString(),
        jurisdiction: user.jurisdiction,
        isDemoAccount: user.isDemoAccount,
        active: user.active,
      },
    });
  } catch (err) {
    console.error("Load profile error:", err);
    res.status(500).json({ message: "Could not load your profile. Please try again." });
  }
});

router.patch(
  "/profile",
  requireAuthenticated,
  async (req: Request<{}, ApiResponse, unknown>, res: Response<ApiResponse>) => {
    const userId = req.authenticatedUserId;
    if (!userId) {
      res.status(401).json({ message: "Please login to continue." });
      return;
    }
    if (!isTrustedFrontendOrigin(req.get("origin"))) {
      res.status(403).json({ message: "The request origin could not be verified." });
      return;
    }
    if (!isProfileUpdateBody(req.body)) {
      res.status(400).json({ message: "Provide only your full name, email, and department." });
      return;
    }

    const name = req.body.name.trim();
    const email = req.body.email.trim().toLowerCase();
    const dept = req.body.dept.trim();
    if (!name || name.length > 100) {
      res.status(400).json({ message: "Full name is required and must be 100 characters or fewer." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      res.status(400).json({ message: "Enter a valid email address." });
      return;
    }
    if (!dept || dept.length > 50) {
      res.status(400).json({ message: "Department is required and must be 50 characters or fewer." });
      return;
    }

    try {
      const existingAccount = await User.findById(userId).select("role dept").lean();
      if (!existingAccount) {
        res.status(401).json({ message: "Your account no longer exists. Please login again." });
        return;
      }
      if (existingAccount.role === "officer" && dept !== existingAccount.dept) {
        res.status(403).json({ message: "Department and jurisdiction are managed by an administrator." });
        return;
      }
      const existingUser = await User.findOne({ email, _id: { $ne: userId } }).select("_id").exec();
      if (existingUser) {
        res.status(409).json({ message: "That email address is already in use." });
        return;
      }

      const updatedUser = await User.findByIdAndUpdate(
        userId,
        { $set: { name, email, dept } },
        { new: true, runValidators: true }
      )
        .select("_id name email dept role departmentId jurisdiction isDemoAccount active")
        .exec();
      if (!updatedUser) {
        res.clearCookie(sessionCookieName, cookieOptions);
        res.status(401).json({ message: "Your account no longer exists. Please login again." });
        return;
      }

      res.json({
        message: "Profile updated successfully.",
        user: {
          id: updatedUser._id.toString(),
          name: updatedUser.name,
          email: updatedUser.email,
          dept: updatedUser.dept,
          role: updatedUser.role,
          isAdmin: updatedUser.role === "admin",
          departmentId: updatedUser.departmentId?.toString(),
          jurisdiction: updatedUser.jurisdiction,
          isDemoAccount: updatedUser.isDemoAccount,
          active: updatedUser.active,
        },
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        res.status(409).json({ message: "That email address is already in use." });
        return;
      }
      if (err instanceof Error && err.name === "ValidationError") {
        res.status(400).json({ message: "Profile details are invalid." });
        return;
      }
      console.error("Update profile error:", err);
      res.status(500).json({ message: "Could not update your profile. Please try again." });
    }
  }
);

// ===================== DELETE CURRENT ACCOUNT =====================
router.delete("/delete-account", requireAuthenticated, async (req, res: Response<ApiResponse>) => {
  const userId = req.authenticatedUserId;
  if (!userId) {
    res.status(401).json({ message: "Please login before deleting your account." });
    return;
  }
  if (!isTrustedFrontendOrigin(req.get("origin"))) {
    res.status(403).json({ message: "The request origin could not be verified." });
    return;
  }

  try {
    const deletedUser = await User.findByIdAndDelete(userId).select("_id role").exec();
    if (!deletedUser) {
      res.clearCookie(sessionCookieName, cookieOptions);
      res.status(404).json({ message: "Your account no longer exists." });
      return;
    }
    if (deletedUser.role === "officer") {
      await Department.updateOne({ authorizedOfficers: deletedUser._id }, { $pull: { authorizedOfficers: deletedUser._id } });
    }

    res.clearCookie(sessionCookieName, cookieOptions);
    res.json({ message: "Your account was deleted successfully." });
  } catch (err) {
    console.error("Delete current account error:", err);
    res.status(500).json({ message: "Could not delete your account. Please try again." });
  }
});

// ===================== ADMIN ACCOUNT MANAGEMENT =====================
router.get("/users", requireAdmin, async (_req, res: Response<ApiResponse>) => {
  try {
    const users = await User.find()
      .select("_id name email dept role")
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      message: "Accounts loaded.",
      users: users.map((user) => ({
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        dept: user.dept,
        role: user.role,
        isAdmin: user.role === "admin",
      })),
    });
  } catch (err) {
    console.error("List users error:", err);
    res.status(500).json({ message: "Could not load accounts. Please try again." });
  }
});

router.patch(
  "/users/:id/role",
  requireAdmin,
  async (req: Request<{ id: string }, ApiResponse, { role?: unknown }>, res: Response<ApiResponse>) => {
    if (!isTrustedFrontendOrigin(req.get("origin"))) {
      res.status(403).json({ message: "The request origin could not be verified." });
      return;
    }
    const { id } = req.params;
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({ message: "Invalid account ID." });
      return;
    }
    if (req.body.role !== "citizen" && req.body.role !== "worker" && req.body.role !== "admin") {
      res.status(400).json({ message: "Role must be citizen, worker, or admin." });
      return;
    }

    try {
      const previousUser = await User.findById(id).select("role departmentId").exec();
      if (!previousUser) {
        res.status(404).json({ message: "That account no longer exists." });
        return;
      }
      const update = previousUser.role === "officer"
        ? { $set: { role: req.body.role, isDemoAccount: false }, $unset: { departmentId: 1, jurisdiction: 1 } }
        : { $set: { role: req.body.role } };
      const user = await User.findByIdAndUpdate(
        id,
        update,
        { new: true, runValidators: true }
      ).select("_id name email dept role").exec();
      if (!user) {
        res.status(404).json({ message: "That account no longer exists." });
        return;
      }
      if (previousUser.role === "officer") {
        await Department.updateOne(
          { authorizedOfficers: previousUser._id },
          { $pull: { authorizedOfficers: previousUser._id } }
        );
      }
      res.json({
        message: "Account role updated.",
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          dept: user.dept,
          role: user.role,
          isAdmin: user.role === "admin",
        },
      });
    } catch (err) {
      console.error("Update role error:", err);
      res.status(500).json({ message: "Could not update the account role." });
    }
  }
);

router.delete(
  "/users/:id",
  requireAdmin,
  async (req: Request<{ id: string }>, res: Response<ApiResponse>) => {
    if (!isTrustedFrontendOrigin(req.get("origin"))) {
      res.status(403).json({ message: "The request origin could not be verified." });
      return;
    }

    const { id } = req.params;
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      res.status(400).json({ message: "Invalid account ID." });
      return;
    }

    try {
      const deletedUser = await User.findByIdAndDelete(id).select("_id role").exec();
      if (!deletedUser) {
        res.status(404).json({ message: "That account no longer exists." });
        return;
      }
      if (deletedUser.role === "officer") {
        await Department.updateOne(
          { authorizedOfficers: deletedUser._id },
          { $pull: { authorizedOfficers: deletedUser._id } }
        );
      }
      res.json({ message: "Account deleted successfully." });
    } catch (err) {
      console.error("Delete user error:", err);
      res.status(500).json({ message: "Could not delete the account. Please try again." });
    }
  }
);

export default router;
