/*! mfl-league v0.3.0 | built 2026-12-18T18:30:13.085Z */
// ---- src/email-template.js ----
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

// ---- src/mfl-trades.js ----
/*!
 * MFL Trade Panel — floating trade inbox for MyFantasyLeague league pages.
 * Shows pending trades for the logged-in owner and lets them accept, decline,
 * counter or withdraw without leaving the page. Runs entirely as the logged-in
 * owner through MFL's own export/import API; stores no credentials.
 *
 * Config (optional, set before this script loads):
 *   window.MFLX_CONFIG = {
 *     pollSeconds: 60,        // how often to check again while the tab is visible
 *     devImpersonate: false,  // commissioner may act as any franchise (test leagues only)
 *     emails: true,           // email the other team through MFL (needs email-template.js)
 *   };
 */
(function () {
  'use strict';
  if (window.__mflxTrades) return;
  window.__mflxTrades = true;

  const CFG = Object.assign({ pollSeconds: 60, devImpersonate: false, emails: true }, window.MFLX_CONFIG || {});
  const YEAR = String(window.year || (location.pathname.match(/\/(\d{4})\//) || [])[1] || new Date().getFullYear());
  const LEAGUE = String(
    window.league_id ||
      new URLSearchParams(location.search).get('L') ||
      (location.pathname.match(/\/\d{4}\/[^/]+\/(\d+)/) || [])[1] ||
      ''
  );
  if (!LEAGUE) return;

  const NS = 'mflx';
  const LS_SEEN = `${NS}:seen:${LEAGUE}`;
  const LS_ACTAS = `${NS}:actAs:${LEAGUE}`;

  // ---------- small helpers ----------
  const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };
  const splitIds = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
  const loadJSON = (k, d) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
  };
  const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // ---------- MFL API ----------
  async function exportJSON(type, params = {}) {
    const qs = new URLSearchParams({ TYPE: type, L: LEAGUE, JSON: '1', ...params });
    const r = await fetch(`/${YEAR}/export?${qs}`, { credentials: 'include', cache: 'no-store' });
    if (!r.ok) throw new Error(`MFL ${type}: HTTP ${r.status}`);
    const j = await r.json();
    if (j.error) throw new Error(j.error.$t || JSON.stringify(j.error));
    return j;
  }

  async function importCall(type, params) {
    const body = new URLSearchParams({ TYPE: type, L: LEAGUE, ...params });
    const r = await fetch(`/${YEAR}/import`, { method: 'POST', credentials: 'include', body });
    const txt = await r.text();
    const err = txt.match(/<error[^>]*>([\s\S]*?)<\/error>/i);
    if (!r.ok || err) throw new Error(err ? err[1].replace(/<[^>]+>/g, '').trim() : `HTTP ${r.status}`);
    return txt;
  }

  // ---------- who is viewing ----------
  // MFL league pages set a global `franchise_id` for the logged-in user:
  // the owner's franchise, or '0000' while acting as commissioner.
  // (Menu links are no help: a commissioner's menu links to every franchise.)
  function detectFranchise() {
    const v = String(window.franchise_id ?? '');
    return /^\d{4}$/.test(v) ? v : null;
  }

  const isLoggedIn = () => !/Guest\s*\(Login\)/i.test(document.querySelector('.pageheader')?.textContent || '');

  // ---------- data ----------
  const state = {
    me: null,        // franchise id we act as
    realMe: null,    // franchise id detected for the login
    isCommish: false,
    franchises: {},  // id -> { name, icon }
    players: {},     // id -> { name, pos, team }
    trades: [],
    open: false,
    busy: false,
    error: null,
    seen: new Set(loadJSON(LS_SEEN, [])),
  };

  async function loadFranchises() {
    const j = await exportJSON('league');
    state.leagueName = j.league?.name || '';
    for (const f of arr(j.league?.franchises?.franchise)) {
      state.franchises[f.id] = { name: f.name || `Franchise ${+f.id}`, icon: f.icon || f.logo || '' };
    }
  }

  async function loadPlayers(ids) {
    const need = ids.filter((id) => /^\d+$/.test(id) && !state.players[id]);
    if (!need.length) return;
    for (let i = 0; i < need.length; i += 100) {
      const j = await exportJSON('players', { PLAYERS: need.slice(i, i + 100).join(',') });
      for (const p of arr(j.players?.player)) {
        const [last, first] = String(p.name || '').split(', ');
        state.players[p.id] = { name: first ? `${first} ${last}` : p.name, pos: p.position || '', team: p.team || '' };
      }
    }
  }

  function actAsParams() {
    return state.isCommish && CFG.devImpersonate && state.me && state.me !== state.realMe ? { FRANCHISE_ID: state.me } : {};
  }

  async function loadTrades() {
    const params = state.isCommish && CFG.devImpersonate ? { FRANCHISE_ID: state.me } : {};
    const j = await exportJSON('pendingTrades', params);
    const trades = arr(j.pendingTrades?.pendingTrade).map((t) => ({
      id: t.trade_id,
      from: t.offeringteam,
      to: t.offeredto,
      giveUp: splitIds(t.will_give_up),   // assets the offering team gives
      receive: splitIds(t.will_receive), // assets the offering team gets
      comments: t.comments || '',
      expires: +t.expires || 0,
      timestamp: +t.timestamp || 0,
    }));
    await loadPlayers(trades.flatMap((t) => [...t.giveUp, ...t.receive]));
    state.trades = trades.sort((a, b) => b.timestamp - a.timestamp);
  }

  // ---------- formatting ----------
  const teamName = (id) => state.franchises[id]?.name || `Franchise ${+id}`;
  const ordinal = (n) => {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };

  function assetLabel(a) {
    let m;
    if ((m = a.match(/^DP_(\d+)_(\d+)$/))) return { main: `${YEAR} pick ${+m[1] + 1}.${String(+m[2] + 1).padStart(2, '0')}`, sub: 'Draft pick' };
    if ((m = a.match(/^FP_(\d{4})_(\d{4})_(\d+)$/)))
      return { main: `${m[2]} ${ordinal(+m[3])} round`, sub: `Draft pick · ${teamName(m[1])}${/s$/i.test(teamName(m[1])) ? "'" : "'s"}` };
    if ((m = a.match(/^BB_([\d.]+)$/))) return { main: `$${(+m[1]).toFixed(2)}`, sub: 'Blind-bid dollars' };
    const p = state.players[a];
    return p ? { main: p.name, sub: [p.pos, p.team].filter(Boolean).join(' · ') } : { main: `Player #${a}`, sub: '' };
  }

  // Every tradeable asset per team: roster players plus draft picks. The roster export has
  // no picks, so future picks come from futureDraftPicks (FP_orig_year_round), and the
  // owner-only assets export adds this year's picks (DP_round_pick) when there are any.
  const isPick = (a) => /^(DP|FP)_/.test(a);
  async function loadAssets() {
    const [r, fp, as] = await Promise.all([
      exportJSON('rosters'),
      exportJSON('futureDraftPicks').catch(() => ({})),
      exportJSON('assets').catch(() => ({})),
    ]);
    const out = {};
    const add = (fid, ids) => { const l = (out[fid] = out[fid] || []); for (const id of ids) if (!l.includes(id)) l.push(id); };
    for (const f of arr(r.rosters?.franchise)) add(f.id, arr(f.player).map((p) => p.id));
    for (const f of arr(fp.futureDraftPicks?.franchise)) {
      add(f.id, arr(f.futureDraftPick).map((d) => `FP_${d.originalPickFor}_${d.year}_${d.round}`));
    }
    for (const f of arr(as.assets?.franchise)) {
      add(f.id, (JSON.stringify(f).match(/(DP_\d+_\d+|FP_\d{4}_\d{4}_\d+)/g) || []));
    }
    return out;
  }
  // Players by name, then picks by year and round.
  const pickKey = (a) => { const m = a.match(/^FP_\d{4}_(\d{4})_(\d+)$/) || a.match(/^DP_(\d+)_(\d+)$/);
    return m ? (a[0] === 'D' ? 0 : +m[1]) * 1000 + +m[2] * 10 : 0; };
  const assetSort = (a, b) => (isPick(a) - isPick(b)) || (pickKey(a) - pickKey(b)) || assetLabel(a).main.localeCompare(assetLabel(b).main);

  function assetList(ids) {
    if (!ids.length) return `<li class="${NS}-asset ${NS}-muted">Nothing</li>`;
    return ids
      .map((a) => {
        const l = assetLabel(a);
        return `<li class="${NS}-asset"><span>${esc(l.main)}</span>${l.sub ? `<small>${esc(l.sub)}</small>` : ''}</li>`;
      })
      .join('');
  }

  function timeLeft(ts) {
    if (!ts) return '';
    const s = ts - Date.now() / 1000;
    if (s <= 0) return 'expired';
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
    return d ? `expires in ${d}d ${h}h` : h ? `expires in ${h}h` : 'expires within the hour';
  }

  function ago(ts) {
    if (!ts) return '';
    const s = Date.now() / 1000 - ts;
    if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    return `${Math.round(s / 86400)}d ago`;
  }

  const incoming = () => state.trades.filter((t) => t.to === state.me);
  const outgoing = () => state.trades.filter((t) => t.from === state.me);

  // ---------- email notifications ----------
  // Sent through MFL's own emailMessage import, so MFL looks up the franchise email
  // (Commissioner Setup > Franchise Setup). We never see or store any address.
  const LS_NOTIFIED = `${NS}:notified:${LEAGUE}`;
  const LS_SINCE = `${NS}:since:${LEAGUE}`;
  const notified = new Set(loadJSON(LS_NOTIFIED, []));
  const markNotified = (key) => { notified.add(key); saveJSON(LS_NOTIFIED, [...notified].slice(-300)); };

  function emailAsset(a) {
    const p = state.players[a];
    if (p) return { name: p.name, pos: p.pos, team: p.team };
    const l = assetLabel(a);
    return { name: l.main, sub: l.sub };
  }
  // MFL runs on Eastern time, so show expiry in ET for everyone.
  const expiresText = (ts) => ts
    ? new Date(ts * 1000).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET'
    : '';
  const homeUrl = () => `${location.origin}/${YEAR}/home/${LEAGUE}`;
  const tradeLink = (id) => `${homeUrl()}#mflx-trade=${id}`;

  // `to` gets the email; `get`/`give` are asset ids from the recipient's side.
  // Never throws: a failed email must not undo or block the trade action.
  async function sendTradeEmail({ event, to, get, give, note, trade, chat, chatTotal, chatLink }) {
    if (!CFG.emails || !window.MFLXEmail || !to || to === '0000' || to === state.me) return;
    try {
      const status = { accepted: 'accepted', declined: 'declined', withdrawn: 'withdrawn' }[event] || 'pending';
      const e = window.MFLXEmail.buildTradeEmail({
        league: { name: state.leagueName, url: homeUrl() },
        event,
        actor: teamName(state.me),
        recipient: teamName(to),
        trade: {
          get: get.map(emailAsset), give: give.map(emailAsset), note: note || '',
          status, expires: expiresText(trade?.expires), expiresAt: trade?.expires || 0,
        },
        chat, chatTotal,
        links: { review: trade?.id && status === 'pending' ? tradeLink(trade.id) : homeUrl(), chat: chatLink },
      });
      await importCall('emailMessage', { SEND_TO: to, SUBJECT: e.subject, BODY: e.html });
    } catch (err) {
      console.warn('[mflx] email failed', err);
      toast(`Couldn't email ${teamName(to)}: ${err.message}`);
    }
  }

  // Offers made on MFL's own trade page don't pass through the panel. Email them the
  // first time the offering team's panel sees them. Only offers made after this
  // browser first ran the panel count, so installing it doesn't resend old offers.
  async function announceNewOffers() {
    if (!CFG.emails || !window.MFLXEmail) return;
    const sinceKey = `${LS_SINCE}:${state.me}`;
    let since = +localStorage.getItem(sinceKey);
    if (!since) { since = Math.floor(Date.now() / 1000) - 600; localStorage.setItem(sinceKey, String(since)); }
    for (const t of outgoing()) {
      const key = `offer:${t.id}`;
      if (notified.has(key) || t.timestamp < since) continue;
      markNotified(key); // mark first so two open tabs don't both send
      await sendTradeEmail({ event: 'offer', to: t.to, get: t.giveUp, give: t.receive, note: t.comments, trade: t });
    }
  }

  // ---------- trade chat (MFL League Chat, private messages) ----------
  // Uses MFL's own chat: chat_save posts a message "to" one franchise, and every message
  // lives in one XML file. MFL keeps only recent messages, so each browser also caches the
  // private messages it has seen. Note: that file is readable by anyone who knows the
  // league id; MFL only hides other teams' private messages on screen.
  const LS_CHAT = `${NS}:chat:${LEAGUE}`;
  const LS_CHATREAD = `${NS}:chatread:${LEAGUE}`;
  const LS_CHATMAIL = `${NS}:chatmail:${LEAGUE}`;
  // Message conversations the owner cleared from the list: team -> time cleared.
  // Only this browser forgets them, and only until someone writes again.
  const LS_CHATHIDE = `${NS}:chathide:${LEAGUE}`;
  const chatHidden = loadJSON(LS_CHATHIDE, {});
  const hiddenAt = (id) => chatHidden[`${state.me}:${id}`] || 0;
  const CHAT_MAX = 200;           // MFL's limit per message
  const CHAT_EMAIL_GAP = 15 * 60; // at most one chat email per conversation per 15 minutes
  const chat = {
    msgs: new Map(loadJSON(LS_CHAT, []).map((m) => [m.id, m])),
    read: loadJSON(LS_CHATREAD, {}),   // "<me>:<other>" -> last read time (unix seconds)
    mailed: loadJSON(LS_CHATMAIL, {}), // "<me>:<other>" -> last chat email time
    open: new Set(),                   // unused; kept for the demo's reset
    sig: '',
  };
  const chatKey = (other) => `${state.me}:${other}`;

  async function loadChat() {
    const r = await fetch(`/fflnetdynamic${YEAR}/${LEAGUE}_chat.xml?random=${Math.random().toString(36).slice(2, 8)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`chat: HTTP ${r.status}`);
    const xml = new DOMParser().parseFromString(await r.text(), 'text/xml');
    for (const n of xml.querySelectorAll('message')) {
      const to = n.getAttribute('to');
      if (!to) continue; // public league chat isn't trade talk
      const id = n.getAttribute('id');
      if (chat.msgs.has(id)) continue;
      chat.msgs.set(id, { id, from: n.getAttribute('franchise_id'), to, text: n.getAttribute('message') || '',
        ts: +(id.match(/^\d{10}/) || [0])[0] || Math.floor(Date.now() / 1000) });
    }
    const all = [...chat.msgs.values()].sort((a, b) => a.ts - b.ts).slice(-600);
    chat.msgs = new Map(all.map((m) => [m.id, m]));
    saveJSON(LS_CHAT, all.filter((m) => !m.local));
  }

  const thread = (other) => [...chat.msgs.values()]
    .filter((m) => (m.from === state.me && m.to === other) || (m.from === other && m.to === state.me))
    .sort((a, b) => a.ts - b.ts);
  // Unread: their messages after the last time I opened the conversation or replied in it.
  const readUpTo = (other) => Math.max(chat.read[chatKey(other)] || 0, ...thread(other).filter((m) => m.from === state.me).map((m) => m.ts));
  const unreadFrom = (other) => { const since = readUpTo(other); return thread(other).filter((m) => m.from === other && m.ts > since && negKind(m.text) !== 'close'); };
  const chatPartners = () => [...new Set([...chat.msgs.values()]
    .filter((m) => m.to === state.me || m.from === state.me).map((m) => (m.from === state.me ? m.to : m.from)))]
    .filter((id) => id !== state.me && state.franchises[id]);
  const unreadTotal = () => chatPartners().reduce((n, id) => n + unreadFrom(id).length, 0);
  function markRead(other) {
    const last = thread(other).at(-1);
    if (!last || (chat.read[chatKey(other)] || 0) >= last.ts) return;
    chat.read[chatKey(other)] = last.ts;
    saveJSON(LS_CHATREAD, chat.read);
  }
  // Dev mode posts as the commissioner, not the team being viewed, so chat can't be faked there.
  const chatBlocked = () => state.isCommish && state.me !== state.realMe;

  async function sendChat(other, text, trade, { email = true } = {}) {
    const qs = `L=${LEAGUE}&MESSAGE=${escape(text).replace(/\+/g, '%2B')}&TO_FID=${other}&random=${Math.random().toString(36).slice(2, 8)}`;
    const r = await fetch(`/${YEAR}/chat_save?${qs}`, { credentials: 'include', cache: 'no-store' });
    const txt = await r.text();
    const err = txt.match(/<error[^>]*>([\s\S]*?)<\/error>/i);
    if (!r.ok || err) throw new Error(err ? err[1].trim() : `HTTP ${r.status}`);
    // Show it right away; the next chat read replaces it with MFL's copy.
    const now = Math.floor(Date.now() / 1000);
    const lid = `local${now}${Math.random().toString(36).slice(2, 6)}`;
    chat.msgs.set(lid, { id: lid, from: state.me, to: other, text, ts: now, local: true });
    await loadChat().then(dropLocalEchoes).catch(() => {});
    markRead(other);
    if (email) emailChat(other, trade);
  }
  function dropLocalEchoes() {
    const real = [...chat.msgs.values()].filter((m) => !m.local);
    for (const [k, m] of chat.msgs) {
      if (m.local && real.some((r) => r.from === m.from && r.to === m.to && r.text === m.text && Math.abs(r.ts - m.ts) < 120)) chat.msgs.delete(k);
    }
  }

  // Emails the other team the latest messages, at most once per conversation per 15 minutes.
  async function emailChat(other, trade) {
    const now = Math.floor(Date.now() / 1000);
    if (now - (chat.mailed[chatKey(other)] || 0) < CHAT_EMAIL_GAP) return;
    chat.mailed[chatKey(other)] = now;
    saveJSON(LS_CHATMAIL, chat.mailed);
    const msgs = thread(other);
    const fmt = (ts) => new Date(ts * 1000).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
    // From the recipient's side: "mine" are their messages.
    const lines = msgs.slice(-6).map((m) => ({ from: teamName(m.from), mine: m.from === other, text: m.text, time: fmt(m.ts) }));
    let get = [], give = [];
    if (trade) [get, give] = trade.from === other ? [trade.receive, trade.giveUp] : [trade.giveUp, trade.receive];
    await sendTradeEmail({ event: 'message', to: other, get, give, note: trade?.comments || '', trade,
      chat: lines, chatTotal: msgs.length, chatLink: `${homeUrl()}#mflx-chat=${state.me}` });
  }

  // ---------- UI ----------
  const CSS = `
  .${NS}-root{--a:#2563eb;--a2:#1d4ed8;--ok:#16a34a;--bad:#dc2626;--bg:#fff;--fg:#0f172a;--mut:#64748b;--line:#e2e8f0;--soft:#f8fafc;
    font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--fg)}
  .${NS}-root *{box-sizing:border-box}
  .${NS}-root ul,.${NS}-root li{margin:0;padding:0;list-style:none;text-indent:0}
  .${NS}-root h2,.${NS}-root h4,.${NS}-root p{text-transform:none}
  .${NS}-fab{position:fixed;right:20px;bottom:20px;z-index:2147483000;height:52px;padding:0 18px 0 14px;border:0;border-radius:26px;
    background:var(--fg);color:#fff;display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;
    box-shadow:0 8px 24px rgba(15,23,42,.25);transition:transform .15s}
  .${NS}-fab:hover{transform:translateY(-2px)}
  .${NS}-fab svg{width:22px;height:22px}
  .${NS}-badge{min-width:20px;height:20px;border-radius:10px;background:var(--bad);color:#fff;font-size:12px;font-weight:700;
    display:inline-flex;align-items:center;justify-content:center;padding:0 6px}
  .${NS}-banner{position:fixed;top:52px;left:50%;transform:translateX(-50%);z-index:2147483001;background:var(--fg);color:#fff;
    border-radius:12px;padding:10px 10px 10px 16px;display:flex;align-items:center;gap:12px;box-shadow:0 10px 30px rgba(15,23,42,.3);
    max-width:calc(100vw - 24px);animation:${NS}-drop .25s ease-out}
  @keyframes ${NS}-drop{from{opacity:0;transform:translate(-50%,-12px)}}
  .${NS}-banner b{color:#93c5fd}
  .${NS}-drawer{position:fixed;top:0;right:0;bottom:0;width:400px;max-width:100vw;z-index:2147483002;background:var(--soft);
    border-left:1px solid var(--line);box-shadow:-12px 0 40px rgba(15,23,42,.18);display:flex;flex-direction:column;
    transform:translateX(105%);transition:transform .22s ease}
  .${NS}-drawer.${NS}-open{transform:none}
  .${NS}-head{padding:16px 18px;background:var(--bg);border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px}
  .${NS}-head h2{all:unset;font-size:17px;font-weight:700;flex:1}
  .${NS}-x{all:unset;cursor:pointer;width:32px;height:32px;border-radius:8px;display:grid;place-items:center;color:var(--mut);font-size:20px}
  .${NS}-x:hover{background:var(--soft)}
  .${NS}-actas{padding:8px 18px;background:#fef3c7;border-bottom:1px solid #fde68a;font-size:12px;display:flex;gap:8px;align-items:center}
  .${NS}-actas select{font:inherit;padding:2px 4px}
  .${NS}-body{flex:1;overflow:auto;padding:14px;background:#e9eef4}
  .${NS}-sec{font-size:12px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:#334155;margin:6px 4px 8px}
  .${NS}-card{background:var(--bg);border:1px solid #cbd5e1;border-radius:14px;padding:14px;margin-bottom:12px}
  .${NS}-card.${NS}-new{border-color:var(--a);box-shadow:0 0 0 3px rgba(37,99,235,.12)}
  .${NS}-ctop{display:flex;justify-content:space-between;gap:8px;margin-bottom:10px}
  .${NS}-ctop strong{font-size:15px}
  .${NS}-meta{font-size:12px;color:var(--mut);text-align:right;white-space:nowrap}
  .${NS}-cols{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .${NS}-col h4{all:unset;display:block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px}
  .${NS}-get h4{color:var(--ok)} .${NS}-give h4{color:var(--bad)}
  .${NS}-col ul{list-style:none;margin:0;padding:0}
  .${NS}-root .${NS}-asset{padding:5px 0;border-bottom:1px dashed var(--line)}
  .${NS}-asset:last-child{border-bottom:0}
  .${NS}-root .${NS}-card .${NS}-col .${NS}-asset{padding:6px 9px;margin-bottom:5px;border:1px solid;border-radius:8px}
  .${NS}-root .${NS}-card .${NS}-get .${NS}-asset{background:#f0fdf4;border-color:#bbf7d0}
  .${NS}-root .${NS}-card .${NS}-give .${NS}-asset{background:#fef2f2;border-color:#fecaca}
  .${NS}-root .${NS}-card .${NS}-col .${NS}-asset.${NS}-muted{background:none;border-style:dashed;border-color:var(--line)}
  .${NS}-asset span{display:block;font-weight:600}
  .${NS}-asset small{color:var(--mut);font-size:12px}
  .${NS}-muted{color:var(--mut)}
  .${NS}-note{margin-top:12px;padding:8px 10px;background:var(--soft);border-left:3px solid var(--a);border-radius:0 8px 8px 0;font-style:italic;color:#334155}
  .${NS}-note b{display:block;font-style:normal;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--a);margin-bottom:2px}
  .${NS}-card.${NS}-detail{background:none;border:0;padding:0;margin:0;box-shadow:none}
  .${NS}-mod{background:var(--bg);border:1px solid #c3cdd9;border-radius:12px;margin-bottom:10px;overflow:hidden;box-shadow:0 1px 2px rgba(15,23,42,.06)}
  .${NS}-mod-h{display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;color:#fff;background:#1e293b;padding:10px 14px}
  .${NS}-mod-b{padding:12px 14px}
  .${NS}-dwho{font-size:15px;margin-bottom:4px}
  .${NS}-dwho b{font-weight:700}
  .${NS}-dhead .${NS}-meta{text-align:left;white-space:normal;line-height:1.6}
  .${NS}-dhead .${NS}-meta b{color:var(--fg);font-weight:600}
  .${NS}-mdot{display:inline-block;width:3px;height:3px;border-radius:2px;background:#94a3b8;vertical-align:middle;margin:0 5px}
  .${NS}-mod .${NS}-acts{margin-top:0}
  .${NS}-mod .${NS}-dacts{margin-top:12px}
  .${NS}-vmod{padding:0;overflow:hidden}
  .${NS}-acts{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
  .${NS}-btn{all:unset;cursor:pointer;padding:8px 14px;border-radius:9px;font-weight:600;font-size:13px;border:1px solid var(--line);background:var(--bg)}
  .${NS}-btn:hover{background:var(--soft)}
  .${NS}-btn[disabled]{opacity:.5;pointer-events:none}
  .${NS}-ok{background:var(--ok);border-color:var(--ok);color:#fff} .${NS}-ok:hover{background:#15803d}
  .${NS}-bad{color:var(--bad)} .${NS}-badfill{background:var(--bad);border-color:var(--bad);color:#fff}
  .${NS}-pri{background:var(--a);border-color:var(--a);color:#fff} .${NS}-pri:hover{background:var(--a2)}
  .${NS}-confirm{margin-top:12px;padding:10px;border-radius:10px;background:var(--soft);border:1px solid var(--line)}
  .${NS}-confirm p{margin:0 0 8px}
  .${NS}-confirm textarea,.${NS}-counter textarea{width:100%;min-height:54px;font:inherit;padding:8px;border:1px solid var(--line);border-radius:8px;margin-bottom:8px;resize:vertical}
  .${NS}-empty{text-align:center;color:var(--mut);padding:40px 20px}
  .${NS}-err{background:#fef2f2;color:#991b1b;border:1px solid #fecaca;padding:10px;border-radius:10px;margin-bottom:12px}
  .${NS}-counter .${NS}-cols{max-height:340px;overflow:auto}
  .${NS}-pick{display:flex;gap:8px;align-items:flex-start;padding:5px 2px;border-bottom:1px dashed var(--line);cursor:pointer}
  .${NS}-pick input{margin-top:3px}
  .${NS}-pick span{display:block;font-weight:600;font-size:13px}
  .${NS}-pick small{color:var(--mut);font-size:11px}
  .${NS}-toast{position:fixed;bottom:84px;right:20px;z-index:2147483003;background:var(--fg);color:#fff;padding:10px 14px;border-radius:10px;
    box-shadow:0 8px 24px rgba(15,23,42,.25);animation:${NS}-drop .2s}
  .${NS}-list{display:flex;flex-direction:column;gap:6px;max-height:38vh;overflow:auto;padding:10px}
  .${NS}-lmod{background:#f1f5f9}
  .${NS}-list-empty{font-size:13px;color:var(--mut);padding:2px 4px}
  .${NS}-list-empty:empty{display:none}
  .${NS}-list-empty a{color:var(--a)}
  .${NS}-divider{height:1px;background:#94a3b8;margin:16px 2px 14px;opacity:.6}
  .${NS}-exp-tgl{all:unset;box-sizing:border-box;cursor:pointer;display:flex;width:100%;align-items:center;gap:8px;padding:8px 4px;
    font-size:12px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:#475569}
  .${NS}-exp-tgl span{flex:1}
  .${NS}-exp-tgl:hover{color:var(--fg)}
  .${NS}-exp-tgl.${NS}-on .${NS}-chev{transform:rotate(-135deg);margin-top:4px}
  .${NS}-exp-body{margin-top:8px}
  .${NS}-muted{color:var(--mut)}
  .${NS}-small{font-size:12px;line-height:1.5}
  .${NS}-pill-neg{background:#fef3c7;color:#92400e}
  .${NS}-sys{align-self:center;max-width:92%;text-align:center;font-size:12px;color:#475569;background:#fffbeb;border:1px dashed #fcd34d;border-radius:10px;padding:6px 10px}
  .${NS}-sys small{display:block;color:var(--mut);font-size:10px;margin-top:2px}
  .${NS}-negtop{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .${NS}-x{all:unset;cursor:pointer;width:28px;height:28px;border-radius:8px;display:grid;place-items:center;font-size:20px;line-height:1;color:#475569;border:1px solid #cbd5e1;background:#fff}
  .${NS}-x:hover{background:#fef2f2;color:var(--bad);border-color:#fecaca}
  .${NS}-neglbl{margin:10px 0 6px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#475569}
  .${NS}-chips{display:flex;flex-wrap:wrap;gap:6px}
  .${NS}-chip{display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;font-size:12px;font-weight:600}
  .${NS}-chip button{all:unset;cursor:pointer;font-size:14px;line-height:1;color:#64748b;padding:0 2px}
  .${NS}-chip button:hover{color:var(--bad)}
  .${NS}-negcard .${NS}-chat{margin:0 10px 10px}
  .${NS}-negform{border-top:1px solid var(--line)}
  .${NS}-negf select,.${NS}-negf textarea{display:block;width:100%;box-sizing:border-box;margin:0 0 8px;font:inherit;font-size:13px;padding:7px 8px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:var(--fg)}
  .${NS}-negf textarea{resize:vertical;min-height:64px}
  .${NS}-negbox{min-height:34px;align-items:center;padding:6px 8px;margin-bottom:8px;border:1px dashed #cbd5e1;border-radius:8px;background:#f8fafc}
  .${NS}-negf .${NS}-acts{margin-top:8px}
  .${NS}-negcols{margin-top:10px}
  .${NS}-negcols .${NS}-col{padding:8px;border-radius:10px}
  .${NS}-negcols .${NS}-get{background:#f0fdf4;border:1px solid #bbf7d0}
  .${NS}-negcols .${NS}-give{background:#fef2f2;border:1px solid #fecaca}
  .${NS}-negcols h4{margin:0 0 6px}
  .${NS}-negcols select{margin-bottom:6px}
  .${NS}-negcols .${NS}-negbox{margin-bottom:0;background:#fff}
  .${NS}-sys-get,.${NS}-sys-give{display:block;margin-top:3px}
  .${NS}-sys-get b{color:#15803d} .${NS}-sys-give b{color:#b91c1c}
  .${NS}-item{all:unset;box-sizing:border-box;cursor:pointer;display:block;background:var(--bg);border:1px solid #c3cdd9;border-radius:12px;padding:9px 11px;box-shadow:0 1px 2px rgba(15,23,42,.06)}
  .${NS}-item:hover{border-color:#94a3b8;background:#fff}
  .${NS}-item.${NS}-sel{border-color:var(--a);box-shadow:0 0 0 1.5px var(--a),0 0 0 5px rgba(37,99,235,.15)}
  .${NS}-irow{display:flex;align-items:center;gap:8px}
  .${NS}-irow strong{flex:1;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .${NS}-pill{font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:2px 7px;border-radius:999px;white-space:nowrap}
  .${NS}-pill-in{background:#dbeafe;color:#1d4ed8} .${NS}-pill-out{background:#1e3a8a;color:#fff} .${NS}-pill-msg{background:#ede9fe;color:#6d28d9}
  .${NS}-ihide{margin-left:auto;width:22px;height:22px;border-radius:6px;display:grid;place-items:center;font-size:16px;line-height:1;color:#64748b}
  .${NS}-ihide:hover{background:#fef2f2;color:var(--bad)}
  .${NS}-isum{font-size:12px;color:var(--mut);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .${NS}-isum b{color:var(--fg);font-weight:600}
  .${NS}-imeta{font-size:11px;color:var(--mut);white-space:nowrap}
  .${NS}-dot{width:8px;height:8px;border-radius:4px;background:var(--a);flex:none}
  .${NS}-item .${NS}-badge{font-size:11px;min-width:18px;height:18px}
  .${NS}-vbtn{all:unset;box-sizing:border-box;cursor:pointer;display:flex;width:100%;align-items:center;gap:8px;padding:12px 14px;font-size:13px;font-weight:600;color:var(--a)}
  .${NS}-vbtn:hover{background:#f8fafc}
  .${NS}-vbtn span{flex:1}
  .${NS}-chev{width:8px;height:8px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);margin:-4px 4px 0 0;transition:transform .15s}
  .${NS}-vbtn.${NS}-on .${NS}-chev{transform:rotate(-135deg);margin-top:4px}
  .${NS}-vals{padding:4px 14px 12px;border-top:1px solid var(--line);font-size:13px}
  .${NS}-vrow{display:flex;justify-content:space-between;gap:6px;padding:5px 0;border-bottom:1px dashed var(--line)}
  .${NS}-vrow span{display:block;font-weight:600}
  .${NS}-vrow small{color:var(--mut);font-size:11px}
  .${NS}-vrow b{white-space:nowrap;font-variant-numeric:tabular-nums}
  .${NS}-vrow i{color:var(--mut);font-weight:400}
  .${NS}-vals .${NS}-col{display:flex;flex-direction:column}
  .${NS}-vtot{display:flex;justify-content:space-between;padding-top:6px;margin-top:auto;font-weight:700}
  .${NS}-vtot b{font-variant-numeric:tabular-nums}
  .${NS}-vadj{margin-top:8px;font-size:12px;color:#334155}
  .${NS}-vadj small{color:var(--mut)}
  .${NS}-vbar{margin-top:10px;height:8px;border-radius:4px;background:#fecaca;overflow:hidden}
  .${NS}-vbar i{display:block;height:100%;background:var(--ok)}
  .${NS}-verdict{margin-top:6px;font-weight:700}
  .${NS}-verdict.${NS}-up{color:var(--ok)} .${NS}-verdict.${NS}-down{color:var(--bad)} .${NS}-verdict.${NS}-even{color:#334155}
  .${NS}-vfoot{margin-top:6px;font-size:11px;color:var(--mut)}
  .${NS}-vfoot a{color:var(--a)}
  .${NS}-chat{background:var(--bg);border:1px solid #c3cdd9;border-radius:12px;margin-bottom:10px;overflow:hidden;box-shadow:0 1px 2px rgba(15,23,42,.06)}
  .${NS}-chat-head{display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;color:#fff;background:#1e293b;padding:10px 14px}
  .${NS}-offers{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px;font-size:12px;color:var(--mut)}
  .${NS}-otab{all:unset;cursor:pointer;padding:3px 9px;border-radius:999px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:600}
  .${NS}-otab.${NS}-on{background:#1e293b;border-color:#1e293b;color:#fff}
  .${NS}-chat-head{flex-direction:column;align-items:flex-start}
  .${NS}-chtitle{display:flex;align-items:center;gap:8px}
  .${NS}-chat-head .${NS}-pill{font-size:9.5px}
  .${NS}-chatpick{margin:0;max-width:100%;min-width:60%;font:inherit;font-size:12px;font-weight:600;padding:4px 6px;border-radius:7px;border:1px solid #475569;background:#fff;color:#0f172a;cursor:pointer}
  .${NS}-chatnew{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 12px;background:#fffbeb;border-bottom:1px solid #fde68a;font-size:12px;font-weight:700;color:#92400e}
  .${NS}-chatnew[hidden]{display:none}
  .${NS}-newbtn{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:3px 4px 3px 10px;border-radius:999px;background:#fff;border:1px solid #f59e0b;color:#78350f;font-weight:700}
  .${NS}-newbtn b{background:#dc2626;color:#fff;border-radius:999px;font-size:10px;min-width:16px;height:16px;display:grid;place-items:center;padding:0 4px}
  .${NS}-newbtn:hover{background:#fef3c7}
  .${NS}-pulse{width:9px;height:9px;border-radius:50%;background:#dc2626;box-shadow:0 0 0 0 rgba(220,38,38,.6);animation:${NS}-pulse 1.6s infinite}
  @keyframes ${NS}-pulse{0%{box-shadow:0 0 0 0 rgba(220,38,38,.55)}70%{box-shadow:0 0 0 8px rgba(220,38,38,0)}100%{box-shadow:0 0 0 0 rgba(220,38,38,0)}}
  .${NS}-negopen{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12px;color:var(--mut);border-bottom:1px solid var(--line)}
  .${NS}-ndot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#dc2626;margin-left:6px;vertical-align:middle}
  .${NS}-chat-none{padding:14px;font-size:13px;color:var(--mut);background:var(--bg)}
  .${NS}-chatbody{padding:0 12px 12px}
  .${NS}-chat-tgl{all:unset;cursor:pointer;display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px;color:var(--a)}
  .${NS}-chat-tgl:hover{text-decoration:underline}
  .${NS}-chat-tgl .${NS}-badge{font-size:11px;min-width:18px;height:18px}
  .${NS}-thread{display:flex;flex-direction:column;gap:6px;max-height:260px;min-height:70px;overflow:auto;margin:10px 0 8px;padding:10px;
    background:#eef2f7;border:1px solid #cbd5e1;border-radius:10px;box-shadow:inset 0 1px 3px rgba(15,23,42,.06)}
  .${NS}-msg{max-width:82%;padding:7px 10px;border-radius:12px;font-size:13px;line-height:1.35;white-space:pre-wrap;word-wrap:break-word}
  .${NS}-msg small{display:block;font-size:11px;opacity:.7;margin-top:2px}
  .${NS}-msg.${NS}-them{align-self:flex-start;background:#fff;color:var(--fg);border:1px solid #dbe2ea;border-bottom-left-radius:4px}
  .${NS}-msg.${NS}-mine{align-self:flex-end;background:var(--a);color:#fff;border-bottom-right-radius:4px}
  .${NS}-msg.${NS}-fresh{box-shadow:0 0 0 2px #93c5fd}
  .${NS}-chat-empty{font-size:12px;color:var(--mut);margin:8px 0}
  .${NS}-compose{display:flex;gap:6px;align-items:flex-end}
  .${NS}-compose textarea{flex:1;min-height:38px;max-height:120px;font:inherit;font-size:13px;padding:8px;border:1px solid var(--line);border-radius:10px;resize:vertical}
  .${NS}-chat-foot{display:flex;justify-content:space-between;font-size:11px;color:var(--mut);margin-top:4px}
  @media (max-width:600px){.${NS}-drawer{width:100vw}.${NS}-fab span.${NS}-lbl{display:none}
    .${NS}-banner{left:12px;right:12px;transform:none;max-width:none;animation:none}}
  `;

  const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h13l-4-4M17 17H4l4 4"/></svg>`;

  let root, fab, drawer, body, banner;

  function mount() {
    document.head.appendChild(el(`<style id="${NS}-style">${CSS}</style>`));
    root = el(`<div class="${NS}-root"></div>`);
    fab = el(`<button class="${NS}-fab" aria-label="Trades">${ICON}<span class="${NS}-lbl">Trades</span></button>`);
    drawer = el(`<aside class="${NS}-drawer" aria-label="Trades panel">
      <div class="${NS}-head"><h2>Trades</h2><button class="${NS}-x ${NS}-refresh" title="Refresh">&#x21bb;</button><button class="${NS}-x ${NS}-close" title="Close">&times;</button></div>
      <div class="${NS}-actas-slot"></div>
      <div class="${NS}-body"></div></aside>`);
    body = drawer.querySelector(`.${NS}-body`);
    root.append(fab, drawer);
    document.body.appendChild(root);

    fab.onclick = () => toggle(true);
    drawer.querySelector(`.${NS}-close`).onclick = () => toggle(false);
    drawer.querySelector(`.${NS}-refresh`).onclick = () => refresh(true);
    document.addEventListener('keydown', (e) => e.key === 'Escape' && state.open && toggle(false));
  }

  function toggle(open) {
    state.open = open;
    drawer.classList.toggle(`${NS}-open`, open);
    if (open) {
      values.open.clear(); // the value calculator starts closed every time the panel opens
      hideBanner();
      render();
      // mark incoming as seen shortly after opening, so the highlight is visible first
      setTimeout(() => { incoming().forEach((t) => state.seen.add(t.id)); saveJSON(LS_SEEN, [...state.seen]); renderFab(); }, 1500);
    }
  }

  function toast(msg) {
    const t = el(`<div class="${NS}-toast">${esc(msg)}</div>`);
    root.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  function renderFab() {
    const offers = incoming().length, msgs = unreadTotal();
    const n = offers + msgs;
    fab.querySelector(`.${NS}-badge`)?.remove();
    const title = [offers && `${offers} offer${offers > 1 ? 's' : ''}`, msgs && `${msgs} new message${msgs > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    if (n) fab.appendChild(el(`<span class="${NS}-badge" title="${title}">${n}</span>`));
  }

  function showBanner() {
    const fresh = incoming().filter((t) => !state.seen.has(t.id));
    if (state.open) return hideBanner();
    if (!fresh.length) return showChatBanner();
    const t = fresh[0];
    const text = fresh.length === 1
      ? `<b>${esc(teamName(t.from))}</b> sent you a trade offer`
      : `You have <b>${fresh.length} new trade offers</b>`;
    hideBanner();
    banner = el(`<div class="${NS}-banner" role="status"><span>${text}</span>
      <button class="${NS}-btn ${NS}-pri">View</button><button class="${NS}-x" style="color:#cbd5e1" title="Dismiss">&times;</button></div>`);
    banner.querySelector(`.${NS}-pri`).onclick = () => toggle(true);
    banner.querySelector(`.${NS}-x`).onclick = () => {
      fresh.forEach((x) => state.seen.add(x.id));
      saveJSON(LS_SEEN, [...state.seen]);
      hideBanner();
    };
    root.appendChild(banner);
  }
  function showChatBanner() {
    const fresh = chatPartners().flatMap((id) => unreadFrom(id)).filter((m) => !state.seen.has(`c:${m.id}`));
    if (!fresh.length) return hideBanner();
    const from = fresh.at(-1).from;
    const who = new Set(fresh.map((m) => m.from));
    const text = who.size === 1
      ? `<b>${esc(teamName(from))}</b> sent you ${fresh.length === 1 ? 'a message' : `${fresh.length} messages`}`
      : `You have <b>${fresh.length} new messages</b>`;
    const dismiss = () => { fresh.forEach((m) => state.seen.add(`c:${m.id}`)); saveJSON(LS_SEEN, [...state.seen].slice(-500)); hideBanner(); };
    hideBanner();
    banner = el(`<div class="${NS}-banner" role="status"><span>${text}</span>
      <button class="${NS}-btn ${NS}-pri">View</button><button class="${NS}-x" style="color:#cbd5e1" title="Dismiss">&times;</button></div>`);
    banner.querySelector(`.${NS}-pri`).onclick = () => { dismiss(); openChat(from); };
    banner.querySelector(`.${NS}-x`).onclick = dismiss;
    root.appendChild(banner);
  }
  function hideBanner() { banner?.remove(); banner = null; }

  // ---------- negotiations ----------
  // A negotiation is a private chat about some of the other team's players. It lives in
  // MFL's League Chat like every other message, marked with plain text that still reads
  // fine on MFL's own chat page:
  //   [Negotiation] Get: Name (POS); Name (POS)   starts it: the sender gets these (the other team's players)
  //   [Negotiation+] Give: Name (POS)              the sender's own players; long lists continue the same way
  //   [Negotiation closed]                         wraps it up
  // Get/Give are from the sender's side. A line with no label (older format) counts as Get.
  // Both teams' panels read the same messages, so both see it open or closed. One per pair
  // of teams: starting a new one closes the old one.
  const NEG_OPEN = '[Negotiation]', NEG_MORE = '[Negotiation+]', NEG_CLOSE = '[Negotiation closed]';
  const NEG_MAX = 1000; // a negotiation message is sent as several chat messages
  const negKind = (t) => (t.startsWith(NEG_CLOSE) ? 'close' : t.startsWith(NEG_MORE) ? 'more' : t.startsWith(NEG_OPEN) ? 'open' : '');
  // -> { side: 'get' | 'give' | null, names }
  function negLine(t, k) {
    let rest = t.slice((k === 'more' ? NEG_MORE : NEG_OPEN).length).trim();
    const m = rest.match(/^(get|give):\s*/i);
    if (m) rest = rest.slice(m[0].length);
    return { side: m ? m[1].toLowerCase() : null, names: rest.split(';').map((x) => x.trim()).filter(Boolean) };
  }
  // All negotiations in a thread, oldest first: { id, by, ts, get, give, open, closedTs }.
  function negotiations(other) {
    const out = [];
    let n = null, side = 'get';
    for (const m of thread(other)) {
      const k = negKind(m.text);
      if (k === 'open') {
        const l = negLine(m.text, k);
        side = l.side || 'get';
        n = { id: m.id, by: m.from, ts: m.ts, get: [], give: [], open: true, closedTs: 0 };
        n[side].push(...l.names);
        out.push(n);
      } else if (k === 'more' && n?.open && n.by === m.from) {
        const l = negLine(m.text, k);
        side = l.side || side;
        n[side].push(...l.names);
      } else if (k === 'close') {
        if (n?.open) { n.open = false; n.closedTs = m.ts; } else out.push((n = { get: [], give: [], open: false, closedTs: m.ts }));
      }
    }
    return out;
  }
  const negotiation = (other) => negotiations(other).at(-1) || null;
  // From my side: what I'd get and give.
  const negSides = (n) => (n.by === state.me ? { get: n.get, give: n.give } : { get: n.give, give: n.get });
  const negOpen = (other) => { const n = negotiation(other); return n?.open ? n : null; };

  // Split text into chat-sized parts at spaces.
  function splitText(text, max = CHAT_MAX) {
    const parts = [];
    let rest = text.trim();
    while (rest.length > max) {
      let cut = rest.lastIndexOf(' ', max);
      if (cut < max / 2) cut = max;
      parts.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) parts.push(rest);
    return parts;
  }
  // Marker messages for a new negotiation: each one labeled Get or Give, all under 200 characters.
  function negMarkers(get, give) {
    const out = [];
    for (const [label, names] of [['Get', get], ['Give', give]]) {
      if (!names.length) continue;
      let cur = '';
      for (const nm of names) {
        const head = `${out.length || cur ? NEG_MORE : NEG_OPEN} ${label}:`;
        if (!cur) cur = `${head} ${nm}`;
        else if (`${cur}; ${nm}`.length > CHAT_MAX) { out.push(cur); cur = `${NEG_MORE} ${label}: ${nm}`; }
        else cur += `; ${nm}`;
      }
      out.push(cur);
    }
    return out;
  }
  // Several chat messages in order, then one email (not one per part).
  async function sendParts(other, parts) {
    if (parts.some((x) => /^:clear:/i.test(x))) throw new Error("that command isn't allowed here");
    for (let i = 0; i < parts.length; i++) {
      if (i) await new Promise((r) => setTimeout(r, 1100)); // MFL times messages to the second: keep them in order
      await sendChat(other, parts[i], null, { email: false });
    }
    emailChat(other, null);
  }

  // ---------- chat UI ----------
  const BUBBLE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
  const msgTime = (ts) => new Date(ts * 1000).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });

  // The chat's tag says what the thread with this team is right now.
  function tagHTML(it) {
    if (!it) return '';
    if (it.trade) {
      const inc = it.trade.to === state.me;
      return `<span class="${NS}-pill ${inc ? `${NS}-pill-in` : `${NS}-pill-out`}">${inc ? 'Offer from' : 'Offer to'}</span>`;
    }
    return it.neg ? `<span class="${NS}-pill ${NS}-pill-neg">Negotiation</span>` : `<span class="${NS}-pill ${NS}-pill-msg">Message</span>`;
  }
  const otherTeams = () => Object.keys(state.franchises).filter((id) => id !== state.me)
    .sort((a, b) => teamName(a).localeCompare(teamName(b)));
  const pickLabel = (id) => { const u = unreadFrom(id).length; return `${u ? '\u25CF ' : ''}${teamName(id)}${u ? ` (${u} new)` : ''}`; };
  // Stacked and left-aligned: title, team picker, then the thread's tag.
  const chatHeadHTML = (other, it) => `<div class="${NS}-chtitle">${BUBBLE}<span>Private Trade Chat</span></div>
    <select class="${NS}-chatpick" aria-label="Chat with"><option value="">${other ? 'Chat with&hellip;' : 'Pick a team&hellip;'}</option>
      ${otherTeams().map((id) => `<option value="${esc(id)}" ${id === other ? 'selected' : ''}>${esc(pickLabel(id))}</option>`).join('')}</select>${tagHTML(it)}`;
  function threadHTML(other) {
    const msgs = thread(other);
    if (!msgs.length) return `<div class="${NS}-chat-empty">No messages yet. Only your two teams see these on MFL.</div>`;
    const since = readUpTo(other);
    const negs = new Map(negotiations(other).filter((n) => n.id).map((n) => [n.id, n]));
    return msgs.slice(-40).map((m) => {
      const mine = m.from === state.me;
      const k = negKind(m.text);
      if (k === 'more') return ''; // shown with the start notice
      if (k) {
        const who = mine ? 'You' : esc(teamName(m.from));
        const n = negs.get(m.id);
        let what = `${who} closed the negotiation`;
        if (k === 'open') {
          const sd = n ? negSides(n) : { get: [], give: [] };
          what = `${who} started a negotiation`
            + (sd.get.length ? `<span class="${NS}-sys-get">Interested in: <b>${esc(sd.get.join(', '))}</b></span>` : '')
            + (sd.give.length ? `<span class="${NS}-sys-give">Available assets: <b>${esc(sd.give.join(', '))}</b></span>` : '');
        }
        return `<div class="${NS}-sys">${what}<small>${esc(msgTime(m.ts))}</small></div>`;
      }
      const fresh = !mine && m.ts > since;
      return `<div class="${NS}-msg ${mine ? `${NS}-mine` : `${NS}-them`} ${fresh ? `${NS}-fresh` : ''}">${esc(m.text)}<small>${mine ? 'You' : esc(teamName(m.from))} &middot; ${esc(msgTime(m.ts))}</small></div>`;
    }).join('');
  }
  function composeHTML(other, long) {
    if (chatBlocked()) {
      return `<div class="${NS}-chat-empty">Dev mode: chat would post as the commissioner. Use MFL's <b>Become Owner</b> to test chat as a team.</div>`;
    }
    const max = long ? NEG_MAX : CHAT_MAX;
    return `<div class="${NS}-compose"><textarea maxlength="${max}" rows="1" placeholder="Message ${esc(teamName(other))}"></textarea>
      <button class="${NS}-btn ${NS}-pri" data-send>Send</button></div>
      <div class="${NS}-chat-foot"><span>Enter to send${long ? ' &middot; long messages go in parts' : ''}</span><span data-count>0/${max}</span></div>`;
  }
  const chatHTML = (other, long, it) => `<div class="${NS}-chat" data-other="${esc(other)}" ${long ? 'data-long="1"' : ''}>
      <div class="${NS}-chat-head">${chatHeadHTML(other, it)}</div><div class="${NS}-chatnew"></div><div class="${NS}-chatbody"></div></div>`;

  // Unread messages from teams you aren't looking at: a strip of buttons in the chat,
  // and a dot plus count on the team in the picker.
  function paintChatNav() {
    const card = body.querySelector(`.${NS}-chatcard`);
    if (!card) return;
    const cur = card.querySelector(`.${NS}-chat`)?.dataset.other || '';
    const pick = card.querySelector(`.${NS}-chatpick`);
    if (pick && document.activeElement !== pick) {
      for (const o of pick.options) if (o.value) o.textContent = pickLabel(o.value);
    }
    body.querySelectorAll('[data-negsel]').forEach((b) => {
      const has = !!b.querySelector(`.${NS}-ndot`), want = !!unreadFrom(b.dataset.negsel).length;
      if (want && !has) b.insertAdjacentHTML('beforeend', `<i class="${NS}-ndot"></i>`);
      if (!want && has) b.querySelector(`.${NS}-ndot`).remove();
    });
    const strip = card.querySelector(`.${NS}-chatnew`);
    if (!strip) return;
    const fresh = otherTeams().filter((id) => id !== cur && unreadFrom(id).length);
    strip.innerHTML = fresh.length ? `<span class="${NS}-pulse"></span><span>New from</span>${fresh.map((id) =>
      `<button class="${NS}-newbtn" data-chatto="${esc(id)}">${esc(teamName(id))}<b>${unreadFrom(id).length}</b></button>`).join('')}` : '';
    strip.hidden = !fresh.length;
    strip.querySelectorAll('[data-chatto]').forEach((b) => (b.onclick = () => chatWith(b.dataset.chatto)));
  }
  // Show the one thread with a team: its trade, negotiation or plain messages.
  function chatWith(id) {
    const key = listItems().find((it) => it.other === id)?.key || `c:${id}`;
    select(key, true);
  }

  function paintChat(div, trade) {
    const other = div.dataset.other;
    const cb = div.querySelector(`.${NS}-chatbody`);
    if (!cb.querySelector(`.${NS}-thread`)) {
      cb.innerHTML = `<div class="${NS}-thread"></div>${composeHTML(other, !!div.dataset.long)}`;
      wireCompose(div, other, trade);
    }
    const th = cb.querySelector(`.${NS}-thread`);
    const atBottom = th.scrollHeight - th.scrollTop - th.clientHeight < 40;
    th.innerHTML = threadHTML(other);
    if (atBottom || !th.dataset.painted) th.scrollTop = th.scrollHeight;
    th.dataset.painted = '1';
    // Highlight what was new on this paint, then count it as read.
    if (state.open && unreadFrom(other).length) { markRead(other); renderFab(); paintList(); paintChatNav(); }
  }

  const wireChat = (div, trade) => paintChat(div, trade);

  function wireCompose(div, other, trade) {
    const ta = div.querySelector('textarea');
    if (!ta) return;
    const count = div.querySelector('[data-count]');
    const btn = div.querySelector('[data-send]');
    const long = !!div.dataset.long, max = long ? NEG_MAX : CHAT_MAX;
    ta.oninput = () => {
      const n = splitText(ta.value).length;
      count.textContent = `${ta.value.length}/${max}${long && n > 1 ? ` (${n} messages)` : ''}`;
    };
    const send = async () => {
      const text = ta.value.trim().replace(/\s+/g, ' ');
      if (!text) return;
      if (/^:clear:/i.test(text)) return toast("That command isn't allowed here");
      btn.disabled = ta.disabled = true;
      try {
        if (long) await sendParts(other, splitText(text.slice(0, NEG_MAX)));
        else await sendChat(other, text.slice(0, CHAT_MAX), trade);
        ta.value = '';
        ta.oninput();
      } catch (e) {
        toast(`Message not sent: ${e.message}`);
      } finally {
        btn.disabled = ta.disabled = false;
        updateChats();
        ta.focus();
      }
    };
    btn.onclick = send;
    ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  }

  // Repaint chats in place (keeps whatever the owner is typing), and the badge.
  function updateChats() {
    renderFab();
    if (!state.open) return;
    paintList();
    body.querySelectorAll(`.${NS}-lastact`).forEach((b) => {
      const t = state.trades.find((x) => x.id === b.dataset.tid);
      if (t) b.textContent = sinceText(lastActivity(t));
    });
    body.querySelectorAll(`.${NS}-chat`).forEach((div) => {
      const card = div.closest(`.${NS}-card`);
      paintChat(div, state.trades.find((x) => x.id === card?.dataset.id));
    });
    paintChatNav();
  }

  // Open the panel on a conversation: the newest trade with that team, or the chat on its own.
  function openChat(other) {
    const t = state.trades.find((x) => x.from === other || x.to === other);
    state.selected = t ? `t:${t.id}` : `c:${other}`;
    toggle(true);
    const div = body.querySelector(`.${NS}-chat[data-other="${other}"]`);
    if (div) { div.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); div.querySelector('textarea')?.focus(); }
  }

  // Conversations with recent messages but no pending trade between the two teams.
  function chatOnlyPartners() {
    const week = Date.now() / 1000 - 7 * 86400;
    const withTrade = new Set(state.trades.map((t) => (t.from === state.me ? t.to : t.from)));
    return chatPartners().filter((id) => {
      if (withTrade.has(id)) return false;
      if (state.selected === `c:${id}` || state.selected === `n:${id}`) return true;
      const n = negotiation(id);
      if (n?.open) return true;
      // A closed negotiation, or clearing a Message entry, wraps the conversation up
      // until someone writes again.
      const after = Math.max(n ? n.closedTs : 0, hiddenAt(id));
      return thread(id).some((m) => m.ts > after && !negKind(m.text) && m.ts > week) || unreadFrom(id).some((m) => m.ts > after);
    });
  }

  // ---------- trade values (FantasyCalc) ----------
  // Dynasty values from FantasyCalc's free public API, loaded only when an owner opens
  // the calculator on a trade. Draft picks get Early/Mid/Late from MFL's Power Rank page:
  // the pick's original owner's projected draft slot (worst team = pick 1).
  const VCFG = Object.assign({ isDynasty: true, numQbs: 1, numTeams: 12, ppr: 1 }, CFG.values || {});
  const values = { byMfl: null, picks: null, ranks: null, loading: null, open: new Set() };
  const CHART = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>`;

  function loadValues() {
    if (values.byMfl) return Promise.resolve();
    if (values.loading) return values.loading;
    values.loading = (async () => {
      const qs = new URLSearchParams({ isDynasty: VCFG.isDynasty, numQbs: VCFG.numQbs, numTeams: VCFG.numTeams, ppr: VCFG.ppr });
      const key = `${NS}:fc:${qs}`;
      let list = null;
      try { const c = JSON.parse(sessionStorage.getItem(key)); if (c && Date.now() - c.t < 20 * 60e3) list = c.d; } catch {}
      if (!list) {
        const r = await fetch(`https://api.fantasycalc.com/values/current?${qs}`, { credentials: 'omit' });
        if (!r.ok) throw new Error(`FantasyCalc: HTTP ${r.status}`);
        list = (await r.json()).map((x) => ({ mfl: String(x.player.mflId || ''), name: x.player.name, pos: x.player.position, age: x.player.maybeAge, value: x.value }));
        try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d: list })); } catch {}
      }
      values.ranks = await loadPowerRanks().catch(() => null);
      values.picks = new Map(list.filter((x) => x.pos === 'PICK').map((x) => [x.name.toLowerCase(), x]));
      values.byMfl = new Map(list.filter((x) => x.pos !== 'PICK' && x.mfl).map((x) => [x.mfl, x]));
    })().finally(() => { values.loading = null; });
    return values.loading;
  }

  // MFL's Power Rank report (options O=101), best team first.
  async function loadPowerRanks() {
    const r = await fetch(`/${YEAR}/options?L=${LEAGUE}&O=101&SORT=PWR`, { credentials: 'include' });
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const order = [];
    for (const a of doc.querySelectorAll('table.report a[class*="franchise_"]')) {
      const fid = (a.className.match(/franchise_(\d{4})/) || [])[1];
      if (fid && !order.includes(fid)) order.push(fid);
    }
    return order.length ? order : null;
  }

  // Draft slot 1..n -> Early / Mid / Late (thirds of the league; 1-4, 5-8, 9-12 for 12 teams).
  function tierForSlot(slot, n) {
    const third = Math.ceil(n / 3);
    return slot <= third ? 'Early' : slot <= third * 2 ? 'Mid' : 'Late';
  }
  function tierForTeam(fid) {
    const order = values.ranks;
    if (!order || !order.includes(fid)) return null;
    const slot = order.length - order.indexOf(fid); // power rank #1 picks last
    return tierForSlot(slot, order.length);
  }

  function pickValue(year, round, tier) {
    const base = `${year} ${ordinal(round)}`.toLowerCase();
    const hit = (tier && values.picks.get(`${base} (${tier.toLowerCase()})`)) || values.picks.get(base);
    return hit || null;
  }

  // -> { name, sub, value|null }
  function assetValue(a) {
    let m;
    if ((m = a.match(/^FP_(\d{4})_(\d{4})_(\d+)$/))) {
      const tier = tierForTeam(m[1]);
      const hit = pickValue(m[2], +m[3], tier);
      const exact = hit && /\((early|mid|late)\)/i.test(hit.name);
      return { name: `${m[2]} ${ordinal(+m[3])} round`, value: hit ? hit.value : null,
        sub: `${teamName(m[1])}'s pick${exact ? ` · ${tier}` : ''}` };
    }
    if ((m = a.match(/^DP_(\d+)_(\d+)$/))) {
      const tier = tierForSlot(+m[2] + 1, Object.keys(state.franchises).length || 12);
      const hit = pickValue(YEAR, +m[1] + 1, tier);
      return { name: assetLabel(a).main, value: hit ? hit.value : null, sub: `Draft pick · ${tier}` };
    }
    if (/^BB_/.test(a)) return { name: assetLabel(a).main, value: null, sub: 'Blind-bid dollars' };
    const v = values.byMfl.get(a), l = assetLabel(a);
    return { name: l.main, value: v ? v.value : null,
      sub: [l.sub, v && v.age ? `age ${Math.floor(v.age)}` : ''].filter(Boolean).join(' · ') };
  }

  // Extra pieces in an uneven trade count half, so a 3-for-1 doesn't look better than it is.
  function sideTotals(list, otherCount) {
    const vals = list.map((x) => x.value || 0).sort((a, b) => b - a);
    const raw = vals.reduce((n, v) => n + v, 0);
    const adj = vals.reduce((n, v, i) => n + (i < otherCount ? v : v / 2), 0);
    return { raw, adj: Math.round(adj) };
  }

  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  function valuesHTML(t) {
    const inc = t.to === state.me;
    const get = (inc ? t.giveUp : t.receive).map(assetValue);
    const give = (inc ? t.receive : t.giveUp).map(assetValue);
    const g = sideTotals(get, give.length), v = sideTotals(give, get.length);
    const uneven = get.length !== give.length;
    const a = uneven ? g.adj : g.raw, b = uneven ? v.adj : v.raw;
    const diff = a - b, pct = Math.max(a, b) ? Math.round((Math.abs(diff) / Math.max(a, b)) * 100) : 0;
    const share = a + b ? Math.round((a / (a + b)) * 100) : 50;
    const verdict = !a && !b ? 'No values for these players'
      : pct <= 5 ? `Fair trade (within ${pct}%)`
      : diff > 0 ? `You gain +${fmt(diff)} (+${pct}%)` : `You give up ${fmt(-diff)} more (-${pct}%)`;
    const vcls = !a && !b || pct <= 5 ? `${NS}-even` : diff > 0 ? `${NS}-up` : `${NS}-down`;
    const rows = (list) => list.map((x) => `<div class="${NS}-vrow"><div><span>${esc(x.name)}</span>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>
      <b>${x.value == null ? '<i>n/a</i>' : fmt(x.value)}</b></div>`).join('') || `<div class="${NS}-vrow ${NS}-muted"><div><span>Nothing</span></div><b></b></div>`;
    const fmtTxt = `${VCFG.isDynasty ? 'Dynasty' : 'Redraft'}, ${VCFG.numQbs === 2 ? 'Superflex' : '1 QB'}, ${VCFG.numTeams} teams, ${VCFG.ppr ? `${VCFG.ppr} PPR` : 'standard'}`;
    return `<div class="${NS}-vals">
      <div class="${NS}-cols">
        <div class="${NS}-col ${NS}-get"><h4>You get</h4>${rows(get)}
          <div class="${NS}-vtot"><span>Total value</span><b>${fmt(g.raw)}</b></div></div>
        <div class="${NS}-col ${NS}-give"><h4>You give</h4>${rows(give)}
          <div class="${NS}-vtot"><span>Total value</span><b>${fmt(v.raw)}</b></div></div>
      </div>
      ${uneven ? `<div class="${NS}-vadj">Adjusted for ${get.length}-for-${give.length}: <b>${fmt(g.adj)}</b> vs <b>${fmt(v.adj)}</b> <small>(extra pieces count half)</small></div>` : ''}
      <div class="${NS}-vbar"><i style="width:${share}%"></i></div>
      <div class="${NS}-verdict ${vcls}">${esc(verdict)}</div>
      <div class="${NS}-vfoot">Values from <a href="https://fantasycalc.com/trade-calculator" target="_blank" rel="noopener">FantasyCalc</a> (${esc(fmtTxt)}).
        ${values.ranks ? 'Pick Early/Mid/Late from MFL Power Rank.' : 'Power Rank unavailable, so picks use the round average.'}</div>
    </div>`;
  }

  async function paintValues(card, t) {
    const slot = card.querySelector(`.${NS}-vslot`);
    if (!slot) return;
    if (!values.open.has(t.id)) { slot.innerHTML = ''; return; }
    if (!values.byMfl) slot.innerHTML = `<div class="${NS}-vals ${NS}-muted">Loading trade values...</div>`;
    try {
      await loadValues();
      if (values.open.has(t.id)) slot.innerHTML = valuesHTML(t);
    } catch (e) {
      slot.innerHTML = `<div class="${NS}-err">Couldn't load trade values: ${esc(e.message)}</div>`;
    }
  }

  // ---------- Active Trades list (top) ----------
  const otherOf = (t) => (t.to === state.me ? t.from : t.to);
  // One entry per team. An open trade wins (Trade Activity); otherwise an open
  // negotiation, otherwise plain messages (both under Conversations). Several trades
  // with one team share one entry: the selected one, else a new offer, else the newest.
  function listItems() {
    const byTeam = new Map();
    for (const t of state.trades) {
      const o = otherOf(t);
      if (!byTeam.has(o)) byTeam.set(o, []);
      byTeam.get(o).push(t);
    }
    const tradeItems = [...byTeam].map(([other, ts]) => {
      ts.sort((a, b) => b.timestamp - a.timestamp);
      const t = ts.find((x) => state.selected === `t:${x.id}`)
        || ts.find((x) => x.to === state.me && !state.seen.has(x.id)) || ts[0];
      return { key: `t:${t.id}`, trade: t, other, trades: ts, neg: negOpen(other) };
    });
    const items = [
      ...tradeItems,
      ...chatOnlyPartners().map((id) => { const n = negOpen(id); return { key: `${n ? 'n' : 'c'}:${id}`, other: id, neg: n }; }),
    ];
    const sel = state.selected;
    if (sel?.startsWith('c:') && !items.some((it) => it.other === sel.slice(2))) items.push({ key: sel, other: sel.slice(2) });
    return items;
  }
  const selectedOther = () => {
    const k = state.selected;
    if (!k) return null;
    if (!k.startsWith('t:')) return k.slice(2);
    const t = state.trades.find((x) => x.id === k.slice(2));
    return t ? otherOf(t) : null;
  }
  const names = (ids) => ids.map((a) => assetLabel(a).main).join(', ') || 'Nothing';
  function itemHTML(it) {
    const unread = unreadFrom(it.other).length;
    const badge = unread ? `<span class="${NS}-badge" title="${unread} new message${unread > 1 ? 's' : ''}">${unread}</span>` : '';
    const sel = state.selected === it.key ? `${NS}-sel` : '';
    if (!it.trade) {
      const last = thread(it.other).filter((m) => !negKind(m.text)).at(-1);
      const sd = it.neg && negSides(it.neg);
      const sum = it.neg ? [sd.get.length && `Interested in ${sd.get.join(', ')}`, sd.give.length && `Available ${sd.give.join(', ')}`].filter(Boolean).join(' · ')
        : last ? last.text : '';
      return `<button class="${NS}-item ${sel}" data-key="${esc(it.key)}">
        <div class="${NS}-irow"><span class="${NS}-pill ${it.neg ? `${NS}-pill-neg` : `${NS}-pill-msg`}">${it.neg ? 'Negotiation' : 'Message'}</span><strong>${esc(teamName(it.other))}</strong>${badge}${it.neg ? ''
          : `<span class="${NS}-ihide" role="button" tabindex="0" data-hide="${esc(it.other)}" title="Clear from the list (comes back if someone writes)" aria-label="Clear from the list">&times;</span>`}</div>
        <div class="${NS}-isum">${esc(sum)}</div></button>`;
    }
    const t = it.trade, inc = t.to === state.me;
    const get = inc ? t.giveUp : t.receive, give = inc ? t.receive : t.giveUp;
    const isNew = inc && !state.seen.has(t.id);
    return `<button class="${NS}-item ${sel}" data-key="${esc(it.key)}">
      <div class="${NS}-irow">${isNew ? `<span class="${NS}-dot" title="New"></span>` : ''}
        <span class="${NS}-pill ${inc ? `${NS}-pill-in` : `${NS}-pill-out`}">${inc ? 'Offer from' : 'Offer to'}</span>
        ${it.neg ? `<span class="${NS}-pill ${NS}-pill-neg">Negotiation</span>` : ''}
        <strong>${esc(teamName(it.other))}</strong>${badge}<span class="${NS}-imeta">${it.trades.length > 1 ? `${it.trades.length} offers &middot; ` : ''}${esc(timeLeft(t.expires).replace('expires in ', ''))}</span></div>
      <div class="${NS}-isum">Get <b>${esc(names(get))}</b> &middot; Give <b>${esc(names(give))}</b></div></button>`;
  }
  function paintList() {
    const list = body.querySelector(`.${NS}-list`);
    if (!list) return;
    const items = listItems();
    // Two lists: open trades, and conversations with teams you have no open trade with.
    for (const el of body.querySelectorAll(`.${NS}-list`)) {
      const mine = items.filter((it) => (el.dataset.kind === 't') === !!it.trade);
      el.innerHTML = mine.map(itemHTML).join('') || `<div class="${NS}-list-empty">${el.dataset.kind === 't'
        ? `No pending trades. <a href="/${YEAR}/options?L=${LEAGUE}&O=05">Propose a trade on MFL</a>` : 'No conversations yet.'}</div>`;
      el.querySelectorAll(`.${NS}-item`).forEach((b) => (b.onclick = (e) => {
        const h = e.target.closest('[data-hide]');
        if (!h) return select(b.dataset.key);
        e.stopPropagation();
        // Hide up to the newest message (MFL's clock, not this computer's).
        chatHidden[`${state.me}:${h.dataset.hide}`] = Math.max(0, ...thread(h.dataset.hide).map((m) => m.ts));
        saveJSON(LS_CHATHIDE, chatHidden);
        if (state.selected === `c:${h.dataset.hide}`) state.selected = null;
        render(true);
      }));
      const head = body.querySelector(`.${NS}-sec-count[data-kind="${el.dataset.kind}"]`);
      if (head) head.textContent = mine.length;
    }
  }
  function select(key, toChat = false) {
    if (state.selected !== key) { state.selected = key; render(true); }
    const to = toChat ? `.${NS}-chatcard` : key.startsWith('n:') ? `.${NS}-negcard` : null;
    if (to) body.querySelector(to)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function renderActAs() {
    const slot = drawer.querySelector(`.${NS}-actas-slot`);
    if (!(state.isCommish && CFG.devImpersonate)) { slot.innerHTML = ''; return; }
    const opts = Object.keys(state.franchises).sort()
      .map((id) => `<option value="${id}" ${id === state.me ? 'selected' : ''}>${esc(teamName(id))}</option>`).join('');
    slot.innerHTML = `<div class="${NS}-actas">Dev mode &middot; acting as <select>${opts}</select></div>`;
    slot.querySelector('select').onchange = (e) => {
      state.me = e.target.value;
      state.selected = null;
      localStorage.setItem(LS_ACTAS, state.me);
      refresh(true);
    };
  }

  const lastActivity = (t) => {
    const other = t.to === state.me ? t.from : t.to;
    return Math.max(t.timestamp || 0, ...thread(other).map((m) => m.ts));
  };
  const sinceText = (ts) => {
    const s = Math.max(0, Date.now() / 1000 - ts);
    return `${Math.floor(s / 86400)}D, ${Math.floor((s % 86400) / 3600)}H`;
  };

  function cardHTML(t) {
    const inc = t.to === state.me;
    const other = inc ? t.from : t.to;
    // From my side: incoming → I get their giveUp; outgoing → I get what I asked to receive.
    const get = inc ? t.giveUp : t.receive;
    const give = inc ? t.receive : t.giveUp;
    const acts = inc
      ? `<button class="${NS}-btn ${NS}-ok" data-act="accept">Accept</button>
         <button class="${NS}-btn ${NS}-bad" data-act="reject">Decline</button>
         <button class="${NS}-btn" data-act="counter">Counter</button>`
      : `<button class="${NS}-btn ${NS}-bad" data-act="revoke">Withdraw offer</button>`;
    const left = timeLeft(t.expires);
    // The detail is a stack of separate modules: header, the deal, value calculator,
    // actions, chat. data-id stays on the wrapper for the action code.
    return `<div class="${NS}-card ${NS}-detail" data-id="${esc(t.id)}">
      <div class="${NS}-mod">
        <div class="${NS}-mod-h">Trade Details</div>
        <div class="${NS}-mod-b ${NS}-dhead">
          <div class="${NS}-dwho">${inc ? 'Offer from' : 'Offer to'} <b>${esc(teamName(other))}</b></div>
          <div class="${NS}-meta">Sent ${esc(ago(t.timestamp))}${left ? ` <span class="${NS}-mdot"></span> ${esc(left)}` : ''}</div>
          <div class="${NS}-meta">Time since last activity: <b class="${NS}-lastact" data-tid="${esc(t.id)}">${esc(sinceText(lastActivity(t)))}</b></div>
          ${(() => {
            const sibs = state.trades.filter((x) => otherOf(x) === other).sort((a, b) => b.timestamp - a.timestamp);
            if (sibs.length < 2) return '';
            return `<div class="${NS}-offers"><span>${sibs.length} offers with this team:</span>${sibs.map((x, i) =>
              `<button class="${NS}-otab ${x.id === t.id ? `${NS}-on` : ''}" data-pickt="${esc(x.id)}">${x.to === state.me ? 'From them' : 'From you'} &middot; ${esc(ago(x.timestamp))}</button>`).join('')}</div>`;
          })()}
          <div class="${NS}-acts ${NS}-dacts">${acts}</div>
          <div class="${NS}-slot"></div>
        </div>
      </div>
      <div class="${NS}-mod">
        <div class="${NS}-mod-h">The Deal</div>
        <div class="${NS}-mod-b">
        <div class="${NS}-cols">
          <div class="${NS}-col ${NS}-get"><h4>You get</h4><ul>${assetList(get)}</ul></div>
          <div class="${NS}-col ${NS}-give"><h4>You give</h4><ul>${assetList(give)}</ul></div>
        </div>
        ${t.comments ? `<div class="${NS}-note"><b>Trade comment</b>&ldquo;${esc(t.comments)}&rdquo;</div>` : ''}
        </div>
      </div>
      <div class="${NS}-mod ${NS}-vmod">
        <button class="${NS}-vbtn ${values.open.has(t.id) ? `${NS}-on` : ''}" data-values>${CHART}<span>${values.open.has(t.id) ? 'Hide' : 'See'} trade value calculator</span><i class="${NS}-chev"></i></button>
        <div class="${NS}-vslot"></div>
      </div>
    </div>`;
  }

  // ---------- collapsible sections: Trade Activity (open) and Negotiations (closed) ----------
  const SECTIONS = { ta: 'taOpen', neg: 'expOpen' };
  const secOpen = (key) => (key === 'ta' ? state.taOpen !== false : !!state.expOpen);
  function sectionHTML(key, title, inner) {
    const open = secOpen(key);
    return `<div class="${NS}-exp">
        <button class="${NS}-exp-tgl ${open ? `${NS}-on` : ''}" data-sec="${key}"><span>${title}</span><i class="${NS}-chev"></i></button>
        <div class="${NS}-exp-body" ${open ? '' : 'hidden'}>${inner}</div>
      </div>`;
  }
  function negModuleHTML() {
    const open = otherTeams().filter((id) => negOpen(id));
    const cur = selectedOther();
    const list = open.length ? `<div class="${NS}-mod-b ${NS}-negopen"><span>Open with</span>${open.map((id) =>
      `<button class="${NS}-otab ${id === cur ? `${NS}-on` : ''}" data-negsel="${esc(id)}">${esc(teamName(id))}${unreadFrom(id).length ? '<i class="' + NS + '-ndot"></i>' : ''}</button>`).join('')}</div>` : '';
    return `<div class="${NS}-mod ${NS}-negmod"><div class="${NS}-mod-h"><span>Negotiations (${open.length})</span></div>
        ${list}
        ${negSectionHTML()}
        <div class="${NS}-negform"></div></div>`;
  }
  const negOpenCount = () => otherTeams().filter((id) => negOpen(id)).length;
  function negSectionHTML() {
    const other = selectedOther();
    const n = other && negOpen(other);
    if (!n) {
      return `<div class="${NS}-mod-b ${NS}-muted ${NS}-small">Talk through a deal before anyone sends an offer.
        ${negOpenCount() ? 'Pick an open one above, or start a new one below.' : 'Start one below.'}</div>`;
    }
    const by = n.by === state.me ? 'You' : teamName(n.by);
    const sd = negSides(n);
    const chips = (xs) => xs.map((x) => `<span class="${NS}-chip">${esc(x)}</span>`).join('') || `<span class="${NS}-muted ${NS}-small">Nothing yet</span>`;
    return `<div class="${NS}-negcard" data-other="${esc(other)}">
      <div class="${NS}-mod-b ${NS}-dhead">
        <div class="${NS}-negtop"><div class="${NS}-dwho">With <b>${esc(teamName(other))}</b></div>
          <button class="${NS}-x" data-negclose title="Close this negotiation" aria-label="Close this negotiation">&times;</button></div>
        <div class="${NS}-meta">Started by ${esc(by)} &middot; ${esc(ago(n.ts))}</div>
        <div class="${NS}-cols ${NS}-negcols">
          <div class="${NS}-col ${NS}-get"><h4>Interested in</h4><div class="${NS}-chips">${chips(sd.get)}</div></div>
          <div class="${NS}-col ${NS}-give"><h4>Available assets</h4><div class="${NS}-chips">${chips(sd.give)}</div></div>
        </div>
        <div class="${NS}-slot"></div>
      </div>
    </div>`;
  }

  // The "start a negotiation" form. Its contents live in state.negDraft, so a redraw keeps them.
  const negState = { rosters: null, loading: null };
  async function negRoster(fid) {
    if (!negState.rosters) {
      negState.loading = negState.loading || loadAssets().then((a) => { negState.rosters = a; })
        .finally(() => { negState.loading = null; });
      await negState.loading;
    }
    const ids = negState.rosters[fid] || [];
    await loadPlayers(ids);
    return ids;
  }
  const negLabel = (id) => {
    const l = assetLabel(id), m = id.match(/^FP_(\d{4})_/);
    if (m) return `${l.main} pick (${teamName(m[1]).replace(/[;()]/g, '')})`;
    if (id.startsWith('DP_')) return `${l.main} (pick)`;
    return `${l.main.replace(/;/g, ',')}${l.sub ? ` (${l.sub.split(' · ')[0]})` : ''}`;
  };

  async function paintNegForm() {
    const box = body.querySelector(`.${NS}-negform`);
    if (!box) return;
    const d = (state.negDraft = state.negDraft || { team: '', get: [], give: [], text: '' });
    if (chatBlocked()) {
      box.innerHTML = `<div class="${NS}-mod-b ${NS}-muted ${NS}-small">Dev mode: negotiations would post as the commissioner.</div>`;
      return;
    }
    if (!d.formOpen) {
      box.innerHTML = `<div class="${NS}-mod-b ${NS}-negnew"><button class="${NS}-btn" data-negnew>+ Start a trade chat</button></div>`;
      box.querySelector('[data-negnew]').onclick = () => { d.formOpen = true; paintNegForm(); };
      return;
    }
    const teams = Object.keys(state.franchises).filter((id) => id !== state.me).sort((a, b) => teamName(a).localeCompare(teamName(b)));
    let theirs = [], mine = [], loading = false;
    if (negState.rosters) {
      mine = await negRoster(state.me);
      if (d.team) theirs = await negRoster(d.team);
    } else {
      loading = true;
      negRoster(state.me).then(paintNegForm).catch((e) => toast(`Couldn't load rosters: ${e.message}`));
    }
    const avail = (ids, taken) => ids.filter((id) => !taken.includes(id)).sort(assetSort);
    const chipBox = (ids, side) => `<div class="${NS}-chips ${NS}-negbox ${NS}-negbox-${side}">${ids.length
      ? ids.map((id) => `<span class="${NS}-chip">${esc(negLabel(id))}<button data-negrm="${esc(id)}" data-side="${side}" title="Remove" aria-label="Remove">&times;</button></span>`).join('')
      : `<span class="${NS}-muted ${NS}-small">None added</span>`}</div>`;
    const pick = (side, ids, taken, on, label) => `<select data-negpick="${side}" ${on && !loading ? '' : 'disabled'}>
        <option value="">${loading ? 'Loading rosters&hellip;' : on ? label : 'Pick a team first'}</option>
        ${avail(ids, taken).map((id) => `<option value="${esc(id)}">${esc(negLabel(id))}</option>`).join('')}</select>`;
    const parts = d.text.trim() ? splitText(d.text).length : 0;
    box.innerHTML = `<div class="${NS}-mod-b ${NS}-negf">
      <div class="${NS}-neglbl">Start Negotiation</div>
      <select data-negteam><option value="">Pick a team&hellip;</option>${teams.map((id) => `<option value="${id}" ${id === d.team ? 'selected' : ''}>${esc(teamName(id))}</option>`).join('')}</select>
      <div class="${NS}-cols ${NS}-negcols">
        <div class="${NS}-col ${NS}-get"><h4>Interested in</h4>${pick('get', theirs, d.get, !!d.team, 'Add their player or pick&hellip;')}${chipBox(d.get, 'get')}</div>
        <div class="${NS}-col ${NS}-give"><h4>Available assets</h4>${pick('give', mine, d.give, true, 'Add your player or pick&hellip;')}${chipBox(d.give, 'give')}</div>
      </div>
      <textarea data-negtext maxlength="${NEG_MAX}" rows="3" placeholder="Your message (optional)">${esc(d.text)}</textarea>
      <div class="${NS}-chat-foot"><span>Long messages go in parts</span><span data-negcount>${d.text.length}/${NEG_MAX}${parts > 1 ? ` (${parts} messages)` : ''}</span></div>
      <div class="${NS}-slot"></div>
      <div class="${NS}-acts"><button class="${NS}-btn ${NS}-pri" data-negstart>Start negotiation</button><button class="${NS}-btn" data-negcancel>Cancel</button></div>
    </div>`;
    box.querySelector('[data-negteam]').onchange = (e) => { d.team = e.target.value; d.get = []; paintNegForm(); };
    box.querySelectorAll('[data-negpick]').forEach((sel) => (sel.onchange = () => {
      if (sel.value) { d[sel.dataset.negpick].push(sel.value); paintNegForm(); }
    }));
    box.querySelectorAll('[data-negrm]').forEach((b) => (b.onclick = () => {
      d[b.dataset.side] = d[b.dataset.side].filter((x) => x !== b.dataset.negrm); paintNegForm();
    }));
    const ta = box.querySelector('[data-negtext]');
    ta.oninput = () => {
      d.text = ta.value;
      const n = d.text.trim() ? splitText(d.text).length : 0;
      box.querySelector('[data-negcount]').textContent = `${d.text.length}/${NEG_MAX}${n > 1 ? ` (${n} messages)` : ''}`;
    };
    box.querySelector('[data-negcancel]').onclick = () => { state.negDraft = null; paintNegForm(); };
    box.querySelector('[data-negstart]').onclick = () => startNegotiation(box);
  }

  async function startNegotiation(box, replace = false) {
    const d = state.negDraft;
    if (!d.team || !(d.get.length + d.give.length)) return toast('Pick a team and at least one player');
    const slot = box.querySelector(`.${NS}-slot`);
    if (negOpen(d.team) && !replace) {
      slot.dataset.open = 'neg';
      slot.innerHTML = `<div class="${NS}-confirm">You already have a negotiation open with <b>${esc(teamName(d.team))}</b>.
        Starting this one closes it.<div class="${NS}-acts"><button class="${NS}-btn ${NS}-pri" data-yes>Replace it</button><button class="${NS}-btn" data-no>Cancel</button></div></div>`;
      slot.querySelector('[data-yes]').onclick = () => startNegotiation(box, true);
      slot.querySelector('[data-no]').onclick = () => { slot.innerHTML = ''; slot.dataset.open = ''; };
      return;
    }
    const other = d.team;
    const parts = [...(replace ? [NEG_CLOSE] : []), ...negMarkers(d.get.map(negLabel), d.give.map(negLabel)), ...splitText(d.text.replace(/\s+/g, ' ').slice(0, NEG_MAX))];
    box.querySelectorAll('button, select, textarea').forEach((x) => (x.disabled = true));
    slot.dataset.open = 'neg';
    slot.innerHTML = `<div class="${NS}-confirm ${NS}-muted">Sending ${parts.length} message${parts.length > 1 ? 's' : ''}&hellip;</div>`;
    try {
      await sendParts(other, parts);
      state.negDraft = null;
      state.selected = `n:${other}`;
      render(true);
      body.querySelector(`.${NS}-negcard`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (e) {
      toast(`Negotiation not sent: ${e.message}`);
      render(true);
    }
  }

  function wireNegCard() {
    const card = body.querySelector(`.${NS}-negcard`);
    if (!card) return;
    const other = card.dataset.other;
    card.querySelector('[data-negclose]').onclick = () => {
      const slot = card.querySelector(`.${NS}-slot`);
      slot.dataset.open = 'neg';
      slot.innerHTML = `<div class="${NS}-confirm">Close this negotiation with <b>${esc(teamName(other))}</b>? They'll see it closed in your chat.
        <div class="${NS}-acts"><button class="${NS}-btn ${NS}-bad" data-yes>Close it</button><button class="${NS}-btn" data-no>Cancel</button></div></div>`;
      slot.querySelector('[data-no]').onclick = () => { slot.innerHTML = ''; slot.dataset.open = ''; };
      slot.querySelector('[data-yes]').onclick = async (e) => {
        e.target.disabled = true;
        try {
          await sendChat(other, NEG_CLOSE, null, { email: false });
          state.selected = null;
        } catch (err) { toast(`Couldn't close it: ${err.message}`); }
        render(true);
      };
    };
  }

  function wireSections() {
    wireNegCard();
    body.querySelectorAll('[data-negsel]').forEach((b) => (b.onclick = () => {
      const id = b.dataset.negsel;
      select(listItems().find((it) => it.other === id)?.key || `n:${id}`);
      body.querySelector(`.${NS}-negcard`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }));
    paintNegForm();
    body.querySelectorAll('[data-sec]').forEach((b) => (b.onclick = () => {
      const open = !secOpen(b.dataset.sec);
      state[SECTIONS[b.dataset.sec]] = open;
      b.classList.toggle(`${NS}-on`, open);
      b.nextElementSibling.hidden = !open;
    }));
  }

  // force=false (background check): leave the list alone while a confirm,
  // decline note or counter form is open, so the owner's input isn't wiped.
  // Background checks also skip the redraw when nothing changed, so a click
  // that is in progress never lands on a button that was just replaced.
  let lastSig = '';
  function render(force = true) {
    renderFab();
    if (!state.open) return renderActAs();
    if (!force && body.querySelector(`.${NS}-slot[data-open]:not([data-open=""])`)) return updateChats();
    const typing = [...body.querySelectorAll('textarea, select')].some((t) => (t.tagName === 'TEXTAREA' && t.value) || t === document.activeElement);
    if (!force && typing) return updateChats();
    const items = listItems();
    if (!items.some((it) => it.key === state.selected)) {
      // Same team, but a negotiation started or ended: keep it selected.
      const same = state.selected && !state.selected.startsWith('t:') && items.find((it) => it.other === state.selected.slice(2));
      const firstNew = items.find((it) => it.trade && it.trade.to === state.me && !state.seen.has(it.trade.id));
      // Only trades are picked on their own; conversations wait for a click.
      state.selected = (same || firstNew || items.find((it) => it.trade))?.key || null;
    }
    if (state.selected?.startsWith('n:')) state.expOpen = true;
    if (state.selected?.startsWith('t:')) state.taOpen = true;
    const sig = JSON.stringify([state.me, state.error, state.trades, items.map((it) => it.key), state.selected]);
    if (!force && sig === lastSig) return updateChats();
    lastSig = sig;
    renderActAs();
    let html = state.error ? `<div class="${NS}-err">${esc(state.error)}</div>` : '';
    const nTrades = items.filter((x) => x.trade).length;
    const it = items.find((x) => x.key === state.selected);
    let trades = `<div class="${NS}-mod ${NS}-lmod"><div class="${NS}-mod-h"><span>Active Trades (<span class="${NS}-sec-count" data-kind="t">${nTrades}</span>)</span></div>
      <div class="${NS}-list" data-kind="t"></div></div>`;
    if (it?.trade) trades += `<div class="${NS}-divider"></div>${cardHTML(it.trade)}`;
    const negs = negModuleHTML();
    html += sectionHTML('ta', 'Trade Activity', trades);
    html += `<div class="${NS}-divider"></div>`;
    html += sectionHTML('neg', 'Negotiations', negs);
    // One Private Trade Chat below both sections, for whatever is selected.
    html += `<div class="${NS}-divider"></div>`;
    html += it ? `<div class="${NS}-card ${NS}-detail ${NS}-chatcard" data-id="${esc(it.trade?.id || '')}">${chatHTML(it.other, !it.trade && !!it.neg, it)}</div>`
      : `<div class="${NS}-mod ${NS}-chatcard"><div class="${NS}-chat-head">${chatHeadHTML('', null)}</div><div class="${NS}-chatnew"></div>
          <div class="${NS}-chat-none">Pick a team to chat with, or a trade above.</div></div>`;
    body.innerHTML = html;
    paintList();
    wireSections();
    const pick = body.querySelector(`.${NS}-chatpick`);
    if (pick) pick.onchange = () => { if (pick.value) { pick.blur(); chatWith(pick.value); } };
    paintChatNav();
    body.querySelectorAll(`.${NS}-card`).forEach((card) => {
      const t = state.trades.find((x) => x.id === card.dataset.id);
      card.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => openAction(card, t, b.dataset.act)));
      const div = card.querySelector(`.${NS}-chat`);
      if (div) wireChat(div, t);
      card.querySelectorAll('[data-pickt]').forEach((b) => (b.onclick = () => select(`t:${b.dataset.pickt}`)));
      const vb = card.querySelector('[data-values]');
      if (vb) {
        vb.onclick = () => {
          values.open.has(t.id) ? values.open.delete(t.id) : values.open.add(t.id);
          vb.querySelector('span').textContent = `${values.open.has(t.id) ? 'Hide' : 'See'} trade value calculator`;
          vb.classList.toggle(`${NS}-on`, values.open.has(t.id));
          paintValues(card, t);
        };
        if (values.open.has(t.id)) paintValues(card, t);
      }
    });
  }

  function setCardBusy(card, busy) {
    card.querySelectorAll('button').forEach((b) => (b.disabled = busy));
  }

  function openAction(card, t, act) {
    const slot = card.querySelector(`.${NS}-slot`);
    if (slot.dataset.open === act) { slot.innerHTML = ''; slot.dataset.open = ''; return; }
    slot.dataset.open = act;
    if (act === 'counter') return openCounter(card, slot, t);

    const other = teamName(t.to === state.me ? t.from : t.to);
    const cfg = {
      accept: { q: `Accept this trade with <b>${esc(other)}</b>? Rosters update immediately.`, btn: 'Yes, accept', cls: `${NS}-ok`, note: false },
      reject: { q: `Decline this offer from <b>${esc(other)}</b>?`, btn: 'Decline offer', cls: `${NS}-badfill`, note: true },
      revoke: { q: `Withdraw your offer to <b>${esc(other)}</b>?`, btn: 'Withdraw', cls: `${NS}-badfill`, note: false },
    }[act];
    slot.innerHTML = `<div class="${NS}-confirm"><p>${cfg.q}</p>
      ${cfg.note ? `<textarea placeholder="Optional note to ${esc(other)}"></textarea>` : ''}
      <div class="${NS}-acts" style="margin-top:0"><button class="${NS}-btn ${cfg.cls}" data-go>${cfg.btn}</button>
      <button class="${NS}-btn" data-cancel>Cancel</button></div></div>`;
    slot.querySelector('[data-cancel]').onclick = () => { slot.innerHTML = ''; slot.dataset.open = ''; };
    slot.querySelector('[data-go]').onclick = async () => {
      const note = slot.querySelector('textarea')?.value.trim() || '';
      setCardBusy(card, true);
      try {
        await importCall('tradeResponse', { TRADE_ID: t.id, RESPONSE: act, ...(note ? { COMMENTS: note } : {}), ...actAsParams() });
        toast({ accept: 'Trade accepted 🎉', reject: 'Offer declined', revoke: 'Offer withdrawn' }[act]);
        // Tell the other team. The offering team gets t.receive and gives t.giveUp.
        if (act === 'accept') sendTradeEmail({ event: 'accepted', to: t.from, get: t.receive, give: t.giveUp, trade: t });
        if (act === 'reject') sendTradeEmail({ event: 'declined', to: t.from, get: t.receive, give: t.giveUp, note, trade: t });
        if (act === 'revoke') sendTradeEmail({ event: 'withdrawn', to: t.to, get: t.giveUp, give: t.receive, trade: t });
        await refresh(true);
      } catch (e) {
        setCardBusy(card, false);
        slot.insertAdjacentHTML('afterbegin', `<div class="${NS}-err">${esc(e.message)}</div>`);
      }
    };
  }

  async function openCounter(card, slot, t) {
    const them = t.from; // counters only exist for incoming offers
    slot.innerHTML = `<div class="${NS}-confirm ${NS}-muted">Loading rosters…</div>`;
    try {
      // All teams' players and draft picks in one go.
      const rosters = await loadAssets();
      const mine = rosters[state.me] || [], theirs = rosters[them] || [];
      await loadPlayers([...mine, ...theirs]);
      // Pre-fill from the original offer: I gave t.receive, I got t.giveUp.
      const preGive = new Set(t.receive), preGet = new Set(t.giveUp);
      // The original offer's assets always appear, on the right side, even if MFL's
      // roster export is behind (it was after the 2025 season ended). Picks and $ too.
      const uniq = (xs) => [...new Set(xs)];
      const mineAll = uniq([...t.receive, ...mine.filter((a) => !t.giveUp.includes(a))]);
      const theirsAll = uniq([...t.giveUp, ...theirs.filter((a) => !t.receive.includes(a))]);
      const picks = (ids, pre, side) => ids.slice().sort(assetSort).map((a) => {
        const l = assetLabel(a);
        return `<label class="${NS}-pick"><input type="checkbox" data-side="${side}" value="${esc(a)}" ${pre.has(a) ? 'checked' : ''}>
          <div><span>${esc(l.main)}</span><small>${esc(l.sub)}</small></div></label>`;
      }).join('');
      slot.innerHTML = `<div class="${NS}-confirm ${NS}-counter"><p><b>Counter-offer to ${esc(teamName(them))}</b></p>
        <div class="${NS}-cols">
          <div class="${NS}-col ${NS}-give"><h4>You give</h4>${picks(mineAll, preGive, 'give')}</div>
          <div class="${NS}-col ${NS}-get"><h4>You get</h4>${picks(theirsAll, preGet, 'get')}</div>
        </div>
        <textarea placeholder="Note to ${esc(teamName(them))} (optional)" style="margin-top:10px"></textarea>
        <div class="${NS}-acts" style="margin-top:0"><button class="${NS}-btn ${NS}-pri" data-go>Send counter</button>
        <button class="${NS}-btn" data-cancel>Cancel</button></div>
        <small class="${NS}-muted">Sends a new offer, then declines the original.</small></div>`;
      slot.querySelector('[data-cancel]').onclick = () => { slot.innerHTML = ''; slot.dataset.open = ''; };
      slot.querySelector('[data-go]').onclick = async () => {
        const val = (side) => [...slot.querySelectorAll(`input[data-side="${side}"]:checked`)].map((i) => i.value);
        const give = val('give'), get = val('get');
        if (!give.length || !get.length) return toast('Pick at least one asset on each side');
        const same = give.length === t.receive.length && give.every((a) => preGive.has(a)) &&
          get.length === t.giveUp.length && get.every((a) => preGet.has(a));
        if (same) return toast('That matches the original offer. Use Accept instead.');
        const note = slot.querySelector('textarea').value.trim();
        setCardBusy(card, true);
        state.pauseAnnounce = true;
        try {
          await importCall('tradeProposal', {
            OFFEREDTO: them, WILL_GIVE_UP: give.join(','), WILL_RECEIVE: get.join(','),
            ...(note ? { COMMENTS: note } : {}), ...actAsParams(),
          });
          await importCall('tradeResponse', {
            TRADE_ID: t.id, RESPONSE: 'reject', COMMENTS: 'Countered. See my new offer.', ...actAsParams(),
          });
          toast('Counter-offer sent');
          await refresh(true);
          // Find the new offer (for its id and expiry), mark it so it isn't also
          // announced as a plain "new offer", and send one "countered" email instead.
          const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
          const nt = outgoing().find((x) => x.to === them && same(x.giveUp, give) && same(x.receive, get));
          if (nt) markNotified(`offer:${nt.id}`);
          // From their side: they get what I give, and give what I get.
          await sendTradeEmail({ event: 'counter', to: them, get: give, give: get, note, trade: nt || null });
        } catch (e) {
          setCardBusy(card, false);
          slot.insertAdjacentHTML('afterbegin', `<div class="${NS}-err">${esc(e.message)}</div>`);
        } finally {
          state.pauseAnnounce = false;
        }
      };
    } catch (e) {
      slot.innerHTML = `<div class="${NS}-err">${esc(e.message)}</div>`;
    }
  }

  // Email links end in #mflx-trade=<id>: open the panel on that trade.
  function openFromHash() {
    const c = location.hash.match(/mflx-chat=(\d{4})/);
    if (c) {
      history.replaceState(null, '', location.pathname + location.search);
      return openChat(c[1]);
    }
    const m = location.hash.match(/mflx-trade=(\d+)/);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    const found = state.trades.some((t) => t.id === m[1]);
    if (found) state.selected = `t:${m[1]}`;
    toggle(true);
    if (!found) toast('That trade is no longer pending.');
  }

  // ---------- lifecycle ----------
  async function refresh(force) {
    if (state.busy && !force) return;
    state.busy = true;
    try {
      await Promise.all([loadTrades(), loadChat().catch((e) => console.warn('[mflx] chat', e))]);
      state.error = null;
      if (!state.pauseAnnounce) announceNewOffers();
    } catch (e) {
      state.error = `Couldn't load trades: ${e.message}`;
    } finally {
      state.busy = false;
    }
    render(!!force);
    showBanner();
  }

  async function init() {
    if (!isLoggedIn()) return;
    state.realMe = detectFranchise();
    // Testers only: MFLX_CONFIG.onlyFor = ['0003'] shows the panel to those franchises alone.
    if (Array.isArray(CFG.onlyFor) && !CFG.onlyFor.map((x) => String(x).padStart(4, '0')).includes(state.realMe)) return;
    await loadFranchises().catch(() => {});
    state.isCommish = !state.realMe || state.realMe === '0000';
    if (state.isCommish) {
      if (!CFG.devImpersonate) return; // commissioner without a team: nothing to show
      const saved = localStorage.getItem(LS_ACTAS);
      state.me = state.franchises[saved] ? saved : Object.keys(state.franchises).sort()[0];
    } else {
      state.me = state.realMe;
    }
    if (!state.me) return;
    mount();
    await refresh(true);
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    setInterval(() => document.visibilityState === 'visible' && refresh(false), Math.max(20, CFG.pollSeconds) * 1000);
    setInterval(async () => {
      if (document.visibilityState !== 'visible' || !state.open || !state.selected) return;
      const before = chat.msgs.size;
      await loadChat().catch(() => {});
      if (chat.msgs.size !== before) updateChats();
    }, 10000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh(false));
  }

  // Exposed for debugging in the browser console.
  window.MFLX = { state, chat, refresh, version: '0.3.0' };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
