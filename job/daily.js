// Daily league job: trade nudges, MFL calendar reminders, custom alerts and game-day
// lineup checks, all sent
// through MFL's own email (emailMessage) to each franchise's email on file.
//
// Runs once a day on GitHub Actions (.github/workflows/daily.yml). Locally:
//   node job/daily.js            uses job/config.json; sends only if "live": true
//   DRY_RUN=1 node job/daily.js  never sends; writes previews to job/out/
//
// Login (GitHub secrets / environment): MFL_USERNAME + MFL_PASSWORD (a commissioner).
// The account must be a commissioner of the league so it can see every team's trades.
'use strict';

const fs = require('fs');
const path = require('path');
const { buildTradeEmail, buildAlertEmail, buildLineupEmail, buildLineupReport } = require('../src/email-template.js');

const HERE = __dirname;
const CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8'));
const STATE_FILE = path.join(HERE, 'state.json');
const ALERTS_FILE = path.join(HERE, '..', 'alerts.txt');
const OUT_DIR = path.join(HERE, 'out');

const DRY = !!process.env.DRY_RUN || !CONFIG.live;
const NOW = Math.floor(Date.now() / 1000);
const TZ = 'America/New_York'; // MFL runs on Eastern time
const DAY = 86400;

const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const ids = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

// ---------- dates in Eastern time ----------
const etDate = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ts * 1000)); // YYYY-MM-DD
const etWhen = (ts) => new Date(ts * 1000).toLocaleString('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: TZ }) + ' ET';
const etShort = (ts) => new Date(ts * 1000).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: TZ });
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / (DAY * 1000)); // YYYY-MM-DD strings
const TODAY = etDate(NOW);

// ---------- state: what has been sent ----------
function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return { sent: {} }; }
}
function saveState(state) {
  // Forget entries older than 200 days. "month" changes once a month, so the workflow
  // commits at least monthly and GitHub doesn't pause the schedule for inactivity.
  const cutoff = etDate(NOW - 200 * DAY);
  for (const [k, d] of Object.entries(state.sent)) if (d < cutoff) delete state.sent[k];
  state.month = TODAY.slice(0, 7);
  const sorted = { month: state.month, done: state.done, tries: state.tries, sent: Object.fromEntries(Object.entries(state.sent).sort()) };
  fs.writeFileSync(STATE_FILE, JSON.stringify(sorted, null, 2) + '\n');
}

// ---------- one full run a day ----------
// GitHub starts scheduled runs hours late and drops some, so the workflow has a slot every
// hour. The first slot after 8 AM ET does the day's work; the rest stop here. If a run
// fails, the next slots try again, up to MAX_TRIES that day. Sent emails never repeat.
const START_HOUR = 8, MAX_TRIES = 4;
function skipReason(state) {
  if (!process.env.SCHEDULED) return '';
  const hour = +new Date(NOW * 1000).toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ });
  if (hour < START_HOUR) return `before ${START_HOUR} AM ET`;
  if (state.done === TODAY) return 'already done today';
  if (state.tries?.date === TODAY && state.tries.n >= MAX_TRIES) return `failed ${MAX_TRIES} times today, trying again tomorrow`;
  return '';
}
function countFailure(state) {
  state.tries = { date: TODAY, n: (state.tries?.date === TODAY ? state.tries.n : 0) + 1 };
}

