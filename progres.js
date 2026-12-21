/* Leveled : stats sur 1000, performances et page Données. Chargé avant app.js, dont il utilise les outils et l'état. */

/* ---------- Stats sur 1000 ---------- */
// Chaque stat part de 500. Tout gain ou perte est une ligne de stat_events ; le score est la somme, bornée entre 0 et 1000.
const STATS = { f: 'Force', e: 'Endurance', a: 'Agilité', v: 'Volonté', r: 'Régularité' };
const PT = { seance: 2, skip: -3, quete: 2, queteAll: 2, pasOk: 3, pasOkE: 2, pasKo: -1, actif: 1, vide: -1, sansSemaine: -2, charge: 3, premiere: 5 };
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('fr-FR');
const startDay = () => db.events.find(e => e.key === 'start')?.day || null;
const isoAdd = (k, n) => { const d = fromIso(k); d.setDate(d.getDate() + n); return iso(d); };

function scores(until) {
  const s = { f: 500, e: 500, a: 500, v: 500, r: 500 };
  for (const e of db.events) { if (until && e.day > until) break; s[e.stat] = Math.max(0, Math.min(1000, s[e.stat] + e.delta)); }
  return s;
}
// Écritures à la suite, pour qu'un « coché puis décoché » rapide arrive dans le bon ordre.
let evQueue = Promise.resolve();
const queued = fn => (evQueue = evQueue.then(fn, fn));
function addEvents(list) {
  const fresh = list.filter(e => e.delta && !db.events.some(x => x.key === e.key) || e.key === 'start' && !startDay());
  if (!fresh.length) return Promise.resolve(true);
  db.events.push(...fresh); db.events.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  const uid = user.id;
  return queued(async () => { const { error } = await sb.from('stat_events').upsert(fresh.map(e => ({ ...e, user_id: uid })), { onConflict: 'user_id,key', ignoreDuplicates: true }); failed(error); return !error; });
}
function dropEvents(...keys) {
  const had = keys.filter(k => db.events.some(e => e.key === k)); if (!had.length) return;
  db.events = db.events.filter(e => !had.includes(e.key));
  const uid = user.id;
  queued(async () => failed((await sb.from('stat_events').delete().eq('user_id', uid).in('key', had)).error));
}
// Séance prévue ce jour-là et pas faite. Une séance ajoutée au programme ne compte qu'à partir du lendemain.
function skipped(k) { const w = workout(wd(fromIso(k))); return !!w && !(w.since && k <= w.since) && !db.workouts[k]?.done; }
const skipEvent = k => ({ key: `skip:${k}`, day: k, stat: 'v', delta: PT.skip, label: `Séance manquée : ${workout(wd(fromIso(k))).nom || 'séance'}`.slice(0, 120) });
function scoreWorkout(k, done) {
  if (done) {
    dropEvents(`skip:${k}`);
    addEvents([{ key: `s:${k}:v`, day: k, stat: 'v', delta: PT.seance, label: 'Séance faite' }, { key: `s:${k}:f`, day: k, stat: 'f', delta: PT.seance, label: 'Séance faite' }]);
  } else {
    dropEvents(`s:${k}:v`, `s:${k}:f`);
    if (startDay() && k > startDay() && db.profile.scored_to && k <= db.profile.scored_to && skipped(k)) addEvents([skipEvent(k)]);
  }
}
function scoreQuest(k, i, stat, checked, all) {
  if (checked) addEvents([{ key: `q:${k}:${i}`, day: k, stat, delta: PT.quete, label: 'Objectif du jour réussi' }, ...(all ? [{ key: `qall:${k}`, day: k, stat: 'v', delta: PT.queteAll, label: 'Quête du jour complète' }] : [])]);
  else dropEvents(`q:${k}:${i}`, `qall:${k}`);
}
// Bilan des jours passés depuis la dernière ouverture : séances manquées, jours sans activité, semaines sans une stat.
async function settleDays() {
  const yest = iso(day(-1)), from = db.profile.scored_to;
  if (!startDay()) { if (await addEvents([{ key: 'start', day: yest, stat: 'v', delta: 0, label: 'Départ : 500 partout' }])) saveProfile({ scored_to: yest }); return; }
  if (from && from >= yest) return;
  const ev = [], first = startDay();
  let k = isoAdd(from || first, 1); const floor = isoAdd(yest, -59); if (k < floor) k = floor;
  for (; k <= yest; k = isoAdd(k, 1)) {
    if (skipped(k)) ev.push(skipEvent(k));
    const on = db.workouts[k]?.done || db.weights[k] != null || db.quests[k]?.length || Object.values(db.logs[k] || {}).some(x => x.length) || db.perfs.some(p => p.day === k);
    ev.push({ key: `r:${k}`, day: k, stat: 'r', delta: on ? PT.actif : PT.vide, label: on ? 'Jour actif' : 'Jour sans activité notée' });
    const mon = isoAdd(k, -6);
    if (wd(fromIso(k)) === 6 && mon > first) {
      const days = Array.from({ length: 7 }, (_, i) => isoAdd(mon, i));
      const did = s => days.some(d => db.quests[d]?.some(t => t.s === s) || db.perfs.some(p => p.day === d && PERF[p.kind]?.s === s));
      if (!did('f') && !days.some(d => db.workouts[d]?.done || Object.values(db.logs[d] || {}).some(x => x.length))) ev.push({ key: `w:${mon}:f`, day: k, stat: 'f', delta: PT.sansSemaine, label: 'Semaine sans musculation' });
      if (!did('e')) ev.push({ key: `w:${mon}:e`, day: k, stat: 'e', delta: PT.sansSemaine, label: 'Semaine sans course ni objectif d\'endurance' });
      if (!did('a')) ev.push({ key: `w:${mon}:a`, day: k, stat: 'a', delta: PT.sansSemaine, label: 'Semaine sans objectif d\'agilité' });
    }
  }
  if (await addEvents(ev) && db) {
    saveProfile({ scored_to: yest });
    const sum = {}; ev.forEach(e => sum[e.stat] = (sum[e.stat] || 0) + e.delta);
    const txt = Object.entries(sum).filter(x => x[1]).map(([s, n]) => `${STATS[s]} ${signed(n)}`).join(', ');
    if (txt) toast(`Bilan depuis ta dernière visite : ${txt}.`);
    if (current === 'progres' || current === 'accueil') render(true);
  }
}
// Moyenne de pas de la dernière semaine complète, jugée une fois les données Google Health à jour.
function settleSteps() {
  const mon = isoAdd(iso(monday()), -7), first = startDay(), key = `steps:${mon}`;
  if (!first || mon <= first || db.events.some(e => e.key.startsWith(key))) return;
  const v = db.days.filter(r => r.day >= mon && r.day <= isoAdd(mon, 6) && r.steps != null).map(r => r.steps); if (v.length < 4) return;
  const avg = Math.round(v.reduce((a, x) => a + x, 0) / v.length), goal = db.profile.step_goal, ok = avg >= goal, sun = isoAdd(mon, 6);
  const label = `${int(avg)} pas par jour en moyenne, objectif ${int(goal)}`;
  addEvents(ok ? [{ key: key + ':v', day: sun, stat: 'v', delta: PT.pasOk, label }, { key: key + ':e', day: sun, stat: 'e', delta: PT.pasOkE, label }] : [{ key: key + ':v', day: sun, stat: 'v', delta: PT.pasKo, label }]);
}
async function loadDays() {
  const uid = user?.id, r = await fetchAll(() => sb.from('health_days').select('day,steps,bpm_avg,bpm_rest,sleep_min').eq('user_id', uid).order('day'));
  if (!r.error && db && user?.id === uid) { db.days = r.data; settleSteps(); if (current === 'donnees') render(true); }
}

