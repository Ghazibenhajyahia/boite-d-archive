import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, errorResponse, jsonResponse } from "../_shared/http.ts";

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "GET") {
    return errorResponse("Method not allowed", 405);
  }

  try {
    const SUPABASE_URL = requiredEnv("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
    const url = new URL(req.url);
    const slug = (url.searchParams.get("slug") ?? "").trim().toLowerCase();

    if (!slug) return errorResponse("Missing slug");

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: caseRow, error: caseError } = await admin
      .from("cases")
      .select(
        "id, box_id, slug, title, payload, status, opens_at, closes_at, reveal_at, version, content_hash",
      )
      .eq("slug", slug)
      .maybeSingle();

    if (caseError) throw caseError;
    if (!caseRow || caseRow.status === "draft") {
      return errorResponse("Case not found", 404);
    }

    const [boxResult, suspectsResult, cluesResult, revealResult] = await Promise.all([
      admin
        .from("boxes")
        .select("id, code, title, season, status, opens_at, closes_at, reveal_at")
        .eq("id", caseRow.box_id)
        .maybeSingle(),
      admin
        .from("suspects")
        .select("code, display_name, summary, order_index")
        .eq("case_id", caseRow.id)
        .order("order_index", { ascending: true }),
      admin
        .from("clues")
        .select("code, title, body, order_index")
        .eq("case_id", caseRow.id)
        .order("order_index", { ascending: true }),
      caseRow.status === "revealed"
        ? admin
          .from("case_reveals")
          .select("culprit_code, key_clue_code, reveal_md, published_at")
          .eq("case_id", caseRow.id)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (boxResult.error) throw boxResult.error;
    if (suspectsResult.error) throw suspectsResult.error;
    if (cluesResult.error) throw cluesResult.error;
    if (revealResult.error) throw revealResult.error;

    return jsonResponse({
      ok: true,
      case: {
        id: caseRow.id,
        slug: caseRow.slug,
        title: caseRow.title,
        payload: caseRow.payload,
        status: caseRow.status,
        opensAt: caseRow.opens_at,
        closesAt: caseRow.closes_at,
        revealAt: caseRow.reveal_at,
        version: caseRow.version,
        contentHash: caseRow.content_hash,
      },
      box: boxResult.data,
      suspects: suspectsResult.data ?? [],
      clues: cluesResult.data ?? [],
      reveal: revealResult.data,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return errorResponse(message, 500);
  }
});

