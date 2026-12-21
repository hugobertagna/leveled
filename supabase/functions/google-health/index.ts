// Liaison Leveled <-> Google Health API.
// Routes : POST /start, GET /callback, POST /sync, POST /disconnect, POST /widget-token, GET /widget.
// Secrets attendus : GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (et APP_URL si le site change d'adresse).
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CID = Deno.env.get("GOOGLE_CLIENT_ID") ?? "";
const CSECRET = Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "";
const APP_URL = Deno.env.get("APP_URL") ?? "https://hugobertagna.github.io/leveled/";
const REDIRECT = `${SB_URL}/functions/v1/google-health/callback`;
const SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
].join(" ");
const API = "https://health.googleapis.com/v4/users/me/dataTypes";

const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-widget-token",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const back = (result: string) =>
  new Response(null, { status: 302, headers: { Location: `${APP_URL}?gh=${result}#sante` } });

async function userId(req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

// --- "state" signé : relie le retour de Google au bon compte, sans rien stocker.
const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sign(text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(CSECRET + SERVICE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}
async function makeState(uid: string) {
  const payload = `${uid}.${Date.now() + 10 * 60 * 1000}`;
  return `${payload}.${await sign(payload)}`;
}
async function readState(state: string): Promise<string | null> {
  const [uid, exp, sig] = state.split(".");
  if (!uid || !exp || !sig || Number(exp) < Date.now()) return null;
  return (await sign(`${uid}.${exp}`)) === sig ? uid : null;
}

async function tokenRequest(params: Record<string, string>) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CID, client_secret: CSECRET, ...params }),
  });
  return { ok: r.ok, body: await r.json().catch(() => ({})) };
}

// --- Lecture des données
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const civil = (d: Date) => ({
  date: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() },
  time: { hours: 0, minutes: 0, seconds: 0, nanos: 0 },
});
const civilIso = (c: { date?: { year: number; month: number; day: number } }) =>
  c?.date ? `${c.date.year}-${String(c.date.month).padStart(2, "0")}-${String(c.date.day).padStart(2, "0")}` : "";

