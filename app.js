/* Leveled : suivi de poids et de musculation. Données dans Supabase, une ligne par compte. */
const sb = supabase.createClient(HUGTRACK_CONFIG.url, HUGTRACK_CONFIG.key);

/* ---------- Outils ---------- */
const pad = n => String(n).padStart(2, '0');
const T = new Date(); T.setHours(12, 0, 0, 0);
const day = n => { const d = new Date(T); d.setDate(d.getDate() + n); return d; };
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const wd = d => (d.getDay() + 6) % 7; // 0 = lundi
const kg = v => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const int = v => Math.round(v).toLocaleString('fr-FR');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dShort = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const dLong = d => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const mmss = s => `${pad(Math.floor(s / 60))}:${pad(Math.floor(s % 60))}`;
const WD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const WDN = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

const ICON = {
  home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/></svg>',
  bar: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12h18M6 8v8M18 8v8M9 6v12M15 6v12"/></svg>',
  scale: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9a5.5 5.5 0 0 1 8 0M12 9l1.5-2"/></svg>',
  heart: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  heartS: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  steps: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><ellipse cx="8" cy="9" rx="3" ry="5"/><rect x="5.5" y="16" width="5" height="4" rx="2"/><ellipse cx="16.5" cy="7" rx="2.6" ry="4.5"/><rect x="14.3" y="13" width="4.4" height="3.6" rx="1.8"/></svg>',
  trend: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8M15 7h6v6"/></svg>',
  user: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-3.5 4.5-5 8-5s6.500 1.500 8 5"/></svg>',
  moon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>'
};

/* ---------- Santé : données Google Health ---------- */
const STAGE = { E: ['Éveil', 'var(--ember)'], R: ['Paradoxal', 'var(--stage-r)'], L: ['Léger', 'var(--sky)'], P: ['Profond', 'var(--stage-p)'] };
const hm = m => { const r = Math.round(m); return `${Math.floor(r / 60)} h ${pad(r % 60)}`; };
const hhmm = t => { const d = new Date(t); return `${d.getHours()} h ${pad(d.getMinutes())}`; };
const STG = { AWAKE: 'E', RESTLESS: 'E', OUT_OF_BED: 'E', REM: 'R', LIGHT: 'L', ASLEEP: 'L', DEEP: 'P' };
function realHealth(x) {
  const H = { demo: false, errors: x.errors || [], steps: null, hr: null, sleep: null };
  if (Array.isArray(x.steps)) H.steps = x.steps.map(p => ({ d: fromIso(p.date), v: +p.count || 0 }));
  if (x.hr) H.hr = { now: x.hr.now ?? null, rest: x.hr.rest ?? null, hourly: (x.hr.hourly || []).filter(p => p.avg != null).map(p => ({ h: new Date(p.t).getHours(), v: Math.round(p.avg) })) };
  if (x.sleep && x.sleep.start && x.sleep.end) {
    const a = Date.parse(x.sleep.start), b = Date.parse(x.sleep.end), tot = { E: 0, R: 0, L: 0, P: 0 };
    const segs = (x.sleep.stages || []).map(g => { const c = STG[g.type] || 'L', m = (Date.parse(g.end) - Date.parse(g.start)) / 60000; tot[c] += m; return [c, (Date.parse(g.start) - a) / 60000, m]; });
    H.sleep = { asleep: x.sleep.asleepMin ?? (segs.length ? tot.R + tot.L + tot.P : (b - a) / 60000), span: Math.max(1, (b - a) / 60000), from: hhmm(a), to: hhmm(b), segs, tot };
  }
  return H;
}
const health = () => db.health?.data ? realHealth(db.health.data) : null;

/* ---------- État ---------- */
let user = null, db = null, booting = true, loadErr = false;
// Le chrono en cours reste sur l'appareil : il n'a de sens que pendant la séance.
const LKEY = 'hugtrack-local-v1';
let local = { chrono: { run: false, at: 0, acc: 0 } };
try { Object.assign(local, JSON.parse(localStorage.getItem(LKEY) || '{}')); } catch (e) {}
// Habillage : « v1 » (ciel) ou « v2 » (Système, avec les rangs). ?skin=v2 dans l'adresse le change aussi.
{ const q = new URLSearchParams(location.search).get('skin'); if (q === 'v1' || q === 'v2' || q === 'v3') { local.skin = q; try { localStorage.setItem(LKEY, JSON.stringify(local)); } catch (e) {} } }
// Sans choix enregistré sur l'appareil, l'apparence est HUD.
if (!['v1', 'v2', 'v3'].includes(local.skin)) local.skin = 'v3';
const V2 = () => local.skin === 'v2' || local.skin === 'v3', HUD = () => local.skin === 'v3';
function applySkin() {
  const r = document.documentElement;
  if (V2()) { r.dataset.skin = 'system'; r.dataset.theme = 'dark'; } else { delete r.dataset.skin; delete r.dataset.theme; }
  if (HUD()) r.dataset.hud = '1'; else delete r.dataset.hud;
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.dataset.base ??= m.content; m.content = HUD() ? '#04070D' : V2() ? '#040913' : m.dataset.base; });
}
applySkin();
const saveLocal = () => { try { localStorage.setItem(LKEY, JSON.stringify(local)); } catch (e) {} };
let selDay = wd(T), range = 30, showAll = false, connectMsg = false, acctMode = 'login', authMsg = null, authEmail = '', authBusy = false, rest = null, syncing = false, progEx = null, LIB = null, widgetCode = null;
const progCache = {};

/* ---------- Données ---------- */
let toastTimer;
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 4500); }
// Fenêtre de notification au centre de l'écran. actions : [texte, rubrique à ouvrir ou '', bouton principal ?]
let popTimer;
function closePop() { const el = document.getElementById('pop'); clearTimeout(popTimer); el.hidden = true; el.innerHTML = ''; }
function pop({ title = 'Notification', html, actions = [['OK', '', true]], auto = 0 }) {
  const el = document.getElementById('pop');
  el.innerHTML = `<div class="pop-win" role="alertdialog" aria-labelledby="pop-t" aria-describedby="pop-m">
    <div class="pop-head"><span class="pop-ico" aria-hidden="true">!</span><span class="pop-title" id="pop-t">${title}</span></div>
    <p class="pop-msg" id="pop-m">${html}</p>
    <div class="pop-actions">${actions.map(a => `<button class="btn ${a[2] ? 'primary' : 'ghost'}" data-act="pop-close" data-to="${a[1] || ''}">${a[0]}</button>`).join('')}</div>
  </div>`;
  el.hidden = false; clearTimeout(popTimer); if (auto) popTimer = setTimeout(closePop, auto);
}
const failed = error => { if (error) { console.error(error); toast("Enregistrement impossible. Vérifie ta connexion et réessaie."); } };

