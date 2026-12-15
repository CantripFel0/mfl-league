/*!
 * Trade email template for the MFL trade panel.
 * buildTradeEmail(data) -> { subject, preheader, html, text }
 *
 * Email clients ignore <style> blocks and scripts, so the HTML uses only tables and
 * inline styles. It's 600px wide, scales down on phones, and looks fine in dark mode.
 *
 * data = {
 *   league:    { name, url },
 *   event:     'offer' | 'counter' | 'accepted' | 'declined' | 'withdrawn' | 'message',
 *   actor:     'Franchise 2',            // who did the thing
 *   recipient: 'Franchise 1',            // who the email is for
 *   trade: {
 *     get:  [{ name, pos, team } | { name, sub }],  // from the recipient's side
 *     give: [...],
 *     note: 'optional offer note',
 *     expires: 'Fri, Dec 11 at 1:00 PM ET',
 *     status: 'pending' | 'accepted' | 'declined' | 'withdrawn',
 *   },
 *   chat:      [{ from: 'Franchise 2', mine: false, text, time: 'Tue 7:42 PM' }],
 *   chatTotal: 9,                         // total messages in the thread (optional)
 *   links:     { review, chat, prefs },
 * }
 */
(function (root) {
  'use strict';

  const C = {
    ink: '#0f172a', body: '#334155', mute: '#64748b', line: '#e2e8f0', soft: '#f1f5f9', page: '#eef2f7',
    card: '#ffffff', blue: '#2563eb', green: '#15803d', greenBg: '#ecfdf5', red: '#b91c1c', redBg: '#fef2f2',
    amber: '#b45309', amberBg: '#fffbeb',
  };
  const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const POS = { QB: '#dc2626', RB: '#16a34a', WR: '#2563eb', TE: '#ea580c', PK: '#7c3aed', K: '#7c3aed', DEF: '#475569', Def: '#475569' };

  // MFL's emailMessage (verified 2026-12-04):
  //  - escapes every "&", so entities like &middot; or &#39; show up literally;
  //  - garbles non-ASCII characters ("·" arrives as "Â·").
  // So the email must be plain ASCII with no entities. Raw "&" is fine (MFL escapes it
  // for us), and "<" only starts a tag when a non-space follows it.
  const ASCII_MAP = {
    '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-',
    '…': '...', '·': '-', '•': '-', '↔': 'and', '→': '->', '←': '<-', ' ': ' ',
  };
  const ascii = (s) =>
    String(s ?? '')
      .replace(/[‘’“”–—…·•↔→← ]/g, (c) => ASCII_MAP[c])
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')   // é -> e
      .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '')             // drop emoji and anything else
      .replace(/ {2,}/g, ' ');                              // tidy gaps left by dropped emoji
  const esc = (s) => ascii(s).replace(/<(?=\S)/g, '< ');   // text content
  const attr = (s) => ascii(s).replace(/"/g, '%22');       // attribute values (URLs)
  // Small round separator instead of a "·" character.
  const DOT = `<span style="display:inline-block;width:3px;height:3px;border-radius:2px;background:#94a3b8;vertical-align:middle;margin:0 7px;"></span>`;

  const EVENTS = {
    // note: label for the comment MFL stores with the offer (trade COMMENTS field)
    offer:     { subject: (a) => `New trade offer from ${a}`, head: (a) => `${a} sent you a trade offer`, tag: 'New offer', tagC: C.blue, tagBg: '#eff6ff', note: 'Trade comment' },
    counter:   { subject: (a) => `${a} countered your trade offer`, head: (a) => `${a} has countered!`, tag: 'Counter-offer', tagC: C.amber, tagBg: C.amberBg, note: 'Counter comment' },
    accepted:  { subject: (a) => `Trade done: ${a} accepted your offer`, head: (a) => `${a} accepted your trade`, tag: 'Accepted', tagC: C.green, tagBg: C.greenBg, note: 'Trade comment' },
    declined:  { subject: (a) => `${a} declined your trade offer`, head: (a) => `${a} passed on your offer`, tag: 'Declined', tagC: C.red, tagBg: C.redBg, note: 'Decline comment' },
    withdrawn: { subject: (a) => `${a} withdrew their trade offer`, head: (a) => `${a} pulled their offer`, tag: 'Withdrawn', tagC: C.mute, tagBg: C.soft, note: 'Trade comment' },
    nudge:     { subject: (a) => `Reminder: ${a}'s trade offer is waiting on you`, head: (a) => `${a}'s offer is still waiting`, tag: 'Waiting on you', tagC: C.amber, tagBg: C.amberBg, note: 'Trade comment' },
    expiring:  { subject: (a) => `Last call: ${a}'s trade offer expires soon`, head: (a) => `${a}'s offer expires soon`, tag: 'Expiring soon', tagC: C.red, tagBg: C.redBg, note: 'Trade comment' },
    message:   { subject: (a) => `${a} sent a message about your trade`, head: (a) => `${a} has something to say about your trade`, tag: 'New message', tagC: C.blue, tagBg: '#eff6ff', note: 'Trade comment' },
  };
  const CTA = 'Review Trade';
  // Light tints for the asset boxes in each column.
  const TINT = { get: { bg: '#f0fdf4', line: '#bbf7d0' }, give: { bg: '#fef2f2', line: '#fecaca' } };

  // Short phrases for the text shown under the subject line in the inbox.
  function preheaderFor(d) {
    const g = (d.trade?.get || []).map((x) => x.name).join(', ');
    const v = (d.trade?.give || []).map((x) => x.name).join(', ');
    const last = d.chat?.length ? d.chat[d.chat.length - 1] : null;
    if (d.event === 'message' && last) return `"${last.text.slice(0, 90)}"`;
    if (d.event === 'accepted') return `You get ${g}. You give ${v}. Rosters are updated.`;
    return `You get ${g || 'nothing'} - You give ${v || 'nothing'}`;
  }

  function assetRows(list, tint) {
    if (!list || !list.length) {
      return `<tr><td style="padding:10px 12px;background:${tint.bg};font:14px ${FONT};color:${C.mute};font-style:italic;">Nothing</td></tr>`;
    }
    return list.map((a, i) => {
      const pos = a.pos ? `<span style="display:inline-block;min-width:26px;padding:2px 5px;margin-right:8px;border-radius:4px;background:${POS[a.pos] || C.mute};color:#ffffff;font:700 10px ${FONT};text-align:center;vertical-align:1px;">${esc(a.pos)}</span>` : '';
      const sub = a.sub || a.team || '';
      return `<tr><td style="padding:10px 12px;${i ? `border-top:1px solid ${tint.line};` : ''}background:${tint.bg};">
        <div style="font:600 15px/1.3 ${FONT};color:${C.ink};">${pos}${esc(a.name)}</div>
        ${sub ? `<div style="font:13px/1.4 ${FONT};color:${C.mute};padding-top:2px;${a.pos ? 'padding-left:42px;' : ''}">${esc(sub)}</div>` : ''}
      </td></tr>`;
    }).join('');
  }

  function tradeBlock(t, noteLabel, actor) {
    const col = (label, list, color, tint) => `
      <td class="col" valign="top" width="50%" style="padding:0 6px;">
        <div style="font:700 11px ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${color};padding:0 2px 6px;">${label}</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${tint.line};border-radius:10px;border-collapse:separate;overflow:hidden;background:${tint.bg};">
          ${assetRows(list, tint)}
        </table>
      </td>`;
    return `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -6px;">
        <tr>${col('You get', t.get, C.green, TINT.get)}${col('You give', t.give, C.red, TINT.give)}</tr>
      </table>
      ${t.note ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;">
        <tr><td style="border-left:3px solid ${C.blue};background:${C.soft};padding:10px 14px;border-radius:0 8px 8px 0;">
          <div style="font:700 11px ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${C.blue};padding-bottom:4px;">${esc(noteLabel)}<span style="font-weight:400;text-transform:none;letter-spacing:0;color:${C.mute};">${DOT}from ${esc(actor)}</span></div>
          <div style="font:italic 14px/1.5 ${FONT};color:${C.body};">"${esc(t.note)}"</div>
        </td></tr>
      </table>` : ''}`;
  }

  function chatBlock(d) {
    const msgs = d.chat || [];
    if (!msgs.length) return '';
    const bubbles = msgs.map((m) => {
      const mine = !!m.mine;
      const bubble = `
        <table role="presentation" cellpadding="0" cellspacing="0" align="${mine ? 'right' : 'left'}" style="max-width:82%;">
          <tr><td style="padding:0 4px 3px;font:12px ${FONT};color:${C.mute};text-align:${mine ? 'right' : 'left'};">
            <b style="color:${C.body};">${esc(mine ? 'You' : m.from)}</b>${m.time ? `${DOT}${esc(m.time)}` : ''}
          </td></tr>
          <tr><td style="background:${mine ? C.blue : C.soft};color:${mine ? '#ffffff' : C.ink};padding:10px 14px;border-radius:${mine ? '14px 14px 4px 14px' : '14px 14px 14px 4px'};font:15px/1.45 ${FONT};">
            ${esc(m.text).replace(/\n/g, '<br>')}
          </td></tr>
        </table>`;
      return `<tr><td style="padding:6px 0;">${bubble}</td></tr>`;
    }).join('');
    return `
      <tr><td style="padding:28px 28px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ink};border-radius:10px;">
          <tr>
            <td style="padding:11px 14px;white-space:nowrap;font:800 14px ${FONT};letter-spacing:.06em;text-transform:uppercase;color:#ffffff;">
              <span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:#60a5fa;margin-right:8px;vertical-align:1px;"></span>Trade chat
            </td>
            <td align="right" style="padding:11px 14px;white-space:nowrap;font:600 13px ${FONT};">
              ${d.links?.chat ? `<a href="${attr(d.links.chat)}" style="color:#93c5fd;text-decoration:none;">Go to Trade Chat</a>` : ''}
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;">
          ${bubbles}
        </table>
      </td></tr>`;
  }

  // The page around every email: league header, white card, footer.
  function page({ subject, preheader, kicker, leagueName, rows }) {
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${esc(subject)}</title>
<style>
  @media (max-width:620px){ .wrap{width:100%!important} .col{display:block!important;width:100%!important;padding:0 0 14px!important} .px{padding-left:18px!important;padding-right:18px!important} }
</style></head>
<body style="margin:0;padding:0;background:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">
<tr><td align="center" style="padding:28px 12px;">
  <table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;">

    <tr><td style="padding:0 4px 14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="font:800 13px ${FONT};letter-spacing:.06em;text-transform:uppercase;color:${C.ink};">
          <span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${C.blue};margin-right:8px;"></span>${esc(kicker)}
        </td>
        <td align="right" style="font:12px ${FONT};color:${C.mute};">${esc(leagueName || 'Your league')}</td>
      </tr></table>
    </td></tr>

    <tr><td style="background:${C.card};border-radius:16px;border:1px solid ${C.line};text-align:left;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">

${rows}
      </table>
    </td></tr>

    <tr><td style="padding:18px 8px 0;font:12px/1.6 ${FONT};color:${C.mute};text-align:center;">
      Sent through MyFantasyLeague to the email on file for your franchise.
    </td></tr>

  </table>
</td></tr>
</table>
</body></html>`;
  }

  function buildTradeEmail(d) {
    const t = d.trade || {};
    // A chat message with no pending trade between the teams: no trade boxes.
    const noTrade = d.event === 'message' && !(t.get || []).length && !(t.give || []).length;
    const ev = noTrade
      ? { ...EVENTS.message, subject: (a) => `${a} sent you a message`, head: (a) => `${a} sent you a message` }
      : EVENTS[d.event] || EVENTS.offer;
    const subject = ascii(ev.subject(d.actor));
    const preheader = preheaderFor(d);
    const ctaText = noTrade ? 'Open Chat' : CTA;
    const kicker = d.kicker || 'Trade update';
    const ctaLink = (noTrade && d.links?.chat) || d.links?.review || d.league?.url || '#';
    // Second subtitle line: expiry (red + bold inside 24 hours) or the outcome.
    let statusLine = '';
    if (t.status === 'pending' && t.expires) {
      const left = t.expiresAt ? t.expiresAt - (d.now || Date.now()) / 1000 : Infinity;
      const urgent = left > 0 && left <= 86400;
      const hrs = Math.max(1, Math.round(left / 3600));
      statusLine = urgent
        ? `<span style="color:${C.red};font-weight:700;">Offer expires ${esc(t.expires)} (in ${hrs} hour${hrs === 1 ? '' : 's'})</span>`
        : `Offer expires ${esc(t.expires)}`;
    } else if (t.status === 'accepted') {
      statusLine = 'Rosters have been updated';
    }
    if (d.idleDays) statusLine = `No reply or chat in ${d.idleDays} days` + (statusLine ? `<br>${statusLine}` : '');

    const rows = `        <tr><td class="px" style="padding:28px 28px 0;">
          <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${ev.tagBg};color:${ev.tagC};font:700 12px ${FONT};">${ev.tag}</span>
          <h1 style="margin:14px 0 6px;text-align:left;font:800 24px/1.25 ${FONT};color:${C.ink};">${esc(ev.head(d.actor))}</h1>
          <div style="font:14px/1.5 ${FONT};color:${C.mute};">Between ${esc(d.recipient)} and ${esc(d.actor)}</div>
          ${statusLine ? `<div style="font:14px/1.5 ${FONT};color:${C.mute};">${statusLine}</div>` : ''}
        </td></tr>

        ${noTrade ? '' : `<tr><td class="px" style="padding:22px 28px 0;">${tradeBlock(t, ev.note, d.actor)}</td></tr>`}

        ${chatBlock(d)}

        <tr><td class="px" align="center" style="padding:30px 28px 30px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="border-radius:10px;background:${C.ink};">
              <a href="${attr(ctaLink)}" style="display:inline-block;padding:14px 28px;font:700 15px ${FONT};color:#ffffff;text-decoration:none;border-radius:10px;">${ctaText}</a>
            </td>
          </tr></table>
          ${t.status === 'pending' && !noTrade ? `<div style="padding-top:10px;font:12px ${FONT};color:${C.mute};">Accept, decline or counter from the Trades button on any league page.</div>` : ''}
        </td></tr>

`;
    const html = page({ subject, preheader, kicker, leagueName: d.league?.name, rows });

    const line = (list) => (list && list.length ? list.map((a) => `  - ${a.name}${a.pos ? ` (${a.pos}${a.team ? `, ${a.team}` : ''})` : a.sub ? ` (${a.sub})` : ''}`).join('\n') : '  - Nothing');
    const text = [
      `${d.league?.name || ''} - ${kicker}`,
      '',
      ev.head(d.actor),
      statusLine.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ''),
      '',
      ...(noTrade ? [] : ['YOU GET', line(t.get), '', 'YOU GIVE', line(t.give)]),
      t.note ? `\n${ev.note.toUpperCase()} (from ${d.actor})\n  "${t.note}"` : '',
      d.chat?.length ? '\nTRADE CHAT' : '',
      ...(d.chat || []).map((m) => `  ${m.mine ? 'You' : m.from}${m.time ? ` (${m.time})` : ''}: ${m.text}`),
      '',
      `${ctaText}: ${ctaLink}`,
    ].filter((x) => x !== null).join('\n').replace(/\n{3,}/g, '\n\n');

    // MFL appears to strip HTML comments greedily (from the first "<!--" to the last "-->"),
    // which once wiped out the whole trade card. Never send comments, and collapse
    // whitespace between tags to keep the body small.
    const safeHtml = html.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><');
    return { subject, preheader, html: safeHtml, text };
  }

  /**
   * League alert: buildAlertEmail({ league:{name,url}, title, body, tag, when, link, linkText })
   * For reminders that aren't about a trade ("Draft is in 10 days", "NFL Draft is this weekend!").
   */
  function buildAlertEmail(d) {
    const subject = ascii(d.title);
    const preheader = ascii(d.body || d.when || d.title).slice(0, 120);
    const link = d.link || d.league?.url || '';
    const paras = String(d.body || '').split(/\n{2,}/).filter(Boolean)
      .map((x) => `<p style="margin:0 0 12px;font:15px/1.6 ${FONT};color:${C.body};">${esc(x).replace(/\n/g, '<br>')}</p>`).join('');
    const rows = `
        <tr><td class="px" style="padding:28px 28px 0;">
          <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#eff6ff;color:${C.blue};font:700 12px ${FONT};">${esc(d.tag || 'Reminder')}</span>
          <h1 style="margin:14px 0 6px;text-align:left;font:800 24px/1.25 ${FONT};color:${C.ink};">${esc(d.title)}</h1>
          ${d.when ? `<div style="font:14px/1.5 ${FONT};color:${C.mute};">${esc(d.when)}</div>` : ''}
        </td></tr>
        ${paras ? `<tr><td class="px" style="padding:18px 28px 0;">${paras}</td></tr>` : ''}
        <tr><td class="px" align="center" style="padding:${paras ? '14px' : '26px'} 28px 30px;">
          ${link ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="border-radius:10px;background:${C.ink};">
              <a href="${attr(link)}" style="display:inline-block;padding:14px 28px;font:700 15px ${FONT};color:#ffffff;text-decoration:none;border-radius:10px;">${esc(d.linkText || 'Go to the league')}</a>
            </td></tr></table>` : ''}
        </td></tr>`;
    const html = page({ subject, preheader, kicker: 'League alert', leagueName: d.league?.name, rows });
    const text = [`${d.league?.name || ''} - League alert`, '', ascii(d.title), d.when ? ascii(d.when) : '', '', ascii(d.body || ''), '', link]
      .join('\n').replace(/\n{3,}/g, '\n\n');
    return { subject, preheader, html: html.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><'), text };
  }

  // ---------- game-day lineup check ----------
  // Status chip: BYE / O / D / IR / NA.
  const STATUS_TXT = { BYE: 'Bye week', O: 'Out', D: 'Doubtful', IR: 'Injured Reserve', NA: 'Not available', EMPTY: 'Empty spot' };
  const gameCell = (x) => (x.status === 'BYE' ? 'No game' : x.status === 'EMPTY' ? 'No player' : x.game || '');
  // "2 starters may not play", "1 empty starting spot", or both.
  const issues = (list) => {
    const e = list.filter((x) => x.status === 'EMPTY').length, p = list.length - e;
    return [p && `${p} starter${p === 1 ? '' : 's'} may not play`, e && `${e} empty starting spot${e === 1 ? '' : 's'}`].filter(Boolean).join(', ');
  };
  const chip = (st) => {
    const red = st !== 'D' && st !== 'BYE';
    return `<span style="display:inline-block;min-width:26px;padding:2px 7px;border-radius:6px;text-align:center;background:${red ? C.redBg : C.amberBg};color:${red ? C.red : C.amber};font:800 12px ${FONT};">${esc(st)}</span>`;
  };
  const playerRows = (list) => list.map((x) => `
        <tr>
          <td style="padding:10px 0;border-top:1px solid ${C.line};vertical-align:top;width:44px;">${chip(x.status)}</td>
          <td style="padding:10px 8px;border-top:1px solid ${C.line};font:15px/1.4 ${FONT};color:${C.ink};">
            <b>${esc(x.name)}</b><br><span style="font-size:13px;color:${C.mute};">${esc([x.pos, x.team].filter(Boolean).join(' - '))}${x.detail ? ` - ${esc(x.detail)}` : ''}</span></td>
          <td align="right" style="padding:10px 0;border-top:1px solid ${C.line};font:13px/1.4 ${FONT};color:${C.body};white-space:nowrap;">${esc(gameCell(x))}</td>
        </tr>`).join('');
  const button = (link, text) => link ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="border-radius:10px;background:${C.ink};">
              <a href="${attr(link)}" style="display:inline-block;padding:14px 28px;font:700 15px ${FONT};color:#ffffff;text-decoration:none;border-radius:10px;">${esc(text)}</a>
            </td></tr></table>` : '';
  const finish = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><');

  // Owner: players in your starting lineup who won't play. d: { league, team, week, players:[{name,pos,team,status,detail,game}], link }
  function buildLineupEmail(d) {
    const n = d.players.length;
    const subject = ascii(`Lineup alert: ${issues(d.players)}`);
    const preheader = ascii(d.players.map((x) => `${x.name} (${x.status})`).join(', ')).slice(0, 120);
    const rows = `
        <tr><td class="px" style="padding:28px 28px 0;">
          <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${C.redBg};color:${C.red};font:700 12px ${FONT};">Check your lineup</span>
          <h1 style="margin:14px 0 6px;text-align:left;font:800 24px/1.25 ${FONT};color:${C.ink};">${esc(d.team)}: ${esc(issues(d.players))}</h1>
          <div style="font:14px/1.5 ${FONT};color:${C.mute};">Week ${esc(d.week)} starting lineup</div>
        </td></tr>
        <tr><td class="px" style="padding:16px 28px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${playerRows(d.players)}</table>
          <p style="margin:12px 0 0;font:13px/1.5 ${FONT};color:${C.mute};">O = Out, D = Doubtful, IR = Injured Reserve, NA = Not available, BYE = team not playing this week, EMPTY = no player in that starting spot.</p>
        </td></tr>
        <tr><td class="px" align="center" style="padding:22px 28px 30px;">${button(d.link, 'Fix my lineup')}</td></tr>`;
    const html = page({ subject, preheader, kicker: 'Lineup alert', leagueName: d.league?.name, rows });
    const text = [`${d.league?.name || ''} - Lineup alert`, '', ascii(`Week ${d.week}: ${issues(d.players)}:`),
      ...d.players.map((x) => ascii(`  ${x.status}  ${x.name} (${[x.pos, x.team].filter(Boolean).join(' ')}) ${gameCell(x).toLowerCase()}`)), '', d.link || ''].join('\n');
    return { subject, preheader, html: finish(html), text };
  }

  // Commissioner: every team with a flagged starter. d: { league, week, day, teams:[{team, owner, email, phone, players}], link }
  function buildLineupReport(d) {
    const total = d.teams.reduce((n, t) => n + t.players.length, 0);
    const subject = ascii(d.teams.length
      ? `${d.day} lineup report: ${d.teams.length} team${d.teams.length === 1 ? '' : 's'}, ${total} item${total === 1 ? '' : 's'} flagged`
      : `${d.day} lineup report: all clear`);
    const preheader = ascii(d.teams.map((t) => t.team).join(', ') || 'No starters flagged for today\'s games').slice(0, 120);
    const contact = (t) => [t.owner, t.email, t.phone].filter(Boolean).map(esc).join('<br>') || 'No contact info on file';
    const teams = d.teams.map((t) => `
        <tr><td class="px" style="padding:16px 28px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px;">
            <tr><td style="padding:12px 14px;background:${C.soft};border-radius:12px 12px 0 0;">
              <div style="font:800 16px/1.3 ${FONT};color:${C.ink};">${esc(t.team)}</div>
              <div style="margin-top:4px;font:13px/1.5 ${FONT};color:${C.body};">${contact(t)}</div>
            </td></tr>
            <tr><td style="padding:0 14px 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${playerRows(t.players)}</table></td></tr>
          </table>
        </td></tr>`).join('');
    const rows = `
        <tr><td class="px" style="padding:28px 28px 0;">
          <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#eff6ff;color:${C.blue};font:700 12px ${FONT};">Commissioner</span>
          <h1 style="margin:14px 0 6px;text-align:left;font:800 24px/1.25 ${FONT};color:${C.ink};">${esc(d.day)} lineup report</h1>
          <div style="font:14px/1.5 ${FONT};color:${C.mute};">Week ${esc(d.week)} - starters in ${esc(d.day)}'s games who are Out, Doubtful, IR, Not available or on bye${d.day === 'Sunday' ? ', and empty starting spots' : ''}</div>
        </td></tr>
        ${teams || `<tr><td class="px" style="padding:16px 28px 0;font:15px/1.5 ${FONT};color:${C.body};">No flagged starters for today's games.</td></tr>`}
        <tr><td class="px" align="center" style="padding:22px 28px 30px;">${button(d.link, 'Go to the league')}</td></tr>`;
    const html = page({ subject, preheader, kicker: 'Lineup report', leagueName: d.league?.name, rows });
    const text = [`${d.league?.name || ''} - ${d.day} lineup report`, '',
      ...d.teams.flatMap((t) => [ascii(t.team), ...[t.owner, t.email, t.phone].filter(Boolean).map((x) => `  ${ascii(x)}`),
        ...t.players.map((x) => ascii(`  ${x.status}  ${x.name} ${gameCell(x).toLowerCase()}`)), ''])].join('\n');
    return { subject, preheader, html: finish(html), text };
  }

  root.MFLXEmail = { buildTradeEmail, buildAlertEmail, buildLineupEmail, buildLineupReport, EVENTS: Object.keys(EVENTS) };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MFLXEmail;
})(typeof window !== 'undefined' ? window : globalThis);