const hunterStats = () => { const s = scores(); return Object.keys(STATS).map(k => [STATS[k], s[k], k]); };
let showLog = false;
function statusCard() {
  const r = rankInfo(), v = hunterStats(), w = scores(iso(day(-7)));
  const log = db.events.filter(e => e.delta).slice().reverse(), shown = log.slice(0, showLog ? 40 : 4);
  return `<section class="card rank status">
      <div class="card-head"><span class="label">Statut${db.profile.prenom ? ' : ' + esc(db.profile.prenom) : ''}</span><span class="small muted">sur 1000</span></div>
      <div class="st-top"><span>Rang <b>${r.rank}</b></span><span>Titre <b>${TITLES[r.i]}</b></span></div>
      ${v.map(([n, x, k]) => { const d = x - w[k]; return `<button class="stat" data-act="metric" data-m="score:${k}" aria-label="${n}, ${x} sur 1000. Voir la courbe"><span class="row between"><span>${n}</span><span>${d ? `<i class="sd ${d > 0 ? 'plus' : 'moins'}">${signed(d)}</i>` : ''}<b>${x}</b></span></span><span class="gauge" aria-hidden="true"><i style="width:${x / 10}%"></i></span></button>`; }).join('')}
      ${radar(v)}
      <p class="small muted">Tout le monde part de 500. Les variations affichées sont celles des 7 derniers jours.</p>
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Derniers points</span>${log.length > 4 ? `<button class="link" data-act="log">${showLog ? 'Réduire' : 'Voir plus'}</button>` : ''}</div>
      ${shown.length ? shown.map(e => `<div class="ev"><span class="ev-d">${dShort(fromIso(e.day))}</span><span class="ev-t">${esc(e.label)}<span class="small muted">${STATS[e.stat]}</span></span><b class="${e.delta > 0 ? 'plus' : 'moins'}">${signed(e.delta)}</b></div>`).join('') : '<p class="small muted">Rien pour l\'instant. Note une perf, coche un objectif du jour ou valide une séance.</p>'}
      <details class="rules"><summary>Comment gagner ou perdre des points</summary><ul>
        <li>Séance validée : Volonté et Force ${signed(PT.seance)}. Séance prévue manquée : Volonté ${signed(PT.skip)}.</li>
        <li>Moyenne de pas de la semaine atteinte (${int(db.profile.step_goal)} par jour) : Volonté ${signed(PT.pasOk)}, Endurance ${signed(PT.pasOkE)}. Ratée : Volonté ${signed(PT.pasKo)}.</li>
        <li>Record battu : ${signed(3)} à ${signed(30)} selon l'amélioration, dans la stat de la perf. Première perf notée : ${signed(PT.premiere)}.</li>
        <li>Charge en hausse pendant une séance : Force ${signed(PT.charge)}.</li>
        <li>Objectif du jour : ${signed(PT.quete)} dans sa stat. Les trois : Volonté ${signed(PT.queteAll)} de plus.</li>
        <li>Jour avec au moins une activité notée : Régularité ${signed(PT.actif)}. Jour vide : ${signed(PT.vide)}.</li>
        <li>Semaine entière sans rien en Force, Endurance ou Agilité : ${signed(PT.sansSemaine)} dans cette stat.</li>
      </ul></details>
    </section>`;
}

