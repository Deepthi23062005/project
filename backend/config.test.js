import { describe, expect, it } from "bun:test";

describe("trusted frontend origins", () => {
  it("allows local development ports without trusting other origins", async () => {
    const envKeys = ["NODE_ENV", "FRONTEND_URL", "CORS_ALLOWED_ORIGINS", "CORS_ALLOW_LOCALHOST"];
    const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

    try {
      process.env.NODE_ENV = "development";
      process.env.FRONTEND_URL = "";
      process.env.CORS_ALLOWED_ORIGINS = "";
      process.env.CORS_ALLOW_LOCALHOST = "false";
      const developmentConfig = await import(`./config.ts?development=${Date.now()}`);

      expect(developmentConfig.isTrustedFrontendOrigin("http://localhost:5179")).toBe(true);
      expect(developmentConfig.isTrustedFrontendOrigin("http://127.0.0.1:5179")).toBe(true);
      expect(developmentConfig.isTrustedFrontendOrigin("https://example.com")).toBe(false);
      expect(developmentConfig.isTrustedFrontendOrigin("https://localhost:5179")).toBe(false);
      expect(developmentConfig.isTrustedFrontendOrigin("http://localhost:0")).toBe(false);
      expect(developmentConfig.isTrustedFrontendOrigin("http://localhost:65536")).toBe(false);
      expect(developmentConfig.isTrustedFrontendOrigin("http://localhost:5179/path")).toBe(false);
      expect(developmentConfig.isTrustedFrontendOrigin("http://localhost:5179?query")).toBe(false);
      expect(developmentConfig.isTrustedFrontendOrigin("http://localhost:5179#fragment")).toBe(false);
      expect(developmentConfig.isTrustedFrontendOrigin("http://user:pass@localhost:5179")).toBe(false);

      process.env.NODE_ENV = "production";
      process.env.FRONTEND_URL = "https://frontend.example.com";
      process.env.CORS_ALLOW_LOCALHOST = "false";
      const productionConfig = await import(`./config.ts?production=${Date.now()}`);
      expect(productionConfig.isTrustedFrontendOrigin("http://localhost:5179")).toBe(false);

      process.env.CORS_ALLOW_LOCALHOST = "true";
      const localContainerConfig = await import(`./config.ts?local-container=${Date.now()}`);
      expect(localContainerConfig.isTrustedFrontendOrigin("http://localhost:5179")).toBe(true);
      expect(localContainerConfig.isTrustedFrontendOrigin("http://127.0.0.1:5179")).toBe(true);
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