// ---------- MFL API ----------
// fetch with retries for dropped connections, timeouts and MFL server errors. Emails
// (once: true) are only retried when the connection was never made, so none goes twice.
const RETRY_WAITS = (process.env.RETRY_WAITS || '5,15,30,60').split(',').map((s) => s * 1000);
const NOT_CONNECTED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
let retryBudget = 4 * 60e3; // total waiting allowed per run (the workflow stops at 10 minutes)
async function request(url, init = {}, { once = false } = {}) {
  for (let i = 0; ; i++) {
    const t0 = Date.now();
    let why, again;
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30e3) });
      if (once || (r.status < 500 && r.status !== 429)) return r;
      why = `HTTP ${r.status}`; again = true;
    } catch (e) {
      const code = e.cause?.code || e.cause?.errors?.[0]?.code || '';
      why = [e.message, code || e.cause?.message].filter(Boolean).join(': ');
      again = !once || NOT_CONNECTED.has(code);
    }
    const wait = RETRY_WAITS[i];
    retryBudget -= Date.now() - t0 + (wait || 0);
    const host = new URL(url).host; // never the full URL: it can carry the API key
    if (!again || wait === undefined || retryBudget < 0) throw new Error(`could not reach ${host} (${why})`);
    log(`  ${host}: ${why} - trying again in ${wait / 1000}s`);
    await sleep(wait);
  }
}

let auth = null; // { cookie } or { apikey }
let YEAR = null;
const HOST = CONFIG.host.replace(/\/$/, '');
const LEAGUE = String(CONFIG.league);

// MFL's API key can't send email (imports) or do commissioner reads, so this job needs a
// real login. MFL_APIKEY is only a fallback for offline testing.
async function login(year) {
  const user = process.env.MFL_USERNAME, pass = process.env.MFL_PASSWORD;
  if (!user || !pass) return process.env.MFL_APIKEY ? { apikey: process.env.MFL_APIKEY } : null;
  const body = new URLSearchParams({ USERNAME: user, PASSWORD: pass, XML: '1' });
  const r = await request(`https://api.myfantasyleague.com/${year}/login`, { method: 'POST', body });
  const txt = await r.text();
  // Success looks like <status MFL_USER_ID="...">OK</status>.
  const m = txt.match(/MFL_USER_ID="([^"]+)"/) || txt.match(/cookie_value="([^"]+)"/);
  if (!m) throw new Error(`MFL login failed: ${txt.replace(/<[^>]+>/g, ' ').trim().slice(0, 200)}`);
  return { cookie: `MFL_USER_ID=${m[1]}` };
}

function withAuth(params) {
  return auth.apikey ? { ...params, APIKEY: auth.apikey } : params;
}
const headers = () => (auth.cookie ? { Cookie: auth.cookie } : {});

// NFL-wide data (schedule, injuries) isn't league data: it must go to api.myfantasyleague.com.
const NFL_TYPES = new Set(['nflSchedule', 'injuries', 'nflByeWeeks']);
async function exportJSON(type, params = {}, year = YEAR) {
  const nfl = NFL_TYPES.has(type);
  const qs = new URLSearchParams(nfl ? { TYPE: type, JSON: '1', ...params } : withAuth({ TYPE: type, L: LEAGUE, JSON: '1', ...params }));
  const r = await request(`${nfl ? 'https://api.myfantasyleague.com' : HOST}/${year}/export?${qs}`, { headers: nfl ? {} : headers() });
  const j = await r.json().catch(() => ({ error: { $t: `HTTP ${r.status}` } }));
  if (j.error) throw new Error(`${type}: ${j.error.$t || JSON.stringify(j.error)}`);
  await sleep(250); // be gentle with MFL
  return j;
}

async function sendEmail(fid, subject, html) {
  if (!/^\d{4}$/.test(String(fid)) || fid === '0000') throw new Error(`refusing to send without one franchise (got "${fid}")`);
  const body = new URLSearchParams(withAuth({ TYPE: 'emailMessage', L: LEAGUE, SEND_TO: fid, SUBJECT: subject, BODY: html }));
  const r = await request(`${HOST}/${YEAR}/import`, { method: 'POST', headers: headers(), body }, { once: true });
  const txt = await r.text();
  const err = txt.match(/<error[^>]*>([\s\S]*?)<\/error>/i);
  if (!r.ok || err) throw new Error(err ? err[1].trim() : `HTTP ${r.status}`);
  await sleep(400);
}

// ---------- outbox ----------
const outbox = []; // { key, to, subject, html }
function queue(key, to, email) {
  if (state.sent[key]) return;
  outbox.push({ key, to, subject: email.subject, html: email.html });
}