/* ---------- Performances ---------- */
const PGROUPS = [['course', 'Course'], ['charge', 'Charge'], ['reps', 'Répétitions'], ['temps', 'Temps tenu']];
// s : la stat qui monte quand le record est battu.
const PERF = {
  run_100: { n: '100 m', g: 'course', s: 'a' }, run_400: { n: '400 m', g: 'course', s: 'a' }, run_1k: { n: '1 km', g: 'course', s: 'e', km: 1 }, run_3k: { n: '3 km', g: 'course', s: 'e', km: 3 },
  run_5k: { n: '5 km', g: 'course', s: 'e', km: 5 }, run_10k: { n: '10 km', g: 'course', s: 'e', km: 10 }, run_semi: { n: 'Semi', g: 'course', s: 'e', km: 21.0975 }, run_marathon: { n: 'Marathon', g: 'course', s: 'e', km: 42.195 },
  bench: { n: 'Développé couché', g: 'charge', s: 'f' }, squat: { n: 'Squat', g: 'charge', s: 'f' }, deadlift: { n: 'Soulevé de terre', g: 'charge', s: 'f' }, ohp: { n: 'Développé militaire', g: 'charge', s: 'f' },
  pushups: { n: 'Pompes', g: 'reps', s: 'f' }, pullups: { n: 'Tractions', g: 'reps', s: 'f' }, dips: { n: 'Dips', g: 'reps', s: 'f' }, burpees: { n: 'Burpees en 1 min', g: 'reps', s: 'a' }, rope: { n: 'Corde à sauter en 1 min', g: 'reps', s: 'a' },
  plank: { n: 'Gainage', g: 'temps', s: 'v' }, wallsit: { n: 'Chaise contre le mur', g: 'temps', s: 'v' }, hang: { n: 'Suspension à la barre', g: 'temps', s: 'f' }
};
let perfKind = 'run_5k';
const isTime = k => PERF[k].g === 'course' || PERF[k].g === 'temps';
function dur(s) {
  const t = Math.round(s * 10) / 10; if (t < 60) return t.toLocaleString('fr-FR') + ' s';
  const r = Math.round(t), h = Math.floor(r / 3600), m = Math.floor(r % 3600 / 60);
  return h ? `${h}:${pad(m)}:${pad(r % 60)}` : `${m}:${pad(r % 60)}`;
}
// Valeur comparée d'une perf : pour une charge, le maximum estimé sur une répétition (formule d'Epley).
const perfVal = p => PERF[p.kind].g === 'charge' && p.reps > 1 ? Math.round(p.value * (1 + p.reps / 30) * 10) / 10 : +p.value;
const better = (kind, a, b) => PERF[kind].g === 'course' ? a < b : a > b;
const bestOf = (kind, list) => list.filter(p => p.kind === kind).reduce((b, p) => !b || better(kind, perfVal(p), perfVal(b)) ? p : b, null);
const perfTxt = p => isTime(p.kind) ? dur(+p.value) : PERF[p.kind].g === 'charge' ? `${fmtKg(p.value)} kg × ${p.reps || 1}` : `${int(p.value)} rép.`;
const metricTxt = (kind, v) => isTime(kind) ? dur(v) : PERF[kind].g === 'charge' ? `${fmtKg(v)} kg` : `${int(v)} rép.`;

