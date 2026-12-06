import cors, { type CorsOptions } from "cors";
import express, { type ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { isTrustedFrontendOrigin } from "./config";
import authRoutes from "./routes/auth";
import repairRoutes from "./routes/repair";
import User from "./models/User";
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
};

app.use(cors(corsOptions));
app.use(express.json());
app.use("/uploads", express.static(join(process.cwd(), "uploads"), {
  dotfiles: "deny",
  fallthrough: false,
}));
app.use("/api", authRoutes);
app.use("/api", repairRoutes);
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
  console.log("Connected to MongoDB");
  app.listen(port, () => {
    console.log(`VV Login API is running at http://localhost:${port}`);
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error("Could not connect to MongoDB:", message);
  process.exit(1);
}
