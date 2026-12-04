import express from "express";
import mongoose from "mongoose";
import { isTrustedFrontendOrigin } from "./config";
import authRoutes from "./routes/auth";

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && isTrustedFrontendOrigin(origin)) {
    res.vary("Origin");
    res.setHeader("Access-Control-Allow-Origin", new URL(origin).origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS"
    );
    res.setHeader(
      "Access-Control-Allow-Headers",
      req.get("access-control-request-headers") ?? "Content-Type, Authorization"
    );
  }

  if (req.method === "OPTIONS") {
    res.sendStatus(origin && !isTrustedFrontendOrigin(origin) ? 403 : 204);
    return;
  }

  next();
});

app.use(express.json());
app.use("/api", authRoutes);
app.use("/api", (_req, res) => {
  res.status(404).json({ message: "API endpoint not found." });
});

const mongoUri = process.env.MONGODB_URI;
if (!mongoUri) {
  console.error("MONGODB_URI is missing. Add it to the backend environment.");
  process.exit(1);
}

try {
  await mongoose.connect(mongoUri);
  console.log("Connected to MongoDB");
  app.listen(port, () => {
    console.log(`VV Login API is running at http://localhost:${port}`);
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error("Could not connect to MongoDB:", message);
  process.exit(1);
}
