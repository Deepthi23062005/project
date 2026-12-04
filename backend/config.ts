import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const backendDirectory = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(backendDirectory, ".env") });
dotenv.config({ path: resolve(backendDirectory, "..", ".env"), override: false });

const frontendUrl = new URL(process.env.FRONTEND_URL ?? "http://localhost:5173");
if (frontendUrl.protocol !== "http:" && frontendUrl.protocol !== "https:") {
  throw new Error("FRONTEND_URL must use HTTP or HTTPS.");
}

const trustedFrontendOrigin = frontendUrl.origin;

export function isTrustedFrontendOrigin(origin: string | undefined): boolean {
  if (!origin) return false;

  try {
    return new URL(origin).origin === trustedFrontendOrigin;
  } catch {
    return false;
  }
}
