import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  corsHeaders,
  errorResponse,
  jsonResponse,
  readJson,
} from "../_shared/http.ts";
import {
  computeSpamScore,
  normalizePseudo,
  parseIp,
  sha256Hex,
} from "../_shared/security.ts";

type SubmitBody = {
  caseSlug?: string;
  pseudo?: string;
  suspectCode?: string;
  keyClueCode?: string;
  reasoning?: string;
  deviceId?: string;
  localId?: string;
};

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function minuteBucketIso(now: Date): string {
  const ms = Math.floor(now.getTime() / 60000) * 60000;
  return new Date(ms).toISOString();
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return errorResponse("Method not allowed", 405);
  }

  try {
    const SUPABASE_URL = requiredEnv("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
    const HASH_SALT = Deno.env.get("HASH_SALT") ?? "boite-archive";

    const body = await readJson<SubmitBody>(req);
    const caseSlug = (body.caseSlug ?? "").trim().toLowerCase();
    const pseudoRaw = (body.pseudo ?? "").trim();
    const suspectCode = (body.suspectCode ?? "").trim();
    const keyClueCode = (body.keyClueCode ?? "").trim();
    const reasoning = (body.reasoning ?? "").trim();
    const deviceIdRaw = (body.deviceId ?? "").trim();

    if (!caseSlug) return errorResponse("Missing caseSlug");
    if (pseudoRaw.length < 2 || pseudoRaw.length > 24) {
      return errorResponse("Pseudo must be between 2 and 24 characters");
    }
    if (!suspectCode) return errorResponse("Missing suspectCode");
    if (!keyClueCode) return errorResponse("Missing keyClueCode");
    if (reasoning.length < 80 || reasoning.length > 900) {
      return errorResponse("Reasoning must be between 80 and 900 characters");
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: caseRow, error: caseError } = await admin
      .from("cases")
      .select("id, slug, status, opens_at, closes_at")
      .eq("slug", caseSlug)
      .maybeSingle();

    if (caseError) throw caseError;
    if (!caseRow) return errorResponse("Case not found", 404);

    if (caseRow.status !== "open") {
      return errorResponse("Submissions are closed for this case", 423);
    }

    const now = new Date();
    if (now.getTime() >= new Date(caseRow.closes_at).getTime()) {
      return errorResponse("Submissions are closed for this case", 423);
    }

    const [{ data: suspectRow, error: suspectError }, { data: clueRow, error: clueError }] =
      await Promise.all([
        admin
          .from("suspects")
          .select("id, code")
          .eq("case_id", caseRow.id)
          .eq("code", suspectCode)
          .maybeSingle(),
        admin
          .from("clues")
          .select("id, code")
          .eq("case_id", caseRow.id)
          .eq("code", keyClueCode)
          .maybeSingle(),
      ]);

    if (suspectError) throw suspectError;
    if (clueError) throw clueError;
    if (!suspectRow) return errorResponse("Invalid suspectCode");
    if (!clueRow) return errorResponse("Invalid keyClueCode");

    const ip = parseIp(req);
    const ipHash = await sha256Hex(`${HASH_SALT}:ip:${ip}`);
    const deviceSeed = deviceIdRaw || req.headers.get("user-agent") || "unknown-device";
    const deviceHash = await sha256Hex(`${HASH_SALT}:device:${deviceSeed}`);
    const windowStart = minuteBucketIso(now);

    const ipRateKey = `submit:${caseRow.id}:ip:${ipHash}:${windowStart}`;
    const deviceRateKey = `submit:${caseRow.id}:device:${deviceHash}:${windowStart}`;

    const [{ data: ipCounter, error: ipCounterError }, { data: deviceCounter, error: deviceCounterError }] =
      await Promise.all([
        admin.rpc("increment_rate_limit", { p_key: ipRateKey, p_window_start: windowStart }),
        admin.rpc("increment_rate_limit", { p_key: deviceRateKey, p_window_start: windowStart }),
      ]);

    if (ipCounterError) throw ipCounterError;
    if (deviceCounterError) throw deviceCounterError;
    if ((ipCounter as number) > 6 || (deviceCounter as number) > 3) {
      return errorResponse("Too many submissions. Please try again shortly.", 429);
    }

    const pseudoNorm = normalizePseudo(pseudoRaw);
    if (pseudoNorm.length < 2) {
      return errorResponse("Pseudo contains unsupported characters");
    }

    const { data: playerRow, error: playerError } = await admin
      .from("players")
      .upsert(
        {
          pseudo: pseudoRaw,
          pseudo_norm: pseudoNorm,
          device_hash: deviceHash,
        },
        { onConflict: "pseudo_norm,device_hash" },
      )
      .select("id, is_blocked")
      .single();

    if (playerError) throw playerError;
    if (playerRow.is_blocked) {
      return errorResponse("Player blocked", 403);
    }

    const { data: blocklistRows, error: blocklistError } = await admin
      .from("moderation_blocklist")
      .select("pattern, severity")
      .eq("is_active", true);

    if (blocklistError) throw blocklistError;

    let spamScore = computeSpamScore(reasoning);
    for (const row of blocklistRows ?? []) {
      if (!row.pattern) continue;
      if (reasoning.toLowerCase().includes(String(row.pattern).toLowerCase())) {
        spamScore += Number(row.severity ?? 1);
      }
    }

    const moderationState = spamScore >= 3 ? "review" : "auto_pass";

    const { data: submissionRow, error: insertError } = await admin
      .from("submissions")
      .insert({
        case_id: caseRow.id,
        player_id: playerRow.id,
        pseudo_snapshot: pseudoRaw,
        selected_suspect_code: suspectCode,
        selected_clue_code: keyClueCode,
        reasoning,
        ip_hash: ipHash,
        device_hash: deviceHash,
        spam_score: spamScore,
        moderation_state: moderationState,
        is_late: false,
        metadata: {
          local_id: body.localId ?? null,
          source: "web",
          ua: req.headers.get("user-agent") ?? null,
        },
      })
      .select("id, submitted_at, moderation_state")
      .single();

    if (insertError) throw insertError;

    return jsonResponse({
      ok: true,
      submissionId: submissionRow.id,
      submittedAt: submissionRow.submitted_at,
      moderationState: submissionRow.moderation_state,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return errorResponse(message, 500);
  }
});

