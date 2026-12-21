import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const headers = {
  "Access-Control-Allow-Origin": "https://lukasmonken.github.io",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
  "Cache-Control": "no-store",
};
const reply = (status: number, data: Record<string, string> = {}) =>
  Response.json(data, { status, headers });
const hex = (bytes: Uint8Array) => Array.from(bytes, x => x.toString(16).padStart(2, "0")).join("");
async function digest(code: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))));
}

// O cadastro é público. A recuperação exige uma chave aleatória de uso único.
// Os endereços internos não são caixas de e-mail, nem são usados para envio.
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST" || !req.headers.get("content-type")?.startsWith("application/json"))
    return reply(400);
  try {
    const body = await req.text();
    if (body.length > 2048) return reply(400);
    const { action, login, password, key } = JSON.parse(body);
    if (!["create", "recover", "renew"].includes(action) || typeof password !== "string" ||
        password.length < 12 || password.length > 128 || new TextEncoder().encode(password).length > 72 ||
        (action === "create" && (typeof login !== "string" || !/^[a-z][a-z0-9_]{3,29}$/.test(login))) ||
        (action === "recover" && (typeof key !== "string" || !/^[0-9a-f]{48}$/.test(key)))) return reply(400);

    const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const budget = await client.rpc("take_account_slot", { operation: action === "renew" ? "recover" : action });
    if (budget.error) return reply(503);
    if (!budget.data) return reply(429);
    const next = hex(crypto.getRandomValues(new Uint8Array(24)));
    const hashed = await digest(next);
    if (action === "create") {
      const { data, error } = await client.auth.admin.createUser({
        email: login + "@conta.observatorio.invalid", password, email_confirm: true,
      });
      if (error || !data.user) return reply(400);
      const saved = await client.from("account_recovery").insert({ user_id: data.user.id, digest: hashed });
      if (saved.error) {
        await client.auth.admin.deleteUser(data.user.id);
        return reply(503);
      }
      return reply(201, { key: next });
    }
    if (action === "renew") {
      const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
      if (!token) return reply(400);
      const current = await client.auth.getUser(token);
      const owner = current.data.user;
      if (current.error || !owner?.email?.endsWith("@conta.observatorio.invalid")) return reply(400);
      const verifier = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
        { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const check = await verifier.auth.signInWithPassword({ email: owner.email, password });
      if (check.error || check.data.user?.id !== owner.id) return reply(400);
      await verifier.auth.signOut({ scope: "local" });
      const saved = await client.from("account_recovery").upsert({ user_id: owner.id, digest: hashed });
      return saved.error ? reply(503) : reply(200, { key: next });
    }
    // A troca condicional impede que duas requisições consumam a mesma chave.
    const old = await digest(key);
    const { data, error } = await client.from("account_recovery").update({ digest: hashed })
      .eq("digest", old).select("user_id").maybeSingle();
    if (error || !data) return reply(400);
    const reset = await client.auth.admin.updateUserById(data.user_id, { password });
    if (reset.error) {
      await client.from("account_recovery").update({ digest: old }).eq("digest", hashed);
      return reply(400);
    }
    return reply(200, { key: next, login: reset.data.user.email!.split("@")[0] });
  } catch {
    return reply(400);
  }
});
