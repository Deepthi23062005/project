import { Router } from "express";
import { Types } from "mongoose";
import { isTrustedFrontendOrigin } from "../config";
import { requireAuthenticated, requireRole } from "../middleware/auth";
import Department from "../models/Department";
import User from "../models/User";
import { matchDepartments } from "../lib/departmentMatching";

const router = Router();

function publicDepartment(department: any, includeUnverified = false) {
  const result = department.toObject ? department.toObject() : { ...department };
  const verified = Boolean(result.contactVerifiedAt && result.contactVerificationEvidence?.trim());
  const jurisdictionVerified = Boolean(
    result.jurisdictionVerifiedAt && result.jurisdictionVerificationEvidence?.trim()
  );
  delete result.contactVerifiedBy;
  delete result.jurisdictionVerifiedBy;
  delete result.authorizedOfficers;
  if (!includeUnverified) delete result.contactVerificationEvidence;
  if (!includeUnverified) delete result.jurisdictionVerificationEvidence;
  if (!verified && !includeUnverified) {
    delete result.officialWebsite;
    delete result.contactPhone;
    delete result.contactEmail;
  }
  return { ...result, contactDetailsVerified: verified, jurisdictionVerified };
}

function parseDepartmentInput(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const allowedFields = new Set([
    "name", "authorityName", "state", "district", "cityTaluk", "jurisdiction",
    "categories", "officialWebsite", "contactPhone", "contactEmail", "active", "isDemonstration",
  ]);
  if (Object.keys(body).some((key) => !allowedFields.has(key))) return null;

  const textLimits = {
    name: 120,
    authorityName: 160,
    state: 100,
    district: 100,
    cityTaluk: 100,
    jurisdiction: 300,
  } as const;
  for (const [field, limit] of Object.entries(textLimits)) {
    if (typeof body[field] !== "string" || !body[field].trim() || body[field].length > limit) return null;
  }
  if (
    !Array.isArray(body.categories) ||
    body.categories.length === 0 ||
    body.categories.length > 30 ||
    body.categories.some((category) =>
      typeof category !== "string" || !category.trim() || category.trim().length > 50
    )
  ) return null;

  const officialWebsite = body.officialWebsite === undefined ? "" : body.officialWebsite;
  const contactPhone = body.contactPhone === undefined ? "" : body.contactPhone;
  const contactEmail = body.contactEmail === undefined ? "" : body.contactEmail;
  if (
    typeof officialWebsite !== "string" ||
    officialWebsite.length > 300 ||
    (officialWebsite !== "" && (() => {
      try {
        const url = new URL(officialWebsite);
        return url.protocol !== "http:" && url.protocol !== "https:";
      } catch {
        return true;
      }
    })()) ||
    typeof contactPhone !== "string" ||
    contactPhone.length > 30 ||
    (contactPhone !== "" && !/^[+()\d\s.-]{5,30}$/.test(contactPhone)) ||
    typeof contactEmail !== "string" ||
    contactEmail.length > 254 ||
    (contactEmail !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))
  ) return null;
  if (body.active !== undefined && typeof body.active !== "boolean") return null;
  if (body.isDemonstration !== undefined && typeof body.isDemonstration !== "boolean") return null;

  return {
    name: String(body.name).trim(),
    authorityName: String(body.authorityName).trim(),
    state: String(body.state).trim(),
    district: String(body.district).trim(),
    cityTaluk: String(body.cityTaluk).trim(),
    jurisdiction: String(body.jurisdiction).trim(),
    categories: [...new Set(body.categories.map((category: string) => category.trim()))],
    officialWebsite: officialWebsite.trim(),
    contactPhone: contactPhone.trim(),
    contactEmail: contactEmail.trim().toLowerCase(),
    ...(body.active === undefined ? {} : { active: body.active }),
    ...(body.isDemonstration === undefined ? {} : { isDemonstration: body.isDemonstration }),
  };
}

function validObjectId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);
}

router.get("/departments", requireAuthenticated, async (req, res) => {
  const filter = req.authenticatedUserRole === "admin" ? {} : { active: true };
  const departments = await Department.find(filter).sort({ state: 1, district: 1, cityTaluk: 1, name: 1 }).lean();
  res.json({
    message: "Department directory loaded.",
    departments: departments.map((department) => publicDepartment(department, req.authenticatedUserRole === "admin")),
  });
});

router.get("/departments/recommendation", requireAuthenticated, requireRole("citizen", "admin"), async (req, res) => {
  if (
    (req.query.category !== undefined && typeof req.query.category !== "string") ||
    (req.query.location !== undefined && typeof req.query.location !== "string")
  ) {
    res.status(400).json({ message: "Provide one category and one location." });
    return;
  }
  const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
  const location = typeof req.query.location === "string" ? req.query.location.trim() : "";
  if (category.length > 50 || location.length > 200) {
    res.status(400).json({ message: "Category or location is too long." });
    return;
  }
  if (!category || !location) {
    res.json({ message: "Enter a category and location to see jurisdiction-matched departments.", suggestions: [] });
    return;
  }

  const departments = await Department.find({ active: true }).lean();
  const suggestions = matchDepartments(category, location, departments).map(({ department, reason }) => ({
    department: publicDepartment(department),
    reason,
  }));
  res.json({
    message: suggestions.length ? "Jurisdiction-matched departments loaded." : "No configured department matched this category and location.",
    suggestions,
  });
});

