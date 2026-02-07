import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  corsHeaders,
  errorResponse,
  jsonResponse,
  readJson,
} from "../_shared/http.ts";

type SchedulerBody = {
  runAt?: string;
};

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return errorResponse("Method not allowed", 405);
  }

  try {
    const SCHEDULER_SECRET = requiredEnv("SCHEDULER_SECRET");
    const suppliedSecret = req.headers.get("x-scheduler-key") ?? "";

    if (suppliedSecret !== SCHEDULER_SECRET) {
      return errorResponse("Unauthorized", 401);
    }

    const SUPABASE_URL = requiredEnv("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = req.headers.get("content-type")?.includes("application/json")
      ? await readJson<SchedulerBody>(req)
      : {};

    const runAt = body.runAt ? new Date(body.runAt) : new Date();
    if (Number.isNaN(runAt.getTime())) return errorResponse("Invalid runAt");

    const { data: transitions, error: refreshError } = await admin.rpc(
      "refresh_content_states",
      { run_at: runAt.toISOString() },
    );
    if (refreshError) throw refreshError;

    const staleBefore = new Date(runAt.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const { error: cleanupError } = await admin
      .from("rate_limits")
      .delete()
      .lt("window_start", staleBefore);
    if (cleanupError) throw cleanupError;

    return jsonResponse({
      ok: true,
      runAt: runAt.toISOString(),
      transitions: transitions ?? [],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return errorResponse(message, 500);
  }
});

