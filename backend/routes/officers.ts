import { Router, type Request, type Response } from "express";
import { Types } from "mongoose";
import { isTrustedFrontendOrigin } from "../config";
import { requireAuthenticated, requireRole } from "../middleware/auth";
import Department from "../models/Department";
import User from "../models/User";
import type { ApiResponse, OfficerAccount } from "../../shared/types";

const router = Router();

function isValidObjectId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);
}

function sameScope(left: string, right: string): boolean {
  return left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toOfficerAccount(
  user: {
    _id: Types.ObjectId;
    name: string;
    email: string;
    dept: string;
    departmentId?: Types.ObjectId | null;
    jurisdiction?: string;
    active?: boolean;
    isDemoAccount?: boolean;
  },
  departmentName = user.dept
): OfficerAccount {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    dept: user.dept,
    role: "officer",
    departmentId: user.departmentId?.toString(),
    jurisdiction: user.jurisdiction ?? "",
    active: user.active !== false,
    isDemoAccount: user.isDemoAccount === true,
    departmentName,
  };
}

async function findVerifiedDepartment(departmentId: string, jurisdiction: string) {
  const department = await Department.findOne({
    _id: departmentId,
    active: true,
    isDemonstration: { $ne: true },
  }).exec();
  if (
    !department ||
    !department.jurisdictionVerifiedAt ||
    !department.jurisdictionVerificationEvidence?.trim() ||
    ![department.cityTaluk, department.district].some((scope) => sameScope(scope, jurisdiction))
  ) {
    return null;
  }
  return department;
}

router.get("/officers", requireAuthenticated, requireRole("admin"), async (_req, res: Response<ApiResponse>) => {
  try {
    const accounts = await User.find({ role: "officer" })
      .select("_id name email dept departmentId jurisdiction active isDemoAccount")
      .sort({ createdAt: -1 })
      .lean();
    const departments = await Department.find({
      _id: { $in: accounts.flatMap((account) => account.departmentId ? [account.departmentId] : []) },
    })
      .select("_id name")
      .lean();
    const departmentNames = new Map(departments.map((department) => [department._id.toString(), department.name]));
    res.json({
      message: "Department officer accounts loaded.",
      officers: accounts.map((account) =>
        toOfficerAccount(
          account,
          account.departmentId ? departmentNames.get(account.departmentId.toString()) ?? account.dept : account.dept
        )
      ),
    });
  } catch (error) {
    console.error("List department officers error:", error);
    res.status(500).json({ message: "Could not load department officer accounts." });
  }
});

router.post(
  "/officers",
  requireAuthenticated,
  requireRole("admin"),
  async (
    req: Request<{}, ApiResponse, {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      departmentId?: unknown;
      jurisdiction?: unknown;
      isDemoAccount?: unknown;
    }>,
    res: Response<ApiResponse>
  ) => {
    if (!isTrustedFrontendOrigin(req.get("origin"))) {
      res.status(403).json({ message: "The request origin could not be verified." });
      return;
    }
    if (
      !isRecord(req.body) ||
      Object.keys(req.body).some((key) =>
        !["name", "email", "password", "departmentId", "jurisdiction", "isDemoAccount"].includes(key)
      )
    ) {
      res.status(400).json({ message: "Provide only name, email, password, department, jurisdiction, and optional demo label." });
      return;
    }
    const { name, email, password, departmentId, jurisdiction, isDemoAccount } = req.body;
    if (
      typeof name !== "string" || !name.trim() || name.trim().length > 100 ||
      typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254 ||
      typeof password !== "string" || password.length < 12 || password.length > 128 ||
      !isValidObjectId(departmentId) ||
      typeof jurisdiction !== "string" || !jurisdiction.trim() || jurisdiction.trim().length > 120 ||
      (isDemoAccount !== undefined && typeof isDemoAccount !== "boolean")
    ) {
      res.status(400).json({ message: "Provide a name, valid email, password of 12 to 128 characters, verified department, jurisdiction, and optional demo label." });
      return;
    }
    if (isDemoAccount === true && process.env.NODE_ENV === "production") {
      res.status(409).json({ message: "Demonstration officer accounts are only allowed outside production." });
      return;
    }

    try {
      const department = await findVerifiedDepartment(departmentId, jurisdiction.trim());
      if (!department) {
        res.status(409).json({ message: "Choose an active, jurisdiction-verified department and one of its configured city/taluk or district scopes." });
        return;
      }
      const normalizedEmail = email.trim().toLowerCase();
      if (await User.exists({ email: normalizedEmail })) {
        res.status(409).json({ message: "That email address is already in use." });
        return;
      }
      const officer = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        dept: department.name,
        password: await Bun.password.hash(password),
        role: "officer",
        departmentId: department._id,
        jurisdiction: jurisdiction.trim(),
        active: true,
        isDemoAccount: isDemoAccount === true,
      });
      if (!department.authorizedOfficers.some((id) => id.toString() === officer._id.toString())) {
        department.authorizedOfficers.push(officer._id);
      }
      await department.save();
      res.status(201).json({
        message: "Department officer account created and authorized for the verified jurisdiction.",
        officers: [toOfficerAccount(officer, department.name)],
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        res.status(409).json({ message: "That email address is already in use." });
        return;
      }
      console.error("Create department officer error:", error);
      res.status(500).json({ message: "Could not create the department officer account." });
    }
  }
);

