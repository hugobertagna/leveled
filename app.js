/* Loveld : suivi de poids et de musculation. Données dans Supabase, une ligne par compte. */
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
{ const q = new URLSearchParams(location.search).get('skin'); if (q === 'v1' || q === 'v2') { local.skin = q; try { localStorage.setItem(LKEY, JSON.stringify(local)); } catch (e) {} } }
const V2 = () => local.skin === 'v2';
function applySkin() {
  const r = document.documentElement;
  if (V2()) { r.dataset.skin = 'system'; r.dataset.theme = 'dark'; } else { delete r.dataset.skin; delete r.dataset.theme; }
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.dataset.base ??= m.content; m.content = V2() ? '#040913' : m.dataset.base; });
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
  const [p, w, s, hc, lg, stt] = await Promise.all([
    sb.from('profiles').select('*').eq('user_id', uid).maybeSingle(),
    sb.from('weights').select('day,kg').eq('user_id', uid).order('day'),
    sb.from('workouts').select('day,done,duration_s,sets').eq('user_id', uid),
    sb.from('health_cache').select('data,synced_at').eq('user_id', uid).maybeSingle(),
    fetchAll(() => sb.from('set_logs').select('day,exercise,set_no,kg,reps').eq('user_id', uid).gte('day', iso(day(-120))).order('day').order('exercise').order('set_no')),
    sb.from('exercise_stats').select('exercise,sets,last_day,max_kg,first_kg').eq('user_id', uid)
  ]);
  if (!user || user.id !== uid) return;
  let profile = p.data, err = p.error || w.error || s.error || lg.error || stt.error;
  if (!err && !profile) {
    const ins = await sb.from('profiles').insert({ user_id: uid, prenom: user.user_metadata?.prenom || null, program: {} }).select().single();
    profile = ins.data; err = ins.error;
  }
  if (err) { console.error(err); loadErr = true; render(false); return; }
  db = {
    profile,
    weights: Object.fromEntries(w.data.map(r => [r.day, +r.kg])),
    workouts: Object.fromEntries(s.data.map(r => [r.day, { done: r.done, duration_s: r.duration_s, sets: r.sets || {} }])),
    health: hc.data || null,
    logs: {},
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
    if (db.weights[td] == null && !gh) pop({ html: "C'est <b>l'heure de la pesée</b>.<br>Tu n'as pas encore noté ton poids aujourd'hui.", actions: [['Me peser', 'poids', true], ['Plus tard', '']] });
  }
  if (db.health && Date.now() - Date.parse(db.health.synced_at) > 10 * 60 * 1000) syncHealth(false);
}
async function syncHealth(manual) {
  if (syncing || !db) return;
  syncing = true; if (manual) render(true);
  let res; try { res = await sb.functions.invoke('google-health/sync', { method: 'POST', body: { today: iso(new Date()) } }); } catch (e) { res = { error: e }; }
  syncing = false;
  if (!db) return;
  if (res.error || !res.data) { if (manual) toast('Synchronisation impossible. Réessaie plus tard.'); }
  else if (!res.data.connected) { db.health = null; if (res.data.expired) toast('La liaison Google Health a expiré. Relie-la à nouveau.'); }
  else db.health = { data: res.data.data, synced_at: new Date().toISOString() };
  if (manual || current === 'accueil' || current === 'sante') render(true);
}
async function connectHealth() {
  let res; try { res = await sb.functions.invoke('google-health/start', { method: 'POST' }); } catch (e) { res = { error: e }; }
  if (res.data?.url) location.href = res.data.url; else { connectMsg = true; render(true); }
}
async function disconnectHealth() {
  let res; try { res = await sb.functions.invoke('google-health/disconnect', { method: 'POST' }); } catch (e) { res = { error: e }; }
  if (res.error) return toast('Impossible de délier pour le moment. Réessaie.');
  db.health = null; connectMsg = false; render(true); toast('Google Health est délié.');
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
  const st = db.stats[e.nom] ??= { sets: 0, last_day: k }; st.sets++; if (k > st.last_day) st.last_day = k;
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
  const no = logs.length; logs.pop();
  const st = db.stats[e.nom]; if (st && --st.sets <= 0) delete db.stats[e.nom];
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
    ['Kilos vers ton objectif de poids', kilos, XP.poids, fmtKg(Math.round(kilos * 10) / 10) + ' kg']
  ].map(([nom, n, u, txt]) => ({ nom, u, txt, pts: Math.round(n * u) }));
  const total = parts.reduce((a, p) => a + p.pts, 0);
  let i = 0; while (i < RANKS.length - 1 && total >= RANKS[i + 1][1]) i++;
  const cur = RANKS[i], nxt = RANKS[i + 1] || null;
  return { parts, total, i, rank: cur[0], next: nxt && nxt[0], left: nxt ? nxt[1] - total : 0, pct: nxt ? Math.round((total - cur[1]) / (nxt[1] - cur[1]) * 100) : 100, from: cur[1], to: nxt ? nxt[1] : null };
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
  return `<section class="card rank">
      <div class="card-head"><span class="label">Échelle des rangs</span><span class="small muted">${int(r.total)} XP</span></div>
      <div class="ladder">${RANKS.map((x, j) => `<div class="${j < r.i ? 'ok' : j === r.i ? 'on' : ''}"><b>${x[0]}</b><span>${x[1] >= 1000 ? (x[1] / 1000).toLocaleString('fr-FR') + 'k' : x[1]}</span></div>`).join('')}</div>
      <div class="gauge" style="margin-top:14px"><i style="width:${r.pct}%"></i></div>
      <p class="small muted" style="margin-top:8px">${r.next ? `Rang ${r.rank}. Encore ${int(r.left)} XP avant le rang ${r.next}.` : 'Rang maximal atteint.'}</p>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">D'où viennent tes points</span></div>
      ${r.parts.map(p => `<div class="row between xp-line"><span><b>${p.nom}</b><span class="small muted">${p.txt} × ${p.u} XP</span></span><span class="xp-val">${int(p.pts)}</span></div>`).join('')}
    </section>`;
}

