import { describe, expect, it } from "bun:test";

describe("trusted frontend origins", () => {
  it("allows only the configured local development origins", async () => {
    const envKeys = ["NODE_ENV", "FRONTEND_URL", "CORS_ALLOWED_ORIGINS", "CORS_ALLOW_LOCALHOST"];
    const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

    try {
      process.env.NODE_ENV = "development";
      process.env.FRONTEND_URL = "";
      process.env.CORS_ALLOWED_ORIGINS = "";
      process.env.CORS_ALLOW_LOCALHOST = "false";
      const developmentConfig = await import(`./config.ts?development=${Date.now()}`);

      const localOrigins = [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "http://127.0.0.1:5175",
      ];
      for (const origin of localOrigins) {
        expect(developmentConfig.isTrustedFrontendOrigin(origin)).toBe(true);
      }
      expect(developmentConfig.isTrustedFrontendOrigin("http://localhost:5176")).toBe(false);
      expect(developmentConfig.isTrustedFrontendOrigin("https://example.com")).toBe(false);

      process.env.NODE_ENV = "production";
      process.env.FRONTEND_URL = "https://frontend.example.com";
      process.env.CORS_ALLOW_LOCALHOST = "false";
      const productionConfig = await import(`./config.ts?production=${Date.now()}`);
      expect(productionConfig.isTrustedFrontendOrigin("http://localhost:5175")).toBe(false);

      process.env.CORS_ALLOW_LOCALHOST = "true";
      const localContainerConfig = await import(`./config.ts?local-container=${Date.now()}`);
      expect(localContainerConfig.isTrustedFrontendOrigin("http://localhost:5175")).toBe(true);
      expect(localContainerConfig.isTrustedFrontendOrigin("https://untrusted.example.com")).toBe(false);
    } finally {
      for (const key of envKeys) {
        if (previousEnv[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = previousEnv[key];
        }
      }
    }
  });
});