async function collect(access: string, todayStr: string) {
  const today = new Date(`${todayStr}T00:00:00Z`);
  const errors: string[] = [];
  const g = async (path: string, init?: RequestInit) => {
    const r = await fetch(`${API}/${path}`, { ...init, headers: { Authorization: `Bearer ${access}`, Accept: "application/json", "Content-Type": "application/json" } });
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 160)}`);
    return r.json();
  };
  const part = async <T>(name: string, fn: () => Promise<T>): Promise<T | null> => {
    try { return await fn(); } catch (e) { errors.push(`${name} : ${(e as Error).message}`); return null; }
  };
  const now = new Date();

  const [steps, hourly, latest, rest, sleep] = await Promise.all([
    part("pas", async () => {
      const r = await g("steps/dataPoints:dailyRollUp", { method: "POST", body: JSON.stringify({ range: { start: civil(addDays(today, -6)), end: civil(addDays(today, 1)) }, windowSizeDays: 1 }) });
      const byDay: Record<string, number> = {};
      for (const p of r.rollupDataPoints ?? []) byDay[civilIso(p.civilStartTime)] = Number(p.steps?.countSum ?? 0);
      return Array.from({ length: 7 }, (_, i) => { const d = iso(addDays(today, i - 6)); return { date: d, count: byDay[d] ?? 0 }; });
    }),
    part("fréquence cardiaque", async () => {
      const end = new Date(Math.ceil(now.getTime() / 3600000) * 3600000), start = new Date(end.getTime() - 24 * 3600000);
      const r = await g("heart-rate/dataPoints:rollUp", { method: "POST", body: JSON.stringify({ range: { startTime: start.toISOString(), endTime: end.toISOString() }, windowSize: "3600s" }) });
      return (r.rollupDataPoints ?? [])
        .filter((p: any) => p.heartRate?.beatsPerMinuteAvg != null)
        .map((p: any) => ({ t: p.startTime, avg: p.heartRate.beatsPerMinuteAvg, min: p.heartRate.beatsPerMinuteMin, max: p.heartRate.beatsPerMinuteMax }))
        .sort((a: any, b: any) => (a.t < b.t ? -1 : 1));
    }),
    part("dernière mesure cardiaque", async () => {
      const q = new URLSearchParams({ filter: `heart_rate.sample_time.physical_time >= "${new Date(now.getTime() - 3 * 3600000).toISOString()}"`, pageSize: "1" });
      const p = (await g(`heart-rate/dataPoints?${q}`)).dataPoints?.[0]?.heartRate;
      return p ? { bpm: Number(p.beatsPerMinute), at: p.sampleTime?.physicalTime ?? null } : null;
    }),
    part("fréquence au repos", async () => {
      const q = new URLSearchParams({ filter: `daily_resting_heart_rate.date >= "${iso(addDays(today, -7))}"`, pageSize: "10" });
      const pts = ((await g(`daily-resting-heart-rate/dataPoints?${q}`)).dataPoints ?? []).map((p: any) => p.dailyRestingHeartRate).filter(Boolean);
      pts.sort((a: any, b: any) => (civilIso({ date: a.date }) < civilIso({ date: b.date }) ? 1 : -1));
      return pts[0] ? Number(pts[0].beatsPerMinute) : null;
    }),
    part("sommeil", async () => {
      const q = new URLSearchParams({ filter: `sleep.interval.civil_end_time >= "${iso(addDays(today, -1))}" AND sleep.interval.civil_end_time < "${iso(addDays(today, 1))}"`, pageSize: "25" });
      const all = ((await g(`sleep/dataPoints:reconcile?${q}`)).dataPoints ?? []).map((p: any) => p.sleep).filter((s: any) => s?.interval?.endTime);
      all.sort((a: any, b: any) => (a.interval.endTime < b.interval.endTime ? 1 : -1));
      const s = all.find((x: any) => x.metadata?.mainSleep) ?? all.find((x: any) => !x.metadata?.nap) ?? all[0];
      if (!s) return null;
      return {
        start: s.interval.startTime, end: s.interval.endTime, type: s.type ?? null,
        asleepMin: s.summary?.minutesAsleep != null ? Number(s.summary.minutesAsleep) : null,
        stages: (s.stages ?? []).map((x: any) => ({ type: x.type, start: x.startTime, end: x.endTime })),
      };
    }),
  ]);

  const lastHour = hourly && hourly.length ? hourly[hourly.length - 1] : null;
  return {
    day: todayStr,
    steps,
    hr: hourly || latest || rest != null
      ? { now: latest?.bpm ?? (lastHour ? Math.round(lastHour.avg) : null), at: latest?.at ?? lastHour?.t ?? null, rest: rest ?? null, hourly: hourly ?? [] }
      : null,
    sleep,
    errors,
  };
}

// Historique par jour : tout ce que Google garde sur 90 jours la première fois, puis seulement les derniers jours.
async function saveDays(uid: string, access: string, todayStr: string) {
  const today = new Date(`${todayStr}T00:00:00Z`);
  const { data: last } = await admin.from("health_days").select("day").eq("user_id", uid).order("day", { ascending: false }).limit(1).maybeSingle();
  const back = last ? Math.max(3, Math.min(89, Math.round((today.getTime() - Date.parse(`${last.day}T00:00:00Z`)) / 86400000) + 3)) : 89;
  const from = addDays(today, -back), end = addDays(today, 1), fromStr = iso(from);
  type Row = { steps?: number; bpm_avg?: number; bpm_rest?: number; sleep_min?: number };
  const days: Record<string, Row> = {};
  const put = (d: string, v: Row) => { if (d >= fromStr && d <= todayStr) days[d] = { ...days[d], ...v }; };
  const g = async (path: string, init?: RequestInit) => {
    const r = await fetch(`${API}/${path}`, { ...init, headers: { Authorization: `Bearer ${access}`, Accept: "application/json", "Content-Type": "application/json" } });
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 160)}`);
    return r.json();
  };
  // Lit toutes les pages d'une liste.
  const list = async (path: string, params: Record<string, string>) => {
    const out: any[] = []; let pageToken = "";
    for (let i = 0; i < 12; i++) {
      const r = await g(`${path}?${new URLSearchParams({ ...params, ...(pageToken ? { pageToken } : {}) })}`);
      out.push(...(r.dataPoints ?? [])); pageToken = r.nextPageToken ?? ""; if (!pageToken) break;
    }
    return out;
  };
  const roll = async (type: string, a: Date, b: Date) => (await g(`${type}/dataPoints:dailyRollUp`, { method: "POST", body: JSON.stringify({ range: { start: civil(a), end: civil(b) }, windowSizeDays: 1 }) })).rollupDataPoints ?? [];
  const part = async (name: string, fn: () => Promise<void>) => { try { await fn(); } catch (e) { console.error(`historique ${name}`, (e as Error).message); } };

  await Promise.all([
    part("pas", async () => { for (const p of await roll("steps", from, end)) if (p.steps?.countSum != null) put(civilIso(p.civilStartTime), { steps: Math.round(Number(p.steps.countSum)) }); }),
    part("bpm", async () => {
      // Google limite la fréquence cardiaque à 14 jours par demande.
      for (let a = from; a < end; a = addDays(a, 14)) {
        const b = addDays(a, 14) < end ? addDays(a, 14) : end;
        for (const p of await roll("heart-rate", a, b)) if (p.heartRate?.beatsPerMinuteAvg != null) put(civilIso(p.civilStartTime), { bpm_avg: Math.round(Number(p.heartRate.beatsPerMinuteAvg) * 10) / 10 });
      }
    }),
    part("repos", async () => {
      for (const p of await list("daily-resting-heart-rate/dataPoints", { filter: `daily_resting_heart_rate.date >= "${fromStr}"`, pageSize: "100" })) {
        const r = p.dailyRestingHeartRate; if (r?.beatsPerMinute != null) put(civilIso({ date: r.date }), { bpm_rest: Number(r.beatsPerMinute) });
      }
    }),
    part("sommeil", async () => {
      for (const p of await list("sleep/dataPoints:reconcile", { filter: `sleep.interval.civil_end_time >= "${fromStr}" AND sleep.interval.civil_end_time < "${iso(end)}"`, pageSize: "25" })) {
        const x = p.sleep, m = x?.summary?.minutesAsleep; if (m == null || x.metadata?.nap) continue;
        // La nuit compte pour le jour du réveil, à l'heure locale de la mesure.
        const d = civilIso(x.interval?.civilEndTime ?? {}) || iso(new Date(Date.parse(x.interval.endTime) + (parseFloat(x.interval?.endUtcOffset ?? "0") || 0) * 1000));
        if (Number(m) > (days[d]?.sleep_min ?? 0)) put(d, { sleep_min: Math.round(Number(m)) });
      }
    }),
  ]);
  if (!Object.keys(days).length) return;
  // Une mesure absente cette fois-ci n'efface pas celle déjà enregistrée.
  const { data: old } = await admin.from("health_days").select("day,steps,bpm_avg,bpm_rest,sleep_min").eq("user_id", uid).gte("day", fromStr);
  const prev = Object.fromEntries((old ?? []).map((r: any) => [r.day, r]));
  const rows = Object.entries(days).map(([day, v]) => ({ user_id: uid, day, steps: v.steps ?? prev[day]?.steps ?? null, bpm_avg: v.bpm_avg ?? prev[day]?.bpm_avg ?? null, bpm_rest: v.bpm_rest ?? prev[day]?.bpm_rest ?? null, sleep_min: v.sleep_min ?? prev[day]?.sleep_min ?? null }));
  const { error } = await admin.from("health_days").upsert(rows);
  if (error) console.error("historique", error.message);
}