// Testing: "sendTo" lists the only franchises that get email. "all" means everyone.
const allowed = (fid) => CONFIG.sendTo === 'all' || arr(CONFIG.sendTo).includes(fid);

// ---------- league data ----------
const league = { name: '', franchises: {}, owners: {}, url: '', starters: { count: 0, slots: [] } };
const teamName = (fid) => league.franchises[fid] || `Franchise ${+fid}`;
const players = {};

async function loadLeague() {
  const j = await exportJSON('league');
  league.name = j.league.name;
  for (const f of arr(j.league.franchises?.franchise)) {
    league.franchises[f.id] = f.name || `Franchise ${+f.id}`;
    // Owner name, email and phone come back only for a commissioner login. Used only in
    // the commissioner's lineup report; never written to the log (the repo is public).
    league.owners[f.id] = { owner: f.owner_name || '', email: f.email || '', phone: f.phone || f.cell || f.cell2 || '' };
  }
  league.url = `${HOST}/${YEAR}/home/${LEAGUE}`;
  // Starting lineup rules: total starters and per-position limits ("1" or a range "1-3").
  const st = j.league.starters || {};
  league.starters = {
    count: +st.count || 0,
    slots: arr(st.position).map((x) => {
      const [min, max] = String(x.limit || '0').split('-').map(Number);
      return { pos: x.name, min: min || 0, max: max || min || 0 };
    }),
  };
}

async function loadPlayers(list) {
  const need = [...new Set(list)].filter((id) => /^\d+$/.test(id) && !players[id]);
  for (let i = 0; i < need.length; i += 100) {
    const j = await exportJSON('players', { PLAYERS: need.slice(i, i + 100).join(',') });
    for (const p of arr(j.players?.player)) {
      const [last, first] = String(p.name || '').split(', ');
      players[p.id] = { name: first ? `${first} ${last}` : p.name, pos: p.position || '', team: p.team || '' };
    }
  }
}

const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
function asset(a) {
  let m;
  if ((m = a.match(/^DP_(\d+)_(\d+)$/))) return { name: `${YEAR} pick ${+m[1] + 1}.${String(+m[2] + 1).padStart(2, '0')}`, sub: 'Draft pick' };
  if ((m = a.match(/^FP_(\d{4})_(\d{4})_(\d+)$/))) return { name: `${m[2]} ${ordinal(+m[3])} round`, sub: `Draft pick - ${teamName(m[1])}'s` };
  if ((m = a.match(/^BB_([\d.]+)$/))) return { name: `$${(+m[1]).toFixed(2)}`, sub: 'Blind-bid dollars' };
  return players[a] || { name: `Player #${a}` };
}

// Private League Chat messages (the trade chat). Only recent ones are kept by MFL.
async function loadChat() {
  try {
    const r = await request(`${HOST}/fflnetdynamic${YEAR}/${LEAGUE}_chat.xml?random=${Math.random().toString(36).slice(2, 8)}`);
    const xml = await r.text();
    const out = [];
    for (const m of xml.matchAll(/<message\b([^>]*)\/?>/g)) {
      const at = (k) => (m[1].match(new RegExp(`\\b${k}="([^"]*)"`)) || [])[1];
      if (!at('to')) continue;
      const unx = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
      out.push({ from: at('franchise_id'), to: at('to'), text: unx(at('message') || ''), ts: +(String(at('id')).match(/^\d{10}/) || [0])[0] });
    }
    return out.sort((a, b) => a.ts - b.ts);
  } catch (e) {
    log(`  (chat not readable: ${e.message})`);
    return [];
  }
}