async function fetchAll(make) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999);
    if (error) return { error };
    out.push(...data);
    if (data.length < 1000) return { data: out };
  }
}
async function load() {
  db = null; loadErr = false; render(false);
  const uid = user.id;
  const [p, w, s, hc, lg, stt, qs, fr, pf, ev, hd] = await Promise.all([
    sb.from('profiles').select('*').eq('user_id', uid).maybeSingle(),
    sb.from('weights').select('day,kg').eq('user_id', uid).order('day'),
    sb.from('workouts').select('day,done,duration_s,sets').eq('user_id', uid),
    sb.from('health_cache').select('data,synced_at').eq('user_id', uid).maybeSingle(),
    fetchAll(() => sb.from('set_logs').select('day,exercise,set_no,kg,reps').eq('user_id', uid).gte('day', iso(day(-120))).order('day').order('exercise').order('set_no')),
    sb.from('exercise_stats').select('exercise,sets,last_day,max_kg,first_kg').eq('user_id', uid),
    sb.from('quests').select('day,tasks').eq('user_id', uid),
    sb.rpc('friends_list'),
    fetchAll(() => sb.from('perfs').select('id,kind,day,value,reps,created_at').eq('user_id', uid).order('day').order('created_at')),
    fetchAll(() => sb.from('stat_events').select('key,day,stat,delta,label').eq('user_id', uid).order('day').order('created_at').order('key')),
    fetchAll(() => sb.from('health_days').select('day,steps,bpm_avg,bpm_rest,sleep_min').eq('user_id', uid).order('day'))
  ]);
  if (!user || user.id !== uid) return;
  let profile = p.data, err = p.error || w.error || s.error || lg.error || stt.error || qs.error || pf.error || ev.error || hd.error;
  if (!err && !profile) {
    const ins = await sb.from('profiles').insert({ user_id: uid, prenom: user.user_metadata?.prenom || null, program: {} }).select().single();
    profile = ins.data; err = ins.error;
  }
  if (err) { console.error(err); loadErr = true; render(false); return; }
  // Identifiant public : créé une fois, modifiable ensuite dans Mon compte.
  for (let i = 0; i < 4 && !profile.username; i++) {
    const u = ((profile.prenom || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').slice(0, 12) || 'joueur') + Math.floor(1000 + Math.random() * 9000);
    if (!(await sb.from('profiles').update({ username: u }).eq('user_id', uid)).error) profile.username = u;
  }
  db = {
    profile,
    weights: Object.fromEntries(w.data.map(r => [r.day, +r.kg])),
    workouts: Object.fromEntries(s.data.map(r => [r.day, { done: r.done, duration_s: r.duration_s, sets: r.sets || {} }])),
    health: hc.data || null,
    logs: {},
    quests: Object.fromEntries(qs.data.map(r => [r.day, Array.isArray(r.tasks) ? r.tasks : []])),
    friends: fr.data || [],
    perfs: pf.data.filter(p => PERF[p.kind]).map(p => ({ ...p, value: +p.value })), events: ev.data, days: hd.data,
    stats: Object.fromEntries(stt.data.map(r => [r.exercise, { sets: r.sets, last_day: r.last_day, max_kg: +r.max_kg || 0, first_kg: +r.first_kg || 0 }]))
  };
  for (const r of lg.data) ((db.logs[r.day] ??= {})[r.exercise] ??= []).push({ kg: +r.kg, reps: +r.reps });
  for (const k in progCache) delete progCache[k];
  const gh = new URLSearchParams(location.search).get('gh');
  if (gh) { history.replaceState(null, '', location.pathname + '#sante'); current = 'sante'; }
  render(false);
  if (gh) toast(gh === 'ok' ? 'Google Health est relié.' : gh === 'refus' ? 'Liaison Google Health annulée.' : 'La liaison Google Health a échoué. Réessaie.');
  const td = iso(new Date());
  if (local.lastOpen !== td) {
    local.lastOpen = td; saveLocal();
    const w0 = workout(wd(T)), needS = w0 && !db.workouts[td]?.done, needW = db.weights[td] == null;
    if ((needS || needW) && !gh) pop({ title: 'Rappel du jour', html: [needS ? `Séance du jour : <b>${esc(w0.nom)}</b>, ${w0.ex.length} exercice${w0.ex.length > 1 ? 's' : ''}.` : '', needW ? "C'est <b>l'heure de la pesée</b>." : ''].filter(Boolean).join('<br>'),
      actions: [...(needS ? [['Voir ma séance', 'seances', true]] : []), ...(needW ? [['Me peser', 'poids', !needS]] : []), ['Plus tard', '']] });
  }
  await settleDays();
  if (!db) return;
  // Sans historique par jour encore enregistré, on synchronise tout de suite pour le récupérer.
  if (db.health && (!db.days.length || Date.now() - Date.parse(db.health.synced_at) > 10 * 60 * 1000)) syncHealth(false); else settleSteps();
}
async function syncHealth(manual) {
  if (syncing || !db) return;
  syncing = true; if (manual) render(true);
  let res; try { res = await sb.functions.invoke('google-health/sync', { method: 'POST', body: { today: iso(new Date()) } }); } catch (e) { res = { error: e }; }
  syncing = false;
  if (!db) return;
  if (res.error || !res.data) { if (manual) toast('Synchronisation impossible. Réessaie plus tard.'); }
  else if (!res.data.connected) { db.health = null; if (res.data.expired) toast('La liaison Google Health a expiré. Relie-la à nouveau.'); }
  else { db.health = { data: res.data.data, synced_at: new Date().toISOString() }; loadDays(); }
  if (manual || current === 'accueil' || current === 'sante') render(true);
}
async function connectHealth() {
  let res; try { res = await sb.functions.invoke('google-health/start', { method: 'POST' }); } catch (e) { res = { error: e }; }
  if (res.data?.url) location.href = res.data.url; else { connectMsg = true; render(true); }
}
async function disconnectHealth() {
  let res; try { res = await sb.functions.invoke('google-health/disconnect', { method: 'POST' }); } catch (e) { res = { error: e }; }
  if (res.error) return toast('Impossible de délier pour le moment. Réessaie.');
  db.health = null; db.days = []; connectMsg = false; render(true); toast('Google Health est délié.');
}
async function saveWeight(d, v) { db.weights[d] = v; render(true); failed((await sb.from('weights').upsert({ user_id: user.id, day: d, kg: v })).error); }
async function deleteWeight(d) { delete db.weights[d]; render(true); failed((await sb.from('weights').delete().eq('user_id', user.id).eq('day', d)).error); }
async function saveWorkout(k) { const r = db.workouts[k]; failed((await sb.from('workouts').upsert({ user_id: user.id, day: k, done: r.done, duration_s: r.duration_s, sets: r.sets, updated_at: new Date().toISOString() })).error); }
async function saveProfile(patch) { Object.assign(db.profile, patch); const { error } = await sb.from('profiles').update(patch).eq('user_id', user.id); failed(error); return !error; }

const series = () => Object.entries(db.weights).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([d, v]) => ({ d, v }));
const workout = w => { const p = db.profile.program?.[w]; return p && p.ex && p.ex.length ? p : null; };
const getW = k => db.workouts[k] || (db.workouts[k] = { done: false, duration_s: null, sets: {} });
function status(d) {
  const k = iso(d);
  if (db.workouts[k]?.done) return 'done';
  if (!workout(wd(d))) return 'rest';
  if (k >= iso(T)) return 'planned';
  return k < iso(new Date(db.profile.created_at)) ? 'rest' : 'missed';
}
const monday = () => day(-wd(T));
const weekDate = i => { const d = monday(); d.setDate(d.getDate() + i); return d; };

/* ---------- Séries faites ---------- */
const fmtKg = v => (+v).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const setTxt = g => +g.kg ? `${fmtKg(g.kg)} kg × ${g.reps}` : `${g.reps} rép.`;
function lastTime(name, before) {
  let best = null;
  for (const dd in db.logs) if (dd < before && db.logs[dd][name]?.length && (!best || dd > best)) best = dd;
  return best ? { day: best, sets: db.logs[best][name] } : null;
}
// Écart avec la série d'avant : la charge si elle a changé, sinon les répétitions.
function setDelta(cur, prev) {
  if (!prev) return '';
  const dk = Math.round((cur.kg - prev.kg) * 100) / 100, dr = cur.reps - prev.reps;
  if (dk) return `<span class="pill ${dk > 0 ? 'good' : 'up'}">${dk > 0 ? '+' : '−'}${fmtKg(Math.abs(dk))} kg</span>`;
  if (dr) return `<span class="pill ${dr > 0 ? 'good' : 'up'}">${dr > 0 ? '+' : '−'}${Math.abs(dr)}</span>`;
  return '<span class="pill flat">=</span>';
}
function exBlock(e, i, k, d) {
  const logs = db.logs[k]?.[e.nom] || [], n = Math.max(Math.max(1, Math.min(10, +e.s || 1)), logs.length), prev = lastTime(e.nom, k);
  let out = '';
  for (let j = 0; j < n; j++) {
    const g = logs[j];
    if (g) out += `<div class="setrow done"><span class="sn">${j + 1}</span><b>${setTxt(g)}</b>${setDelta(g, logs[j - 1])}${j === logs.length - 1 ? `<button class="del" data-act="unset" data-ex="${i}" aria-label="Annuler la série ${j + 1}">×</button>` : ''}</div>`;
    else if (j === logs.length && d <= T) {
      const pk = logs[j - 1]?.kg ?? prev?.sets[j]?.kg ?? prev?.sets[0]?.kg ?? (+e.kg || 0);
      out += `<form class="setrow active" data-form="set" data-ex="${i}"><span class="sn">${j + 1}</span>
        <label class="mini-field"><input id="set-kg-${i}" type="number" inputmode="decimal" step="0.25" min="0" max="1000" value="${pk}" aria-label="Charge en kilos, ${esc(e.nom)}"><span>kg</span></label>
        <label class="mini-field"><input id="set-reps-${i}" type="number" inputmode="numeric" step="1" min="0" max="1000" value="${+e.r || 0}" aria-label="Répétitions, ${esc(e.nom)}"><span>rép.</span></label>
        <button class="mini primary" type="submit">Valider</button></form>`;
    } else out += `<div class="setrow todo"><span class="sn">${j + 1}</span><span class="muted small">${+e.kg ? fmtKg(e.kg) + ' kg × ' : ''}${+e.r || 0} prévues</span></div>`;
  }
  return `<div class="ex"><div class="row between"><h3>${esc(e.nom)}</h3><span class="small muted">${Math.max(1, Math.min(10, +e.s || 1))} × ${+e.r || 0}${+e.kg ? ' · ' + fmtKg(e.kg) + ' kg' : ''}</span></div>
    ${prev ? `<p class="small muted">Dernière fois, le ${dShort(fromIso(prev.day))} : ${prev.sets.map(setTxt).join(' · ')}</p>` : ''}
    <div class="setlist">${out}</div>
    <button class="rm" data-act="rm-ex" data-i="${i}">Retirer du programme</button></div>`;
}
async function logSet(i) {
  const k = iso(weekDate(selDay)), e = workout(selDay)?.ex[i]; if (!e) return;
  const kgv = Math.round(parseFloat(String(document.getElementById('set-kg-' + i).value).replace(',', '.')) * 100) / 100, reps = Math.round(+document.getElementById('set-reps-' + i).value);
  if (!isFinite(kgv) || kgv < 0 || kgv > 1000 || !isFinite(reps) || reps < 0 || reps > 1000) return toast('Entre une charge et un nombre de répétitions valides.');
  const logs = (db.logs[k] ??= {})[e.nom] ??= [];
  logs.push({ kg: kgv, reps });
  const st = db.stats[e.nom] ??= { sets: 0, last_day: k, max_kg: kgv, first_kg: kgv }; st.sets++; if (k > st.last_day) st.last_day = k;
  if (kgv > st.max_kg) { if (st.max_kg > 0) addEvents([{ key: `l:${k}:${e.nom}`, day: k, stat: 'f', delta: PT.charge, label: `Charge en hausse : ${e.nom}` }]); st.max_kg = kgv; }
  delete progCache[e.nom];
  if (k === iso(T) && !db.workouts[k]?.done) {
    const dur = db.profile.rest_dur * 1000;
    rest = { end: Date.now() + dur, dur }; scheduleBeep(dur / 1000);
    if (!local.chrono.run && !local.chrono.acc) { local.chrono = { run: true, at: Date.now(), acc: 0 }; saveLocal(); }
  }
  render(true);
  failed((await sb.from('set_logs').upsert({ user_id: user.id, day: k, exercise: e.nom, set_no: logs.length, kg: kgv, reps })).error);
}
async function unlogSet(i) {
  const k = iso(weekDate(selDay)), e = workout(selDay)?.ex[i], logs = e && db.logs[k]?.[e.nom]; if (!logs?.length) return;
  const no = logs.length, gone = logs.pop();
  const st = db.stats[e.nom]; if (st && --st.sets <= 0) delete db.stats[e.nom];
  else if (st && gone.kg === st.max_kg) {
    const left = Object.values(db.logs).flatMap(x => x[e.nom] || []).map(x => x.kg), max = Math.max(0, ...left);
    if (max < st.max_kg) { st.max_kg = max; dropEvents(`l:${k}:${e.nom}`); }
  }
  delete progCache[e.nom];
  render(true);
  failed((await sb.from('set_logs').delete().eq('user_id', user.id).eq('day', k).eq('exercise', e.nom).eq('set_no', no)).error);
}
// Bip de fin de repos, programmé à l'avance (fonctionne tant que l'app reste ouverte à l'écran).
let actx = null, beeps = [];
function cancelBeep() { beeps.forEach(o => { try { o.stop(); o.disconnect(); } catch (e) {} }); beeps = []; }
function scheduleBeep(sec) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); cancelBeep();
    [0, 0.35, 0.7].forEach(o => { const osc = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + sec + o;
      osc.frequency.value = 880; g.gain.value = 0.25; osc.connect(g); g.connect(actx.destination); osc.start(t); osc.stop(t + 0.2); beeps.push(osc); });
  } catch (e) {}
}

/* ---------- Chrono et repos ---------- */
const chronoSec = () => Math.floor((local.chrono.acc + (local.chrono.run ? Date.now() - local.chrono.at : 0)) / 1000);
function tick() {
  const el = document.getElementById('chrono-t'); if (el) el.textContent = mmss(chronoSec());
  const r = document.getElementById('rest');
  if (!rest) { r.hidden = true; r.dataset.mode = ''; return; }
  const left = Math.ceil((rest.end - Date.now()) / 1000);
  if (left <= 0) {
    if (Date.now() - rest.end > 5000) { rest = null; r.hidden = true; r.dataset.mode = ''; return; }
    if (r.dataset.mode !== 'end') {
      r.dataset.mode = 'end'; r.innerHTML = '<span class="time">Repos terminé</span><span style="flex:1"></span><button data-act="rest-skip">OK</button>';
      pop({ html: 'Repos terminé.<br><b>Nouvelle série</b> : à toi de jouer.', actions: [["C'est parti", '', true]], auto: 8000 });
    }
  } else {
    if (r.dataset.mode !== 'run') { r.dataset.mode = 'run'; r.innerHTML = '<span class="small">Repos</span><span class="time" id="rest-t"></span><span class="bar"><i id="rest-b"></i></span><button data-act="rest-skip">Passer</button>'; }
    document.getElementById('rest-t').textContent = mmss(left);
    document.getElementById('rest-b').style.width = (100 * (1 - (rest.end - Date.now()) / rest.dur)).toFixed(1) + '%';
  }
  r.hidden = false;
}
function chronoBox() {
  const sec = chronoSec(), run = local.chrono.run;
  return `<div class="chrono"><div><span class="label">Chrono de séance</span><div class="time" id="chrono-t">${mmss(sec)}</div></div>
    <div class="ctl"><button class="mini primary" data-act="chrono">${run ? 'Pause' : sec > 0 ? 'Reprendre' : 'Démarrer'}</button><button class="mini ghost" data-act="chrono-reset">Remettre à zéro</button></div></div>
    <div class="row between" style="margin-bottom:4px"><span class="small muted">Repos après chaque série</span>
    <div class="seg" role="group" aria-label="Durée du repos">${[[60, '1 min'], [90, '1 min 30'], [120, '2 min']].map(([v, l]) => `<button class="${db.profile.rest_dur === v ? 'on' : ''}" data-act="restdur" data-v="${v}">${l}</button>`).join('')}</div></div>`;
}

