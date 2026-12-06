import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { extname, join } from "node:path";
import { Types } from "mongoose";
import { Router, type Request, type Response } from "express";
import multer from "multer";
import User from "../models/User";
import Asset from "../models/Asset";
import Complaint from "../models/Complaint";
import { requireAuthenticated, requireRole } from "../middleware/auth";
import { isTrustedFrontendOrigin } from "../config";

const router = Router();
const uploadDirectory = join(process.cwd(), "uploads");
if (!existsSync(uploadDirectory)) mkdirSync(uploadDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, file, callback) => {
    const allowed = new Map([["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"]]);
    callback(null, `${Date.now()}-${randomUUID()}${allowed.get(file.mimetype) ?? extname(file.originalname).toLowerCase()}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(new Error("Only JPEG, PNG, and WebP photographs are allowed."));
      return;
    }
    callback(null, true);
  },
});

function publicComplaint(item: any) {
  const complaint = item.toObject ? item.toObject() : { ...item };
  const supportCount = complaint.supporters?.length ?? 0;
  delete complaint.supporters;
  return { ...complaint, supportCount };
}

function validObjectId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);
}

async function hasValidImageSignature(file: Express.Multer.File): Promise<boolean> {
  const image = await readFile(file.path);
  if (file.mimetype === "image/jpeg") {
    return image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff;
  }
  if (file.mimetype === "image/png") {
    return image.length >= 8 && image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  return file.mimetype === "image/webp" &&
    image.length >= 12 &&
    image.toString("ascii", 0, 4) === "RIFF" &&
    image.toString("ascii", 8, 12) === "WEBP";
}

function discardUploads(files: Express.Multer.File[]): void {
  for (const file of files) unlinkSync(file.path);
}

const assetConditions = ["Good", "Needs Attention", "Damaged", "Out of Service"] as const;

function parseAssetInput(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const textFields = ["name", "assetId", "category", "location", "description"] as const;
  if (textFields.some((field) => typeof body[field] !== "string" || !body[field].trim())) return null;
  if (textFields.some((field) => String(body[field]).length > ({ name: 120, assetId: 50, category: 50, location: 200, description: 1000 }[field]))) return null;
  if (body.condition !== undefined && !assetConditions.includes(body.condition as typeof assetConditions[number])) return null;
  if (body.active !== undefined && typeof body.active !== "boolean") return null;

  const parseDate = (date: unknown, clearable = false): Date | null | undefined | false => {
    if (date === undefined) return undefined;
    if (date === "") return clearable ? null : undefined;
    if (typeof date !== "string" && !(date instanceof Date)) return false;
    const parsed = new Date(date);
    return Number.isNaN(parsed.getTime()) ? false : parsed;
  };
  const registrationDate = parseDate(body.registrationDate);
  const installationDate = parseDate(body.installationDate, true);
  if (registrationDate === null || registrationDate === false || installationDate === false) return null;

  let coordinates: { latitude: number; longitude: number } | null | undefined;
  if (body.coordinates === null) {
    coordinates = null;
  } else if (body.coordinates !== undefined) {
    if (!body.coordinates || typeof body.coordinates !== "object" || Array.isArray(body.coordinates)) return null;
    const point = body.coordinates as Record<string, unknown>;
    if (
      typeof point.latitude !== "number" || !Number.isFinite(point.latitude) || point.latitude < -90 || point.latitude > 90 ||
      typeof point.longitude !== "number" || !Number.isFinite(point.longitude) || point.longitude < -180 || point.longitude > 180
    ) return null;
    coordinates = { latitude: point.latitude, longitude: point.longitude };
  }

  return {
    name: String(body.name).trim(),
    assetId: String(body.assetId).trim().toUpperCase(),
    category: String(body.category).trim(),
    location: String(body.location).trim(),
    description: String(body.description).trim(),
    ...(registrationDate ? { registrationDate } : {}),
    ...(installationDate !== undefined ? { installationDate } : {}),
    ...(coordinates !== undefined ? { coordinates } : {}),
    condition: (body.condition ?? "Good") as typeof assetConditions[number],
    active: body.active === undefined ? true : body.active as boolean,
  };
}

const unresolvedStatuses = ["Submitted", "Assigned", "In Progress", "Awaiting Verification", "Reopened"] as const;

function descriptionSimilarity(left: string, right: string): number {
  const words = (value: string) => new Set(value.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  const leftWords = words(left);
  const rightWords = words(right);
  if (!leftWords.size || !rightWords.size) return 0;
  const intersection = [...leftWords].filter((word) => rightWords.has(word)).length;
  return intersection / new Set([...leftWords, ...rightWords]).size;
}

router.post("/complaints/duplicates", requireAuthenticated, requireRole("citizen"), async (req, res) => {
  const body = req.body as Record<string, unknown> | null;
  const textLimits = { title: 120, description: 2000, category: 50, location: 200 };
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    res.status(400).json({ message: "Provide valid complaint details." });
    return;
  }
  for (const [field, limit] of Object.entries(textLimits)) {
    if (typeof body[field] !== "string" || !body[field].trim() || body[field].length > limit) {
      res.status(400).json({ message: "Provide a valid title, description, category, and location." });
      return;
    }
  }
  if (body.assetId !== undefined && (typeof body.assetId !== "string" || body.assetId.length > 50)) {
    res.status(400).json({ message: "Asset ID is invalid." });
    return;
  }

  const assetCode = typeof body.assetId === "string" && body.assetId.trim()
    ? body.assetId.trim().toUpperCase()
    : undefined;
  const asset = assetCode ? await Asset.findOne({ assetId: assetCode, active: true }).lean() : null;
  if (assetCode && !asset) {
    res.status(404).json({ message: "Asset not found or inactive." });
    return;
  }
  const category = asset?.category ?? String(body.category).trim();
  const location = asset?.location ?? String(body.location).trim();
  const locationPattern = `^${location.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
  const candidates = await Complaint.find({
    status: { $in: unresolvedStatuses },
    category,
    ...(assetCode ? { assetCode } : { location: { $regex: locationPattern, $options: "i" } }),
  })
    .select("_id title description category location status createdAt supporters")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  const submittedText = `${String(body.title).trim()} ${String(body.description).trim()}`;
  const possibleDuplicates = candidates
    .map((complaint) => ({
      complaint,
      similarity: descriptionSimilarity(submittedText, `${complaint.title} ${complaint.description}`),
    }))
    .filter(({ similarity }) => similarity >= (assetCode ? 0.12 : 0.24))
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, 5)
    .map(({ complaint, similarity }) => ({
      _id: complaint._id,
      title: complaint.title,
      category: complaint.category,
      location: complaint.location,
      status: complaint.status,
      createdAt: complaint.createdAt,
      supportCount: complaint.supporters?.length ?? 0,
      similarity: Math.round(similarity * 100),
    }));

  res.json({ message: "Possible matching complaints loaded.", possibleDuplicates });
});

