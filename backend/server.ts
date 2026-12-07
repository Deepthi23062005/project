import cors, { type CorsOptions } from "cors";
import express, { type ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { isTrustedFrontendOrigin } from "./config";
import authRoutes from "./routes/auth";
import repairRoutes from "./routes/repair";
import departmentRoutes from "./routes/departments";
import officerRoutes from "./routes/officers";
import User from "./models/User";
import Department from "./models/Department";
import { join } from "node:path";

const app = express();
const port = Number(process.env.PORT) || 3000;

class CorsOriginError extends Error {}

const corsOptions: CorsOptions = {
  origin(origin, callback) {
    if (!origin) {
      callback(null, false);
      return;
    }
    if (!isTrustedFrontendOrigin(origin)) {
      callback(new CorsOriginError("Origin is not allowed by CORS."));
      return;
    }
    callback(null, true);
  },
  credentials: true,
  methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
  preflightContinue: false,
};

app.use(cors(corsOptions));
app.use(express.json());
app.use("/uploads", express.static(join(process.cwd(), "uploads"), {
  dotfiles: "deny",
  fallthrough: false,
}));
app.use("/api", authRoutes);
app.use("/api", repairRoutes);
app.use("/api", departmentRoutes);
app.use("/api", officerRoutes);
app.use("/api", (_req, res) => {
  res.status(404).json({ message: "API endpoint not found." });
});

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  ) {
    res.status(400).json({ message: "Invalid JSON request body." });
    return;
  }
  if (error instanceof CorsOriginError) {
    res.status(403).json({ message: "The request origin is not allowed." });
    return;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error.name === "MulterError" ||
      ("message" in error && typeof error.message === "string" && error.message.includes("photographs")))
  ) {
    res.status(400).json({ message: "Invalid image upload. Use JPEG, PNG, or WebP files smaller than 5 MB." });
    return;
  }

  console.error("Unexpected server error:", error);
  res.status(500).json({ message: "An unexpected server error occurred." });
};
app.use(errorHandler);

const mongoUri = process.env.MONGODB_URI;
if (!mongoUri) {
  console.error("MONGODB_URI is missing. Add it to the backend environment.");
  process.exit(1);
}

try {
  await mongoose.connect(mongoUri);
  const legacyCitizens = await User.collection.updateMany(
    { role: { $in: ["user", null] } },
    { $set: { role: "citizen" } }
  );
  if (legacyCitizens.modifiedCount > 0) {
    console.log(`Migrated ${legacyCitizens.modifiedCount} legacy account(s) to citizen role.`);
  }

  const adminEmail = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.INITIAL_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    if (adminPassword.length < 12) {
      throw new Error("INITIAL_ADMIN_PASSWORD must be at least 12 characters.");
    }
    const existingAdmin = await User.findOne({ email: adminEmail });
    if (existingAdmin) {
      if (existingAdmin.role !== "admin") {
        existingAdmin.role = "admin";
        await existingAdmin.save();
        console.log("Existing configured account promoted to administrator.");
      }
    } else {
      await User.create({
        name: "RepairLoop Administrator",
        email: adminEmail,
        dept: "ADMIN",
        password: await Bun.password.hash(adminPassword),
        role: "admin",
      });
      console.log("Secure initial administrator account created.");
    }
  }
  const demoOfficerEmail = process.env.DEMO_OFFICER_EMAIL?.trim().toLowerCase();
  const demoOfficerPassword = process.env.DEMO_OFFICER_PASSWORD;
  const demoOfficerDepartmentId = process.env.DEMO_OFFICER_DEPARTMENT_ID?.trim();
  const demoOfficerJurisdiction = process.env.DEMO_OFFICER_JURISDICTION?.trim();
  const demoOfficerValues = [
    demoOfficerEmail,
    demoOfficerPassword,
    demoOfficerDepartmentId,
    demoOfficerJurisdiction,
  ];
  if (demoOfficerValues.some(Boolean)) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Demo officer seeding is disabled in production.");
    }
    if (demoOfficerValues.some((value) => !value)) {
      throw new Error("Set all DEMO_OFFICER_* values together, or leave all of them unset.");
    }
    if (
      !demoOfficerEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(demoOfficerEmail) ||
      !demoOfficerPassword ||
      demoOfficerPassword.length < 16 ||
      !demoOfficerDepartmentId ||
      !/^[0-9a-fA-F]{24}$/.test(demoOfficerDepartmentId) ||
      !demoOfficerJurisdiction ||
      demoOfficerJurisdiction.length > 120
    ) {
      throw new Error("Demo officer setup requires a valid email, 16-character password, department ID, and jurisdiction.");
    }
    const department = await Department.findOne({
      _id: demoOfficerDepartmentId,
      active: true,
      isDemonstration: { $ne: true },
    });
    if (
      !department ||
      !department.jurisdictionVerifiedAt ||
      !department.jurisdictionVerificationEvidence?.trim() ||
      ![department.cityTaluk, department.district].some(
        (scope) => scope.toLocaleLowerCase() === demoOfficerJurisdiction.toLocaleLowerCase()
      )
    ) {
      throw new Error("Demo officer department must be active and have verified jurisdiction matching DEMO_OFFICER_JURISDICTION.");
    }
    const existingDemo = await User.findOne({ email: demoOfficerEmail });
    if (existingDemo) {
      if (
        existingDemo.role !== "officer" ||
        existingDemo.isDemoAccount !== true ||
        existingDemo.active === false ||
        existingDemo.departmentId?.toString() !== department._id.toString() ||
        existingDemo.jurisdiction?.toLocaleLowerCase() !== demoOfficerJurisdiction.toLocaleLowerCase()
      ) {
        throw new Error("DEMO_OFFICER_EMAIL belongs to an incompatible account; refusing to alter it.");
      }
      if (!department.authorizedOfficers.some((id) => id.toString() === existingDemo._id.toString())) {
        department.authorizedOfficers.push(existingDemo._id);
      }
      await department.save();
      console.log("Configured existing DEMO officer account for local presentation.");
    } else {
      const demoOfficer = await User.create({
        name: "DEMO Department Officer",
        email: demoOfficerEmail,
        dept: department.name,
        password: await Bun.password.hash(demoOfficerPassword),
        role: "officer",
        departmentId: department._id,
        jurisdiction: demoOfficerJurisdiction,
        active: true,
        isDemoAccount: true,
      });
      if (!department.authorizedOfficers.some((id) => id.toString() === demoOfficer._id.toString())) {
        department.authorizedOfficers.push(demoOfficer._id);
      }
      await department.save();
      console.log("Secure DEMO officer account created for local presentation.");
    }
  }
  console.log("Connected to MongoDB");
  app.listen(port, () => {
    console.log(`VV Login API is running at http://deepuappu.duckdns.org:${port}`);
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error("Could not connect to MongoDB:", message);
  process.exit(1);
}