async function savePerf(kind, value, reps, d) {
  const p = { id: crypto.randomUUID(), kind, value: Math.round(value * 100) / 100, reps: reps || null, day: d, created_at: new Date().toISOString() };
  const prev = bestOf(kind, db.perfs), { error } = await sb.from('perfs').insert({ id: p.id, user_id: user.id, kind, value: p.value, reps: p.reps, day: d });
  if (error) { failed(error); return false; }
  if (!db) return false;
  db.perfs.push(p); db.perfs.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.created_at < b.created_at ? -1 : 1);
  const x = PERF[kind], v = perfVal(p), key = `p:${p.id}`;
  let pts = 0;
  if (!prev) pts = PT.premiere;
  else if (better(kind, v, perfVal(prev))) pts = Math.max(3, Math.min(30, Math.round(Math.abs(v / perfVal(prev) - 1) * 300)));
  if (pts) addEvents([{ key, day: d, stat: x.s, delta: pts, label: prev ? `Record ${x.n} : ${metricTxt(kind, perfVal(prev))} → ${metricTxt(kind, v)}` : `Première perf : ${x.n}` }]);
  render(true);
  if (prev && pts) pop({ title: 'Nouveau record', html: `${x.n} : <b>${metricTxt(kind, v)}</b><br>${STATS[x.s]} <b>${signed(pts)}</b>`, actions: [['Continuer', '', true]] });
  else toast(pts ? `Perf enregistrée. ${STATS[x.s]} ${signed(pts)}.` : `Perf enregistrée. Ton record reste ${metricTxt(kind, perfVal(prev))}.`);
  return true;
}
async function deletePerf(id) {
  const p = db.perfs.find(x => x.id === id); if (!p || !confirm(`Supprimer « ${PERF[p.kind].n} : ${perfTxt(p)} » ?`)) return;
  const { error } = await sb.from('perfs').delete().eq('id', id).eq('user_id', user.id); if (error) return failed(error);
  db.perfs = db.perfs.filter(x => x.id !== id); dropEvents(`p:${id}`); render(true);
}

/* Chrono de course : gardé sur l'appareil, il continue même si l'app se ferme. */
const runState = () => local.course ||= { run: false, at: 0, acc: 0 };
const runSec = () => { const c = runState(); return (c.acc + (c.run ? Date.now() - c.at : 0)) / 1000; };
const runTxt = s => { const h = Math.floor(s / 3600); return `${h ? h + ':' : ''}${pad(Math.floor(s % 3600 / 60))}:${pad(Math.floor(s % 60))}<small>,${Math.floor(s * 10 % 10)}</small>`; };
setInterval(() => { if (local.course?.run) { const el = document.getElementById('run-t'); if (el) el.innerHTML = runTxt(runSec()); } }, 100);