/* ---------- Rangs (V2) : des points gagnés avec la régularité et la progression ---------- */
const RANKS = [['F', 0], ['E', 500], ['D', 1500], ['C', 3500], ['B', 7000], ['A', 12000], ['S', 20000], ['SS', 32000], ['SSS', 50000]];
const XP = { seance: 100, serie: 5, pesee: 10, charge: 25, poids: 150 };
function rankInfo() {
  const st = Object.values(db.stats), s = series(), goal = db.profile.goal_kg == null ? null : +db.profile.goal_kg;
  const seances = Object.values(db.workouts).filter(w => w.done).length;
  const sets = st.reduce((a, x) => a + x.sets, 0);
  const charge = st.reduce((a, x) => a + Math.max(0, x.max_kg - x.first_kg), 0);
  let kilos = 0;
  if (goal != null && s.length > 1) { const start = s[0].v, cur = s[s.length - 1].v, dir = Math.sign(goal - start); kilos = Math.max(0, Math.min((cur - start) * dir, Math.abs(goal - start))); }
  const parts = [
    ['Séances validées', seances, XP.seance, int(seances)],
    ['Séries validées', sets, XP.serie, int(sets)],
    ['Pesées', s.length, XP.pesee, int(s.length)],
    ['Kilos gagnés sur tes charges', charge, XP.charge, fmtKg(charge) + ' kg'],
    ['Kilos vers ton objectif de poids', kilos, XP.poids, fmtKg(Math.round(kilos * 10) / 10) + ' kg'],
    ['Quêtes du jour', questXp(), 1, '', `${questCount()} objectif${questCount() > 1 ? 's' : ''} accompli${questCount() > 1 ? 's' : ''}`]
  ].map(([nom, n, u, txt, d]) => ({ nom, u, txt, d, pts: Math.round(n * u) }));
  const total = parts.reduce((a, p) => a + p.pts, 0);
  let i = 0; while (i < RANKS.length - 1 && total >= RANKS[i + 1][1]) i++;
  const cur = RANKS[i], nxt = RANKS[i + 1] || null;
  return { parts, total, i, rank: cur[0], next: nxt && nxt[0], left: nxt ? nxt[1] - total : 0, pct: nxt ? Math.round((total - cur[1]) / (nxt[1] - cur[1]) * 100) : 100, from: cur[1], to: nxt ? nxt[1] : null };
}
/* ---------- Quêtes du jour ---------- */
const QSTAT = { f: 'Force', e: 'Endurance', a: 'Agilité', v: 'Volonté' };
// [texte, stat, valeurs possibles, XP par unité]
const QDEF = [
  ['{n} pompes', 'f', [10, 15, 20, 25, 30, 40, 50, 60], 1], ['{n} pompes diamant', 'f', [8, 12, 15, 20], 1.6], ['{n} pompes pieds surélevés', 'f', [10, 15, 20, 25], 1.4],
  ['{n} pompes larges', 'f', [10, 15, 20, 30], 1.1], ['{n} squats', 'f', [20, 30, 40, 50, 60, 80, 100], 0.6], ['{n} fentes par jambe', 'f', [10, 15, 20, 25], 1.4],
  ['{n} dips sur une chaise', 'f', [10, 15, 20, 30], 1.2], ['{n} tractions', 'f', [3, 5, 8, 10, 12], 4], ['{n} crunchs', 'f', [20, 30, 40, 50], 0.6],
  ['{n} relevés de jambes', 'f', [10, 15, 20, 30], 1], ['{n} relevés de bassin', 'f', [20, 30, 40], 0.7], ['{n} squats bulgares par jambe', 'f', [8, 10, 12, 15], 2],
  ['{n} extensions mollets', 'f', [30, 40, 50, 60], 0.5], ['{n} pompes lentes (3 s à la descente)', 'f', [8, 10, 12, 15], 2.2],
  ['{n} min de course', 'e', [5, 10, 15, 20, 25, 30], 2.5], ['{n} min de marche rapide', 'e', [15, 20, 30, 45, 60], 1], ['{n} min de vélo', 'e', [10, 15, 20, 30, 45], 1.5],
  ['{n} min de corde à sauter', 'e', [2, 3, 5, 8, 10], 5], ['{n} jumping jacks', 'e', [30, 50, 80, 100, 150], 0.4], ['{n} étages montés à pied', 'e', [5, 8, 10, 15, 20], 3],
  ['{n} pas dans la journée', 'e', [6000, 8000, 10000, 12000], 0.004], ['{n} min de natation', 'e', [10, 15, 20, 30], 2], ['{n} sprints de 30 secondes', 'e', [4, 6, 8, 10], 5],
  ['{n} min de rameur', 'e', [5, 10, 15, 20], 2.5],
  ['{n} burpees', 'a', [10, 15, 20, 25, 30], 2], ['{n} mountain climbers', 'a', [20, 30, 40, 60, 80], 0.6], ['{n} montées de genoux', 'a', [30, 50, 80, 100], 0.5],
  ['{n} talons-fesses', 'a', [30, 50, 80, 100], 0.5], ['{n} squats sautés', 'a', [10, 15, 20, 30], 1.4], ['{n} sauts latéraux', 'a', [20, 30, 40, 50], 0.8],
  ["{n} min d'étirements", 'a', [5, 10, 15, 20], 3], ['{n} min de mobilité des hanches et des épaules', 'a', [5, 10, 15], 3.5], ["{n} s d'équilibre sur chaque jambe", 'a', [30, 45, 60, 90], 0.4],
  ['{n} fentes sautées', 'a', [10, 16, 20, 30], 1.5], ['{n} min de shadow boxing', 'a', [3, 5, 8, 10], 4],
  ['{n} min de gainage', 'v', [1, 2, 3, 4, 5], 10], ['{n} s de gainage latéral par côté', 'v', [30, 45, 60, 90], 0.5], ['{n} s de chaise contre le mur', 'v', [30, 45, 60, 90, 120], 0.4],
  ['{n} supermans', 'v', [15, 20, 30, 40], 1], ['{n} min de respiration calme', 'v', [5, 10, 15], 3], ["{n} litres d'eau dans la journée", 'v', [2, 2.5, 3], 12],
  ['{n} s de gainage creux (hollow hold)', 'v', [20, 30, 45, 60], 0.7], ['Une douche froide', 'v', [1], 30], ["Aucun sucre ajouté aujourd'hui", 'v', [1], 40],
  ['Au lit avant 23 h', 'v', [1], 30], ['Aucun écran 30 min avant de dormir', 'v', [1], 30], ['Prendre les escaliers toute la journée', 'v', [1], 25]
];
const QUESTS = QDEF.flatMap(([t, s, vals, u]) => vals.map(n => ({ t: t.replace('{n}', n.toLocaleString('fr-FR')), s, xp: Math.max(15, Math.min(60, Math.round(n * u / 5) * 5)) })));
const QBONUS = 50, QN = 3;
// Tirage du jour : la date sert de graine, donc la même quête pour tout le monde ce jour-là.
function dailyQuest(k) {
  let a = 2166136261; for (const c of 'leveled-' + k) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const st = Object.keys(QSTAT); for (let i = st.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [st[i], st[j]] = [st[j], st[i]]; }
  return st.slice(0, QN).map(x => { const pool = QUESTS.filter(q => q.s === x); return pool[Math.floor(r() * pool.length)]; });
}
const questXp = () => Object.values(db.quests).reduce((a, t) => a + t.reduce((b, x) => b + (+x.xp || 0), 0) + (t.length >= QN ? QBONUS : 0), 0);
const questCount = () => Object.values(db.quests).reduce((a, t) => a + t.length, 0);
function questCard() {
  const k = iso(T), q = dailyQuest(k), done = db.quests[k] || [], all = done.length >= q.length, tot = q.reduce((a, x) => a + x.xp, 0) + QBONUS;
  return `<section class="card quest">
      <div class="card-head"><span class="label">Quête du jour</span><span class="small muted">${done.length}/${q.length}</span></div>
      ${q.map((x, i) => { const ok = done.some(t => t.i === i); return `<button class="qrow${ok ? ' ok' : ''}" data-act="quest" data-i="${i}" aria-pressed="${ok}"><span class="qbox" aria-hidden="true"></span><span class="qtxt"><b>${esc(x.t)}</b><span>${QSTAT[x.s]}</span></span>${V2() ? `<span class="qxp">+${x.xp} XP</span>` : ''}</button>`; }).join('')}
      <p class="qreward${all ? ' ok' : ''}">${all ? 'Quête accomplie' + (V2() ? ` : +${tot} XP` : '.') : V2() ? `Récompense complète : +${tot} XP, dont ${QBONUS} de bonus` : 'Coche chaque objectif une fois fait.'}</p>
    </section>`;
}
async function toggleQuest(i) {
  const k = iso(T), q = dailyQuest(k), cur = db.quests[k] ??= [], at = cur.findIndex(t => t.i === i);
  if (!q[i]) return;
  scoreQuest(k, i, q[i].s, at < 0, cur.length + 1 === q.length);
  if (at >= 0) cur.splice(at, 1);
  else { cur.push({ i, xp: q[i].xp, s: q[i].s }); setTimeout(() => { const el = document.querySelector(`[data-act="quest"][data-i="${i}"]`); if (el) { el.classList.add('just'); const g = document.createElement('span'); g.className = 'xp-float'; g.textContent = `+${q[i].xp} XP`; el.appendChild(g); } }, 0); if (cur.length === q.length) pop({ title: 'Quête accomplie', html: `Les ${q.length} objectifs du jour sont faits.${V2() ? `<br><b>+${q.reduce((a, x) => a + x.xp, 0) + QBONUS} XP</b>` : ''}`, actions: [['Continuer', '', true]], auto: 6000 }); }
  render(true);
  failed((await sb.from('quests').upsert({ user_id: user.id, day: k, tasks: cur })).error);
}