router.post("/complaints/:id/support", requireAuthenticated, requireRole("citizen"), async (req, res) => {
  const { id } = req.params;
  if (!validObjectId(id)) {
    res.status(400).json({ message: "Invalid complaint ID." });
    return;
  }
  const complaint = await Complaint.findOneAndUpdate(
    {
      _id: id,
      citizen: { $ne: req.authenticatedUserId },
      status: { $in: unresolvedStatuses },
      supporters: { $ne: req.authenticatedUserId },
    },
    { $addToSet: { supporters: req.authenticatedUserId } },
    { new: true, runValidators: true }
  );
  if (!complaint) {
    res.status(409).json({ message: "This complaint cannot be supported by your account." });
    return;
  }
  res.json({ message: "Your support was added to the existing issue.", complaint: publicComplaint(complaint) });
});

router.get("/assets", requireAuthenticated, requireRole("admin", "worker", "citizen"), async (req, res) => {
  const filter = req.authenticatedUserRole === "admin" ? {} : { active: true };
  const assets = await Asset.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ message: "Assets loaded.", assets });
});

router.get("/assets/:assetId", requireAuthenticated, async (req, res) => {
  const filter = { assetId: String(req.params.assetId).trim().toUpperCase() };
  const asset = await Asset.findOne(req.authenticatedUserRole === "admin" ? filter : { ...filter, active: true }).lean();
  if (!asset) {
    res.status(404).json({ message: "Asset not found." });
    return;
  }
  res.json({ message: "Asset loaded.", asset });
});

router.get("/public/assets/:assetId", async (req, res) => {
  const asset = await Asset.findOne({
    assetId: String(req.params.assetId).trim().toUpperCase(),
    active: true,
  }).select("assetId name category location description installationDate coordinates condition").lean();
  if (!asset) {
    res.status(404).json({ message: "Asset not found or inactive." });
    return;
  }
  res.json({ message: "Asset loaded.", asset });
});

router.post("/assets", requireAuthenticated, requireRole("admin"), async (req, res) => {
  if (!isTrustedFrontendOrigin(req.get("origin"))) {
    res.status(403).json({ message: "The request origin could not be verified." });
    return;
  }
  const assetInput = parseAssetInput(req.body);
  if (!assetInput) {
    res.status(400).json({ message: "Provide valid asset name, ID, category, location, description, dates, and coordinates." });
    return;
  }
  try {
    const asset = await Asset.create(assetInput);
    res.status(201).json({ message: "Asset registered.", asset });
  } catch (err: any) {
    if (err?.code === 11000) {
      res.status(409).json({ message: "That asset ID is already in use." });
      return;
    }
    res.status(400).json({ message: "Asset details are invalid." });
  }
});