/* ---------- Graphiques ---------- */
function lineChart(vals, labels, o = {}) {
  const w = 340, h = o.h || 180, pl = o.spark ? 2 : 30, pr = 8, pt = 8, pb = o.spark ? 4 : 22, n = vals.length;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (o.min != null) { lo = o.min; hi = o.max; } else { lo = Math.floor(lo - 0.2); hi = Math.ceil(hi + 0.2); }
  const step = o.step || Math.max(1, Math.ceil((hi - lo) / 4)); if (o.min == null) hi = lo + step * Math.ceil((hi - lo) / step);
  const xs = o.xs && n > 1 && o.xs[n - 1] > o.xs[0] ? o.xs : null;
  const x = i => pl + (n === 1 ? 0.5 : xs ? (xs[i] - xs[0]) / (xs[n - 1] - xs[0]) : i / (n - 1)) * (w - pl - pr), y = v => pt + (1 - (v - lo) / (hi - lo)) * (h - pt - pb);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const color = o.color || 'var(--sky-deep)', fill = o.fill || 'var(--sky)', id = 'g' + (o.id || 'x');
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(o.alt || 'Courbe')}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${fill}" stop-opacity=".35"/><stop offset="1" stop-color="${fill}" stop-opacity="0"/></linearGradient></defs>`;
  if (!o.spark) for (let t = lo; t <= hi + 1e-9; t += step) s += `<line x1="${pl}" x2="${w - pr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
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
    s += `<rect x="${cx - bw / 2}" y="${y(p.v)}" width="${bw}" height="${Math.max(0, h - pb - y(p.v))}" rx="7" fill="${last ? 'var(--sky-deep)' : p.v >= 10000 ? 'var(--sky)' : 'var(--bar-dim)'}"/><text x="${cx}" y="${h - 5}" text-anchor="middle" ${last ? 'font-weight="700" style="fill:var(--ink)"' : ''}>${WD[wd(p.d)]}</text>`; });
  s += `<line x1="${pl}" x2="${w - pr}" y1="${y(10000)}" y2="${y(10000)}" stroke="var(--ember)" stroke-dasharray="4 4" stroke-width="1.5"/>`;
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
const header = (title, sub, noAcct) => `<header class="sky"><div class="brand">Loveld</div>${noAcct ? '' : `<button class="acct" data-go="compte" aria-label="Mon compte">${ICON.user}</button>`}<h1>${title}</h1><p class="sub">${sub}</p></header>`;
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
    <section class="card">
      <div class="card-head"><span class="label">Poids</span>${last ? '<button class="link" data-go="poids">Détail</button>' : ''}</div>
      ${poids}
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Séance du jour</span><span class="small muted">${w ? (+w.duree || 0) + ' min' : ''}</span></div>
      ${!hasProg ? `${h2('Aucun programme pour l\'instant')}<p class="muted small" style="margin:4px 0 14px">Compose tes séances jour par jour, avec tes exercices.</p><button class="btn primary" data-go="seances">Créer mon programme</button>`
      : w ? `${h2(esc(w.nom))}
        <p class="muted small" style="margin:4px 0 14px">${w.ex.length} exercice${w.ex.length > 1 ? 's' : ''} : ${w.ex.slice(0, 3).map(e => esc(e.nom)).join(', ')}${w.ex.length > 3 ? '…' : ''}</p>
        <button class="btn ${done ? 'done' : 'primary'}" data-go="seances">${done ? 'Séance validée' : 'Commencer la séance'}</button>`
      : `${h2('Repos')}<p class="muted small" style="margin-top:4px">Prochaine séance ${next ? dLong(next) : ''}.</p>`}
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Cette semaine</span><button class="link" data-go="seances">Planning</button></div>
      ${weekStrip(false)}
    </section>
    ${H ? `<div class="row between" style="padding:0 2px"><span class="label">Santé</span><span class="small muted">Google Health</span></div>
    <div class="tiles">
      <button class="tile" data-go="sante"><span class="ico">${ICON.steps}</span><b>${stp != null ? int(stp) : '–'}</b><span>pas sur 10 000</span></button>
      <button class="tile" data-go="sante"><span class="ico heart">${ICON.heartS}</span><b>${H.hr?.now ?? '–'}</b><span>bpm, dernière mesure</span></button>
      <button class="tile" data-go="sante"><span class="ico">${ICON.moon}</span><b>${H.sleep ? hm(H.sleep.asleep) : '–'}</b><span>de sommeil</span></button>
    </div>` : ''}
  </div>`;
}