/* ---------- Stats et radar ---------- */
const TITLES = ['Débutant', 'Apprenti', 'Initié', 'Confirmé', 'Vétéran', 'Élite', 'Maître', 'Champion', 'Légende'];
function radar(vals) {
  const n = vals.length, max = 1000, cx = 170, cy = 122, R = 84, f = x => x.toFixed(1);
  const pt = (i, r) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
  const poly = g => vals.map((v, i) => pt(i, g(v)).map(f).join(',')).join(' ');
  return `<svg class="radar" viewBox="0 0 340 240" role="img" aria-label="${vals.map(v => v[0] + ' ' + v[1]).join(', ')}">
    ${[1, 0.66, 0.33].map(k => `<polygon class="ring" points="${poly(() => R * k)}"/>`).join('')}
    ${vals.map((v, i) => { const [x, y] = pt(i, R); return `<line class="ring" x1="${cx}" y1="${cy}" x2="${f(x)}" y2="${f(y)}"/>`; }).join('')}
    <polygon class="shape" points="${poly(v => R * v[1] / max)}"/>
    ${vals.map((v, i) => { const [x, y] = pt(i, R * v[1] / max); return `<circle class="node" cx="${f(x)}" cy="${f(y)}" r="3"/>`; }).join('')}
    ${vals.map((v, i) => { const [x, y] = pt(i, R + 16); return `<text x="${f(x)}" y="${f(y)}" text-anchor="${Math.abs(x - cx) < 6 ? 'middle' : x > cx ? 'start' : 'end'}" dominant-baseline="middle">${v[0]}</text>`; }).join('')}
  </svg>`;
}
/* ---------- Profil public et amis ---------- */
const avatar = (src, name, cls = '') => `<span class="avatar ${cls}">${src ? `<img src="${esc(src)}" alt="">` : `<span>${esc(String(name || '?').trim().charAt(0).toUpperCase() || '?')}</span>`}</span>`;
const SHARE = [['rang', 'Rang, XP et stats'], ['seances', 'Séances faites'], ['poids', 'Poids et évolution'], ['sante', 'Pas du jour']];
let lastCard = null, cardTimer = 0, friendBusy = false;
// Résumé que les amis peuvent voir ; le serveur ne leur donne que les parties partagées.
function pushCard() {
  if (!db || !user) return;
  const r = rankInfo(), s = series(), done = Object.entries(db.workouts).filter(x => x[1].done).map(x => x[0]).sort(), mon = iso(monday());
  let pas = null; try { const H = source().id === 'google' ? health() : null; pas = H?.steps ? H.steps[H.steps.length - 1].v : null; } catch (e) {}
  const card = { rang: { r: r.rank, xp: r.total, st: hunterStats().map(x => x[1]) }, seances: { sem: done.filter(d => d >= mon).length, tot: done.length, last: done[done.length - 1] || null },
    poids: s.length ? { kg: s[s.length - 1].v, d: Math.round((s[s.length - 1].v - s[0].v) * 10) / 10 } : null, sante: pas != null ? { pas: Math.round(pas) } : null };
  const j = JSON.stringify(card); if (j === lastCard) return;
  lastCard = j; sb.from('profiles').update({ card }).eq('user_id', user.id).then(x => { if (x.error) lastCard = null; });
}
async function loadFriends() {
  const r = await sb.rpc('friends_list');
  if (!r.error && db) { db.friends = r.data || []; if (current === 'amis' || current === 'accueil' || current === 'compte') render(true); }
}
async function friendSet(id, accept) {
  if (friendBusy) return; friendBusy = true;
  const r = await sb.rpc('friend_set', { other: id, accept }); friendBusy = false;
  if (r.error) return toast('Action impossible pour le moment. Réessaie.');
  loadFriends();
}
const num = v => (isFinite(+v) ? +v : 0);
function friendBits(c) {
  const b = [];
  if (c.seances) b.push(`${num(c.seances.sem)} séance${num(c.seances.sem) > 1 ? 's' : ''} cette semaine, ${num(c.seances.tot)} au total`);
  if (c.poids) b.push(`${kg(num(c.poids.kg))} kg, ${delta(num(c.poids.d)).t} kg depuis le début`);
  if (c.sante) b.push(`${int(num(c.sante.pas))} pas aujourd'hui`);
  return b;
}
function friendRow(f) {
  const c = f.card || {}, name = f.prenom || '@' + f.username, bits = friendBits(c);
  return `<div class="friend">${avatar(f.avatar, f.prenom || f.username)}
      <div class="f-main"><b>${esc(name)}</b><span class="small muted">@${esc(f.username)}${c.rang ? ` · Rang ${esc(c.rang.r)} · ${int(num(c.rang.xp))} XP` : ''}</span>
        ${bits.map(t => `<span class="small">${esc(t)}</span>`).join('')}${!c.rang && !bits.length ? "<span class=\"small muted\">Ne partage rien pour l'instant.</span>" : ''}</div>
      <button class="rm" data-act="fr-no" data-id="${esc(f.friend_id)}" data-n="${esc(name)}">Retirer</button></div>`;
}
function vAmis() {
  const p = db.profile, F = db.friends, rec = F.filter(f => f.etat === 'recue'), amis = F.filter(f => f.etat === 'ami'), env = F.filter(f => f.etat === 'envoyee');
  return header('Amis', `${amis.length} ami${amis.length > 1 ? 's' : ''}`) + `<div class="stack">
    <section class="card">
      <div class="card-head"><span class="label">Ton identifiant</span><button class="link" data-go="compte">Modifier</button></div>
      <div class="row between"><b class="myid">@${esc(p.username || '')}</b><button class="mini primary" data-act="copy-id">Copier</button></div>
      <p class="small muted" style="margin-top:8px">Donne-le à un ami pour qu'il t'ajoute.</p>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Ajouter un ami</span></div>
      <form class="form-col" id="form-ami">
        <label class="field">Identifiant de ton ami<input id="ami-id" maxlength="21" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Ex. alex1234" required></label>
        <button class="btn primary" type="submit">Envoyer la demande</button>
      </form>
    </section>
    ${rec.length ? `<section class="card"><div class="card-head"><span class="label">Demandes reçues</span></div>
      ${rec.map(f => `<div class="friend">${avatar(f.avatar, f.prenom || f.username)}<div class="f-main"><b>${esc(f.prenom || '@' + f.username)}</b><span class="small muted">@${esc(f.username)}</span></div>
        <div class="f-acts"><button class="mini primary" data-act="fr-ok" data-id="${esc(f.friend_id)}">Accepter</button><button class="rm" data-act="fr-no" data-id="${esc(f.friend_id)}">Refuser</button></div></div>`).join('')}</section>` : ''}
    <section class="card">
      <div class="card-head"><span class="label">Mes amis</span></div>
      ${amis.length ? amis.map(friendRow).join('') : env.length ? '' : "<p class=\"small muted\">Aucun ami pour l'instant.</p>"}
      ${env.map(f => `<div class="friend"><span class="avatar"><span>?</span></span><div class="f-main"><b>@${esc(f.username)}</b><span class="small muted">Demande envoyée, en attente</span></div><button class="rm" data-act="fr-no" data-id="${esc(f.friend_id)}">Annuler</button></div>`).join('')}
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Ce que tes amis voient</span></div>
      ${SHARE.map(([k, l]) => { const on = p.share?.[k] === true; return `<button class="qrow tog${on ? ' ok' : ''}" data-act="share" data-k="${k}" aria-pressed="${on}"><span class="qbox" aria-hidden="true"></span><span class="qtxt"><b>${l}</b></span><span class="qxp">${on ? 'Visible' : 'Caché'}</span></button>`; }).join('')}
      <p class="small muted" style="margin-top:8px">Tes amis voient toujours ton prénom, ton identifiant et ta photo. Le reste dépend de ces réglages.</p>
    </section>
  </div>`;
}
function ranking() {
  const amis = db.friends.filter(f => f.etat === 'ami' && f.card?.rang); if (!amis.length) return '';
  const me = rankInfo(), all = [{ me: true, n: db.profile.prenom || 'Toi', a: db.profile.avatar, r: me.rank, xp: me.total }, ...amis.map(f => ({ n: f.prenom || '@' + f.username, a: f.avatar, r: String(f.card.rang.r), xp: num(f.card.rang.xp) }))].sort((x, y) => y.xp - x.xp);
  return `<section class="card"><div class="card-head"><span class="label">Classement</span><button class="link" data-go="amis">Amis</button></div>
    ${all.slice(0, 6).map((x, i) => `<div class="friend${x.me ? ' me' : ''}"><span class="pos">${i + 1}</span>${avatar(x.a, x.n)}<div class="f-main"><b>${esc(x.n)}</b><span class="small muted">Rang ${esc(x.r)}</span></div><b class="qxp">${int(x.xp)} XP</b></div>`).join('')}</section>`;
}
async function setAvatar(file) {
  try {
    const url = URL.createObjectURL(file), img = new Image(); img.src = url; await img.decode();
    const sz = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 192;
    c.getContext('2d').drawImage(img, (img.naturalWidth - sz) / 2, (img.naturalHeight - sz) / 2, sz, sz, 0, 0, 192, 192);
    URL.revokeObjectURL(url);
    if (await saveProfile({ avatar: c.toDataURL('image/jpeg', 0.82) })) { toast('Photo enregistrée.'); render(true); }
  } catch (e) { toast("Cette image n'a pas pu être lue. Essaie une autre photo."); }
}

function rankCard() {
  const r = rankInfo();
  if (local.rank != null && r.i > local.rank) setTimeout(() => pop({ title: 'Nouveau rang', html: `Tu passes au <b>rang ${r.rank}</b>.<br>${int(r.total)} XP gagnés jusqu'ici.`, actions: [['Continuer', '', true]] }), 300);
  if (local.rank !== r.i) { local.rank = r.i; saveLocal(); }
  return `<section class="card rank">
      <div class="card-head"><span class="label">Statut</span><button class="link" data-go="progres">Détail</button></div>
      <div class="rank-row">
        <div class="rank-badge" data-r="${r.rank}" aria-label="Rang ${r.rank}"><span>${r.rank}</span></div>
        <div><div class="rank-name">Rang ${r.rank}</div><div class="big rank-xp">${int(r.total)}<small>XP</small></div></div>
      </div>
      <div class="gauge" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${r.pct}" aria-label="Progression vers le rang suivant"><i style="width:${r.pct}%"></i></div>
      <div class="gauge-ends"><span>${r.rank} · ${int(r.from)}</span><span>${r.next ? r.next + ' · ' + int(r.to) : 'Rang maximal'}</span></div>
      <p class="small muted" style="margin-top:8px">${r.next ? `Encore ${int(r.left)} XP avant le rang ${r.next}.` : 'Tu as atteint le rang le plus élevé.'}</p>
    </section>`;
}
function rankDetail() {
  const r = rankInfo();
  return statusCard() + `<section class="card rank">
      <div class="card-head"><span class="label">Échelle des rangs</span><span class="small muted">${int(r.total)} XP</span></div>
      <div class="ladder">${RANKS.map((x, j) => `<div class="${j < r.i ? 'ok' : j === r.i ? 'on' : ''}"><b>${x[0]}</b><span>${x[1] >= 1000 ? (x[1] / 1000).toLocaleString('fr-FR') + 'k' : x[1]}</span></div>`).join('')}</div>
      <div class="gauge" style="margin-top:14px"><i style="width:${r.pct}%"></i></div>
      <p class="small muted" style="margin-top:8px">${r.next ? `Rang ${r.rank}. Encore ${int(r.left)} XP avant le rang ${r.next}.` : 'Rang maximal atteint.'}</p>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">D'où viennent tes points</span></div>
      ${r.parts.map(p => `<div class="row between xp-line"><span><b>${p.nom}</b><span class="small muted">${p.d ?? `${p.txt} × ${p.u} XP`}</span></span><span class="xp-val">${int(p.pts)}</span></div>`).join('')}
    </section>`;
}