// ---------- 1. trade nudges ----------
async function tradeNudges() {
  log('\nTrade nudges');
  const trades = new Map();
  for (const fid of Object.keys(league.franchises)) {
    const j = await exportJSON('pendingTrades', { FRANCHISE_ID: fid });
    for (const t of arr(j.pendingTrades?.pendingTrade)) trades.set(t.trade_id, t);
  }
  log(`  ${trades.size} pending trade(s)`);
  if (!trades.size) return;
  await loadPlayers([...trades.values()].flatMap((t) => [...ids(t.will_give_up), ...ids(t.will_receive)]));
  const chat = await loadChat();

  const days = [...CONFIG.nudgeDays].sort((a, b) => b - a);
  for (const t of trades.values()) {
    const from = t.offeringteam, to = t.offeredto, id = t.trade_id;
    const expires = +t.expires || 0;
    const thread = chat.filter((m) => (m.from === from && m.to === to) || (m.from === to && m.to === from));
    // Only the receiving team's replies restart the clock, not the offering team's follow-ups.
    const lastActivity = Math.max(+t.timestamp || 0, ...thread.filter((m) => m.from === to).map((m) => m.ts));
    const idle = Math.floor((NOW - lastActivity) / DAY);
    const left = expires - NOW;
    const label = `  #${id} ${teamName(from)} -> ${teamName(to)}: no reply ${idle}d${expires ? `, expires ${etWhen(expires)}` : ''}`;

    let event = null, key = null;
    if (expires && left > 0 && left <= CONFIG.expiringHours * 3600) {
      event = 'expiring'; key = `trade:${id}:expiring`;
    } else {
      const d = days.find((n) => idle >= n);
      // Chat restarts the clock, so the key includes the last activity time.
      if (d) { event = 'nudge'; key = `trade:${id}:idle${d}:${lastActivity}`; }
    }
    if (!event) { log(`${label} - nothing to send`); continue; }
    if (state.sent[key]) { log(`${label} - ${event} already sent`); continue; }
    log(`${label} - ${event} to ${teamName(to)}`);

    const email = buildTradeEmail({
      league: { name: league.name, url: league.url },
      event, actor: teamName(from), recipient: teamName(to),
      idleDays: event === 'nudge' ? idle : 0,
      trade: {
        get: ids(t.will_give_up).map(asset), give: ids(t.will_receive).map(asset), note: t.comments || '',
        status: 'pending', expires: expires ? etWhen(expires) : '', expiresAt: expires,
      },
      chat: thread.slice(-6).map((m) => ({ from: teamName(m.from), mine: m.from === to, text: m.text, time: etShort(m.ts) })),
      chatTotal: thread.length,
      links: { review: `${league.url}#mflx-trade=${id}`, chat: `${league.url}#mflx-chat=${from}` },
      now: NOW * 1000,
    });
    queue(key, to, email);
  }
}

// ---------- 2. MFL calendar reminders (draft, deadlines...) ----------
async function calendarAlerts() {
  log('\nLeague calendar');
  let events;
  try {
    const j = await exportJSON('calendar');
    events = arr(j.calendar?.event);
  } catch (e) {
    log(`  calendar not available: ${e.message}`);
    return;
  }
  const match = new RegExp(CONFIG.calendarMatch, 'i');
  for (const ev of events) {
    const start = +ev.start_time || +ev.startTime || 0;
    const title = ev.title || String(ev.type || '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
    if (!start || start < NOW) continue;
    const inDays = daysBetween(TODAY, etDate(start));
    const wanted = match.test(`${ev.type} ${ev.title || ''}`) && CONFIG.calendarAlertDays.includes(inDays);
    log(`  ${etDate(start)} ${ev.type || ''} "${title}" in ${inDays}d${wanted ? ' - remind' : ''}`);
    if (!wanted) continue;
    const key = `cal:${ev.id || ev.type}:${start}:${inDays}`;
    const email = buildAlertEmail({
      league: { name: league.name, url: league.url }, tag: 'Coming up',
      title: inDays === 1 ? `${title} is tomorrow` : `${title} is in ${inDays} days`,
      when: etWhen(start), link: league.url,
    });
    for (const fid of Object.keys(league.franchises)) queue(`${key}:${fid}`, fid, email);
  }
}

// ---------- 3. custom alerts from alerts.txt ----------
// One per line:  YYYY-MM-DD | who | title | details (optional)
// who: "all", or franchise numbers like 0001,0004. Sent on that date (or the day after,
// if the run that day was missed).
function customAlerts() {
  log('\nCustom alerts (alerts.txt)');
  let lines = [];
  try { lines = fs.readFileSync(ALERTS_FILE, 'utf8').split(/\r?\n/); } catch { log('  no alerts.txt'); return; }
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [date, who, title, ...rest] = line.split('|').map((x) => x.trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !title) { log(`  skipped (bad line): ${line}`); continue; }
    const late = daysBetween(date, TODAY);
    if (late < 0 || late > 1) continue;
    const to = /^all$/i.test(who) ? Object.keys(league.franchises) : ids(who).map((x) => x.padStart(4, '0'));
    log(`  ${date} "${title}" to ${/^all$/i.test(who) ? 'everyone' : to.join(', ')}`);
    const email = buildAlertEmail({
      league: { name: league.name, url: league.url }, tag: 'League alert',
      title, body: rest.join('|').replace(/\\n/g, '\n'), link: league.url,
    });
    const key = `alert:${date}:${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`;
    for (const fid of to) queue(`${key}:${fid}`, fid, email);
  }
}