function perfForm() {
  const x = PERF[perfKind], c = runState(), sec = runSec(), today = iso(T);
  const date = `<label class="field">Date<input id="perf-date" type="date" value="${today}" max="${today}" required></label>`;
  const picks = `<div class="chips" role="group" aria-label="Choix">${Object.entries(PERF).filter(e => e[1].g === x.g).map(([k, p]) => `<button type="button" class="chip${k === perfKind ? ' on' : ''}" data-act="perf-kind" data-v="${k}" aria-pressed="${k === perfKind}">${p.n}</button>`).join('')}</div>`;
  const chrono = isTime(perfKind) ? `<div class="runner"><div class="time" id="run-t">${runTxt(sec)}</div>
      <div class="ctl"><button class="btn ${c.run ? 'ghost' : 'primary'}" data-act="run-toggle">${c.run ? 'Pause' : sec > 0 ? 'Reprendre' : 'Démarrer'}</button>${c.run || sec > 0 ? `<button class="btn ${c.run ? 'primary' : 'ghost'}" data-act="run-save">Terminer</button>` : ''}</div>
      ${sec > 0 && !c.run ? '<button class="rm" data-act="run-reset">Remettre à zéro</button>' : ''}</div>
    <p class="small muted" style="margin:14px 0 8px">Ou entre un temps déjà fait :</p>` : '';
  const f = (id, l, a) => `<label class="field">${l}<input id="${id}" type="number" ${a}></label>`;
  const fields = isTime(perfKind) ? f('pf-h', 'Heures', 'inputmode="numeric" min="0" max="23" placeholder="0"') + f('pf-m', 'Minutes', 'inputmode="numeric" min="0" max="59" placeholder="0"') + f('pf-s', 'Secondes', 'inputmode="decimal" min="0" max="59.9" step="0.1" placeholder="0"')
    : x.g === 'charge' ? f('pf-v', 'Charge (kg)', 'inputmode="decimal" min="1" max="1000" step="0.25" required') + f('pf-r', 'Répétitions', 'inputmode="numeric" min="1" max="30" value="1" required')
    : f('pf-v', 'Répétitions', 'inputmode="numeric" min="1" max="5000" required');
  return `<section class="card">
      <div class="seg wide" role="group" aria-label="Type de perf">${PGROUPS.map(([g, l]) => `<button class="${x.g === g ? 'on' : ''}" data-act="perf-group" data-v="${g}">${l}</button>`).join('')}</div>
      ${picks}${chrono}
      <form id="form-perf" class="addform" style="margin-top:0">${fields}<div class="wide">${date}</div><button class="btn ${chrono ? 'ghost' : 'primary'} wide" type="submit">Enregistrer</button></form>
      ${x.g === 'charge' ? '<p class="small muted" style="margin-top:8px">Au-delà d\'une répétition, le record compare ton maximum estimé sur une répétition.</p>' : ''}
    </section>`;
}
function vPerfs() {
  const kinds = Object.keys(PERF).filter(k => db.perfs.some(p => p.kind === k)), last = db.perfs.slice().reverse().slice(0, 12);
  return header('Perfs', 'Tes records et tes chronos') + `<div class="stack">
    ${perfForm()}
    <section class="card"><div class="card-head"><span class="label">Mes records</span></div>
      ${kinds.length ? kinds.map(k => { const b = bestOf(k, db.perfs), f = db.perfs.find(p => p.kind === k), v = perfVal(b), v0 = perfVal(f), diff = v0 !== v ? Math.round(Math.abs(v / v0 - 1) * 1000) / 10 : 0;
        return `<button class="planrow" data-act="metric" data-m="perf:${k}"><span class="pn">${PERF[k].n}<span class="small muted">${dShort(fromIso(b.day))}${PERF[k].km ? ` · ${dur(v / PERF[k].km)} /km` : ''}</span></span>${diff ? `<span class="pill good">${diff.toLocaleString('fr-FR')} % mieux</span>` : ''}<b class="pv">${perfTxt(b)}</b></button>`; }).join('')
      : '<p class="small muted">Aucune perf pour l\'instant. La première sert de point de départ, les suivantes font monter tes stats.</p>'}
    </section>
    ${last.length ? `<section class="card"><div class="card-head"><span class="label">Historique</span></div>
      ${last.map(p => `<div class="ev"><span class="ev-d">${dShort(fromIso(p.day))}</span><span class="ev-t">${PERF[p.kind].n}</span><b>${perfTxt(p)}</b><button class="del" data-act="perf-del" data-id="${esc(p.id)}" aria-label="Supprimer cette perf">×</button></div>`).join('')}</section>` : ''}
  </div>`;
}