router.patch(
  "/officers/:id/assignment",
  requireAuthenticated,
  requireRole("admin"),
  async (
    req: Request<{ id: string }, ApiResponse, { departmentId?: unknown; jurisdiction?: unknown }>,
    res: Response<ApiResponse>
  ) => {
    if (!isTrustedFrontendOrigin(req.get("origin"))) {
      res.status(403).json({ message: "The request origin could not be verified." });
      return;
    }
    if (!isRecord(req.body) || Object.keys(req.body).length !== 2 ||
      Object.keys(req.body).some((key) => key !== "departmentId" && key !== "jurisdiction")) {
      res.status(400).json({ message: "Provide only departmentId and jurisdiction." });
      return;
    }
    const { id } = req.params;
    const { departmentId, jurisdiction } = req.body;
    if (
      !isValidObjectId(id) ||
      !isValidObjectId(departmentId) ||
      typeof jurisdiction !== "string" || !jurisdiction.trim() || jurisdiction.trim().length > 120
    ) {
      res.status(400).json({ message: "Provide a valid officer, department, and jurisdiction." });
      return;
    }
    try {
      const officer = await User.findOne({ _id: id, role: "officer" }).exec();
      if (!officer) {
        res.status(404).json({ message: "Department officer account not found." });
        return;
      }
      const department = await findVerifiedDepartment(departmentId, jurisdiction.trim());
      if (!department) {
        res.status(409).json({ message: "Choose an active, jurisdiction-verified department and one of its configured scopes." });
        return;
      }
      const previousDepartmentId = officer.departmentId;
      officer.departmentId = department._id;
      officer.dept = department.name;
      officer.jurisdiction = jurisdiction.trim();
      await officer.save();
      if (previousDepartmentId && previousDepartmentId.toString() !== department._id.toString()) {
        await Department.updateOne(
          { _id: previousDepartmentId },
          { $pull: { authorizedOfficers: officer._id } }
        );
      }
      if (!department.authorizedOfficers.some((id) => id.toString() === officer._id.toString())) {
        department.authorizedOfficers.push(officer._id);
      }
      await department.save();
      res.json({
        message: "Officer department and jurisdiction updated.",
        officers: [toOfficerAccount(officer, department.name)],
      });
    } catch (error) {
      console.error("Update officer assignment error:", error);
      res.status(500).json({ message: "Could not update the officer assignment." });
    }
  }
);

router.patch(
  "/officers/:id/active",
  requireAuthenticated,
  requireRole("admin"),
  async (
    req: Request<{ id: string }, ApiResponse, { active?: unknown }>,
    res: Response<ApiResponse>
  ) => {
    if (!isTrustedFrontendOrigin(req.get("origin"))) {
      res.status(403).json({ message: "The request origin could not be verified." });
      return;
    }
    if (!isRecord(req.body) || Object.keys(req.body).length !== 1 || typeof req.body.active !== "boolean") {
      res.status(400).json({ message: "Provide only the officer active state." });
      return;
    }
    const { id } = req.params;
    if (!isValidObjectId(id) || typeof req.body.active !== "boolean") {
      res.status(400).json({ message: "Provide a valid officer ID and active state." });
      return;
    }
    try {
      const officer = await User.findOne({ _id: id, role: "officer" }).exec();
      if (!officer) {
        res.status(404).json({ message: "Department officer account not found." });
        return;
      }
      if (req.body.active) {
        if (officer.isDemoAccount && process.env.NODE_ENV === "production") {
          res.status(409).json({ message: "Demonstration officer accounts cannot be activated in production." });
          return;
        }
        if (!officer.departmentId || !officer.jurisdiction) {
          res.status(409).json({ message: "Assign the officer to a verified department and jurisdiction before activating the account." });
          return;
        }
        const department = await findVerifiedDepartment(officer.departmentId.toString(), officer.jurisdiction);
        if (!department) {
          res.status(409).json({ message: "The officer's department or jurisdiction is not currently verified." });
          return;
        }
        officer.active = true;
        await officer.save();
        if (!department.authorizedOfficers.some((id) => id.toString() === officer._id.toString())) {
          department.authorizedOfficers.push(officer._id);
        }
        await department.save();
        res.json({
          message: "Officer account activated.",
          officers: [toOfficerAccount(officer, department.name)],
        });
        return;
      }

      officer.active = false;
      await officer.save();
      if (officer.departmentId) {
        await Department.updateOne(
          { _id: officer.departmentId },
          { $pull: { authorizedOfficers: officer._id } }
        );
      }
      res.json({
        message: "Officer account deactivated and access revoked.",
        officers: [toOfficerAccount(officer)],
      });
    } catch (error) {
      console.error("Update officer account state error:", error);
      res.status(500).json({ message: "Could not update the officer account state." });
    }
  }
);

export default router;