// Lit les données Google Health d'un compte et met le cache à jour.
async function syncUser(uid: string, today: string) {
  const { data: link } = await admin.from("health_links").select("refresh_token").eq("user_id", uid).maybeSingle();
  if (!link) return { connected: false as const };
  const t = await tokenRequest({ refresh_token: link.refresh_token, grant_type: "refresh_token" });
  if (!t.ok) {
    if (t.body?.error === "invalid_grant") {
      await admin.from("health_links").delete().eq("user_id", uid);
      await admin.from("health_cache").delete().eq("user_id", uid);
      return { connected: false as const, expired: true };
    }
    return { error: "google_token" as const };
  }
  const [data] = await Promise.all([collect(t.body.access_token, today), saveDays(uid, t.body.access_token, today).catch((e) => console.error("historique", e.message))]);
  await admin.from("health_cache").upsert({ user_id: uid, data, synced_at: new Date().toISOString() });
  return { connected: true as const, data };
}
const dayOr = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : iso(new Date()));
const sha = async (text: string) => b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  const route = url.pathname.split("/").filter(Boolean).pop();

  try {
    if (route === "callback" && req.method === "GET") {
      const uid = await readState(url.searchParams.get("state") ?? "");
      const code = url.searchParams.get("code");
      if (!uid) return back("erreur");
      if (!code) return back("refus");
      const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: REDIRECT });
      if (!t.ok || !t.body.refresh_token) { console.error("échange du code", t.body?.error); return back("erreur"); }
      const { error } = await admin.from("health_links").upsert({ user_id: uid, refresh_token: t.body.refresh_token, scopes: t.body.scope ?? null, linked_at: new Date().toISOString() });
      if (error) { console.error(error.message); return back("erreur"); }
      const [data] = await Promise.all([collect(t.body.access_token, iso(new Date())), saveDays(uid, t.body.access_token, iso(new Date())).catch((e) => console.error("historique", e.message))]);
      await admin.from("health_cache").upsert({ user_id: uid, data, synced_at: new Date().toISOString() });
      return back("ok");
    }

    // Widget iPhone : identifié par sa clé personnelle, renvoie seulement le cœur et les pas.
    if (route === "widget" && req.method === "GET") {
      const token = req.headers.get("x-widget-token") ?? "";
      if (token.length < 20) return json({ error: "unauthorized" }, 401);
      const { data: row } = await admin.from("widget_tokens").select("user_id").eq("token_hash", await sha(token)).maybeSingle();
      if (!row) return json({ error: "unauthorized" }, 401);
      const { data: cache } = await admin.from("health_cache").select("data,synced_at").eq("user_id", row.user_id).maybeSingle();
      let data = cache?.data ?? null, at = cache?.synced_at ?? null;
      if (!cache || Date.now() - Date.parse(cache.synced_at) > 5 * 60 * 1000) {
        const r = await syncUser(row.user_id, dayOr(url.searchParams.get("day")));
        if ("connected" in r && !r.connected) return json({ connected: false });
        if ("data" in r && r.data) { data = r.data; at = new Date().toISOString(); }
      }
      if (!data) return json({ connected: false });
      const steps = Array.isArray(data.steps) && data.steps.length ? data.steps[data.steps.length - 1].count : null;
      return json({ connected: true, bpm: data.hr?.now ?? null, steps, at });
    }

    if (req.method !== "POST") return json({ error: "not_found" }, 404);
    const uid = await userId(req);
    if (!uid) return json({ error: "unauthorized" }, 401);

    if (route === "start") {
      if (!CID || !CSECRET) return json({ error: "not_configured" }, 503);
      const q = new URLSearchParams({ client_id: CID, redirect_uri: REDIRECT, response_type: "code", access_type: "offline", prompt: "consent", scope: SCOPES, state: await makeState(uid) });
      return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${q}` });
    }

    if (route === "sync") {
      const body = await req.json().catch(() => ({}));
      const r = await syncUser(uid, dayOr(body?.today));
      return "error" in r ? json(r, 502) : json(r);
    }

    if (route === "widget-token") {
      const token = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer);
      const { error } = await admin.from("widget_tokens").upsert({ user_id: uid, token_hash: await sha(token), created_at: new Date().toISOString() });
      return error ? json({ error: "server" }, 500) : json({ token });
    }

    if (route === "disconnect") {
      const { data: link } = await admin.from("health_links").select("refresh_token").eq("user_id", uid).maybeSingle();
      if (link) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: link.refresh_token }) }).catch(() => {});
      await admin.from("health_links").delete().eq("user_id", uid);
      await admin.from("health_cache").delete().eq("user_id", uid);
      await admin.from("health_days").delete().eq("user_id", uid);
      return json({ connected: false });
    }

    return json({ error: "not_found" }, 404);
  } catch (e) {
    console.error((e as Error).message);
    return route === "callback" ? back("erreur") : json({ error: "server" }, 500);
  }
});