// ---------- 4. game-day lineup check ----------
// Thursday, Saturday, Sunday and Monday mornings: starters who are Out, Doubtful, on IR,
// not available or on a bye, and starting spots left empty. Each owner gets one email for their flagged starters; the
// commissioner gets one report (not on Saturdays).
const RUNS = {
  Thu: { label: 'Thursday', days: ['Thu', 'Fri'], commish: true },
  Sat: { label: 'Saturday', days: ['Sat', 'Sun', 'Mon'], commish: false },
  Sun: { label: 'Sunday', days: ['Sun'], commish: true },
  Mon: { label: 'Monday', days: ['Mon', 'Tue'], commish: true },
};
const etDow = (ts) => new Date(ts * 1000).toLocaleString('en-US', { weekday: 'short', timeZone: TZ });

// MFL injury report status -> short code.
function injuryCode(status) {
  const st = String(status || '').trim();
  if (/^IR\b/i.test(st)) return 'IR';
  if (/^out$/i.test(st)) return 'O';
  if (/^doubtful$/i.test(st)) return 'D';
  if (/^(suspended|inactive|na|not active|retired|holdout)$/i.test(st)) return 'NA';
  return '';
}

async function weekStarters(week) {
  const byTeam = {};
  const take = (f, list) => { if (f?.id && list.length) byTeam[f.id] = list; };
  const j = await exportJSON('weeklyResults', { W: week });
  const wr = j.weeklyResults || {};
  for (const f of [...arr(wr.matchup).flatMap((m) => arr(m.franchise)), ...arr(wr.franchise)]) take(f, ids(f.starters));
  if (Object.keys(byTeam).length) return byTeam;
  // Fallback: live scoring lists every player with starter / nonstarter.
  const l = (await exportJSON('liveScoring', { W: week, DETAILS: 1 })).liveScoring || {};
  for (const f of [...arr(l.matchup).flatMap((m) => arr(m.franchise)), ...arr(l.franchise)]) {
    take(f, arr(f.players?.player).filter((p) => p.status === 'starter').map((p) => p.id));
  }
  return byTeam;
}

// Starting spots a lineup leaves open, by position where the league fixes the number
// (QB 1, K 1...) and FLEX for the rest. Empty when the league sets no starter count.
function emptySlots(list) {
  const { count, slots } = league.starters;
  const open = count - list.length;
  if (!count || open <= 0) return [];
  const have = {};
  for (const pid of list) { const pos = players[pid]?.pos || ''; have[pos] = (have[pos] || 0) + 1; }
  const out = [];
  for (const s of slots) for (let i = have[s.pos] || 0; i < s.min && out.length < open; i++) out.push(s.pos);
  while (out.length < open) out.push('FLEX');
  return out;
}