/* ---------- Graphiques ---------- */
function lineChart(vals, labels, o = {}) {
  const w = 340, h = o.h || 180, pl = o.spark ? 2 : o.pl || 30, pr = 8, pt = 8, pb = o.spark ? 4 : 22, n = vals.length;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (o.min != null) { lo = o.min; hi = o.max; } else { lo = Math.floor(lo - 0.2); hi = Math.ceil(hi + 0.2); }
  const step = o.step || Math.max(1, Math.ceil((hi - lo) / 4)); if (o.min == null) hi = lo + step * Math.ceil((hi - lo) / step);
  const xs = o.xs && n > 1 && o.xs[n - 1] > o.xs[0] ? o.xs : null;
  const x = i => pl + (n === 1 ? 0.5 : xs ? (xs[i] - xs[0]) / (xs[n - 1] - xs[0]) : i / (n - 1)) * (w - pl - pr), y = v => pt + (1 - (v - lo) / (hi - lo)) * (h - pt - pb);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const color = o.color || 'var(--sky-deep)', fill = o.fill || 'var(--sky)', id = 'g' + (o.id || 'x');
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(o.alt || 'Courbe')}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${fill}" stop-opacity=".35"/><stop offset="1" stop-color="${fill}" stop-opacity="0"/></linearGradient></defs>`;
  if (!o.spark) for (let t = lo; t <= hi + 1e-9; t += step) s += `<line x1="${pl}" x2="${w - pr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(t) + 4}" text-anchor="end">${o.fmt ? o.fmt(t) : t}</text>`;
  if (n > 1) s += `<path d="M${pts.join('L')}L${x(n - 1)},${h - pb}L${x(0)},${h - pb}Z" fill="url(#${id})"/><path d="M${pts.join('L')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  s += `<circle cx="${x(n - 1)}" cy="${y(vals[n - 1])}" r="5" fill="var(--ember)" stroke="var(--surface)" stroke-width="2.5"/>`;
  if (!o.spark && labels && n > 1) [[0, 'start'], [Math.floor((n - 1) / 2), 'middle'], [n - 1, 'end']].forEach(([i, a], j) => { if (j === 1 && (n < 3 || x(i) < pl + 70 || x(i) > w - pr - 70)) return; s += `<text x="${x(i)}" y="${h - 5}" text-anchor="${a}">${labels[i]}</text>`; });
  return s + '</svg>';
}
function stepsChart(st) {
  const w = 340, h = 150, pl = 40, pr = 6, pt = 10, pb = 22, bw = 26, n = st.length;
  const max = Math.max(14000, Math.ceil(Math.max(...st.map(p => p.v)) / 2000) * 2000), y = v => pt + (1 - v / max) * (h - pt - pb);
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Pas des 7 derniers jours">`;
  [0, max / 2, max].forEach(t => s += `<line x1="${pl}" x2="${w - pr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(t) + 4}" text-anchor="end">${int(t)}</text>`);
  st.forEach((p, i) => { const cx = pl + (i + 0.5) * (w - pl - pr) / n, last = i === n - 1;
    s += `<rect x="${cx - bw / 2}" y="${y(p.v)}" width="${bw}" height="${Math.max(0, h - pb - y(p.v))}" rx="7" fill="${last ? 'var(--sky-deep)' : p.v >= db.profile.step_goal ? 'var(--sky)' : 'var(--bar-dim)'}"/><text x="${cx}" y="${h - 5}" text-anchor="middle" ${last ? 'font-weight="700" style="fill:var(--ink)"' : ''}>${WD[wd(p.d)]}</text>`; });
  s += `<line x1="${pl}" x2="${w - pr}" y1="${y(db.profile.step_goal)}" y2="${y(db.profile.step_goal)}" stroke="var(--ember)" stroke-dasharray="4 4" stroke-width="1.5"/>`;
  return s + '</svg>';
}
function sleepChart(sl) {
  const w = 340, h = 128, pl = 4, pr = 4, pt = 6, rowH = 22, gap = 4, rows = ['E', 'R', 'L', 'P'], k = (w - pl - pr) / sl.span;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Phases de sommeil de la nuit">`;
  rows.forEach((_, i) => s += `<rect x="${pl}" y="${pt + i * (rowH + gap)}" width="${w - pl - pr}" height="${rowH}" rx="6" fill="var(--cloud)"/>`);
  sl.segs.forEach(([c, at, m]) => { s += `<rect x="${(pl + at * k).toFixed(1)}" y="${pt + rows.indexOf(c) * (rowH + gap)}" width="${Math.max(2, m * k - 1).toFixed(1)}" height="${rowH}" rx="5" fill="${STAGE[c][1]}"/>`; });
  s += `<text x="${pl}" y="${h - 4}">${sl.from}</text><text x="${w - pr}" y="${h - 4}" text-anchor="end">${sl.to}</text>`;
  return s + '</svg>';
}
const ring = (pct, size, sw) => { const r = (size - sw) / 2, c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 ${size} ${size}" style="width:${size}px;height:${size}px" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--sky-soft)" stroke-width="${sw}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--sky-deep)" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${c * Math.min(1, pct)} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`; };

/* ---------- Morceaux communs ---------- */
function delta(d, unit = '') {
  if (d == null) return { t: '–', c: 'flat' };
  const r = Math.round(d * 10) / 10;
  if (r === 0) return { t: '0,0' + unit, c: 'flat' };
  return { t: (r < 0 ? '−' : '+') + kg(Math.abs(r)) + unit, c: r < 0 ? 'good' : 'up' };
}
function weekStrip(selectable) {
  return `<div class="week">${WD.map((l, i) => { const d = weekDate(i), st = status(d), isT = iso(d) === iso(T);
    const inner = `<span>${l}</span><span class="dot ${st}">${d.getDate()}</span>`;
    const cls = `day${isT ? ' today' : ''}${selectable && selDay === i ? ' sel' : ''}`;
    return selectable ? `<button class="${cls}" data-act="sel" data-i="${i}" aria-label="${WDN[i]}">${inner}</button>` : `<div class="${cls}">${inner}</div>`; }).join('')}</div>`;
}
const header = (title, sub, noAcct) => `<header class="sky"><div class="brand">Leveled</div>${noAcct ? '' : `<button class="acct" data-go="compte" aria-label="Mon compte">${db?.profile?.avatar ? `<img src="${esc(db.profile.avatar)}" alt="">` : ICON.user}</button>`}<h1>${title}</h1><p class="sub">${sub}</p></header>`;
const h2 = t => `<h2 style="font-family:var(--font-display);font-size:22px;line-height:1.2">${t}</h2>`;

/* ---------- Vues ---------- */
function vAccueil() {
  const statut = V2() ? rankCard() : '';
  const s = series(), last = s[s.length - 1], prev = s[s.length - 2], first = s[0], goal = db.profile.goal_kg == null ? null : +db.profile.goal_kg;
  const w = workout(wd(T)), done = status(T) === 'done';
  let next = null; for (let i = 1; i < 8 && !next; i++) { const d = day(i); if (workout(wd(d))) next = d; }
  let poids;
  if (!last) poids = `${h2('Aucune pesée pour l\'instant')}<p class="muted small" style="margin:4px 0 14px">Note ton poids chaque matin, la courbe et les écarts se calculent tout seuls.</p><button class="btn primary" data-go="poids">Ajouter ma première pesée</button>`;
  else {
    const dv = prev ? delta(last.v - prev.v, ' kg') : null, fresh = last.d === iso(T);
    const pct = goal != null && first.v > goal ? Math.max(0, Math.min(1, (first.v - last.v) / (first.v - goal))) : null;
    poids = `<div class="row between"><div class="big">${kg(last.v)}<small>kg</small></div>${dv ? `<span class="pill ${dv.c}">${dv.t} ${fresh ? 'depuis hier' : 'à la dernière pesée'}</span>` : '<span class="pill flat">Première pesée</span>'}</div>
      ${fresh ? '' : `<p class="small muted" style="margin-top:6px">Dernière pesée le ${dShort(fromIso(last.d))}. <button class="link" data-go="poids">Me peser aujourd'hui</button></p>`}
      ${s.length > 1 ? `<div style="margin:10px 0 6px">${lineChart(s.slice(-14).map(p => p.v), null, { spark: true, h: 56, id: 'sp', alt: 'Dernières pesées' })}</div>` : '<div style="height:12px"></div>'}
      ${pct != null ? `<div class="progress" aria-hidden="true"><i style="width:${(pct * 100).toFixed(0)}%"></i></div>` : ''}
      <div class="row between small muted" style="margin-top:8px"><span>${s.length > 1 ? `${delta(last.v - first.v).t} kg depuis le ${dShort(fromIso(first.d))}` : ''}</span>${goal != null ? `<span>Objectif ${kg(goal)} kg</span>` : '<button class="link" data-go="compte">Définir un objectif</button>'}</div>`;
  }
  const prenom = db.profile.prenom ? ' ' + esc(db.profile.prenom) : '', H = source().id === 'google' ? health() : null, stp = H?.steps ? H.steps[H.steps.length - 1].v : null, hasProg = Object.keys(db.profile.program || {}).some(x => workout(x));
  return header('Bonjour' + prenom, cap(dLong(T))) + `<div class="stack">${statut}
    ${questCard()}
    <section class="card">
      <div class="card-head"><span class="label">Poids</span>${last ? '<button class="link" data-go="poids">Détail</button>' : ''}</div>
      ${poids}
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Séance du jour</span><span class="small muted">${w ? (+w.duree || 0) + ' min' : ''}</span></div>
      ${!hasProg ? `${h2('Aucun programme pour l\'instant')}<p class="muted small" style="margin:4px 0 14px">Compose ta semaine type une fois : elle revient chaque semaine.</p><button class="btn primary" data-go="seances">Créer mon programme</button>`
      : w ? `${h2(esc(w.nom))}
        <p class="muted small" style="margin:4px 0 14px">${w.ex.length} exercice${w.ex.length > 1 ? 's' : ''} : ${w.ex.slice(0, 3).map(e => esc(e.nom)).join(', ')}${w.ex.length > 3 ? '…' : ''}</p>
        <button class="btn ${done ? 'done' : 'primary'}" data-go="seances">${done ? 'Séance validée' : 'Commencer la séance'}</button>`
      : `${h2('Repos')}<p class="muted small" style="margin-top:4px">Prochaine séance ${next ? dLong(next) : ''}.</p>`}
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Cette semaine</span><button class="link" data-go="seances">Planning</button></div>
      ${weekStrip(false)}
    </section>
    ${ranking()}
    ${H ? `<div class="row between" style="padding:0 2px"><span class="label">Santé</span><span class="small muted">Google Health</span></div>
    <div class="tiles">
      <button class="tile" data-go="sante"><span class="ico">${ICON.steps}</span><b>${stp != null ? int(stp) : '–'}</b><span>pas sur ${int(db.profile.step_goal)}</span></button>
      <button class="tile" data-go="sante"><span class="ico heart">${ICON.heartS}</span><b>${H.hr?.now ?? '–'}</b><span>bpm, dernière mesure</span></button>
      <button class="tile" data-go="sante"><span class="ico">${ICON.moon}</span><b>${H.sleep ? hm(H.sleep.asleep) : '–'}</b><span>de sommeil</span></button>
    </div>` : ''}
  </div>`;
}

function vSeances() {
  const d = weekDate(selDay), k = iso(d), w = workout(selDay), st = status(d), rec = db.workouts[k], P = db.profile.program?.[selDay], nbS = WDN.filter((x, i) => workout(i)).length, jour = WDN[selDay].toLowerCase();
  const m0 = new Date(T.getFullYear(), T.getMonth(), 1, 12), nb = new Date(T.getFullYear(), T.getMonth() + 1, 0).getDate();
  let cal = WD.map(l => `<span class="wd">${l}</span>`).join('') + '<span></span>'.repeat(wd(m0)), nDone = 0;
  for (let i = 1; i <= nb; i++) { const dd = new Date(T.getFullYear(), T.getMonth(), i, 12), s2 = status(dd);
    if (s2 === 'done') nDone++;
    cal += `<span class="dot ${s2}${iso(dd) === iso(T) ? ' today' : ''}">${i}</span>`; }
  return header('Séances', `${nDone} séance${nDone > 1 ? 's' : ''} faite${nDone > 1 ? 's' : ''} ce mois-ci`) + `<div class="stack">
    <section class="card">${weekStrip(true)}</section>
    <section class="card">
      <div class="card-head"><span class="label">Mon programme de la semaine</span><span class="small muted">${nbS} séance${nbS > 1 ? 's' : ''}</span></div>
      <div class="plan">${WDN.map((n, i) => { const p = workout(i); return `<button class="planrow${selDay === i ? ' sel' : ''}${p ? '' : ' off'}" data-act="sel" data-i="${i}"><span class="pd">${n.slice(0, 3)}</span><span class="pn">${p ? esc(p.nom) : 'Repos'}</span><span class="small muted">${p ? p.ex.length + ' exo' + (p.ex.length > 1 ? 's' : '') : ''}</span></button>`; }).join('')}</div>
      <p class="small muted" style="margin-top:10px">Ce programme revient chaque semaine. Touche un jour pour composer sa séance ci-dessous.</p>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">${WDN[selDay]} ${dShort(d)}</span><span class="small muted">${w ? (+w.duree || 0) + ' min' : ''}</span></div>
      ${w ? `<div style="margin-bottom:10px">${h2(esc(w.nom))}</div>
        ${d <= T && st !== 'done' ? chronoBox() : ''}
        ${w.ex.map((e, i) => exBlock(e, i, k, d)).join('')}`
      : `${h2('Repos')}<p class="muted small" style="margin-top:4px">Pas de séance prévue ce jour-là. Ajoute un exercice ci-dessous pour en créer une.</p>`}
      <div style="margin-top:14px">${!w ? '' : d > T ? `<p class="note">Séance prévue ${dLong(d)}. Tu pourras la valider ce jour-là.</p>`
        : `<button class="btn ${st === 'done' ? 'done' : 'primary'}" data-act="done">${st === 'done' ? `Séance validée${rec?.duration_s ? ' en ' + Math.max(1, Math.round(rec.duration_s / 60)) + ' min' : ''}, annuler` : 'Valider la séance'}</button>`}</div>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Ajouter un exercice le ${WDN[selDay].toLowerCase()}</span></div>
      <form class="addform" id="form-ex">
        <label class="field wide">Bibliothèque<input id="lib-q" type="search" placeholder="Chercher parmi 897 exercices (noms en anglais)" autocomplete="off"></label>
        <div id="lib-results" class="lib wide"></div>
        <label class="field wide">Exercice<input id="ex-nom" required maxlength="60" placeholder="Ex. Dips" autocomplete="off"></label>
        <label class="field">Séries<input id="ex-series" type="number" inputmode="numeric" min="1" max="10" value="3" required></label>
        <label class="field">Répétitions<input id="ex-reps" type="number" inputmode="numeric" min="1" max="200" value="10" required></label>
        <label class="field">Charge (kg)<input id="ex-kg" type="number" inputmode="decimal" min="0" step="0.5" value="0"></label>
        <button class="btn ghost wide" type="submit">Ajouter au programme</button>
      </form>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Séance du ${jour}</span></div>
      <form class="addform" id="form-seance" style="margin-top:0">
        <label class="field wide">Nom de la séance<input id="se-nom" maxlength="40" value="${esc(P?.nom ?? '')}" placeholder="Ex. Pectoraux et triceps" required></label>
        <label class="field">Durée (min)<input id="se-duree" type="number" inputmode="numeric" min="5" max="300" value="${+P?.duree || 45}" required></label>
        <button class="btn ghost" type="submit" style="grid-column:2/-1;align-self:end">Enregistrer</button>
      </form>
      ${w ? `<button class="rm" data-act="rm-day" style="margin-top:8px">Retirer la séance du ${jour}</button>` : ''}
    </section>
    <section class="card">
      <div class="card-head"><span class="label">${cap(T.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))}</span></div>
      <div class="cal">${cal}</div>
      <div class="legend"><span><i style="background:var(--sky)"></i>Faite</span><span><i style="border:2px solid var(--sky)"></i>Prévue</span><span><i style="border:2px dashed var(--missed)"></i>Manquée</span><span><i style="box-shadow:0 0 0 2px var(--ember)"></i>Aujourd'hui</span></div>
    </section>
  </div>`;
}

function rows() {
  const s = series(), map = db.weights;
  return s.map((p, i) => { const d7 = fromIso(p.d); d7.setDate(d7.getDate() - 7);
    return { d: p.d, v: p.v, a: i ? p.v - s[i - 1].v : null, b: iso(d7) in map ? p.v - map[iso(d7)] : null, c: i ? p.v - s[0].v : null }; }).reverse();
}
function vPoids() {
  const s = series(), last = s[s.length - 1], cut = range ? s.slice(-range) : s, goal = db.profile.goal_kg == null ? null : +db.profile.goal_kg;
  const all = rows(), shown = showAll ? all : all.slice(0, 10);
  const cell = x => { const t = delta(x); return `<td class="${t.c}">${t.t}</td>`; };
  const sub = !last ? 'Note ton poids chaque matin' : goal == null ? `${kg(last.v)} kg à la dernière pesée` : last.v > goal ? `${kg(last.v)} kg, encore ${kg(last.v - goal)} kg avant l'objectif` : `${kg(last.v)} kg, objectif atteint`;
  const dr = cut.length > 1 ? delta(last.v - cut[0].v, ' kg') : null;
  return header('Poids', sub) + `<div class="stack">
    <section class="card">
      <div class="card-head"><span class="label">Nouvelle pesée</span></div>
      <form class="entry" id="form-poids">
        <label class="field">Poids (kg)<input id="poids-kg" type="number" inputmode="decimal" step="0.1" min="20" max="400" placeholder="${last ? kg(last.v) : '80,0'}" required></label>
        <label class="field">Date<input id="poids-date" type="date" value="${iso(T)}" max="${iso(T)}" required></label>
        <button class="btn primary" type="submit">Enregistrer la pesée</button>
      </form>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Évolution</span>
        <div class="seg" role="group" aria-label="Période">${[[7, '7'], [30, '30'], [0, 'Tout']].map(([v, l]) => `<button class="${range === v ? 'on' : ''}" data-act="range" data-v="${v}">${l}</button>`).join('')}</div></div>
      ${cut.length > 1 ? `<div class="row between" style="margin-bottom:8px"><span class="small muted">Du ${dShort(fromIso(cut[0].d))} au ${dShort(fromIso(last.d))} (${cut.length} pesées)</span><span class="pill ${dr.c}">${dr.t}</span></div>
        ${lineChart(cut.map(p => p.v), cut.map(p => dShort(fromIso(p.d))), { id: 'w', xs: cut.map(p => fromIso(p.d).getTime()), alt: 'Courbe de poids en kilogrammes' })}`
      : '<p class="note">La courbe apparaît à partir de deux pesées.</p>'}
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Tableau des pesées</span><span class="small muted">écarts en kg</span></div>
      ${all.length ? `<div class="scroll"><table><thead><tr><th>Date</th><th>Poids</th><th>Veille</th><th>7 jours</th><th>Départ</th><th></th></tr></thead>
      <tbody>${shown.map(r => `<tr><td>${dShort(fromIso(r.d))}</td><td>${kg(r.v)}</td>${cell(r.a)}${cell(r.b)}${cell(r.c)}<td><button class="del" data-act="del-w" data-d="${r.d}" aria-label="Supprimer la pesée du ${dShort(fromIso(r.d))}">×</button></td></tr>`).join('')}</tbody></table></div>
      <p class="small muted" style="margin-top:10px">Veille : écart avec la pesée précédente. 7 jours : écart avec la pesée faite 7 jours plus tôt.</p>
      ${all.length > 10 ? `<button class="btn ghost" style="margin-top:12px" data-act="all">${showAll ? 'Réduire' : `Voir les ${all.length} pesées`}</button>` : ''}`
      : '<p class="muted small">Tes pesées s\'afficheront ici, de la plus récente à la plus ancienne.</p>'}
    </section>
  </div>`;
}