router.patch("/assets/:assetId", requireAuthenticated, requireRole("admin"), async (req, res) => {
  if (!isTrustedFrontendOrigin(req.get("origin"))) {
    res.status(403).json({ message: "The request origin could not be verified." });
    return;
  }
  const assetInput = parseAssetInput(req.body);
  if (!assetInput) {
    res.status(400).json({ message: "Provide valid asset details, condition, dates, and coordinates." });
    return;
  }
  try {
    const asset = await Asset.findOneAndUpdate(
      { assetId: String(req.params.assetId).trim().toUpperCase() },
      assetInput,
      { new: true, runValidators: true }
    );
    if (!asset) {
      res.status(404).json({ message: "Asset not found." });
      return;
    }
    res.json({ message: "Asset updated.", asset });
  } catch (err: any) {
    if (err?.code === 11000) {
      res.status(409).json({ message: "That asset ID is already in use." });
      return;
    }
    res.status(400).json({ message: "Asset details are invalid." });
  }
});

router.post(
  "/complaints",
  requireAuthenticated,
  requireRole("citizen"),
  upload.single("photograph"),
  async (req: Request, res: Response) => {
    const { title, description, category, assetId, location } = req.body;
    if ([title, description, category, location].some((value) => typeof value !== "string" || !value.trim())) {
      res.status(400).json({ message: "Title, description, category, and location are required." });
      return;
    }
    if (!req.file) {
      res.status(400).json({ message: "A valid problem photograph is required." });
      return;
    }
    if (!(await hasValidImageSignature(req.file))) {
      unlinkSync(req.file.path);
      res.status(400).json({ message: "The uploaded file is not a valid JPEG, PNG, or WebP photograph." });
      return;
    }
    const actorId = req.authenticatedUserId!;
    const assetCode = typeof assetId === "string" && assetId.trim() ? assetId.trim().toUpperCase() : undefined;
    let asset = null;
    if (assetCode) asset = await Asset.findOne({ assetId: assetCode, active: true }).lean();
    if (assetCode && !asset) {
      unlinkSync(req.file.path);
      res.status(404).json({ message: "Asset not found or inactive." });
      return;
    }
    const complaintCategory = asset?.category ?? category.trim();
    const complaintLocation = asset?.location ?? location.trim();

    const unresolved = await Complaint.find({
      status: { $nin: ["Verified", "Closed"] },
      $or: [
        ...(assetCode ? [{ assetCode }] : []),
        ...(complaintLocation ? [{ location: { $regex: `^${complaintLocation.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }] : []),
      ],
      category: complaintCategory,
    }).sort({ createdAt: -1 }).limit(5).lean();

    const photoUrl = `/uploads/${req.file.filename}`;
    const complaint = await Complaint.create({
      title: title.trim(),
      description: description.trim(),
      category: complaintCategory,
      assetCode,
      asset: asset?._id,
      location: complaintLocation,
      photograph: photoUrl,
      citizen: actorId,
      history: [{ status: "Submitted", actorId, note: "Complaint submitted" }],
    });
    res.status(201).json({
      message: unresolved.length ? "Complaint submitted. A possible duplicate was found." : "Complaint submitted successfully.",
      complaint: publicComplaint(complaint),
      possibleDuplicates: unresolved.map((item) => ({
        _id: item._id,
        title: item.title,
        category: item.category,
        location: item.location,
        status: item.status,
        createdAt: item.createdAt,
        supportCount: item.supporters?.length ?? 0,
      })),
    });
  }
);

router.get("/complaints", requireAuthenticated, async (req, res) => {
  const role = req.authenticatedUserRole;
  const query: any = {};
  if (role === "citizen") query.citizen = req.authenticatedUserId;
  if (role === "worker") query.worker = req.authenticatedUserId;
  const complaints = await Complaint.find(query).populate("citizen worker", "name email role").sort({ createdAt: -1 }).lean();
  res.json({
    message: "Complaints loaded.",
    complaints: complaints.map((item) => {
      const { supporters, ...privateSafeComplaint } = item;
      return { ...privateSafeComplaint, supportCount: supporters?.length ?? 0 };
    }),
  });
});

router.get("/notifications", requireAuthenticated, async (req, res) => {
  const role = req.authenticatedUserRole;
  const query: Record<string, unknown> = {};
  if (role === "citizen") query.citizen = req.authenticatedUserId;
  if (role === "worker") query.worker = req.authenticatedUserId;
  const complaints = await Complaint.find(query)
    .select("_id title history")
    .sort({ updatedAt: -1 })
    .limit(150)
    .lean();
  const notifications = complaints
    .flatMap((complaint) =>
      complaint.history.map((entry) => ({
        id: `${complaint._id}:${entry._id}`,
        complaintId: complaint._id,
        complaintTitle: complaint.title,
        status: entry.status,
        message: entry.note,
        createdAt: entry.at,
      }))
    )
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, 100);
  res.json({ message: "Complaint updates loaded.", notifications });
});

router.get("/heatmap", requireAuthenticated, async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
  const severity = typeof req.query.severity === "string" ? req.query.severity.trim().toLowerCase() : "";

  const complaintFilter: Record<string, unknown> = {};
  if (category) complaintFilter.category = category;
  if (status) complaintFilter.status = status;
  if (severity === "high") complaintFilter.priority = { $in: ["Critical", "High"] };
  if (severity === "medium") complaintFilter.priority = "Medium";
  if (severity === "low") complaintFilter.priority = "Low";

  const complaints = await Complaint.find(complaintFilter)
    .select("_id title category location status priority asset assetCode createdAt")
    .sort({ createdAt: -1 })
    .lean();

  if (complaints.length === 0) {
    res.json({
      message: "No complaint records match the heatmap filters.",
      heatmap: { zones: [], categories: [], statuses: [], unpositionedCount: 0, positionedCount: 0 },
    });
    return;
  }

  const assetIds = complaints
    .map((complaint) => complaint.asset)
    .filter((asset): asset is Types.ObjectId => Boolean(asset));
  const assetCodes = complaints
    .map((complaint) => complaint.assetCode)
    .filter((assetCode): assetCode is string => Boolean(assetCode));

  const assets = assetIds.length || assetCodes.length
    ? await Asset.find({
        active: true,
        $or: [
          ...(assetIds.length ? [{ _id: { $in: assetIds } }] : []),
          ...(assetCodes.length ? [{ assetId: { $in: assetCodes } }] : []),
        ],
      })
      .select("assetId name category location coordinates")
      .lean()
    : [];

  const assetById = new Map(assets.map((asset) => [asset._id.toString(), asset]));
  const assetByCode = new Map(assets.map((asset) => [asset.assetId, asset]));
  const grouped = new Map<string, {
    key: string;
    latitude: number;
    longitude: number;
    latitudeTotal: number;
    longitudeTotal: number;
    complaints: Array<{
      id: string;
      title: string;
      category: string;
      location: string;
      status: string;
      priority: string;
      createdAt: Date;
    }>;
  }>();
  let unpositionedCount = 0;

  for (const complaint of complaints) {
    const linkedAsset = complaint.asset
      ? assetById.get(complaint.asset.toString())
      : complaint.assetCode
        ? assetByCode.get(complaint.assetCode)
        : undefined;
    if (
      linkedAsset?.coordinates?.latitude == null ||
      linkedAsset?.coordinates?.longitude == null
    ) {
      unpositionedCount += 1;
      continue;
    }

    const latitude = linkedAsset.coordinates.latitude;
    const longitude = linkedAsset.coordinates.longitude;
    const key = `${latitude.toFixed(2)}:${longitude.toFixed(2)}`;
    const zone = grouped.get(key) ?? {
      key,
      latitude: 0,
      longitude: 0,
      latitudeTotal: 0,
      longitudeTotal: 0,
      complaints: [],
    };
    zone.latitudeTotal += latitude;
    zone.longitudeTotal += longitude;
    zone.complaints.push({
      id: complaint._id.toString(),
      title: complaint.title,
      category: complaint.category,
      location: complaint.location,
      status: complaint.status,
      priority: complaint.priority ?? "Medium",
      createdAt: complaint.createdAt,
    });
    grouped.set(key, zone);
  }

  const zones = [...grouped.values()].map((zone) => {
    const complaintsInZone = zone.complaints;
    const latitude = zone.latitudeTotal / complaintsInZone.length;
    const longitude = zone.longitudeTotal / complaintsInZone.length;
    const highPriorityCount = complaintsInZone.filter((item) => item.priority === "Critical" || item.priority === "High").length;
    const unresolvedCount = complaintsInZone.filter((item) =>
      !["Verified", "Closed"].includes(item.status)
    ).length;
    return {
      key: zone.key,
      latitude,
      longitude,
      count: complaintsInZone.length,
      highPriorityCount,
      unresolvedCount,
      repeated: complaintsInZone.length >= 3,
      complaints: complaintsInZone,
    };
  }).sort((left, right) => right.count - left.count);

  const allCategories = await Complaint.distinct("category");
  const allStatuses = await Complaint.distinct("status");

  res.json({
    message: "Civic problem heatmap loaded.",
    heatmap: {
      zones,
      categories: allCategories.sort(),
      statuses: allStatuses.sort(),
      unpositionedCount,
      positionedCount: complaints.length - unpositionedCount,
    },
  });
});

router.get("/community/impact", requireAuthenticated, requireRole("admin", "worker", "citizen"), async (_req, res) => {
  const now = new Date();
  const firstMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const months = Array.from({ length: 12 }, (_value, index) =>
    new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + index, 1)).toISOString().slice(0, 7)
  );
  const resolvedStatuses = ["Verified", "Closed"] as const;
  const [totalComplaints, statusGroups, categoryGroups, activeAssets, reportedGroups, resolvedGroups] = await Promise.all([
    Complaint.countDocuments(),
    Complaint.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Complaint.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
    Asset.countDocuments({ active: true }),
    Complaint.aggregate([
      { $match: { createdAt: { $gte: firstMonth } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
    ]),
    Complaint.aggregate([
      { $match: { "history.status": { $in: resolvedStatuses }, "history.at": { $gte: firstMonth } } },
      { $unwind: "$history" },
      { $match: { "history.status": { $in: resolvedStatuses }, "history.at": { $gte: firstMonth } } },
      { $group: { _id: { complaint: "$_id", month: { $dateToString: { format: "%Y-%m", date: "$history.at" } } } } },
      { $group: { _id: "$_id.month", count: { $sum: 1 } } },
    ]),
  ]);
  const statusCounts = Object.fromEntries(statusGroups.map((item) => [item._id, item.count]));
  const reportedByMonth = new Map(reportedGroups.map((item) => [item._id, item.count]));
  const resolvedByMonth = new Map(resolvedGroups.map((item) => [item._id, item.count]));
  res.json({
    message: "Community impact loaded.",
    impact: {
      totalComplaints,
      activeAssets,
      statusCounts,
      categories: categoryGroups.map((item) => ({ category: item._id, count: item.count })),
      monthly: months.map((month) => ({
        month,
        reported: reportedByMonth.get(month) ?? 0,
        resolved: resolvedByMonth.get(month) ?? 0,
      })),
    },
  });
});

router.get("/analytics/dashboard", requireAuthenticated, requireRole("admin", "worker", "citizen"), async (req, res) => {
  const scope: Record<string, unknown> = {};
  if (req.authenticatedUserRole === "citizen") scope.citizen = new Types.ObjectId(req.authenticatedUserId);
  if (req.authenticatedUserRole === "worker") scope.worker = new Types.ObjectId(req.authenticatedUserId);

  const now = new Date();
  const firstMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const months = Array.from({ length: 12 }, (_value, index) => {
    const date = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + index, 1));
    return date.toISOString().slice(0, 7);
  });
  const resolvedStatuses = ["Verified", "Closed"] as const;
  const resolvedFilter = { ...scope, status: { $in: resolvedStatuses } };

  const [
    statusGroups,
    categoryGroups,
    reportedGroups,
    resolvedGroups,
    resolutionGroups,
    recurringAssets,
    overdueResult,
  ] = await Promise.all([
    Complaint.aggregate([
      { $match: scope },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Complaint.aggregate([
      { $match: scope },
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
    ]),
    Complaint.aggregate([
      { $match: { ...scope, createdAt: { $gte: firstMonth } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
    ]),
    Complaint.aggregate([
      { $match: { ...scope, "history.status": { $in: resolvedStatuses }, "history.at": { $gte: firstMonth } } },
      { $unwind: "$history" },
      { $match: { "history.status": { $in: resolvedStatuses }, "history.at": { $gte: firstMonth } } },
      {
        $group: {
          _id: {
            complaint: "$_id",
            month: { $dateToString: { format: "%Y-%m", date: "$history.at" } },
          },
        },
      },
      { $group: { _id: "$_id.month", count: { $sum: 1 } } },
    ]),
    Complaint.aggregate([
      { $match: resolvedFilter },
      { $unwind: "$history" },
      { $match: { "history.status": { $in: resolvedStatuses } } },
      { $group: { _id: "$_id", category: { $first: "$category" }, createdAt: { $first: "$createdAt" }, resolvedAt: { $min: "$history.at" } } },
      {
        $group: {
          _id: "$category",
          averageDays: { $avg: { $divide: [{ $subtract: ["$resolvedAt", "$createdAt"] }, 86_400_000] } },
          count: { $sum: 1 },
        },
      },
      { $sort: { averageDays: -1, _id: 1 } },
    ]),
    Complaint.aggregate([
      { $match: { ...scope, assetCode: { $exists: true, $ne: "" } } },
      { $group: { _id: "$assetCode", count: { $sum: 1 } } },
      { $match: { count: { $gte: 2 } } },
      { $project: { _id: 1 } },
    ]),
    Complaint.aggregate([
      { $match: { ...scope, deadline: { $lt: now }, status: { $nin: resolvedStatuses } } },
      { $count: "count" },
    ]),
  ]);

  const recurringCodes = recurringAssets.map((item) => item._id);
  const recurringGroups = recurringCodes.length
    ? await Complaint.aggregate([
        { $match: { ...scope, assetCode: { $in: recurringCodes }, createdAt: { $gte: firstMonth } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
      ])
    : [];

  const statusCounts = Object.fromEntries(statusGroups.map((item) => [item._id, item.count]));
  const total = statusGroups.reduce((sum, item) => sum + item.count, 0);
  const resolved = resolvedStatuses.reduce((sum, status) => sum + (statusCounts[status] ?? 0), 0);
  const pending = ["Submitted", "Assigned", "Reopened"].reduce((sum, status) => sum + (statusCounts[status] ?? 0), 0);
  const inProgress = ["In Progress", "Awaiting Verification"].reduce((sum, status) => sum + (statusCounts[status] ?? 0), 0);
  const overdueCount = overdueResult[0]?.count ?? 0;
  const monthCounts = (groups: Array<{ _id: string; count: number }>) =>
    new Map(groups.map((item) => [item._id, item.count]));
  const reportedByMonth = monthCounts(reportedGroups);
  const resolvedByMonth = monthCounts(resolvedGroups);
  const recurringByMonth = monthCounts(recurringGroups);

  res.json({
    message: "Dashboard analytics loaded.",
    dashboard: {
      summary: {
        total,
        resolved,
        pending,
        inProgress,
        overdue: overdueCount,
        resolutionPercentage: total ? Math.round((resolved / total) * 100) : 0,
      },
      statusBreakdown: statusGroups.map((item) => ({ status: item._id, count: item.count })),
      monthly: months.map((month) => ({
        month,
        reported: reportedByMonth.get(month) ?? 0,
        resolved: resolvedByMonth.get(month) ?? 0,
      })),
      categoryBreakdown: categoryGroups.map((item) => ({ category: item._id, count: item.count })),
      resolutionByCategory: resolutionGroups.map((item) => ({
        category: item._id,
        averageDays: Math.round(item.averageDays * 10) / 10,
        count: item.count,
      })),
      recurringTrend: months.map((month) => ({ month, count: recurringByMonth.get(month) ?? 0 })),
    },
  });
});

router.patch("/complaints/:id/sla", requireAuthenticated, requireRole("admin"), async (req, res) => {
  const { id } = req.params;
  const body = req.body as Record<string, unknown> | null;
  if (!validObjectId(id)) {
    res.status(400).json({ message: "Invalid complaint ID." });
    return;
  }
  if (!isTrustedFrontendOrigin(req.get("origin"))) {
    res.status(403).json({ message: "The request origin could not be verified." });
    return;
  }
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => key !== "priority" && key !== "deadline") ||
    !["Low", "Medium", "High", "Critical"].includes(String(body.priority)) ||
    typeof body.deadline !== "string" ||
    (body.deadline !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(body.deadline))
  ) {
    res.status(400).json({ message: "Provide a valid priority and deadline date (or an empty deadline to clear it)." });
    return;
  }

  const deadline = body.deadline === "" ? undefined : new Date(`${body.deadline}T23:59:59.999Z`);
  if (deadline && (Number.isNaN(deadline.getTime()) || deadline.toISOString().slice(0, 10) !== body.deadline)) {
    res.status(400).json({ message: "The deadline is not a valid calendar date." });
    return;
  }

  const complaint = await Complaint.findById(id);
  if (!complaint) {
    res.status(404).json({ message: "Complaint not found." });
    return;
  }
  complaint.priority = body.priority as "Low" | "Medium" | "High" | "Critical";
  complaint.deadline = deadline;
  complaint.history.push({
    status: complaint.status,
    actorId: req.authenticatedUserId!,
    note: `Priority set to ${complaint.priority}; deadline ${deadline ? "set to " + body.deadline : "cleared"}`,
  });
  await complaint.save();
  res.json({ message: "Complaint priority and deadline updated.", complaint: publicComplaint(complaint) });
});

router.patch("/complaints/:id/assign", requireAuthenticated, requireRole("admin"), async (req, res) => {
  const { id } = req.params;
  const { workerId } = req.body;
  if (!validObjectId(id) || !validObjectId(workerId)) {
    res.status(400).json({ message: "A valid complaint ID and worker ID are required." });
    return;
  }
  const worker = await User.findOne({ _id: workerId, role: "worker" }).lean();
  if (!worker) {
    res.status(404).json({ message: "Maintenance worker not found." });
    return;
  }
  const complaint = await Complaint.findById(id);
  if (!complaint) {
    res.status(404).json({ message: "Complaint not found." });
    return;
  }
  complaint.worker = worker._id;
  complaint.assignedAt = new Date();
  complaint.status = "Assigned";
  complaint.assignmentHistory.push({ worker: worker._id, at: new Date() });
  complaint.history.push({ status: "Assigned", actorId: req.authenticatedUserId!, note: `Assigned to ${worker.name}` });
  await complaint.save();
  res.json({ message: "Complaint assigned.", complaint: publicComplaint(complaint) });
});

router.patch("/complaints/:id/assignment", requireAuthenticated, requireRole("worker"), async (req, res) => {
  const { id } = req.params;
  const { action, reason } = req.body as { action?: unknown; reason?: unknown };
  if (!validObjectId(id) || (action !== "accept" && action !== "reject")) {
    res.status(400).json({ message: "Provide a valid complaint ID and assignment decision." });
    return;
  }
  if (action === "reject" && (typeof reason !== "string" || reason.trim().length < 3 || reason.trim().length > 500)) {
    res.status(400).json({ message: "Provide a reason of 3 to 500 characters for rejecting the assignment." });
    return;
  }
  const complaint = await Complaint.findById(id);
  if (!complaint) {
    res.status(404).json({ message: "Complaint not found." });
    return;
  }
  if (complaint.worker?.toString() !== req.authenticatedUserId || complaint.status !== "Assigned") {
    res.status(409).json({ message: "This assignment is no longer available to you." });
    return;
  }

  if (action === "accept") {
    complaint.status = "In Progress";
    complaint.history.push({ status: "In Progress", actorId: req.authenticatedUserId!, note: "Worker accepted the assignment" });
  } else {
    complaint.status = "Submitted";
    complaint.worker = undefined;
    complaint.assignedAt = undefined;
    complaint.history.push({ status: "Submitted", actorId: req.authenticatedUserId!, note: `Assignment rejected: ${String(reason).trim()}` });
  }
  await complaint.save();
  res.json({ message: action === "accept" ? "Assignment accepted." : "Assignment returned to the queue.", complaint: publicComplaint(complaint) });
});

router.patch(
  "/complaints/:id/progress",
  requireAuthenticated,
  requireRole("worker"),
  upload.fields([{ name: "beforePhotos", maxCount: 5 }, { name: "afterPhotos", maxCount: 5 }]),
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { status, note } = req.body;
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const beforePhotos = files?.beforePhotos ?? [];
    const afterPhotos = files?.afterPhotos ?? [];
    const uploadedFiles = [...beforePhotos, ...afterPhotos];
    if (!(await Promise.all(uploadedFiles.map(hasValidImageSignature))).every(Boolean)) {
      discardUploads(uploadedFiles);
      res.status(400).json({ message: "One or more uploaded files are not valid JPEG, PNG, or WebP photographs." });
      return;
    }
    if (!validObjectId(id)) {
      discardUploads(uploadedFiles);
      res.status(400).json({ message: "Invalid complaint ID." });
      return;
    }
    const complaint = await Complaint.findById(id);
    if (!complaint) {
      discardUploads(uploadedFiles);
      res.status(404).json({ message: "Complaint not found." });
      return;
    }
    if (complaint.worker?.toString() !== req.authenticatedUserId) {
      discardUploads(uploadedFiles);
      res.status(403).json({ message: "This complaint is not assigned to you." });
      return;
    }
    if (!["In Progress", "Awaiting Verification"].includes(status)) {
      discardUploads(uploadedFiles);
      res.status(400).json({ message: "Workers may set In Progress or Awaiting Verification." });
      return;
    }
    if (status === "Awaiting Verification" && (!beforePhotos.length || !afterPhotos.length)) {
      discardUploads(uploadedFiles);
      res.status(400).json({ message: "Upload at least one before-repair and one after-repair photograph." });
      return;
    }
    if (typeof note !== "string" || !note.trim()) {
      discardUploads(uploadedFiles);
      res.status(400).json({ message: "A repair note is required." });
      return;
    }
    const allowed =
      (status === "In Progress" && ["Assigned", "Reopened", "In Progress"].includes(complaint.status)) ||
      (status === "Awaiting Verification" && complaint.status === "In Progress");
    if (!allowed) {
      discardUploads(uploadedFiles);
      res.status(409).json({ message: `Cannot move this complaint from ${complaint.status}.` });
      return;
    }
    complaint.status = status;
    complaint.repairNotes.push({ text: note.trim(), worker: req.authenticatedUserId!, at: new Date() });
    complaint.beforeRepairPhotos.push(...beforePhotos.map((file) => `/uploads/${file.filename}`));
    complaint.afterRepairPhotos.push(...afterPhotos.map((file) => `/uploads/${file.filename}`));
    complaint.evidencePhotos.push(
      ...beforePhotos.map((file) => `/uploads/${file.filename}`),
      ...afterPhotos.map((file) => `/uploads/${file.filename}`)
    );
    complaint.history.push({ status, actorId: req.authenticatedUserId!, note: note.trim() });
    await complaint.save();
    res.json({ message: status === "Awaiting Verification" ? "Repair submitted for independent verification." : "Progress updated.", complaint: publicComplaint(complaint) });
  }
);

router.post("/complaints/:id/verify", requireAuthenticated, requireRole("citizen"), async (req, res) => {
  const { id } = req.params;
  const { successful, reason } = req.body;
  if (!validObjectId(id)) {
    res.status(400).json({ message: "Invalid complaint ID." });
    return;
  }
  const complaint = await Complaint.findById(id);
  if (!complaint) {
    res.status(404).json({ message: "Complaint not found." });
    return;
  }
  if (complaint.citizen.toString() !== req.authenticatedUserId) {
    res.status(403).json({ message: "Only the citizen who submitted this complaint can verify it." });
    return;
  }
  if (complaint.worker?.toString() === req.authenticatedUserId) {
    res.status(403).json({ message: "A worker cannot verify their own repair." });
    return;
  }
  if (complaint.status !== "Awaiting Verification") {
    res.status(409).json({ message: "This complaint is not awaiting verification." });
    return;
  }
  if (successful === true) {
    complaint.status = "Verified";
    complaint.history.push({ status: "Verified", actorId: req.authenticatedUserId!, note: "Citizen confirmed successful repair" });
  } else if (successful === false) {
    if (typeof reason !== "string" || reason.trim().length < 3) {
      res.status(400).json({ message: "Provide a reason for reopening the complaint." });
      return;
    }
    complaint.status = "Reopened";
    complaint.failedVerifications += 1;
    complaint.reopenReason = reason.trim();
    complaint.history.push({ status: "Reopened", actorId: req.authenticatedUserId!, note: reason.trim() });
  } else {
    res.status(400).json({ message: "Verification result must be successful or unsuccessful." });
    return;
  }
  await complaint.save();
  res.json({ message: successful ? "Repair verified." : "Complaint reopened.", complaint: publicComplaint(complaint) });
});

router.get("/analytics/recurring", requireAuthenticated, requireRole("admin"), async (_req, res) => {
  const complaints = await Complaint.find().lean();
  const assets: Record<string, any> = {};
  for (const complaint of complaints) {
    const key = complaint.assetCode || complaint.asset?.toString();
    if (!key) continue;
    assets[key] ??= { assetId: key, complaintCount: 0, reopenedCount: 0, failedVerifications: 0, categories: {} };
    assets[key].complaintCount += 1;
    if (complaint.status === "Reopened") assets[key].reopenedCount += 1;
    assets[key].failedVerifications += complaint.failedVerifications || 0;
    assets[key].categories[complaint.category] = (assets[key].categories[complaint.category] || 0) + 1;
  }
  const recurring = Object.values(assets)
    .filter((item: any) => item.complaintCount >= 2)
    .map((item: any) => ({
      ...item,
      categories: Object.entries(item.categories).sort((a: any, b: any) => b[1] - a[1]).map(([category, count]) => ({ category, count })),
      reason: [
        item.complaintCount >= 3 ? `${item.complaintCount} reports are linked to this asset` : null,
        item.reopenedCount ? `${item.reopenedCount} complaint(s) were reopened` : null,
        item.failedVerifications ? `${item.failedVerifications} unsuccessful repair verification(s)` : null,
      ].filter(Boolean).join("; ") || "Multiple reports are linked to this asset.",
      recommendation: item.failedVerifications
        ? "Review repair evidence and inspect for a root cause before the next repair."
        : item.reopenedCount
          ? "Schedule a quality inspection and review the previous repair notes."
          : "Schedule preventive maintenance and inspect the asset for wear.",
    }))
    .sort((a: any, b: any) => b.complaintCount - a.complaintCount);
  res.json({
    message: "Recurring problem analytics loaded.",
    summary: {
      totalComplaints: complaints.length,
      statusCounts: complaints.reduce((result: Record<string, number>, item) => {
        result[item.status] = (result[item.status] || 0) + 1;
        return result;
      }, {}),
    },
    recurring,
  });
});

export default router;
