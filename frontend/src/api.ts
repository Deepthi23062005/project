import type { ApiResponse } from "../../shared/types";

export class ApiRequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export async function apiRequest<T extends ApiResponse>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: init?.credentials ?? "include",
  });
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) {
    throw new Error("The API returned an unexpected response. Check that the backend is running.");
  }

  const result = (await response.json()) as T;
  if (!response.ok) {
    throw new ApiRequestError(
      response.status,
      result.message || "The request failed. Please try again."
    );
  }
  return result;
}

export function jsonRequest(method: string, body?: unknown): RequestInit {
  return {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  };
}
