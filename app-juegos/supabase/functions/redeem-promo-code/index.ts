import { createClient } from "npm:@supabase/supabase-js@2";

// All the real work (attempt limit, one redemption per user, atomic counter, keep an existing paid
// plan) lives in the redeem_promo_code() database function; this just checks who is asking.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MESSAGES: Record<string, { status: number; error: string }> = {
  invalid: { status: 400, error: "That code isn't valid." },
  fully_redeemed: { status: 400, error: "That code has already been fully redeemed." },
  already_used: { status: 400, error: "You've already used that code." },
  has_plan: { status: 400, error: "You already have an active plan, so there's nothing to redeem." },
  rate_limited: { status: 429, error: "Too many attempts. Please wait a while and try again." },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: jsonHeaders });

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: jsonHeaders });
    }

    const { code } = await req.json();
    if (!code || typeof code !== "string") {
      return new Response(JSON.stringify({ error: "Missing code." }), { status: 400, headers: jsonHeaders });
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data, error } = await admin.rpc("redeem_promo_code", { p_user: user.id, p_code: code });
    if (error) throw error;

    if (data === "ok") return new Response(JSON.stringify({ success: true }), { headers: jsonHeaders });
    const m = MESSAGES[data as string] ?? MESSAGES.invalid;
    return new Response(JSON.stringify({ error: m.error }), { status: m.status, headers: jsonHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }), { status: 500, headers: jsonHeaders });
  }
});
