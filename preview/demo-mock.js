// Demo mode for the trade panel: sample league data plus an "Emails sent" box.
// Load this BEFORE dist/mfl-league.js. The panel code runs unchanged; its calls to
// MFL's export/import API are answered here, so nothing reaches MFL or anyone's inbox.
// Works on demo.html or injected into a real MFL league page (see README).
(function () {
  'use strict';
  if (window.__mflxDemo) return;
  window.__mflxDemo = true;

  const ME = '0001';
  window.franchise_id = ME; // act as this owner on any page
  window.MFLX_CONFIG = Object.assign({}, window.MFLX_CONFIG, { pollSeconds: 600, devImpersonate: false });
  if (!window.league_id && !/[?&]L=\d+/.test(location.search) && !/\/\d{4}\/[^/]+\/\d+/.test(location.pathname)) {
    window.league_id = '99999';
    window.year = window.year || '2026';
  }
  for (const k of Object.keys(localStorage)) if (k.startsWith('mflx:')) localStorage.removeItem(k);

  const LEAGUE_NAME = 'Demo League';
  const FRANCHISES = {
    '0001': 'Gridiron Gurus', '0002': 'Waiver Wire Wizards', '0003': 'Fourth & Long', '0004': 'Hail Mary Heroes',
    '0005': 'Blitz Brigade', '0006': 'End Zone Elite', '0007': 'Red Zone Raiders', '0008': 'Pigskin Prophets',
  };
  const PLAYERS = {
    '13589': ['Allen, Josh', 'QB', 'BUF'], '16161': ['Robinson, Bijan', 'RB', 'ATL'], '15281': ["Chase, Ja'Marr", 'WR', 'CIN'],
    '15753': ['Wilson, Garrett', 'WR', 'NYJ'], '11244': ['Kelce, Travis', 'TE', 'KC'], '15708': ['Hall, Breece', 'RB', 'NYJ'],
    '14832': ['Lamb, CeeDee', 'WR', 'DAL'], '16162': ['Gibbs, Jahmyr', 'RB', 'DET'], '14783': ['Hurts, Jalen', 'QB', 'PHI'],
    '16211': ['Nacua, Puka', 'WR', 'LAR'], '16214': ['LaPorta, Sam', 'TE', 'DET'], '16167': ["Achane, De'Von", 'RB', 'MIA'],
    '15754': ['Olave, Chris', 'WR', 'NO'], '1014': ['Pitts, Kyle', 'TE', 'ATL'], '12626': ['Henry, Derrick', 'RB', 'BAL'],
    '14104': ['Brown, A.J.', 'WR', 'PHI'], '13593': ['Jackson, Lamar', 'QB', 'BAL'], '14802': ['Taylor, Jonathan', 'RB', 'IND'],
    '15284': ['Waddle, Jaylen', 'WR', 'MIA'], '13671': ['Andrews, Mark', 'TE', 'BAL'], '16615': ['Nabers, Malik', 'WR', 'NYG'],
    '14085': ['Pollard, Tony', 'RB', 'TEN'], '15282': ['Smith, DeVonta', 'WR', 'PHI'], '16213': ['Kincaid, Dalton', 'TE', 'BUF'],
  };
  const START_ROSTERS = {
    '0001': ['13589', '15753', '15708', '16214', '15754', '14085'],
    '0002': ['16161', '14783', '15284', '1014', '16213'],
    '0003': ['15281', '12626', '13671'], '0004': ['14832', '16167', '13593'],
    '0005': ['16162', '14104'], '0006': ['16211', '14802'], '0007': ['11244', '16615'], '0008': ['15282'],
  };
  const now = () => Math.floor(Date.now() / 1000);
  let rosters, trades, nextId, chatMsgs;
  const chatId = (ts) => `${ts}${Math.random().toString(36).slice(2, 8)}`;
  function seed() {
    chatMsgs = [
      { from: '0002', to: ME, text: 'Sent you an offer for Bijan. I know Wilson is your WR1 but RB depth is killing me.', ts: now() - 1700 },
      { from: ME, to: '0002', text: 'Bijan is tempting. Is the 2nd a must?', ts: now() - 1500 },
      { from: '0002', to: ME, text: "Could do a 3rd instead if that gets it done. Let me know before tomorrow's waivers.", ts: now() - 1300 },
      // A conversation with no open trade (shows under Conversations).
      { from: '0005', to: ME, text: 'Any interest in moving Lamb? I have picks.', ts: now() - 5400 },
    ].map((m) => ({ ...m, id: chatId(m.ts) }));
    rosters = JSON.parse(JSON.stringify(START_ROSTERS));
    nextId = 2001;
    trades = [
      // Incoming: Bijan Robinson for Garrett Wilson + a 2027 2nd. Expires in 20 hours.
      { trade_id: String(nextId++), offeringteam: '0002', offeredto: ME, will_give_up: '16161', will_receive: '15753,FP_0001_2027_2',
        comments: 'Bijan for Wilson and your 2nd. RB depth is killing me.', timestamp: now() - 1800, expires: now() + 20 * 3600 },
      // Outgoing: Breece Hall for Travis Kelce. Older, so it doesn't trigger a new-offer email.
      { trade_id: String(nextId++), offeringteam: ME, offeredto: '0007', will_give_up: '15708', will_receive: '11244',
        comments: '', timestamp: now() - 4 * 3600, expires: now() + 3 * 86400 },
      // A second offer with 0002 (mine, older): both share one list entry and one chat.
      { trade_id: String(nextId++), offeringteam: ME, offeredto: '0002', will_give_up: '15754', will_receive: '14783',
        comments: '', timestamp: now() - 26 * 3600, expires: now() + 2 * 86400 },
    ];
  }
  seed();

  // ---------- fake MFL API ----------
  const ok = (body) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  const xml = (s) => new Response(s, { headers: { 'Content-Type': 'text/xml' } });

  function exportApi(p) {
    switch (p.get('TYPE')) {
      case 'league':
        return ok({ league: { name: LEAGUE_NAME, franchises: { franchise: Object.entries(FRANCHISES).map(([id, name]) => ({ id, name })) } } });
      case 'players': {
        const ids = (p.get('PLAYERS') || '').split(',').filter((id) => PLAYERS[id]);
        return ok({ players: { player: ids.map((id) => ({ id, name: PLAYERS[id][0], position: PLAYERS[id][1], team: PLAYERS[id][2] })) } });
      }
      case 'pendingTrades':
        return ok({ pendingTrades: { pendingTrade: trades.filter((t) => t.offeringteam === ME || t.offeredto === ME) } });
      case 'rosters':
        return ok({ rosters: { franchise: Object.entries(rosters).map(([id, ps]) => ({ id, player: ps.map((pid) => ({ id: pid })) })) } });
      case 'futureDraftPicks': // each team owns its 2027 1st-3rd round picks
        return ok({ futureDraftPicks: { franchise: Object.keys(FRANCHISES).map((id) => ({ id,
          futureDraftPick: [1, 2, 3].map((round) => ({ year: '2027', round: String(round), originalPickFor: id })) })) } });
    }
    return ok({ error: { $t: 'Not available in the demo' } });
  }

  function importApi(p) {
    const type = p.get('TYPE');
    if (type === 'tradeResponse') {
      const t = trades.find((x) => x.trade_id === p.get('TRADE_ID'));
      if (!t) return xml('<error>Trade not found</error>');
      trades = trades.filter((x) => x !== t);
      if (p.get('RESPONSE') === 'accept') {
        const move = (ids, from, to) => ids.split(',').filter((a) => PLAYERS[a]).forEach((a) => {
          rosters[from] = rosters[from].filter((x) => x !== a);
          rosters[to].push(a);
        });
        move(t.will_give_up, t.offeringteam, t.offeredto);
        move(t.will_receive, t.offeredto, t.offeringteam);
      }
      return xml('<status>OK</status>');
    }
    if (type === 'tradeProposal') {
      trades.push({ trade_id: String(nextId++), offeringteam: ME, offeredto: p.get('OFFEREDTO'), will_give_up: p.get('WILL_GIVE_UP'),
        will_receive: p.get('WILL_RECEIVE'), comments: p.get('COMMENTS') || '', timestamp: now(), expires: now() + 3 * 86400 });
      return xml('<status>OK</status>');
    }
    if (type === 'emailMessage') {
      addEmail(FRANCHISES[p.get('SEND_TO')], p.get('SUBJECT'), p.get('BODY'));
      return xml('<status>OK</status>');
    }
    return xml('<error>Not available in the demo</error>');
  }

  const xmlAttr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  function chatXml() {
    const rows = chatMsgs.slice().reverse().map((m) =>
      `<message id="${m.id}" franchise_id="${m.from}" to="${m.to}" message="${xmlAttr(m.text)}" posted="" />`).join('');
    return xml(`<?xml version="1.0" encoding="utf-8"?><messages>${rows}</messages>`);
  }
  const REPLIES = [
    "Fair. I'll think on it tonight.",
    'What if I throw in a 3rd and we call it done?',
    "Ha, no chance on that one. Try me with someone else.",
    'Deal is close. Send me a counter and I will look at it.',
  ];
  const replyTimers = {};
  function chatSave(search) {
    const raw = (k) => (search.match(new RegExp(`[?&]${k}=([^&]*)`)) || [])[1] || '';
    const to = raw('TO_FID'), text = unescape(raw('MESSAGE'));
    chatMsgs.push({ id: chatId(now()), from: ME, to, text, ts: now() });
    // The other team "replies" a few seconds later so the alerts can be seen: once per
    // burst of messages (a negotiation sends several), and never to a close.
    if (/^\[Negotiation closed\]/.test(text)) return xml('<status>OK</status>');
    clearTimeout(replyTimers[to]);
    replyTimers[to] = setTimeout(() => {
      chatMsgs.push({ id: chatId(now()), from: to, to: ME, text: REPLIES[Math.floor(Math.random() * REPLIES.length)], ts: now() });
    }, 6000);
    return xml('<status>OK</status>');
  }

  // MFL's Power Rank report, best team first (used for Early/Mid/Late draft picks).
  const POWER_ORDER = ['0003', '0007', '0001', '0005', '0002', '0008', '0004', '0006'];
  const powerRankPage = () => new Response(`<html><body><table class="report">${POWER_ORDER.map((id) =>
    `<tr><td class="franchisename"><a class="franchise_${id} " href="#">${FRANCHISES[id]}</a></td></tr>`).join('')}</table></body></html>`,
    { headers: { 'Content-Type': 'text/html' } });

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const isExport = /\/\d{4}\/export$/.test(url.pathname) &&
      ['league', 'players', 'pendingTrades', 'rosters', 'futureDraftPicks', 'assets'].includes(url.searchParams.get('TYPE'));
    const isImport = /\/\d{4}\/import$/.test(url.pathname); // every write is faked, so the demo never changes MFL
    if (/\/fflnetdynamic\d{4}\/\d+_chat\.xml$/.test(url.pathname)) return chatXml();
    if (/\/\d{4}\/options$/.test(url.pathname) && url.searchParams.get('O') === '101') return powerRankPage();
    if (/\/\d{4}\/chat_save$/.test(url.pathname)) return chatSave(url.search);
    if (!isExport && !isImport) return realFetch(input, init);
    await new Promise((r) => setTimeout(r, 250)); // feel like a network call
    return isExport ? exportApi(url.searchParams) : importApi(new URLSearchParams(init.body));
  };

  // ---------- demo controls + "Emails sent" box ----------
  const CSS = `
  .mfxd{position:fixed;left:20px;bottom:20px;z-index:2147483004;width:330px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;
    box-shadow:0 10px 30px rgba(15,23,42,.22);overflow:hidden;font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0f172a;text-align:left}
  .mfxd *{box-sizing:border-box}
  .mfxd .top{background:#0f172a;color:#e2e8f0;padding:10px 12px}
  .mfxd .top b{color:#fff}
  .mfxd .tag{background:#f59e0b;color:#0f172a;font-weight:700;font-size:11px;padding:1px 6px;border-radius:4px;margin-right:6px}
  .mfxd .btns{display:flex;gap:6px;margin-top:8px}
  .mfxd button{border:0;border-radius:6px;padding:6px 10px;font:inherit;font-weight:600;cursor:pointer;text-transform:none}
  .mfxd .go{background:#2563eb;color:#fff;flex:1}
  .mfxd .reset{background:#334155;color:#e2e8f0}
  .mfxd h4{margin:0;padding:8px 12px;background:#f1f5f9;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#475569;
    display:flex;justify-content:space-between}
  .mfxd ul{list-style:none;margin:0;padding:0;max-height:200px;overflow:auto}
  .mfxd li{margin:0;padding:8px 12px;border-top:1px solid #e2e8f0;cursor:pointer;list-style:none}
  .mfxd li:hover{background:#f8fafc}
  .mfxd li small{display:block;color:#64748b}
  .mfxd .empty{color:#94a3b8;cursor:default}
  .mfxd-modal{position:fixed;inset:0;z-index:2147483600;background:rgba(15,23,42,.55);display:none;align-items:center;justify-content:center;padding:20px}
  .mfxd-modal.on{display:flex}
  .mfxd-modal .box{background:#fff;border-radius:12px;width:720px;max-width:100%;height:90vh;display:flex;flex-direction:column;overflow:hidden}
  .mfxd-modal .head{padding:12px 16px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:10px;
    font:13px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#475569;text-align:left}
  .mfxd-modal .head b{color:#0f172a}
  .mfxd-modal button{border:0;background:#e2e8f0;border-radius:6px;padding:6px 12px;font:inherit;cursor:pointer}
  .mfxd-modal iframe{flex:1;border:0;width:100%}`;

  const emails = [];
  let list, count;
  function addEmail(to, subject, html, note) {
    emails.unshift({ to, subject, html, note });
    if (!list) return;
    list.innerHTML = emails.map((e, i) =>
      `<li data-i="${i}"><b>${e.subject}</b><small>To: ${e.to}${e.note ? ' (' + e.note + ')' : ''}</small></li>`).join('');
    count.textContent = emails.length;
  }

  function mountControls() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const box = document.createElement('div');
    box.className = 'mfxd';
    box.innerHTML = `<div class="top"><span class="tag">DEMO</span>Sample data, nothing is sent. You are <b>${FRANCHISES[ME]}</b>.
        <div class="btns"><button class="go" data-sim>Simulate a new offer</button><button class="reset" data-reset>Reset</button></div></div>
      <h4><span>Emails sent</span><span data-count>0</span></h4>
      <ul data-list><li class="empty">None yet. Take an action in the Trades panel.</li></ul>`;
    document.body.appendChild(box);
    list = box.querySelector('[data-list]');
    count = box.querySelector('[data-count]');

    const modal = document.createElement('div');
    modal.className = 'mfxd-modal';
    modal.innerHTML = `<div class="box"><div class="head"><div data-head></div><button data-close>Close</button></div>
      <iframe title="Email preview"></iframe></div>`;
    document.body.appendChild(modal);
    const close = () => modal.classList.remove('on');
    modal.querySelector('[data-close]').onclick = close;
    modal.addEventListener('click', (ev) => { if (ev.target === modal) close(); });

    list.addEventListener('click', (ev) => {
      const li = ev.target.closest('li[data-i]');
      if (!li) return;
      const e = emails[+li.dataset.i];
      modal.querySelector('[data-head]').innerHTML = `To: <b>${e.to}</b> &nbsp; Subject: <b>${LEAGUE_NAME} - ${e.subject}</b>`;
      modal.querySelector('iframe').srcdoc = e.html;
      modal.classList.add('on');
    });

    box.querySelector('[data-sim]').onclick = simulateOffer;
    box.querySelector('[data-reset]').onclick = async () => {
      seed();
      emails.length = 0;
      list.innerHTML = '<li class="empty">None yet. Take an action in the Trades panel.</li>';
      count.textContent = '0';
      for (const k of Object.keys(localStorage)) if (k.startsWith('mflx:')) localStorage.removeItem(k);
      window.MFLX.state.seen.clear();
      const c = window.MFLX.chat;
      c.msgs.clear(); c.open.clear();
      for (const k of Object.keys(c.read)) delete c.read[k];
      for (const k of Object.keys(c.mailed)) delete c.mailed[k];
      await window.MFLX.refresh(true);
    };
  }

  async function simulateOffer() {
    const others = Object.keys(rosters).filter((id) => id !== ME && id !== '0002' && rosters[id].length);
    const from = others[Math.floor(Math.random() * others.length)];
    const theirs = rosters[from][Math.floor(Math.random() * rosters[from].length)];
    const mine = rosters[ME][Math.floor(Math.random() * rosters[ME].length)];
    const t = { trade_id: String(nextId++), offeringteam: from, offeredto: ME, will_give_up: theirs, will_receive: mine,
      comments: 'Saw your roster, think this helps us both. Open to tweaks.', timestamp: now(), expires: now() + 2 * 86400 };
    trades.push(t);
    // In the league this email is sent by the offering team's browser when their panel sees the new offer.
    const asset = (id) => { const [l, f] = PLAYERS[id][0].split(', '); return { name: `${f} ${l}`, pos: PLAYERS[id][1], team: PLAYERS[id][2] }; };
    const e = window.MFLXEmail.buildTradeEmail({
      league: { name: LEAGUE_NAME, url: location.href }, event: 'offer', actor: FRANCHISES[from], recipient: FRANCHISES[ME],
      trade: { get: [asset(theirs)], give: [asset(mine)], note: t.comments, status: 'pending', expires: 'in 2 days', expiresAt: t.expires },
      links: { review: location.href },
    });
    addEmail(FRANCHISES[ME], e.subject, e.html, 'you');
    await window.MFLX.refresh(true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountControls);
  else mountControls();
})();