function vSeances() {
  const d = weekDate(selDay), k = iso(d), w = workout(selDay), st = status(d), rec = db.workouts[k];
  const m0 = new Date(T.getFullYear(), T.getMonth(), 1, 12), nb = new Date(T.getFullYear(), T.getMonth() + 1, 0).getDate();
  let cal = WD.map(l => `<span class="wd">${l}</span>`).join('') + '<span></span>'.repeat(wd(m0)), nDone = 0;
  for (let i = 1; i <= nb; i++) { const dd = new Date(T.getFullYear(), T.getMonth(), i, 12), s2 = status(dd);
    if (s2 === 'done') nDone++;
    cal += `<span class="dot ${s2}${iso(dd) === iso(T) ? ' today' : ''}">${i}</span>`; }
  return header('Séances', `${nDone} séance${nDone > 1 ? 's' : ''} faite${nDone > 1 ? 's' : ''} ce mois-ci`) + `<div class="stack">
    <section class="card">${weekStrip(true)}</section>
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

// Logos des services (Simple Icons, CC0). Les services sans logo dans cette bibliothèque s'affichent avec leur nom.
const BRAND = {"google": "M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z", "apple": "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701", "garmin": "M6.265 12.024a.289.289 0 0 0-.236-.146h-.182a.289.289 0 0 0-.234.146l-1.449 3.025c-.041.079.004.138.094.138h.335c.132 0 .193-.061.228-.134.037-.073.116-.234.13-.266.02-.045.083-.071.175-.071h1.559c.089 0 .148.016.175.071.018.035.098.179.136.256a.24.24 0 0 0 .234.142h.486c.089 0 .13-.069.098-.132-.034-.061-1.549-3.029-1.549-3.029zm-.914 2.224c-.089 0-.132-.067-.094-.148l.571-1.222c.039-.081.1-.081.136 0l.555 1.222c.037.081-.006.148-.096.148H5.351zm12.105-2.201v3.001c0 .083.073.138.163.138h.396c.089 0 .163-.057.163-.146v-2.998c0-.089-.059-.163-.148-.163h-.411c-.09-.001-.163.054-.163.168zm-6.631 1.88c-.051-.073-.022-.154.063-.181 0 0 .342-.102.506-.25.165-.146.246-.36.246-.636a1 1 0 0 0-.096-.457.787.787 0 0 0-.27-.303 1.276 1.276 0 0 0-.423-.171c-.165-.035-.386-.047-.386-.047a8.81 8.81 0 0 0-.325-.008H8.495a.164.164 0 0 0-.163.163v2.998c0 .089.073.146.163.146h.388c.089 0 .163-.057.163-.146v-1.193s.002 0 .002-.002l.738-.002c.089 0 .205.061.258.134l.766 1.077c.071.096.138.132.228.132h.508c.089 0 .104-.085.073-.128-.032-.038-.794-1.126-.794-1.126zm-.311-.61a1.57 1.57 0 0 1-.213.028 8.807 8.807 0 0 1-.325.006h-.763a.164.164 0 0 1-.163-.163v-.608c0-.089.073-.163.163-.163h.762c.089 0 .236.004.325.006 0 0 .114.004.213.028a.629.629 0 0 1 .24.098.358.358 0 0 1 .126.148.473.473 0 0 1 0 .374.352.352 0 0 1-.126.148.617.617 0 0 1-.239.098zm11.803-1.439c-.089 0-.163.059-.163.146v1.919c0 .089-.051.11-.114.047l-1.921-1.992a.376.376 0 0 0-.276-.118h-.362c-.114 0-.163.061-.163.122v3.068c0 .061.059.12.148.12h.362c.089 0 .152-.049.152-.132l.002-2.021c0-.089.051-.11.114-.045l2.004 2.082a.36.36 0 0 0 .279.116h.272a.164.164 0 0 0 .163-.163v-2.986a.164.164 0 0 0-.163-.163h-.334zm-7.835 1.87c-.043.079-.116.077-.159 0l-.939-1.724a.262.262 0 0 0-.236-.146h-.51a.164.164 0 0 0-.163.163v2.996c0 .089.059.15.163.15h.317c.089 0 .154-.057.154-.142 0-.041.002-2.179.004-2.179.004 0 1.173 2.177 1.173 2.177a.105.105 0 0 0 .189 0s1.179-2.173 1.181-2.173c.004 0 .002 2.11.002 2.173 0 .087.069.142.159.142h.364c.089 0 .163-.045.163-.163V12.04a.164.164 0 0 0-.163-.163h-.488a.265.265 0 0 0-.244.142l-.967 1.729zM0 13.529c0 1.616 1.653 1.697 1.984 1.697 1.098 0 1.561-.297 1.58-.309a.29.29 0 0 0 .152-.264v-1.116a.186.186 0 0 0-.187-.187H2.151c-.104 0-.171.083-.171.187v.116c0 .104.067.187.171.187h.797a.14.14 0 0 1 .14.14v.52c-.157.065-.874.274-1.451.136-.836-.199-.901-.89-.901-1.096 0-.173.053-1.043 1.079-1.13.831-.071 1.378.264 1.384.268.098.051.199.014.254-.089l.104-.209c.043-.085.028-.175-.077-.246-.006-.004-.59-.319-1.494-.319C.055 11.813 0 13.354 0 13.529zm22.134-2.478h-2.165c-.079 0-.148-.039-.187-.108s-.039-.146 0-.215l1.084-1.874a.21.21 0 0 1 .187-.108.21.21 0 0 1 .187.108l1.084 1.874a.203.203 0 0 1 0 .215.22.22 0 0 1-.19.108zm1.488 3.447c.207 0 .378.169.378.378a.379.379 0 0 1-.378.378.379.379 0 0 1-.378-.378.38.38 0 0 1 .378-.378zm.002.7c.173 0 .305-.14.305-.321s-.13-.321-.305-.321-.307.14-.307.321c0 .18.13.321.307.321zm-.146-.543h.169c.102 0 .152.041.152.124 0 .071-.045.122-.114.122l.126.195h-.077l-.124-.195h-.061v.195h-.073v-.441h.002zm.073.189h.085c.055 0 .091-.012.091-.069 0-.051-.045-.065-.091-.065h-.085v.134z", "samsung": "M19.8166 10.2808l.0459 2.6934h-.023l-.7793-2.6934h-1.2837v3.3925h.8481l-.0458-2.785h.023l.8366 2.785h1.2264v-3.3925zm-16.149 0l-.6418 3.427h.9284l.4699-3.1175h.0229l.4585 3.1174h.9169l-.6304-3.4269zm5.1805 0l-.424 2.6132h-.023l-.424-2.6132H6.5788l-.0688 3.427h.8596l.023-3.0832h.0114l.573 3.0831h.8711l.5731-3.083h.023l.0228 3.083h.8596l-.0802-3.4269zm-7.2664 2.4527c.0343.0802.0229.1949.0114.2522-.0229.1146-.1031.2292-.3324.2292-.2177 0-.3438-.126-.3438-.3095v-.3323H0v.2636c0 .7679.6074.9971 1.2493.9971.6189 0 1.1346-.2178 1.2149-.7794.0458-.298.0114-.4928 0-.5616-.1605-.722-1.467-.9283-1.5588-1.3295-.0114-.0688-.0114-.1375 0-.1834.023-.1146.1032-.2292.3095-.2292.2063 0 .321.126.321.3095v.2063h.8595v-.2407c0-.745-.6762-.8596-1.1576-.8596-.6074 0-1.1117.2063-1.2034.7564-.023.149-.0344.2866.0114.4585.1376.7106 1.364.9169 1.5358 1.3524m11.152 0c.0343.0803.0228.1834.0114.2522-.023.1146-.1032.2292-.3324.2292-.2178 0-.3438-.126-.3438-.3095v-.3323h-.917v.2636c0 .7564.596.9857 1.2379.9857.6189 0 1.1232-.2063 1.2034-.7794.0459-.298.0115-.4814 0-.5616-.1375-.7106-1.4327-.9284-1.5243-1.318-.0115-.0688-.0115-.1376 0-.1835.0229-.1146.1031-.2292.3094-.2292.1948 0 .321.126.321.3095v.2063h.848v-.2407c0-.745-.6647-.8596-1.146-.8596-.6075 0-1.1004.1948-1.192.7564-.023.149-.023.2866.0114.4585.1376.7106 1.341.9054 1.513 1.3524m2.8882.4585c.2407 0 .3094-.1605.3323-.2522.0115-.0343.0115-.0917.0115-.126v-2.533h.871v2.4642c0 .0688 0 .1948-.0114.2292-.0573.6419-.5616.8482-1.192.8482-.6303 0-1.1346-.2063-1.192-.8482 0-.0344-.0114-.1604-.0114-.2292v-2.4642h.871v2.533c0 .0458 0 .0916.0115.126 0 .0917.0688.2522.3095.2522m7.1518-.0344c.2522 0 .3324-.1605.3553-.2522.0115-.0343.0115-.0917.0115-.126v-.4929h-.3553v-.5043H24v.917c0 .0687 0 .1145-.0115.2292-.0573.6303-.596.8481-1.2034.8481-.6075 0-1.1461-.2178-1.2034-.8481-.0115-.1147-.0115-.1605-.0115-.2293v-1.444c0-.0574.0115-.172.0115-.2293.0802-.6419.596-.8482 1.2034-.8482s1.1347.2063 1.2034.8482c.0115.1031.0115.2292.0115.2292v.1146h-.8596v-.1948s0-.0803-.0115-.1261c-.0114-.0802-.0802-.2521-.3438-.2521-.2521 0-.321.1604-.3438.2521-.0115.0458-.0115.1032-.0115.1605v1.5702c0 .0458 0 .0916.0115.126 0 .0917.0917.2522.3323.2522"};
const brandLogo = x => BRAND[x.logo] ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${BRAND[x.logo]}"/></svg>` : `<span class="wordmark">${x.mark}</span>`;
// Sources de santé. show : ce que la rubrique affiche pour cette source. etat : 'pret' (branchée), 'a-faire' (branchable), 'non' (impossible depuis un site web).
const SOURCES = [
  { id: 'google', logo: 'google', mark: '', nom: 'Google Health', sub: 'Fitbit, Pixel Watch', show: ['pas', 'coeur', 'sommeil'], caps: ['Pas', 'Fréquence cardiaque', 'Cœur au repos', 'Sommeil et phases'], etat: 'pret' },
  { id: 'withings', logo: '', mark: 'withings', nom: 'Withings', sub: 'ScanWatch, Sleep, balances', show: ['pas', 'coeur', 'sommeil'], caps: ['Pas', 'Fréquence cardiaque', 'Sommeil et phases', 'Poids'], etat: 'a-faire', note: "Accès gratuit et ouvert à tous : c'est la plus simple à ajouter. Elle pourrait aussi remplir tes pesées." },
  { id: 'oura', logo: '', mark: 'ŌURA', nom: 'Oura', sub: 'Bague Oura', show: ['pas', 'coeur', 'sommeil'], caps: ['Pas', 'Fréquence cardiaque', 'Sommeil et phases'], etat: 'a-faire', note: 'Demande un abonnement Oura actif.' },
  { id: 'garmin', logo: 'garmin', mark: '', nom: 'Garmin', sub: 'Montres Garmin', show: ['pas', 'coeur', 'sommeil'], caps: ['Pas', 'Fréquence cardiaque', 'Sommeil et phases'], etat: 'a-faire', note: "Garmin doit d'abord accepter une demande d'accès développeur." },
  { id: 'polar', logo: '', mark: 'POLAR', nom: 'Polar', sub: 'Montres Polar', show: ['pas', 'coeur', 'sommeil'], caps: ['Pas', 'Fréquence cardiaque', 'Sommeil'], etat: 'a-faire', note: "Conditions d'accès à confirmer." },
  { id: 'whoop', logo: '', mark: 'WHOOP', nom: 'WHOOP', sub: 'Bracelet WHOOP', show: ['coeur', 'sommeil'], caps: ['Fréquence cardiaque', 'Sommeil et phases'], etat: 'a-faire', note: "Ne compte pas les pas. Conditions d'accès à confirmer." },
  { id: 'apple', logo: 'apple', mark: '', nom: 'Apple Santé', sub: 'iPhone, Apple Watch', show: ['pas', 'coeur', 'sommeil'], caps: ['Pas', 'Fréquence cardiaque', 'Durée de sommeil'], etat: 'a-faire', note: "Apple Santé n'est pas lisible depuis un site web. Il faudra un raccourci iOS qui envoie tes chiffres à Loveld, ou une application iPhone native." },
  { id: 'samsung', logo: 'samsung', mark: '', nom: 'Samsung Health', sub: 'Galaxy Watch', show: [], caps: [], etat: 'non', note: "Samsung ne donne aucun accès à ces données depuis un site web." }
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
  else body = `<p class="note${S.etat === 'non' ? ' err' : ''}">${S.etat === 'non' ? 'Connexion impossible.' : 'Pas encore branchée dans Loveld.'} ${S.note}</p>`;
  return `<section class="card">
      <div class="card-head"><span class="label">Source</span>${linked ? '<span class="pill good">Relié</span>' : ''}</div>
      <div class="srcs" role="group" aria-label="Source des données">${SOURCES.map(x => `<button type="button" class="src${x.id === S.id ? ' on' : ''}" data-act="src" data-v="${x.id}" aria-pressed="${x.id === S.id}">${brandLogo(x)}${BRAND[x.logo] ? `<span>${x.nom}</span>` : ''}</button>`).join('')}</div>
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
      <div class="card-head"><span class="label">Pas</span><span class="small muted">objectif 10 000</span></div>
      ${H.steps ? `<div class="row" style="gap:14px;margin-bottom:10px">${ring(stp / 10000, 64, 8)}<div><div class="big" style="font-size:36px">${int(stp)}</div><span class="small muted">aujourd'hui, ${int(avg)} en moyenne sur 7 jours</span></div></div>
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
  const names = Object.keys(db.stats).sort((a, b) => a.localeCompare(b, 'fr')), rangs = V2() ? rankDetail() : '';
  if (!names.length) return header('Progrès', 'Ta progression, exercice par exercice') + `<div class="stack">${rangs}<section class="card">${h2('Rien à afficher pour l\'instant')}<p class="muted small" style="margin:4px 0 14px">Valide tes séries dans Séances : chaque charge et chaque répétition est enregistrée, et ta progression apparaît ici.</p><button class="btn primary" data-go="seances">Aller à ma séance</button></section></div>`;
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
  return header('Progrès', 'Ta progression, exercice par exercice') + `<div class="stack">${rangs}
    <section class="card">
      <label class="field">Exercice<select id="prog-ex">${names.map(n => `<option value="${esc(n)}"${n === progEx ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    </section>
    <section class="card">${body}</section>
  </div>`;
}

// Script du widget iPhone, à coller dans l'app Scriptable.
const widgetScript = token => `// Loveld : BPM et pas sur l'écran d'accueil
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
const titre = w.addText("LOVELD");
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
  const m = w.addText(data && data.connected === false ? "Relie Google Health dans Loveld" : "Connexion impossible");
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
      <form class="form-col" id="form-profil">
        <label class="field">Prénom<input id="profil-prenom" maxlength="40" autocomplete="given-name" value="${esc(p.prenom)}" placeholder="Ton prénom"></label>
        <label class="field">Objectif de poids (kg)<input id="profil-objectif" type="number" inputmode="decimal" step="0.1" min="20" max="400" value="${p.goal_kg ?? ''}" placeholder="Ex. 82"></label>
        <button class="btn primary" type="submit">Enregistrer</button>
      </form>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Ce que le compte garde</span></div>
      <ul class="checks"><li>Toutes tes pesées, avec la courbe et le tableau.</li><li>Ton programme, tes séries cochées et la durée de chaque séance.</li><li>La liaison avec Google Health, sans la refaire sur chaque appareil.</li><li>Les mêmes données sur ton iPhone et ton ordinateur.</li></ul>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Apparence</span></div>
      <div class="seg" role="group" aria-label="Apparence"><button type="button" data-act="skin" data-v="v1" class="${V2() ? '' : 'on'}">Ciel (V1)</button><button type="button" data-act="skin" data-v="v2" class="${V2() ? 'on' : ''}">Système (V2)</button></div>
      <p class="small muted" style="margin-top:10px">La V2 ajoute les rangs de F à SSS et les points de progression. Tes données sont les mêmes dans les deux.</p>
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
  return header('Loveld', 'Progresse, séance après séance', true).replace('<h1>', '<img class="logo" src="icons/logo.svg" alt="" width="72" height="72"><h1>') + `<div class="stack">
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
const ROUTES = [...TABS.map(x => x[0]), 'compte'];
const view = document.getElementById('view'), tabs = document.getElementById('tabs');
let current = 'accueil';
function render(keepScroll) {
  const top = view.scrollTop, ready = user && db;
  tabs.hidden = !ready;
  if (booting || (user && !db && !loadErr)) view.innerHTML = '<div class="loading">Chargement…</div>';
  else if (!user) view.innerHTML = vAuth();
  else if (loadErr) view.innerHTML = header('Loveld', 'Connexion au serveur impossible', true) + `<div class="stack"><section class="card"><p style="margin-bottom:14px">Tes données n'ont pas pu être chargées. Vérifie ta connexion internet.</p><button class="btn primary" data-act="reload">Réessayer</button></section><button class="btn ghost" data-act="signout">Me déconnecter</button></div>`;
  else {
    const t = current === 'compte' ? ['compte', '', '', vCompte] : (TABS.find(x => x[0] === current) || TABS[0]);
    view.innerHTML = t[3]();
    tabs.innerHTML = TABS.map(x => `<button data-go="${x[0]}" class="${x[0] === t[0] ? 'on' : ''}" ${x[0] === t[0] ? 'aria-current="page"' : ''}>${x[2]}<span>${x[1]}</span></button>`).join('');
  }
  view.scrollTop = keepScroll ? top : 0;
}
function go(name) { current = name; try { if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name); } catch (e) {} render(false); }
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (ROUTES.includes(h) && h !== current) { current = h; render(false); } });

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
  if (act === 'gh-off') { if (confirm('Délier Google Health ? Les données de santé affichées seront retirées de Loveld.')) disconnectHealth(); return; }
  if (!db) return;
  const k = iso(weekDate(selDay));
  if (act === 'sel') selDay = +a.dataset.i;
  if (act === 'unset') return unlogSet(+a.dataset.ex);
  if (act === 'lib-pick') { document.getElementById('ex-nom').value = a.dataset.n; document.getElementById('lib-q').value = ''; document.getElementById('lib-results').innerHTML = ''; document.getElementById('ex-series').focus(); return; }
  if (act === 'done') {
    const rec = getW(k); rec.done = !rec.done;
    if (rec.done) { if (k === iso(T) && chronoSec() > 0) { rec.duration_s = chronoSec(); local.chrono = { run: false, at: 0, acc: 0 }; saveLocal(); } rest = null; cancelBeep(); }
    else rec.duration_s = null;
    saveWorkout(k);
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
  if (id === 'form-poids') {
    const v = parseFloat(String($('poids-kg').value).replace(',', '.')), d = $('poids-date').value;
    if (!isFinite(v) || v < 20 || v > 400 || !d || d > iso(T)) return toast('Entre un poids entre 20 et 400 kg, à une date passée ou du jour.');
    saveWeight(d, Math.round(v * 10) / 10);
  }
  if (id === 'form-ex') {
    const nom = $('ex-nom').value.trim(); if (!nom) return;
    const prog = JSON.parse(JSON.stringify(db.profile.program || {}));
    const p = prog[selDay] = prog[selDay] || { nom: 'Séance libre', duree: 45, ex: [] };
    p.ex.push({ nom: nom.slice(0, 60), s: Math.max(1, Math.min(10, Math.round(+$('ex-series').value) || 3)), r: Math.max(1, Math.min(200, Math.round(+$('ex-reps').value) || 10)), kg: Math.max(0, Math.min(1000, +$('ex-kg').value || 0)) });
    saveProfile({ program: prog }); render(true);
  }
  if (id === 'form-profil') {
    const g = $('profil-objectif').value === '' ? null : Math.round(parseFloat($('profil-objectif').value) * 10) / 10;
    if (g != null && (!isFinite(g) || g < 20 || g > 400)) return toast('Objectif : entre 20 et 400 kg.');
    if (await saveProfile({ prenom: $('profil-prenom').value.trim() || null, goal_kg: g })) toast('Profil enregistré.');
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'prog-ex') { progEx = e.target.value; render(true); }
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
  else { db = null; current = 'accueil'; rest = null; widgetCode = null; render(false); }
}, 0));
setInterval(tick, 250);
