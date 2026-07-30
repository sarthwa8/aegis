// Small HTTP helpers shared by the Lambda handlers. Auth is delegated to the
// API Gateway JWT (Cognito) authorizer — the handler trusts the verified claims
// and never re-parses tokens. Org scoping comes from the token, never the body.

import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from "aws-lambda";

export interface Principal {
  orgId: string;
  developer: string;
  role: string;
}

export function json(statusCode: number, body: unknown): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Extract the caller's identity from the verified JWT claims. */
export function principal(event: APIGatewayProxyEventV2WithJWTAuthorizer): Principal {
  const claims = event.requestContext.authorizer?.jwt?.claims ?? {};
  const orgId = str(claims["custom:orgId"]);
  const developer = str(claims["email"]) || str(claims["sub"]);
  const role = str(claims["custom:role"]) || "developer";
  if (!orgId || !developer) throw new HttpError(401, "Missing org or identity claims.");
  return { orgId, developer, role };
}

export function requireAdmin(p: Principal): void {
  if (p.role !== "admin" && p.role !== "owner") throw new HttpError(403, "Admin role required.");
}

export function parseBody<T>(event: APIGatewayProxyEventV2WithJWTAuthorizer): T {
  if (!event.body) throw new HttpError(400, "Missing request body.");
  const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpError(400, "Body is not valid JSON.");
  }
}

/** Wrap a handler so thrown HttpErrors become clean responses. */
export function handle(
  fn: (event: APIGatewayProxyEventV2WithJWTAuthorizer) => Promise<APIGatewayProxyResultV2>,
) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyResultV2> => {
    try {
      return await fn(event);
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: err.message });
      console.error("Unhandled error", err);
      return json(500, { error: "Internal error." });
    }
  };
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}
