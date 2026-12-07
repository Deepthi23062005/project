import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const backendDirectory = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(backendDirectory, ".env") });
dotenv.config({ path: resolve(backendDirectory, "..", ".env"), override: false });

const isProduction = process.env.NODE_ENV === "production";
const allowLocalDevelopmentOrigins =
  !isProduction || process.env.CORS_ALLOW_LOCALHOST?.trim().toLowerCase() === "true";
const frontendUrl = process.env.FRONTEND_URL?.trim() || (isProduction ? "" : "http://deepuappu.duckdns.org:5173");
const configuredOrigins = [
  frontendUrl,
  ...(process.env.CORS_ALLOWED_ORIGINS ?? "").split(",").map((origin) => origin.trim()),
].filter(Boolean);

if (isProduction && configuredOrigins.length === 0) {
  throw new Error("Set FRONTEND_URL or CORS_ALLOWED_ORIGINS to configure production CORS.");
}

function parseConfiguredOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid CORS origin: ${value}`);
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(`CORS origins must be HTTP(S) origins without a path: ${value}`);
  }
  return url.origin;
}

const trustedFrontendOrigins = new Set(configuredOrigins.map(parseConfiguredOrigin));

if (isProduction && allowLocalDevelopmentOrigins) {
  console.warn("CORS_ALLOW_LOCALHOST is enabled; unset it in production deployments.");
}

export function isTrustedFrontendOrigin(origin: string | undefined): boolean {
  if (!origin) return false;

  try {
    const url = new URL(origin);
    return (
      url.origin === origin &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      (
        trustedFrontendOrigins.has(url.origin) ||
        (allowLocalDevelopmentOrigins &&
          url.protocol === "http:" &&
          (url.hostname === "localhost" || url.hostname === "127.0.0.1") &&
          Number(url.port || "80") >= 1 &&
          Number(url.port || "80") <= 65535)
      )
    );
  } catch {
    return false;
  }
}