const brandLogo = x => `<img src="icons/src-${x.id}.png" alt="" width="52" height="52">`;
// Sources de santé. show : ce que la rubrique affiche pour cette source. etat : 'pret' (branchée), 'a-faire' (branchable), 'non' (impossible depuis un site web).
const SOURCES = [
  { id: 'google', nom: 'Google Health', sub: 'Fitbit, Pixel Watch', show: ['pas', 'coeur', 'sommeil'], caps: ['Pas', 'Fréquence cardiaque', 'Cœur au repos', 'Sommeil et phases'], etat: 'pret' },
  { id: 'apple', nom: 'Apple Santé', sub: 'iPhone, Apple Watch', show: ['pas', 'coeur', 'sommeil'], caps: ['Pas', 'Fréquence cardiaque', 'Durée de sommeil'], etat: 'a-faire', note: "Apple Santé n'est pas lisible depuis un site web. Il faudra un raccourci iOS qui envoie tes chiffres à Leveled, ou une application iPhone native." }
];
const source = () => SOURCES.find(x => x.id === db.profile.health_source) || SOURCES[0];
function sourceCard(S, H) {
  const linked = S.id === 'google' && H;
  let body;
  if (linked) body = `<p class="small muted" style="margin-bottom:12px">Dernière synchronisation ${iso(new Date(db.health.synced_at)) === iso(new Date()) ? 'à ' + hhmm(db.health.synced_at) : 'le ' + dShort(new Date(db.health.synced_at))}.</p>
      <button class="btn ghost" data-act="gh-sync" ${syncing ? 'disabled' : ''}>${syncing ? 'Synchronisation…' : 'Actualiser'}</button>
      ${H.errors.length ? `<p class="note err" style="margin-top:10px">Certaines données n'ont pas pu être lues : ${H.errors.map(e => esc(e.split(' : ')[0])).join(', ')}.</p>` : ''}
      <button class="rm" style="margin-top:10px" data-act="gh-off">Délier Google Health</button>`;
  else if (S.id === 'google') body = `<button class="btn primary" data-act="connect">Connecter Google Health</button>
      ${connectMsg ? '<p class="note err" style="margin-top:10px">La liaison n\'a pas pu démarrer : elle n\'est pas encore configurée côté Google.</p>' : ''}`;
  else body = `<p class="note${S.etat === 'non' ? ' err' : ''}">${S.etat === 'non' ? 'Connexion impossible.' : 'Pas encore branchée dans Leveled.'} ${S.note}</p>`;
  return `<section class="card">
      <div class="card-head"><span class="label">Source</span>${linked ? '<span class="pill good">Relié</span>' : ''}</div>
      <div class="srcs" role="group" aria-label="Source des données">${SOURCES.map(x => `<button type="button" class="src${x.id === S.id ? ' on' : ''}" data-act="src" data-v="${x.id}" aria-pressed="${x.id === S.id}">${brandLogo(x)}<span>${x.nom}</span></button>`).join('')}</div>
      <p class="small muted" style="margin:12px 0 10px;text-align:center">${S.nom} · ${S.sub}</p>
      ${S.caps.length ? `<div class="chips">${S.caps.map(c => `<span class="pill flat">${c}</span>`).join('')}</div>` : ''}
      ${body}
    </section>`;
}

function vSante() {
  const S = source(), H = S.id === 'google' ? health() : null, none = `<p class="note">Aucune donnée reçue de ${S.nom} pour l'instant.</p>`, on = k => S.show.includes(k);
  const head = header('Santé', `Tes données depuis ${S.nom}`);
  if (!H) return head + `<div class="stack">${sourceCard(S, null)}</div>`;
  const stp = H.steps ? H.steps[H.steps.length - 1].v : null, avg = H.steps ? H.steps.reduce((a, p) => a + p.v, 0) / H.steps.length : 0;
  const hr = H.hr, hrMax = hr && hr.hourly.length ? Math.max(...hr.hourly.map(p => p.v)) : 0;
  return head + `<div class="stack">
    ${sourceCard(S, H)}
    ${!on('pas') ? '' : `<section class="card">
      <div class="card-head"><span class="label">Pas</span><span class="small muted">objectif ${int(db.profile.step_goal)}</span></div>
      ${H.steps ? `<div class="row" style="gap:14px;margin-bottom:10px">${ring(stp / db.profile.step_goal, 64, 8)}<div><div class="big" style="font-size:36px">${int(stp)}</div><span class="small muted">aujourd'hui, ${int(avg)} en moyenne sur 7 jours</span></div></div>
      ${stepsChart(H.steps)}` : none}
    </section>`}
    ${!on('coeur') ? '' : `<section class="card">
      <div class="card-head"><span class="label">Fréquence cardiaque</span><span class="small muted">24 dernières heures</span></div>
      ${hr ? `<div class="row between" style="margin-bottom:8px"><div class="big" style="font-size:36px;color:var(--ember)">${hr.now ?? '–'}<small>bpm</small></div>${hr.rest != null ? `<span class="pill flat">Repos ${hr.rest} bpm</span>` : ''}</div>
      ${hr.hourly.length > 1 ? lineChart(hr.hourly.map(p => p.v), hr.hourly.map(p => p.h + ' h'), { min: 40, max: hrMax > 140 ? 190 : 140, step: 50, h: 150, color: 'var(--ember)', fill: 'var(--ember)', id: 'b', alt: 'Fréquence cardiaque moyenne par heure' }) : ''}` : none}
    </section>`}
    ${!on('sommeil') ? '' : `<section class="card">
      <div class="card-head"><span class="label">Sommeil</span><span class="small muted">nuit dernière</span></div>
      ${H.sleep ? `<div class="big" style="font-size:36px;margin-bottom:10px">${hm(H.sleep.asleep)}</div>
      ${H.sleep.segs.length ? `${sleepChart(H.sleep)}
      <div class="stages">${['E', 'R', 'L', 'P'].map(k => `<span><em><i style="background:${STAGE[k][1]}"></i>${STAGE[k][0]}</em><b>${H.sleep.tot[k] >= 60 ? hm(H.sleep.tot[k]) : Math.round(H.sleep.tot[k]) + ' min'}</b></span>`).join('')}</div>` : `<p class="small muted">De ${H.sleep.from} à ${H.sleep.to}. Le détail des phases n'est pas disponible pour cette nuit.</p>`}` : none}
    </section>`}
  </div>`;
}

function loadProg(name) {
  progCache[name] = 'loading';
  fetchAll(() => sb.from('set_logs').select('day,set_no,kg,reps').eq('user_id', user.id).eq('exercise', name).order('day').order('set_no'))
    .then(r => { progCache[name] = r.error ? 'error' : r.data; if (current === 'progres') render(true); });
}
function vProgres() {
  const names = Object.keys(db.stats).sort((a, b) => a.localeCompare(b, 'fr')), rangs = `<div class="exp"><button class="btn primary" data-go="perfs">Noter une perf</button><button class="btn ghost" data-go="donnees">Mes données</button></div>` + (V2() ? rankDetail() : statusCard());
  if (!names.length) return header('Progrès', 'Tes stats et ta progression') + `<div class="stack">${rangs}<section class="card">${h2('Rien à afficher pour l\'instant')}<p class="muted small" style="margin:4px 0 14px">Valide tes séries dans Séances : chaque charge et chaque répétition est enregistrée, et ta progression apparaît ici.</p><button class="btn primary" data-go="seances">Aller à ma séance</button></section></div>`;
  if (!progEx || !db.stats[progEx]) progEx = [...names].sort((a, b) => db.stats[a].last_day < db.stats[b].last_day ? 1 : -1)[0];
  const rows = progCache[progEx]; if (!rows) loadProg(progEx);
  let body;
  if (!Array.isArray(rows)) body = `<p class="${rows === 'error' ? 'note err' : 'muted small'}">${rows === 'error' ? 'Chargement impossible. Vérifie ta connexion.' : 'Chargement…'}</p>`;
  else if (!rows.length) body = '<p class="muted small">Aucune série enregistrée pour cet exercice.</p>';
  else {
    const by = {}; rows.forEach(r => (by[r.day] ??= []).push({ kg: +r.kg, reps: +r.reps }));
    const useKg = rows.some(r => +r.kg > 0), ses = Object.keys(by).sort().map(dd => ({ d: dd, sets: by[dd], v: Math.max(...by[dd].map(g => useKg ? g.kg : g.reps)) }));
    const f = ses[0], l = ses[ses.length - 1], diff = Math.round((l.v - f.v) * 100) / 100, unit = useKg ? ' kg' : ' rép.', best = Math.max(...ses.map(x => x.v));
    body = `<div class="label" style="margin-bottom:8px">${useKg ? 'Charge la plus lourde par séance' : 'Meilleure série par séance'}</div>
      <div class="row between"><div class="big" style="font-size:32px">${ses.length > 1 ? fmtKg(f.v) + ' → ' : ''}${fmtKg(l.v)}<small>${unit.trim()}</small></div>${ses.length > 1 ? `<span class="pill ${diff > 0 ? 'good' : diff < 0 ? 'up' : 'flat'}">${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmtKg(Math.abs(diff))}${unit}</span>` : ''}</div>
      <p class="small muted" style="margin:6px 0 10px">${ses.length > 1 ? `Du ${dShort(fromIso(f.d))} au ${dShort(fromIso(l.d))}, ${ses.length} séances. Record : ${fmtKg(best)}${unit}.` : `Première séance le ${dShort(fromIso(f.d))}. La courbe apparaît à partir de deux séances.`}</p>
      ${ses.length > 1 ? lineChart(ses.map(x => x.v), ses.map(x => dShort(fromIso(x.d))), { id: 'p', xs: ses.map(x => fromIso(x.d).getTime()), alt: 'Progression sur ' + progEx }) : ''}
      <div class="label" style="margin:14px 0 4px">Dernières séances</div>
      ${ses.slice(-5).reverse().map(x => `<div class="row between" style="padding:8px 0;border-top:1px solid var(--line);flex-wrap:nowrap;align-items:baseline"><span class="small muted" style="white-space:nowrap">${dShort(fromIso(x.d))}</span><span class="small" style="text-align:right">${x.sets.map(setTxt).join(' · ')}</span></div>`).join('')}`;
  }
  return header('Progrès', 'Tes stats et ta progression') + `<div class="stack">${rangs}
    <section class="card">
      <label class="field">Exercice<select id="prog-ex">${names.map(n => `<option value="${esc(n)}"${n === progEx ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    </section>
    <section class="card">${body}</section>
  </div>`;
}

// Script du widget iPhone, à coller dans l'app Scriptable.
const widgetScript = token => `// Leveled : BPM et pas sur l'écran d'accueil
const CLE = "${token}";
const ADRESSE = "${HUGTRACK_CONFIG.url}/functions/v1/google-health/widget";

const d = new Date();
const jour = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
let data = null;
try {
  const r = new Request(ADRESSE + "?day=" + jour);
  r.headers = { "x-widget-token": CLE };
  data = await r.loadJSON();
} catch (e) {}

const w = new ListWidget();
w.backgroundColor = Color.dynamic(new Color("#FFFFFF"), new Color("#132639"));
w.setPadding(14, 14, 14, 14);
const titre = w.addText("LEVELED");
titre.font = Font.semiboldSystemFont(11);
titre.textColor = Color.dynamic(new Color("#1B79BD"), new Color("#82CBF7"));
w.addSpacer();

function ligne(symbole, valeur, unite, couleur) {
  const s = w.addStack();
  s.centerAlignContent();
  const img = s.addImage(SFSymbol.named(symbole).image);
  img.imageSize = new Size(16, 16);
  img.tintColor = couleur;
  s.addSpacer(6);
  const v = s.addText(String(valeur));
  v.font = Font.boldRoundedSystemFont(28);
  v.textColor = Color.dynamic(new Color("#12314A"), new Color("#E9F2FA"));
  s.addSpacer(4);
  const u = s.addText(unite);
  u.font = Font.mediumSystemFont(12);
  u.textColor = Color.gray();
}

if (data && data.connected) {
  ligne("heart.fill", data.bpm == null ? "–" : data.bpm, "bpm", new Color("#C3272B"));
  w.addSpacer(6);
  ligne("figure.walk", data.steps == null ? "–" : data.steps.toLocaleString("fr-FR"), "pas", new Color("#1B79BD"));
} else {
  const m = w.addText(data && data.connected === false ? "Relie Google Health dans Leveled" : "Connexion impossible");
  m.font = Font.systemFont(12);
  m.textColor = Color.gray();
}

w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
if (config.runsInWidget) Script.setWidget(w); else await w.presentSmall();
Script.complete();
`;
async function makeWidget() {
  let res; try { res = await sb.functions.invoke('google-health/widget-token', { method: 'POST' }); } catch (e) { res = { error: e }; }
  if (res.error || !res.data?.token) return toast('Impossible de créer le widget pour le moment. Réessaie.');
  widgetCode = widgetScript(res.data.token); render(true);
}

function vCompte() {
  const p = db.profile;
  return header('Mon compte', esc(user.email)) + `<div class="stack">
    <section class="card">
      <div class="card-head"><span class="label">Profil</span></div>
      <div class="row" style="gap:14px;margin-bottom:14px;flex-wrap:nowrap">${avatar(p.avatar, p.prenom, 'lg')}
        <div class="form-col" style="gap:4px;flex:1"><label class="btn ghost">Changer la photo<input type="file" id="avatar-file" accept="image/*" hidden></label>${p.avatar ? '<button class="rm" data-act="avatar-rm">Retirer la photo</button>' : ''}</div></div>
      <form class="form-col" id="form-profil">
        <label class="field">Prénom<input id="profil-prenom" maxlength="40" autocomplete="given-name" value="${esc(p.prenom)}" placeholder="Ton prénom"></label>
        <label class="field">Identifiant (pour tes amis)<input id="profil-id" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(p.username)}" placeholder="Ex. alex1234" required></label>
        <label class="field">Objectif de poids (kg)<input id="profil-objectif" type="number" inputmode="decimal" step="0.1" min="20" max="400" value="${p.goal_kg ?? ''}" placeholder="Ex. 82"></label>
        <label class="field">Objectif de pas par jour (moyenne sur la semaine)<input id="profil-pas" type="number" inputmode="numeric" step="500" min="1000" max="50000" value="${p.step_goal}" required></label>
        <button class="btn primary" type="submit">Enregistrer</button>
      </form>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Amis</span><span class="small muted">@${esc(p.username || '')}</span></div>
      <button class="btn ghost" data-go="amis">${(n => n ? `Mes amis · ${n} demande${n > 1 ? 's' : ''} reçue${n > 1 ? 's' : ''}` : 'Mes amis')(db.friends.filter(f => f.etat === 'recue').length)}</button>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Ce que le compte garde</span></div>
      <ul class="checks"><li>Toutes tes pesées, avec la courbe et le tableau.</li><li>Ton programme, tes séries cochées et la durée de chaque séance.</li><li>La liaison avec Google Health, sans la refaire sur chaque appareil.</li><li>Les mêmes données sur ton iPhone et ton ordinateur.</li></ul>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Apparence</span></div>
      <div class="seg" role="group" aria-label="Apparence"><button type="button" data-act="skin" data-v="v1" class="${V2() ? '' : 'on'}">Ciel</button><button type="button" data-act="skin" data-v="v2" class="${V2() && !HUD() ? 'on' : ''}">Système</button><button type="button" data-act="skin" data-v="v3" class="${HUD() ? 'on' : ''}">HUD</button></div>
      <p class="small muted" style="margin-top:10px">Système et HUD ajoutent les rangs de F à SSS et les points de progression. Tes données sont les mêmes dans les deux.</p>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Widget iPhone</span></div>
      <p class="small muted" style="margin-bottom:12px">Tes BPM et tes pas sur l'écran d'accueil, avec l'app gratuite Scriptable. Il faut que Google Health soit relié.</p>
      ${widgetCode ? `<ol class="steps"><li>Installe Scriptable depuis l'App Store.</li><li>Dans Scriptable, touche +, puis colle le code.</li><li>Sur l'écran d'accueil, ajoute un widget Scriptable et choisis ce script.</li></ol>
      <textarea class="code" id="widget-code" rows="7" readonly aria-label="Code du widget">${esc(widgetCode)}</textarea>
      <button class="btn primary" style="margin-top:10px" data-act="widget-copy">Copier le code</button>
      <p class="small muted" style="margin-top:10px">Ce code contient ta clé personnelle : ne le partage pas. En générer un nouveau désactive l'ancien.</p>`
      : '<button class="btn ghost" data-act="widget">Générer le code du widget</button>'}
    </section>
    <button class="btn ghost" data-act="signout">Me déconnecter</button>
  </div>`;
}

function vAuth() {
  const login = acctMode === 'login';
  return header('Leveled', '', true).replace('<p class="sub"></p>', '').replace('<h1>Leveled</h1>', '<h1 class="wm"><img class="wm-dark" src="icons/wordmark-dark.jpg" alt="Leveled" width="900" height="399"><img class="wm-light" src="icons/wordmark-light.png" alt="Leveled" width="900" height="380"></h1>') + `<div class="stack">
    <section class="card">
      <div class="seg" role="group" aria-label="Type d'accès" style="margin-bottom:12px">${[['login', 'Connexion'], ['signup', 'Créer un compte']].map(([v, l]) => `<button class="${acctMode === v ? 'on' : ''}" data-act="acct-mode" data-v="${v}">${l}</button>`).join('')}</div>
      <form class="form-col" id="form-auth">
        ${login ? '' : '<label class="field">Prénom<input id="auth-prenom" maxlength="40" autocomplete="given-name" placeholder="Ton prénom"></label>'}
        <label class="field">Adresse e-mail<input id="auth-email" type="email" autocomplete="email" value="${esc(authEmail)}" placeholder="toi@exemple.fr" required></label>
        <label class="field">Mot de passe<input id="auth-mdp" type="password" autocomplete="${login ? 'current-password' : 'new-password'}" placeholder="8 caractères minimum" minlength="8" required></label>
        <button class="btn primary" type="submit" ${authBusy ? 'disabled' : ''}>${authBusy ? 'Un instant…' : login ? 'Me connecter' : 'Créer mon compte'}</button>
      </form>
      ${authMsg ? `<p class="note${authMsg.err ? ' err' : ''}" style="margin-top:12px">${esc(authMsg.t)}</p>` : ''}
    </section>
  </div>`;
}
function authError(e) {
  const m = (e?.message || '').toLowerCase();
  if (m.includes('invalid login')) return 'E-mail ou mot de passe incorrect.';
  if (m.includes('not confirmed')) return "Confirme d'abord ton adresse avec l'e-mail que tu as reçu.";
  if (m.includes('already registered')) return 'Un compte existe déjà avec cette adresse. Passe par Connexion.';
  if (m.includes('rate limit') || m.includes('security purposes')) return 'Trop de tentatives. Réessaie dans quelques minutes.';
  if (m.includes('password')) return 'Mot de passe refusé : 8 caractères minimum.';
  if (m.includes('fetch') || m.includes('network')) return 'Pas de connexion. Vérifie ton réseau et réessaie.';
  return 'Une erreur est survenue. Réessaie.';
}

/* ---------- Navigation et actions ---------- */
const TABS = [['accueil', 'Accueil', ICON.home, vAccueil], ['seances', 'Séances', ICON.bar, vSeances], ['progres', 'Progrès', ICON.trend, vProgres], ['poids', 'Poids', ICON.scale, vPoids], ['sante', 'Santé', ICON.heart, vSante]];
const ROUTES = [...TABS.map(x => x[0]), 'compte', 'amis', 'perfs', 'donnees'];
const SUB = { compte: vCompte, amis: vAmis, perfs: vPerfs, donnees: vDonnees };
const view = document.getElementById('view'), tabs = document.getElementById('tabs');
let current = 'accueil';
function render(keepScroll) {
  const top = view.scrollTop, ready = user && db;
  tabs.hidden = !ready;
  if (booting || (user && !db && !loadErr)) view.innerHTML = '<div class="loading">Chargement…</div>';
  else if (!user) view.innerHTML = vAuth();
  else if (loadErr) view.innerHTML = header('Leveled', 'Connexion au serveur impossible', true) + `<div class="stack"><section class="card"><p style="margin-bottom:14px">Tes données n'ont pas pu être chargées. Vérifie ta connexion internet.</p><button class="btn primary" data-act="reload">Réessayer</button></section><button class="btn ghost" data-act="signout">Me déconnecter</button></div>`;
  else {
    const sub = SUB[current], t = sub ? [current === 'perfs' || current === 'donnees' ? 'progres' : current, '', '', sub] : (TABS.find(x => x[0] === current) || TABS[0]);
    view.innerHTML = t[3]();
    tabs.innerHTML = TABS.map(x => `<button data-go="${x[0]}" class="${x[0] === t[0] ? 'on' : ''}" ${x[0] === t[0] ? 'aria-current="page"' : ''}>${x[2]}<span>${x[1]}</span></button>`).join('');
  }
  view.scrollTop = keepScroll ? top : 0;
  if (ready && !cardTimer) cardTimer = setTimeout(() => { cardTimer = 0; pushCard(); }, 3000);
}
// Changement de page : la nouvelle page glisse depuis le côté de l'onglet choisi, ses blocs arrivent l'un après l'autre.
const ORDER = n => { const i = TABS.findIndex(x => x[0] === n); return i < 0 ? TABS.length : i; };
function animatePage(dir) {
  view.classList.remove('pg-l', 'pg-r', 'pg-up'); void view.offsetWidth;
  view.classList.add(dir > 0 ? 'pg-r' : dir < 0 ? 'pg-l' : 'pg-up');
  tabs.classList.remove('pop'); void tabs.offsetWidth; tabs.classList.add('pop');
}
tabs.addEventListener('animationend', () => tabs.classList.remove('pop'));
view.addEventListener('animationend', e => { if (e.target === view) view.classList.remove('pg-l', 'pg-r', 'pg-up'); });
function go(name) { if (name === 'donnees') allLogs = null; if (name === 'amis' && db) loadFriends(); const dir = Math.sign(ORDER(name) - ORDER(current)); current = name; try { if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name); } catch (e) {} render(false); animatePage(dir); }
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (ROUTES.includes(h) && h !== current) { const dir = Math.sign(ORDER(h) - ORDER(current)); current = h; render(false); animatePage(dir); } });
// Sur iPhone, l'état « appuyé » (:active) ne s'affiche que si la page écoute le toucher.
document.addEventListener('touchstart', () => {}, { passive: true });