async function lineupCheck() {
  log('\nGame-day lineup check');
  const dow = process.env.LINEUP_DAY || etDow(NOW); // LINEUP_DAY=Sun to test another day
  const run = RUNS[dow];
  if (!run) { log(`  not a check day (${dow})`); return; }

  const sched = (await exportJSON('nflSchedule')).nflSchedule || {};
  const week = sched.week;
  const games = {}; // NFL team -> { kickoff, opp, home }
  for (const m of arr(sched.matchup)) {
    const [a, b] = arr(m.team);
    if (!a || !b) continue;
    games[a.id] = { kickoff: +m.kickoff, opp: b.id, home: a.isHome === '1' };
    games[b.id] = { kickoff: +m.kickoff, opp: a.id, home: b.isHome === '1' };
  }
  const left = Object.values(games).filter((g) => g.kickoff > NOW && g.kickoff < NOW + 7 * DAY);
  if (!week || !left.length) { log(`  no NFL games coming up (week ${week || '?'}) - skipping`); return; }
  log(`  ${run.label} run, week ${week}: games on ${run.days.join('/')}${run.commish ? '' : ' (owners only)'}`);

  const starters = await weekStarters(week);
  if (!Object.keys(starters).length) { log('  no starting lineups visible for this week - skipping'); return; }
  const has = (k) => Object.values(league.owners).filter((x) => x[k]).length;
  log(`  lineups for ${Object.keys(starters).length} of ${Object.keys(league.franchises).length} teams (${Object.values(starters).flat().length} starters); owner email on file for ${has('email')}, phone for ${has('phone')}`);

  let inj = {};
  try {
    let j = await exportJSON('injuries', { W: week });
    if (!arr(j.injuries?.injury).length) j = await exportJSON('injuries');
    for (const x of arr(j.injuries?.injury)) inj[x.id] = x;
  } catch (e) { log(`  injury report not available: ${e.message}`); }

  await loadPlayers(Object.values(starters).flat());
  const want = new Set(arr(CONFIG.lineupStatuses || ['D', 'IR', 'NA', 'O']));
  const gameText = (g) => `${etShort(g.kickoff)} ET ${g.home ? 'vs' : '@'} ${g.opp}`;

  if (league.starters.count) log(`  starting lineup: ${league.starters.count} spots (${league.starters.slots.map((x) => `${x.pos} ${x.min === x.max ? x.min : `${x.min}-${x.max}`}`).join(', ')})`);
  else log('  starting lineup size not in the league settings - empty spots not checked');
  const report = [];
  for (const fid of Object.keys(league.franchises)) {
    const flagged = [];
    // Empty starting spots: checked every run (an open spot can be filled until its games lock).
    for (const pos of emptySlots(starters[fid] || [])) {
      flagged.push({ name: `Empty ${pos} spot`, pos: 'Starting lineup', team: '', status: 'EMPTY', detail: '', game: '' });
    }
    for (const pid of starters[fid] || []) {
      const p = players[pid] || { name: `Player #${pid}`, pos: '', team: '' };
      const g = games[p.team];
      const code = !g ? 'BYE' : injuryCode(inj[pid]?.status);
      if (code !== 'BYE' && !want.has(code)) continue;
      // Injured players only for games in this run's window that haven't started.
      // Bye players every run: their slot never locks, so it can still be fixed.
      if (g && (g.kickoff <= NOW || !run.days.includes(etDow(g.kickoff)))) continue;
      flagged.push({ name: p.name, pos: p.pos, team: p.team, status: code,
        detail: code === 'BYE' ? '' : inj[pid]?.details || '', game: g ? gameText(g) : '' });
    }
    if (!flagged.length) continue;
    log(`  ${teamName(fid)}: ${flagged.map((x) => `${x.name} (${x.status})`).join(', ')}`);
    const email = buildLineupEmail({ league: { name: league.name, url: league.url }, team: teamName(fid), week, players: flagged,
      link: `${HOST}/${YEAR}/options?L=${LEAGUE}&O=02&FRANCHISE=${fid}` });
    queue(`lineup:${TODAY}:${fid}`, fid, email);
    // Commissioner: today's games only; byes and empty spots only in the Sunday report.
    const forCommish = flagged.filter((x) => (x.status === 'BYE' || x.status === 'EMPTY' ? dow === 'Sun' : true));
    if (forCommish.length) report.push({ team: teamName(fid), ...(league.owners[fid] || {}), players: forCommish });
  }
  if (!report.length && run.commish) log('  nothing flagged for the commissioner report');
  if (!run.commish) return;

  const cf = String(CONFIG.commissionerFranchise || '').padStart(4, '0');
  if (!league.franchises[cf] || cf === '0000') {
    throw new Error(`commissionerFranchise "${CONFIG.commissionerFranchise || ''}" in job/config.json is not a team in this league`);
  }
  log(`  commissioner report (${report.length} team(s)) to ${teamName(cf)}`);
  queue(`lineupreport:${TODAY}`, cf, buildLineupReport({ league: { name: league.name, url: league.url }, week, day: run.label, teams: report, link: league.url }));
}