/* ---------- Page Données ---------- */
let metric = 'poids', dRange = 30, dView = 'courbe', dAll = false, allLogs = null, logsErr = false;
async function loadAllLogs() {
  const uid = user.id, r = await fetchAll(() => sb.from('set_logs').select('day,exercise,set_no,kg,reps').eq('user_id', uid).order('day').order('exercise').order('set_no'));
  if (!db || user?.id !== uid) return;
  if (r.error) logsErr = true; else { logsErr = false; allLogs = r.data; }
  if (current === 'donnees') render(true);
}
const fromDays = (f, k = 1) => db.days.filter(r => r[f] != null).map(r => ({ d: r.day, v: +r[f] / k }));
const sumBy = (rows, key, val) => { const m = {}; rows.forEach(r => m[key(r)] = (m[key(r)] || 0) + val(r)); return Object.keys(m).sort().map(d => ({ d, v: Math.round(m[d] * 10) / 10 })); };
const n1 = u => v => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + (u ? ' ' + u : ''), n0 = u => v => int(v) + (u ? ' ' + u : '');
function metrics() {
  const M = [
    { id: 'poids', g: 'Corps', n: 'Poids', f: n1('kg'), get: series, up: 0 },
    { id: 'pas', g: 'Santé', n: 'Pas par jour', f: n0('pas'), get: () => fromDays('steps').filter(r => r.d < iso(T)), up: 1 },
    { id: 'bpm', g: 'Santé', n: 'BPM moyen', f: n1('bpm'), get: () => fromDays('bpm_avg'), up: 0 },
    { id: 'repos', g: 'Santé', n: 'BPM au repos', f: n1('bpm'), get: () => fromDays('bpm_rest'), up: -1 },
    { id: 'sommeil', g: 'Santé', n: 'Sommeil', f: v => hm(v * 60), get: () => fromDays('sleep_min', 60), up: 1 },
    { id: 'seances', g: 'Musculation', n: 'Séances par semaine', f: n0(''), sem: true, up: 1, get: () => sumBy(Object.entries(db.workouts).filter(x => x[1].done).map(x => ({ d: x[0] })), r => isoAdd(r.d, -wd(fromIso(r.d))), () => 1) },
    { id: 'volume', g: 'Musculation', n: 'Poids soulevé par jour', f: n0('kg'), up: 1, get: () => sumBy((allLogs || []).filter(r => +r.kg > 0), r => r.day, r => r.kg * r.reps) },
    ...Object.entries(STATS).map(([k, n]) => ({ id: 'score:' + k, g: 'Stats sur 1000', n, f: n0(''), up: 1, get: () => { const m = {}; let s = 500; db.events.forEach(e => { if (e.stat === k) s = Math.max(0, Math.min(1000, s + e.delta)); if (e.stat === k || e.key === 'start') m[e.day] = s; }); return Object.keys(m).sort().map(d => ({ d, v: m[d] })); } }))
  ];
  Object.keys(PERF).forEach(k => { if (db.perfs.some(p => p.kind === k)) M.push({ id: 'perf:' + k, g: 'Performances', n: PERF[k].n, f: v => metricTxt(k, v), up: PERF[k].g === 'course' ? -1 : 1, get: () => { const m = {}; db.perfs.forEach(p => { if (p.kind === k) { const v = perfVal(p); if (m[p.day] == null || better(k, v, m[p.day])) m[p.day] = v; } }); return Object.keys(m).sort().map(d => ({ d, v: m[d] })); } }); });
  return M;
}
function barChart(rows, fmt, alt) {
  const w = 340, h = 180, pl = 44, pr = 6, pt = 10, pb = 22, n = rows.length, raw = Math.max(...rows.map(r => r.v), 1), p10 = 10 ** Math.floor(Math.log10(raw)), max = Math.ceil(raw / p10 * 2) / 2 * p10;
  const y = v => pt + (1 - v / max) * (h - pt - pb), sl = (w - pl - pr) / n, bw = Math.max(1.5, Math.min(26, sl * 0.7));
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(alt)}">`;
  [0, max / 2, max].forEach(t => s += `<line x1="${pl}" x2="${w - pr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`);
  rows.forEach((r, i) => s += `<rect x="${(pl + (i + 0.5) * sl - bw / 2).toFixed(1)}" y="${y(r.v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, h - pb - y(r.v)).toFixed(1)}" rx="${Math.min(4, bw / 3).toFixed(1)}" fill="${i === n - 1 ? 'var(--sky-deep)' : 'var(--sky)'}"/>`);
  s += `<text x="${pl}" y="${h - 5}">${dShort(fromIso(rows[0].d))}</text>${n > 1 ? `<text x="${w - pr}" y="${h - 5}" text-anchor="end">${dShort(fromIso(rows[n - 1].d))}</text>` : ''}`;
  return s + '</svg>';
}
function vDonnees() {
  if (!allLogs && !logsErr) loadAllLogs();
  const M = metrics(), m = M.find(x => x.id === metric) || M[0], cut = dRange ? iso(day(-dRange + 1)) : '', rows = m.get().filter(r => r.d >= cut), v = rows.map(r => r.v), ticks = m.id === 'sommeil' ? x => x.toLocaleString('fr-FR') + ' h' : isTime(m.id.slice(5) in PERF ? m.id.slice(5) : 'bench') ? x => dur(x) : x => int(x);
  const groups = [...new Set(M.map(x => x.g))];
  let body;
  if (m.id === 'volume' && !allLogs) body = `<p class="small muted">${logsErr ? 'Chargement impossible. Vérifie ta connexion.' : 'Chargement…'}</p>`;
  else if (!rows.length) body = `<p class="note">${m.g === 'Santé' ? 'Aucune donnée sur cette période. Elles arrivent de Google Health à chaque synchronisation.' : 'Aucune donnée sur cette période.'}</p>`;
  else {
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length, k = Math.min(7, Math.floor(v.length / 2));
    let evo = '';
    if (k) { const a = avg(v.slice(0, k)), b = avg(v.slice(-k)), d = b - a, pct = a ? Math.round(d / a * 1000) / 10 : 0, good = m.up ? Math.sign(d) === m.up : null;
      evo = `<div class="evo"><span class="small muted">Du début à la fin de la période</span><span>${m.f(a)} → <b>${m.f(b)}</b> ${pct ? `<span class="pill ${good == null ? 'flat' : good ? 'good' : 'up'}">${signed(pct)} %</span>` : '<span class="pill flat">stable</span>'}</span></div>`; }
    const tb = rows.map((r, i) => ({ ...r, p: i ? r.v - rows[i - 1].v : null })).reverse(), shown = dAll ? tb : tb.slice(0, 14);
    const gap = x => { if (x == null) return '–'; const s = x > 0 ? '+' : x < 0 ? '−' : ''; return s + m.f(Math.abs(x)); };
    body = `<div class="kpis"><div><span>Moyenne</span><b>${m.f(avg(v))}</b></div><div><span>Plus bas</span><b>${m.f(Math.min(...v))}</b></div><div><span>Plus haut</span><b>${m.f(Math.max(...v))}</b></div></div>
      ${dView === 'tableau' ? `<div class="scroll"><table><thead><tr><th>${m.sem ? 'Semaine du' : 'Date'}</th><th>Valeur</th><th>Écart</th></tr></thead><tbody>${shown.map(r => `<tr><td>${dShort(fromIso(r.d))}</td><td>${m.f(r.v)}</td><td>${gap(r.p)}</td></tr>`).join('')}</tbody></table></div>${tb.length > 14 ? `<button class="btn ghost" style="margin-top:12px" data-act="d-all">${dAll ? 'Réduire' : `Voir les ${tb.length} lignes`}</button>` : ''}`
      : dView === 'barres' ? barChart(rows, ticks, m.n) : rows.length > 1 ? lineChart(v, rows.map(r => dShort(fromIso(r.d))), { id: 'd', pl: 44, fmt: ticks, xs: rows.map(r => fromIso(r.d).getTime()), alt: m.n }) : '<p class="note">La courbe apparaît à partir de deux mesures.</p>'}
      ${evo}`;
  }
  const seg = (act, cur, opts, l) => `<div class="seg" role="group" aria-label="${l}">${opts.map(([x, t]) => `<button class="${cur === x ? 'on' : ''}" data-act="${act}" data-v="${x}">${t}</button>`).join('')}</div>`;
  const wait = !allLogs;
  return header('Données', 'Tout ce que Leveled garde sur toi') + `<div class="stack">
    <section class="card">
      <label class="field">Mesure<select id="metric-sel">${groups.map(g => `<optgroup label="${g}">${M.filter(x => x.g === g).map(x => `<option value="${x.id}"${x.id === m.id ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <div class="row between" style="margin:12px 0 16px">${seg('d-range', dRange, [[7, '7 j'], [30, '30 j'], [90, '90 j'], [0, 'Tout']], 'Période')}${seg('d-view', dView, [['courbe', 'Courbe'], ['barres', 'Barres'], ['tableau', 'Tableau']], 'Affichage')}</div>
      ${body}
    </section>
    <section class="card">
      <div class="card-head"><span class="label">Exporter</span></div>
      <p class="small muted" style="margin-bottom:12px">Toutes tes données, sans ton e-mail ni ton mot de passe.</p>
      <div class="exp"><button class="btn ghost" data-act="export" data-v="csv" ${wait ? 'disabled' : ''}>Tableur (CSV)</button><button class="btn ghost" data-act="export" data-v="json" ${wait ? 'disabled' : ''}>Fichier JSON</button></div>
      <button class="btn primary" style="margin-top:10px" data-act="export" data-v="ia" ${wait ? 'disabled' : ''}>Copier pour une IA</button>
      <p class="small muted" style="margin-top:8px">Copie tes 90 derniers jours avec une question prête : colle le tout dans l'IA de ton choix. Tes données de santé lui seront alors transmises.</p>
    </section>
  </div>`;
}

/* Export. Tout est déjà en mémoire : iOS refuse le partage et la copie après une attente réseau. */
function exportData(since = '') {
  const ok = d => d >= since, s = scores();
  return {
    exporte_le: iso(new Date()), objectifs: { poids_kg: db.profile.goal_kg == null ? null : +db.profile.goal_kg, pas_par_jour: db.profile.step_goal },
    stats_sur_1000: Object.fromEntries(Object.entries(STATS).map(([k, n]) => [n, s[k]])),
    poids: series().filter(r => ok(r.d)).map(r => ({ date: r.d, kg: r.v })),
    sante: db.days.filter(r => ok(r.day)).map(r => ({ date: r.day, pas: r.steps, bpm_moyen: r.bpm_avg == null ? null : +r.bpm_avg, bpm_repos: r.bpm_rest == null ? null : +r.bpm_rest, sommeil_min: r.sleep_min })),
    seances: Object.entries(db.workouts).filter(x => x[1].done && ok(x[0])).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([d, w]) => ({ date: d, duree_s: w.duration_s })),
    series: (allLogs || []).filter(r => ok(r.day)).map(r => ({ date: r.day, exercice: r.exercise, serie: r.set_no, kg: +r.kg, repetitions: r.reps })),
    performances: db.perfs.filter(p => ok(p.day)).map(p => ({ date: p.day, epreuve: PERF[p.kind].n, valeur: +p.value, unite: isTime(p.kind) ? 's' : PERF[p.kind].g === 'charge' ? 'kg' : 'répétitions', repetitions: p.reps || undefined })),
    quetes: Object.entries(db.quests).filter(x => ok(x[0]) && x[1].length).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([d, t]) => ({ date: d, objectifs_reussis: t.length })),
    points: db.events.filter(e => e.delta && ok(e.day)).map(e => ({ date: e.day, stat: STATS[e.stat], points: e.delta, raison: e.label }))
  };
}
function exportCsv() {
  const x = exportData(), out = [['date', 'categorie', 'mesure', 'valeur', 'unite', 'detail']], add = (...r) => { if (r[3] != null) out.push(r); };
  x.poids.forEach(r => add(r.date, 'Corps', 'Poids', r.kg, 'kg'));
  x.sante.forEach(r => { add(r.date, 'Santé', 'Pas', r.pas, 'pas'); add(r.date, 'Santé', 'BPM moyen', r.bpm_moyen, 'bpm'); add(r.date, 'Santé', 'BPM au repos', r.bpm_repos, 'bpm'); add(r.date, 'Santé', 'Sommeil', r.sommeil_min, 'min'); });
  x.seances.forEach(r => add(r.date, 'Séance', 'Séance validée', r.duree_s == null ? 1 : Math.round(r.duree_s / 60), r.duree_s == null ? 'séance' : 'min'));
  x.series.forEach(r => add(r.date, 'Série', r.exercice, r.kg, 'kg', `série ${r.serie}, ${r.repetitions} répétitions`));
  x.performances.forEach(r => add(r.date, 'Performance', r.epreuve, r.valeur, r.unite, r.repetitions ? `${r.repetitions} répétitions` : ''));
  x.quetes.forEach(r => add(r.date, 'Quête', 'Objectifs réussis', r.objectifs_reussis, 'objectifs'));
  x.points.forEach(r => add(r.date, 'Points', r.stat, r.points, 'points', r.raison));
  // Séparateur « ; » et virgule décimale : le fichier s'ouvre directement dans Excel en français.
  const cell = v => { v = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '').replace(/^([=+@-])/, "'$1"); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  return '\ufeff' + out.map(r => r.map(cell).join(';')).join('\r\n');
}
async function doExport(kind) {
  if (!allLogs) return;
  if (kind === 'ia') {
    const txt = `Tu es coach sportif. Voici mes données des 90 derniers jours, exportées de mon application de suivi (poids, pas, BPM, sommeil, séries de musculation, performances). Dis-moi ce qui progresse, ce qui stagne ou régresse, les liens que tu vois entre ces mesures, puis trois actions concrètes pour les deux prochaines semaines. Signale quand les données sont insuffisantes pour conclure.\n\n${JSON.stringify(exportData(iso(day(-89))))}`;
    return navigator.clipboard.writeText(txt).then(() => toast('Copié. Colle le texte dans ton IA.'), () => toast('Copie impossible. Utilise le fichier JSON.'));
  }
  const csv = kind === 'csv', name = `leveled-${iso(new Date())}.${kind}`, file = new File([csv ? exportCsv() : JSON.stringify(exportData(), null, 2)], name, { type: csv ? 'text/csv' : 'application/json' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/* ---------- Actions de ces pages ---------- */
// Renvoie true si l'action a été traitée ici.
function progresAct(act, a) {
  const v = a.dataset.v;
  if (act === 'metric') { metric = a.dataset.m; dAll = false; go('donnees'); return true; }
  if (act === 'export') { doExport(v); return true; }
  if (act === 'perf-del') { deletePerf(a.dataset.id); return true; }
  if (act === 'run-save') {
    const s = runSec(), c = runState(); if (c.run) { c.acc += Date.now() - c.at; c.run = false; saveLocal(); }
    render(true);
    if (confirm(`Enregistrer ${dur(s)} sur ${PERF[perfKind].n} ?`)) savePerf(perfKind, s, null, iso(new Date())).then(ok => { if (ok) { local.course = null; saveLocal(); render(true); } });
    return true;
  }
  if (act === 'log') showLog = !showLog;
  else if (act === 'd-range') { dRange = +v; dAll = false; }
  else if (act === 'd-view') dView = v;
  else if (act === 'd-all') dAll = !dAll;
  else if (act === 'perf-kind') perfKind = v;
  else if (act === 'perf-group') perfKind = Object.keys(PERF).find(k => PERF[k].g === v);
  else if (act === 'run-toggle') { const c = runState(); if (c.run) { c.acc += Date.now() - c.at; c.run = false; } else { c.at = Date.now(); c.run = true; } saveLocal(); }
  else if (act === 'run-reset') { local.course = null; saveLocal(); }
  else return false;
  render(true); return true;
}
function submitPerf() {
  const g = id => parseFloat(String(document.getElementById(id)?.value || '0').replace(',', '.')) || 0, d = document.getElementById('perf-date').value, x = PERF[perfKind];
  const v = isTime(perfKind) ? g('pf-h') * 3600 + g('pf-m') * 60 + g('pf-s') : g('pf-v');
  if (!(v > 0) || v >= 1e6) return toast(isTime(perfKind) ? 'Entre un temps.' : 'Entre une valeur.');
  if (!d || d > iso(T)) return toast('Choisis une date passée ou celle du jour.');
  savePerf(perfKind, x.g === 'reps' ? Math.round(v) : v, x.g === 'charge' ? Math.max(1, Math.min(30, Math.round(g('pf-r')) || 1)) : null, d);
}
