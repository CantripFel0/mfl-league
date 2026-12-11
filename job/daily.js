// Daily league job: trade nudges, MFL calendar reminders and custom alerts, all sent
// through MFL's own email (emailMessage) to each franchise's email on file.
//
// Runs once a day on GitHub Actions (.github/workflows/daily.yml). Locally:
//   node job/daily.js            uses job/config.json; sends only if "live": true
//   DRY_RUN=1 node job/daily.js  never sends; writes previews to job/out/
//
// Login (GitHub secrets / environment): MFL_APIKEY, or MFL_USERNAME + MFL_PASSWORD.
// The account must be a commissioner of the league so it can see every team's trades.
'use strict';

const fs = require('fs');
const path = require('path');
const { buildTradeEmail, buildAlertEmail } = require('../src/email-template.js');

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
  const sorted = { month: state.month, sent: Object.fromEntries(Object.entries(state.sent).sort()) };
  fs.writeFileSync(STATE_FILE, JSON.stringify(sorted, null, 2) + '\n');
}

// ---------- MFL API ----------
let auth = null; // { cookie } or { apikey }
let YEAR = null;
const HOST = CONFIG.host.replace(/\/$/, '');
const LEAGUE = String(CONFIG.league);

async function login(year) {
  if (process.env.MFL_APIKEY) return { apikey: process.env.MFL_APIKEY };
  const user = process.env.MFL_USERNAME, pass = process.env.MFL_PASSWORD;
  if (!user || !pass) return null;
  const body = new URLSearchParams({ USERNAME: user, PASSWORD: pass, XML: '1' });
  const r = await fetch(`https://api.myfantasyleague.com/${year}/login`, { method: 'POST', body });
  const txt = await r.text();
  const m = txt.match(/cookie_value="([^"]+)"/);
  if (!m) throw new Error(`MFL login failed: ${txt.replace(/<[^>]+>/g, ' ').trim().slice(0, 200)}`);
  return { cookie: `MFL_USER_ID=${m[1]}` };
}

function withAuth(params) {
  return auth.apikey ? { ...params, APIKEY: auth.apikey } : params;
}
const headers = () => (auth.cookie ? { Cookie: auth.cookie } : {});

async function exportJSON(type, params = {}, year = YEAR) {
  const qs = new URLSearchParams(withAuth({ TYPE: type, L: LEAGUE, JSON: '1', ...params }));
  const r = await fetch(`${HOST}/${year}/export?${qs}`, { headers: headers() });
  const j = await r.json().catch(() => ({ error: { $t: `HTTP ${r.status}` } }));
  if (j.error) throw new Error(`${type}: ${j.error.$t || JSON.stringify(j.error)}`);
  await sleep(250); // be gentle with MFL
  return j;
}

async function sendEmail(fid, subject, html) {
  const body = new URLSearchParams(withAuth({ TYPE: 'emailMessage', L: LEAGUE, SEND_TO: fid, SUBJECT: subject, BODY: html }));
  const r = await fetch(`${HOST}/${YEAR}/import`, { method: 'POST', headers: headers(), body });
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
const league = { name: '', franchises: {}, url: '' };
const teamName = (fid) => league.franchises[fid] || `Franchise ${+fid}`;
const players = {};

async function loadLeague() {
  const j = await exportJSON('league');
  league.name = j.league.name;
  for (const f of arr(j.league.franchises?.franchise)) league.franchises[f.id] = f.name || `Franchise ${+f.id}`;
  league.url = `${HOST}/${YEAR}/home/${LEAGUE}`;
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
    const r = await fetch(`${HOST}/fflnetdynamic${YEAR}/${LEAGUE}_chat.xml?random=${Math.random().toString(36).slice(2, 8)}`);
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

// ---------- run ----------
const state = loadState();

async function main() {
  log(`Daily league job - ${TODAY} - league ${LEAGUE} - ${DRY ? 'DRY RUN (nothing sent)' : 'LIVE'}`);
  const thisYear = +TODAY.slice(0, 4);
  auth = await login(thisYear);
  if (!auth) {
    log('No MFL login set (MFL_APIKEY, or MFL_USERNAME and MFL_PASSWORD). Nothing to do.');
    return;
  }
  // "auto": this year's league if it exists yet, else last year's (before the league renews).
  const years = CONFIG.year === 'auto' ? [thisYear, thisYear - 1] : [+CONFIG.year];
  for (const y of years) {
    try { YEAR = y; await loadLeague(); break; } catch (e) { log(`  ${y}: ${e.message}`); YEAR = null; }
  }
  if (!YEAR) throw new Error('League not found for any year tried');
  log(`League: ${league.name} (${YEAR}), ${Object.keys(league.franchises).length} teams`);

  const steps = [tradeNudges, calendarAlerts, customAlerts];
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
    } catch (e) {
      failures.push(`email to ${teamName(m.to)}: ${e.message}`);
    }
  }
  if (!DRY) saveState(state);
  if (failures.length) {
    log(`\nProblems:\n  ${failures.join('\n  ')}`);
    process.exitCode = 1; // shows as a failed run on GitHub, which emails the repo owner
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
