import { createHmac } from "node:crypto";
import { describe, expect, it } from "bun:test";

const sessionSecret = "phase-two-auth-test-secret-with-at-least-32-characters";
process.env.SESSION_SECRET = sessionSecret;
const { getSessionUserId, requireRole } = await import("./auth.ts");

function makeSessionCookie(userId, exp, secret = sessionSecret) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `vv_session=${payload}.${signature}`;
}

function mockRequest(cookie) {
  return { get: (name) => name.toLowerCase() === "cookie" ? cookie : undefined };
}

function runRoleGuard(userRole, requiredRole) {
  let status = 200;
  let nextCalled = false;
  const response = {
    status(code) {
      status = code;
      return this;
    },
    json() {
      return this;
    },
  };

  requireRole(requiredRole)(
    { authenticatedUserRole: userRole },
    response,
    () => {
      nextCalled = true;
    }
  );
  return { status, nextCalled };
}

describe("session cookie verification", () => {
  it("accepts a valid signed, unexpired session", () => {
    const userId = "64a1f0a6bc12d923456789ab";
    const cookie = makeSessionCookie(userId, Math.floor(Date.now() / 1000) + 60);
    expect(getSessionUserId(mockRequest(cookie))).toBe(userId);
  });

  it("rejects an invalid signature", () => {
    const cookie = makeSessionCookie(
      "64a1f0a6bc12d923456789ab",
      Math.floor(Date.now() / 1000) + 60,
      "wrong-test-secret"
    );
    expect(getSessionUserId(mockRequest(cookie))).toBeNull();
  });

  it("rejects an expired session", () => {
    const cookie = makeSessionCookie("64a1f0a6bc12d923456789ab", 1);
    expect(getSessionUserId(mockRequest(cookie))).toBeNull();
  });

  it("rejects a missing cookie", () => {
    expect(getSessionUserId(mockRequest(undefined))).toBeNull();
  });
});

describe("role authorization", () => {
  const roles = ["citizen", "worker", "officer", "admin"];

  for (const requiredRole of roles) {
    for (const userRole of roles) {
      it(`${userRole} ${userRole === requiredRole ? "passes" : "cannot pass"} the ${requiredRole} gate`, () => {
        const result = runRoleGuard(userRole, requiredRole);
        const allowed = userRole === requiredRole;
        expect(result.nextCalled).toBe(allowed);
        expect(result.status).toBe(allowed ? 200 : 403);
      });
    }
  }

  it("denies requests with no authenticated role", () => {
    const result = runRoleGuard(undefined, "citizen");
    expect(result.nextCalled).toBe(false);
    expect(result.status).toBe(403);
  });
});