router.post("/departments", requireAuthenticated, requireRole("admin"), async (req, res) => {
  if (!isTrustedFrontendOrigin(req.get("origin"))) {
    res.status(403).json({ message: "The request origin could not be verified." });
    return;
  }
  const departmentInput = parseDepartmentInput(req.body);
  if (!departmentInput) {
    res.status(400).json({ message: "Provide valid department, authority, jurisdiction, categories, and optional website/contact details." });
    return;
  }
  const department = await Department.create(departmentInput);
  res.status(201).json({ message: "Department added to the directory. Contact details remain unverified.", department: publicDepartment(department, true) });
});

router.patch("/departments/:id", requireAuthenticated, requireRole("admin"), async (req, res) => {
  if (!isTrustedFrontendOrigin(req.get("origin"))) {
    res.status(403).json({ message: "The request origin could not be verified." });
    return;
  }
  if (!validObjectId(req.params.id)) {
    res.status(400).json({ message: "Invalid department ID." });
    return;
  }
  const departmentInput = parseDepartmentInput(req.body);
  if (!departmentInput) {
    res.status(400).json({ message: "Provide valid department details." });
    return;
  }
  const department = await Department.findByIdAndUpdate(
    req.params.id,
    { $set: {
      ...departmentInput,
      contactVerifiedAt: null,
      contactVerifiedBy: null,
      contactVerificationEvidence: null,
      jurisdictionVerifiedAt: null,
      jurisdictionVerifiedBy: null,
      jurisdictionVerificationEvidence: null,
    } },
    { new: true, runValidators: true }
  );
  if (!department) {
    res.status(404).json({ message: "Department not found." });
    return;
  }
  await User.updateMany(
    { role: "officer", departmentId: department._id },
    { $set: { dept: department.name } }
  );
  res.json({ message: "Department updated. Contact details must be verified again.", department: publicDepartment(department, true) });
});

router.post("/departments/:id/verify-contact", requireAuthenticated, requireRole("admin"), async (req, res) => {
  if (!isTrustedFrontendOrigin(req.get("origin"))) {
    res.status(403).json({ message: "The request origin could not be verified." });
    return;
  }
  if (
    !validObjectId(req.params.id) ||
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).length !== 1 ||
    typeof req.body.evidence !== "string" ||
    req.body.evidence.trim().length < 8 ||
    req.body.evidence.trim().length > 500
  ) {
    res.status(400).json({ message: "Provide a valid department ID and verification evidence of 8 to 500 characters." });
    return;
  }
  const department = await Department.findById(req.params.id);
  if (!department) {
    res.status(404).json({ message: "Department not found." });
    return;
  }
  if (department.isDemonstration) {
    res.status(409).json({ message: "Demonstration records cannot be verified. Replace the sample record with verified jurisdiction information first." });
    return;
  }
  if (!department.officialWebsite && !department.contactPhone && !department.contactEmail) {
    res.status(409).json({ message: "Add official contact details or a website before verifying this record." });
    return;
  }
  department.contactVerifiedAt = new Date();
  department.contactVerifiedBy = new Types.ObjectId(req.authenticatedUserId);
  department.contactVerificationEvidence = req.body.evidence.trim();
  await department.save();
  res.json({ message: "Department contact details marked verified.", department: publicDepartment(department, true) });
});

router.post("/departments/:id/verify-jurisdiction", requireAuthenticated, requireRole("admin"), async (req, res) => {
  if (!isTrustedFrontendOrigin(req.get("origin"))) {
    res.status(403).json({ message: "The request origin could not be verified." });
    return;
  }
  if (
    !validObjectId(req.params.id) ||
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).length !== 1 ||
    typeof req.body.evidence !== "string" ||
    req.body.evidence.trim().length < 8 ||
    req.body.evidence.trim().length > 500
  ) {
    res.status(400).json({ message: "Provide a valid department ID and jurisdiction evidence of 8 to 500 characters." });
    return;
  }
  const department = await Department.findById(req.params.id);
  if (!department) {
    res.status(404).json({ message: "Department not found." });
    return;
  }
  if (department.isDemonstration) {
    res.status(409).json({ message: "Demonstration records cannot be verified as real jurisdictions." });
    return;
  }
  if (!department.active) {
    res.status(409).json({ message: "Activate the department before verifying its jurisdiction." });
    return;
  }
  department.jurisdictionVerifiedAt = new Date();
  department.jurisdictionVerifiedBy = new Types.ObjectId(req.authenticatedUserId);
  department.jurisdictionVerificationEvidence = req.body.evidence.trim();
  await department.save();
  res.json({ message: "Department jurisdiction marked verified.", department: publicDepartment(department, true) });
});

export default router;