document.addEventListener('click', e => {
  if (e.target.id === 'pop') return closePop();
  const pc = e.target.closest('[data-act="pop-close"]'); if (pc) { const to = pc.dataset.to; closePop(); if (to) go(to); return; }
  const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  if (act === 'rest-skip') { rest = null; cancelBeep(); closePop(); return tick(); }
  if (act === 'acct-mode') { acctMode = a.dataset.v; authMsg = null; return render(true); }
  if (act === 'signout') { sb.auth.signOut(); return; }
  if (act === 'reload') return load();
  if (act === 'widget') return makeWidget();
  if (act === 'src') { connectMsg = false; saveProfile({ health_source: a.dataset.v }); return render(true); }
  if (act === 'skin') { local.skin = a.dataset.v; saveLocal(); applySkin(); return render(true); }
  if (act === 'widget-copy') { const ta = document.getElementById('widget-code'); navigator.clipboard.writeText(ta.value).then(() => toast('Code copié.'), () => { ta.focus(); ta.select(); toast('Sélectionne le code puis copie-le.'); }); return; }
  if (act === 'connect') return connectHealth();
  if (act === 'gh-sync') return syncHealth(true);
  if (act === 'gh-off') { if (confirm('Délier Google Health ? Tes données de santé, historique compris, seront effacées de Leveled.')) disconnectHealth(); return; }
  if (!db) return;
  if (progresAct(act, a)) return;
  const k = iso(weekDate(selDay));
  if (act === 'sel') selDay = +a.dataset.i;
  if (act === 'unset') return unlogSet(+a.dataset.ex);
  if (act === 'quest') return toggleQuest(+a.dataset.i);
  if (act === 'copy-id') { navigator.clipboard.writeText(db.profile.username || '').then(() => toast('Identifiant copié.'), () => toast('Copie impossible : note-le à la main.')); return; }
  if (act === 'fr-ok') return friendSet(a.dataset.id, true);
  if (act === 'fr-no') { if (!a.dataset.n || confirm(`Retirer ${a.dataset.n} de tes amis ?`)) friendSet(a.dataset.id, false); return; }
  if (act === 'share') { const sh = { ...(db.profile.share || {}) }; sh[a.dataset.k] = sh[a.dataset.k] !== true; saveProfile({ share: sh }); return render(true); }
  if (act === 'avatar-rm') { saveProfile({ avatar: null }); return render(true); }
  if (act === 'rm-day') { const prog = JSON.parse(JSON.stringify(db.profile.program || {})); if (confirm(`Retirer toute la séance du ${WDN[selDay].toLowerCase()} du programme ?`)) { delete prog[selDay]; saveProfile({ program: prog }); } }
  if (act === 'lib-pick') { document.getElementById('ex-nom').value = a.dataset.n; document.getElementById('lib-q').value = ''; document.getElementById('lib-results').innerHTML = ''; document.getElementById('ex-series').focus(); return; }
  if (act === 'done') {
    const rec = getW(k); rec.done = !rec.done;
    if (rec.done) { if (k === iso(T) && chronoSec() > 0) { rec.duration_s = chronoSec(); local.chrono = { run: false, at: 0, acc: 0 }; saveLocal(); } rest = null; cancelBeep(); }
    else rec.duration_s = null;
    saveWorkout(k); scoreWorkout(k, rec.done);
  }
  if (act === 'rm-ex') {
    const prog = JSON.parse(JSON.stringify(db.profile.program || {})), p = prog[selDay];
    if (p && confirm(`Retirer « ${p.ex[+a.dataset.i]?.nom} » du programme du ${WDN[selDay].toLowerCase()} ?`)) { p.ex.splice(+a.dataset.i, 1); saveProfile({ program: prog }); }
  }
  if (act === 'chrono') { const c = local.chrono; if (c.run) { c.acc += Date.now() - c.at; c.run = false; } else { c.at = Date.now(); c.run = true; } saveLocal(); }
  if (act === 'chrono-reset') { local.chrono = { run: false, at: 0, acc: 0 }; saveLocal(); }
  if (act === 'restdur') saveProfile({ rest_dur: +a.dataset.v });
  if (act === 'range') range = +a.dataset.v;
  if (act === 'all') showAll = !showAll;
  if (act === 'del-w') { const d = a.dataset.d; if (confirm(`Supprimer la pesée du ${dShort(fromIso(d))} ?`)) return deleteWeight(d); return; }
  render(true);
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const $ = id => document.getElementById(id), id = e.target.id;
  if (id === 'form-auth') {
    if (authBusy) return;
    const email = $('auth-email').value.trim(), password = $('auth-mdp').value, prenom = $('auth-prenom')?.value.trim() || null, login = acctMode === 'login';
    authEmail = email; authBusy = true; authMsg = null; render(true);
    let res;
    try { res = login ? await sb.auth.signInWithPassword({ email, password }) : await sb.auth.signUp({ email, password, options: { data: { prenom }, emailRedirectTo: location.origin + location.pathname } }); }
    catch (err) { res = { error: err }; }
    authBusy = false;
    if (res.error) authMsg = { err: true, t: authError(res.error) };
    else if (!res.data.session) { authMsg = { t: "Compte créé. Ouvre l'e-mail de confirmation que tu viens de recevoir, puis reviens te connecter ici." }; acctMode = 'login'; }
    if (!user) render(true);
    return;
  }
  if (!db) return;
  if (e.target.dataset.form === 'set') return logSet(+e.target.dataset.ex);
  if (id === 'form-perf') return submitPerf();
  if (id === 'form-poids') {
    const v = parseFloat(String($('poids-kg').value).replace(',', '.')), d = $('poids-date').value;
    if (!isFinite(v) || v < 20 || v > 400 || !d || d > iso(T)) return toast('Entre un poids entre 20 et 400 kg, à une date passée ou du jour.');
    saveWeight(d, Math.round(v * 10) / 10);
  }
  if (id === 'form-ex') {
    const nom = $('ex-nom').value.trim(); if (!nom) return;
    const prog = JSON.parse(JSON.stringify(db.profile.program || {}));
    const p = prog[selDay] = prog[selDay] || { nom: 'Séance libre', duree: 45, ex: [] };
    if (!p.ex.length) p.since = iso(T);
    p.ex.push({ nom: nom.slice(0, 60), s: Math.max(1, Math.min(10, Math.round(+$('ex-series').value) || 3)), r: Math.max(1, Math.min(200, Math.round(+$('ex-reps').value) || 10)), kg: Math.max(0, Math.min(1000, +$('ex-kg').value || 0)) });
    saveProfile({ program: prog }); render(true);
  }
  if (id === 'form-profil') {
    const g = $('profil-objectif').value === '' ? null : Math.round(parseFloat($('profil-objectif').value) * 10) / 10;
    if (g != null && (!isFinite(g) || g < 20 || g > 400)) return toast('Objectif : entre 20 et 400 kg.');
    const sg = Math.round(+$('profil-pas').value);
    if (!(sg >= 1000 && sg <= 50000)) return toast('Objectif de pas : entre 1 000 et 50 000.');
    const un = $('profil-id').value.trim().toLowerCase().replace(/^@/, '');
    if (!/^[a-z0-9_.]{3,20}$/.test(un)) return toast('Identifiant : 3 à 20 caractères, en minuscules, chiffres, point ou tiret bas.');
    const patch = { prenom: $('profil-prenom').value.trim() || null, goal_kg: g, username: un, step_goal: sg };
    const { error } = await sb.from('profiles').update(patch).eq('user_id', user.id);
    if (error) return toast(error.code === '23505' ? 'Cet identifiant est déjà pris. Choisis-en un autre.' : 'Enregistrement impossible. Vérifie ta connexion et réessaie.');
    Object.assign(db.profile, patch); toast('Profil enregistré.'); render(true);
  }
  if (id === 'form-seance') {
    const nom = $('se-nom').value.trim().slice(0, 40); if (!nom) return;
    const prog = JSON.parse(JSON.stringify(db.profile.program || {})), p = prog[selDay] = prog[selDay] || { ex: [] };
    p.nom = nom; p.duree = Math.max(5, Math.min(300, Math.round(+$('se-duree').value) || 45));
    if (await saveProfile({ program: prog })) toast(p.ex.length ? 'Séance enregistrée.' : 'Nom enregistré. Ajoute maintenant tes exercices.');
    render(true);
  }
  if (id === 'form-ami') {
    const h = $('ami-id').value.trim(); if (!h) return;
    const r = await sb.rpc('friend_request', { handle: h });
    if (r.error) return toast('Demande impossible pour le moment. Réessaie.');
    toast({ envoyee: 'Demande envoyée.', amis: 'Vous êtes maintenant amis.', deja: 'Demande déjà envoyée.', soi: "C'est ton propre identifiant.", introuvable: 'Aucun compte avec cet identifiant.', limite: 'Trop de demandes en attente.' }[r.data] || 'Demande envoyée.');
    if (r.data === 'envoyee' || r.data === 'amis') { $('ami-id').value = ''; loadFriends(); }
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'metric-sel') { metric = e.target.value; dAll = false; render(true); }
  if (e.target.id === 'prog-ex') { progEx = e.target.value; render(true); }
  if (e.target.id === 'avatar-file' && e.target.files[0] && db) setAvatar(e.target.files[0]);
});
// Bibliothèque d'exercices (free-exercise-db, domaine public) : chargée à la première recherche.
const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
document.addEventListener('input', async e => {
  if (e.target.id !== 'lib-q') return;
  const box = document.getElementById('lib-results'), q = norm(e.target.value.trim());
  if (q.length < 2) { box.innerHTML = ''; return; }
  if (!LIB) { try { LIB = (await (await fetch('data/exercises.json')).json()).map(x => ({ ...x, k: norm(`${x.n} ${x.m} ${x.e}`) })); } catch (err) { box.innerHTML = '<p class="note err">Bibliothèque indisponible pour le moment.</p>'; return; } }
  if (norm(document.getElementById('lib-q')?.value.trim() || '') !== q) return;
  const words = q.split(/\s+/), hits = LIB.filter(x => words.every(w => x.k.includes(w))).slice(0, 8);
  box.innerHTML = hits.length ? hits.map(x => `<button type="button" class="libitem" data-act="lib-pick" data-n="${esc(x.n)}"><b>${esc(x.n)}</b><span>${esc([x.m, x.e].filter(Boolean).join(' · '))}</span></button>`).join('') : '<p class="small muted">Aucun exercice trouvé. Tu peux écrire le nom toi-même ci-dessous.</p>';
});

