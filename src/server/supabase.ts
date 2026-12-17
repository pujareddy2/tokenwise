import { z } from "zod";

const SupabaseAdminConfigSchema = z.object({
  url: z.string().url(),
  serviceRoleKey: z.string().min(1),
});

export class SupabaseAdminError extends Error {
  constructor(
    public readonly reason: "not_configured" | "invalid_base_url" | "publishable_key" | "request_failed",
    public readonly statusCode?: number,
    public readonly errorCode?: string,
    public readonly operation?: string,
    public readonly contentType?: string,
    public readonly safeMessage?: string,
    public readonly safeHint?: string,
    public readonly serverHeader?: string,
  ) {
    super(reason);
    this.name = "SupabaseAdminError";
  }
}

type SupabaseFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function safeOperation(path: string) {
  const rpcMatch = path.match(/^\/rest\/v1\/rpc\/([A-Za-z_][A-Za-z0-9_]*)$/);
  if (rpcMatch) return `rpc:${rpcMatch[1]}`;
  const tableMatch = path.match(/^\/rest\/v1\/([A-Za-z_][A-Za-z0-9_]*)(?:\?|$)/);
  if (tableMatch) return `table:${tableMatch[1]}`;
  return "supabase_rest";
}

function safeErrorCode(value: unknown) {
  return typeof value === "string" && /^(?:PGRST[0-9]{3}|[0-9A-Z]{5})$/.test(value) ? value : undefined;
}

function safeHeader(value: string | null) {
  if (!value) return undefined;
  const normalized = value.split(";")[0]?.trim().toLowerCase();
  return normalized && /^[a-z0-9._+/-]{1,80}$/.test(normalized) ? normalized : undefined;
}

function diagnosticText(code: string | undefined, status: number) {
  switch (code) {
    case "PGRST101":
      return { safeMessage: "PostgREST rejected the HTTP method for this RPC.", safeHint: "The client request uses POST; verify the request is reaching the project Data API." };
    case "PGRST102":
      return { safeMessage: "PostgREST rejected the RPC request body.", safeHint: "Check JSON encoding and the RPC argument names." };
    case "PGRST106":
      return { safeMessage: "PostgREST rejected the requested schema.", safeHint: "Confirm public is exposed by the project's Data API." };
    case "PGRST202":
      return { safeMessage: "PostgREST could not find the RPC in its schema cache.", safeHint: "Confirm the function exists in public and reload the schema cache if needed." };
    case "42501":
      return { safeMessage: "PostgreSQL denied permission for the RPC.", safeHint: "Confirm service_role has EXECUTE permission on the function." };
    case "25006":
      return { safeMessage: "PostgreSQL rejected a write in a read-only transaction.", safeHint: "Inspect the Data API transaction settings and database logs." };
    default:
      if (status === 308 || status === 301 || status === 302 || status === 307) {
        return { safeMessage: "The Supabase endpoint returned a redirect.", safeHint: "Use the project's API base URL, not a dashboard URL; redirects are not followed for secret-key requests." };
      }
      if (status === 405) {
        return { safeMessage: "The endpoint returned HTTP 405 without a PostgREST error code.", safeHint: "This may be a gateway, proxy, or URL-routing response; inspect the Supabase API Gateway logs." };
      }
      return { safeMessage: "Supabase returned an RPC error.", safeHint: "Inspect Supabase API logs using the operation and status; response details were redacted." };
  }
}

async function readSupabaseError(response: Response) {
  const bodyText = await response.text();
  let rawCode: unknown;
  try {
    const payload: unknown = JSON.parse(bodyText);
    if (payload && typeof payload === "object") {
      rawCode = "code" in payload ? payload.code : undefined;
    }
  } catch {
    // HTML/text bodies are deliberately discarded after parsing is attempted.
  }
  const errorCode = safeErrorCode(rawCode);
  const { safeMessage, safeHint } = diagnosticText(errorCode, response.status);
  return {
    errorCode,
    contentType: safeHeader(response.headers.get("content-type")),
    safeMessage,
    safeHint,
    serverHeader: safeHeader(response.headers.get("server")),
  };
}

function getAdminConfig() {
  const config = SupabaseAdminConfigSchema.safeParse({
    url: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  if (!config.success) throw new SupabaseAdminError("not_configured");
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(config.data.url);
  } catch {
    throw new SupabaseAdminError("invalid_base_url", undefined, "invalid_supabase_base_url", "supabase_configuration");
  }
  const localHttp = parsedUrl.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(parsedUrl.hostname);
  if ((!localHttp && parsedUrl.protocol !== "https:") || !["", "/"].includes(parsedUrl.pathname) || parsedUrl.search || parsedUrl.hash || parsedUrl.username || parsedUrl.password) {
    throw new SupabaseAdminError("invalid_base_url", undefined, "invalid_supabase_base_url", "supabase_configuration");
  }
  // A publishable key is intentionally browser-safe and cannot satisfy the
  // server-only service-role access required by private report persistence.
  if (config.data.serviceRoleKey.startsWith("sb_publishable_")) {
    throw new SupabaseAdminError("publishable_key");
  }
  return config.data;
}

export function ensureSupabaseAdminConfigured() {
  getAdminConfig();
}

/** Server-only PostgREST transport. Never return credentials or provider error bodies. */
export async function supabaseAdminFetch(
  path: string,
  init: RequestInit,
  fetchImpl: SupabaseFetch = fetch,
) {
  const config = getAdminConfig();
  const operation = safeOperation(path);
  if (!path.startsWith("/rest/v1/") || path.includes("://")) throw new SupabaseAdminError("request_failed", undefined, "invalid_path", operation);

  let response: Response;
  try {
    const isModernSecretKey = config.serviceRoleKey.startsWith("sb_secret_");
    const headers = new Headers(init.headers);
    headers.set("apikey", config.serviceRoleKey);
    headers.set("Content-Type", "application/json");
    if (isModernSecretKey) {
      headers.delete("Authorization");
    } else {
      headers.set("Authorization", `Bearer ${config.serviceRoleKey}`);
    }
    response = await fetchImpl(`${config.url.replace(/\/$/, "")}${path}`, {
      ...init,
      // Never forward a privileged API key automatically to a redirect target.
      redirect: "manual",
      // Modern sb_secret_ keys use apikey only; legacy service_role JWTs use both.
      headers,
    });
  } catch {
    throw new SupabaseAdminError("request_failed", undefined, "network_error", operation);
  }

  if (!response.ok) {
    const diagnostic = await readSupabaseError(response);
    throw new SupabaseAdminError(
      "request_failed",
      response.status,
      diagnostic.errorCode,
      operation,
      diagnostic.contentType,
      diagnostic.safeMessage,
      diagnostic.safeHint,
      diagnostic.serverHeader,
    );
  }
  return response;
}