// ---------- run ----------
const state = loadState();

async function main() {
  const skip = skipReason(state);
  if (skip) { log(`Nothing to do: ${skip}.`); return; }
  log(`Daily league job - ${TODAY} - league ${LEAGUE} - ${DRY ? 'DRY RUN (nothing sent)' : 'LIVE'}`);
  const thisYear = +TODAY.slice(0, 4);
  auth = await login(thisYear);
  if (!auth) {
    log('No MFL login set (MFL_USERNAME and MFL_PASSWORD). Nothing to do.');
    return;
  }
  // "auto": this year's league if it exists yet, else last year's (before the league renews).
  const years = CONFIG.year === 'auto' ? [thisYear, thisYear - 1] : [+CONFIG.year];
  for (const y of years) {
    try { YEAR = y; await loadLeague(); break; } catch (e) {
      if (/^could not reach/.test(e.message)) throw e; // an outage doesn't mean "use last year's league"
      log(`  ${y}: ${e.message}`); YEAR = null;
    }
  }
  if (!YEAR) throw new Error('League not found for any year tried');
  log(`League: ${league.name} (${YEAR}), ${Object.keys(league.franchises).length} teams`);

  const steps = [tradeNudges, calendarAlerts, customAlerts, lineupCheck];
  const failures = [];
  for (const step of steps) {
    try { await step(); } catch (e) { failures.push(`${step.name}: ${e.message}`); log(`  FAILED: ${e.message}`); }
  }

  log(`\n${outbox.length} email(s) to send`);
  if (DRY) fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const m of outbox) {
    const ok = allowed(m.to);
    log(`  ${ok ? '->' : '  (skipped, not in sendTo)'} ${teamName(m.to)}: ${m.subject}`);
    if (DRY) {
      fs.writeFileSync(path.join(OUT_DIR, `${m.key.replace(/[^a-z0-9]+/gi, '_')}.html`), m.html);
      continue;
    }
    if (!ok) continue;
    try {
      await sendEmail(m.to, m.subject, m.html);
      state.sent[m.key] = TODAY;
      saveState(state); // right away, so a crash can't make it send twice
    } catch (e) {
      failures.push(`email to ${teamName(m.to)}: ${e.message}`);
    }
  }
  if (failures.length) countFailure(state); else if (!process.env.LINEUP_DAY) state.done = TODAY;
  if (!DRY) saveState(state);
  if (failures.length) {
    log(`\nProblems:\n  ${failures.join('\n  ')}`);
    process.exitCode = 1; // shows as a failed run on GitHub, which emails the repo owner
  }
}

main().catch((e) => {
  console.error(e.message);
  if (!DRY) { countFailure(state); saveState(state); }
  process.exitCode = 1;
});