/* ---------- Démarrage ---------- */
sb.auth.onAuthStateChange((ev, session) => setTimeout(() => {
  const u = session?.user || null, same = (u?.id || null) === (user?.id || null), first = booting;
  booting = false; user = u;
  if (same && !first) return;
  if (user) { const h = location.hash.slice(1); current = ROUTES.includes(h) ? h : 'accueil'; load(); }
  else { db = null; allLogs = null; current = 'accueil'; rest = null; widgetCode = null; render(false); }
}, 0));
setInterval(tick, 250);
// App rouverte un autre jour : on recharge pour repartir sur la bonne date.
document.addEventListener('visibilitychange', () => { if (!document.hidden && iso(new Date()) !== iso(T)) location.reload(); });

// Écran de chargement au lancement : la barre va de 0 à 100 et attend les données avant de finir.
{
  const sp = document.createElement('div'); sp.id = 'splash';
  sp.innerHTML = '<img src="icons/logo.png" alt="" width="160" height="160"><p class="sp-a">Système initialisé</p><p class="sp-b">Bienvenue</p><div class="sp-row"><span>Chargement des quêtes…</span><b id="sp-pct">0 %</b></div><div class="sp-bar"><i id="sp-fill"></i></div>';
  document.body.appendChild(sp);
  let pct = 0; const t0 = Date.now();
  const iv = setInterval(() => {
    const ready = !booting && (!user || db || loadErr);
    pct = Math.min(100, pct + (ready || Date.now() - t0 > 12000 ? 5 : pct < 88 ? 2 : 0));
    document.getElementById('sp-pct').textContent = pct + ' %'; document.getElementById('sp-fill').style.width = pct + '%';
    if (pct >= 100) { clearInterval(iv); sp.classList.add('out'); setTimeout(() => sp.remove(), 450); }
  }, 35);
}
