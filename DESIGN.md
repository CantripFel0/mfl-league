# MFL League Enhancements — Design

Custom add-ons for a MyFantasyLeague (MFL) league, loaded into every league page
through a `<script>` tag that the commissioner adds in MFL's appearance settings.

Test league: **18912** on `www43.myfantasyleague.com`, season 2025 (not a live league).

## Goals (in order)
1. **Trade panel + chat + notifications.** Act on trades without hunting through
   MFL menus, discuss them privately, and get told about them off-site.
2. **Modern skin.** Clean, not cheesy; sensible placement of common actions.
3. Fun add-ons later.

## Hard constraints
- **No extra apps.** Members will not install anything. Reach them only via the
  MFL site itself, email, or SMS.
- Free tools by default. SMS (Twilio) is the only paid piece and is optional.
- No stored MFL passwords. On-site actions run as the logged-in owner, using
  their own MFL session.

## Phase 1a — Trade panel (client-only, this milestone)
`src/mfl-trades.js` — no server needed.

- Works out the viewer's franchise from MFL's `myleagues` export.
- Reads `pendingTrades` for that franchise; checks again every 60 s while the tab is visible.
- Floating button with a badge for incoming offers, plus a top banner for offers not seen yet.
- Drawer with one card per trade: what you get and what you give (player names,
  draft picks, blind-bid dollars), the offer note, and when it expires.
- Actions, each with a confirm step:
  - incoming: **Accept**, **Decline** (with optional note), **Counter**
  - outgoing: **Withdraw** (`revoke`)
- Counter = roster picker for both teams, pre-filled with the original offer.
  Sends a new `tradeProposal`, then declines the original with a "countered" note.
- MFL API calls used: export `myleagues`, `league`, `pendingTrades`, `rosters`,
  `players`; import `tradeResponse`, `tradeProposal`.
- **Dev mode** (`MFLX_CONFIG.devImpersonate = true`, test league only): the
  commissioner can pick which franchise to act as. This uses MFL's documented
  commissioner `FRANCHISE_ID` parameter, so trades can be tested from a single login.

### Status (2026-12-04)
v0.1 tested live on league 18912 (commissioner dev mode, acting as Franchise 1 and 2):
offer display, banner/badge, counter (new offer + auto-decline), decline with note,
withdraw, accept (confirmed on MFL's roster pages), and MFL error display
(e.g. "17 Players On Roster Exceeds League Limit of 16").

### MFL facts learned (verified)
- League pages set `window.franchise_id` (the owner's franchise; `'0000'` when acting as
  commissioner). There's also an `MFL_IS_COMMISH` cookie.
- `export?TYPE=myleagues` only works on `api.myfantasyleague.com`, not on league hosts.
- `rosters` `FRANCHISE=` accepts only **one** id, so we fetch all rosters instead.
- `rosters` export for the finished 2025 season is frozen at week 22 and did **not**
  reflect an accepted trade, though the MFL roster pages did. Re-check during a live
  season; if it still lags, the counter picker may need another roster source.
- Import via same-origin POST works with the owner's session cookie; returns
  `<status>OK</status>` or `<error>…</error>`.
- **The `league` export does NOT include owner emails, even for the commissioner**
  (franchise fields: id, name, division, username, mail_event, lastVisit,
  waiverSortOrder). This affects Phase 1b identity and notifications. See below.

### MFL email (`import?TYPE=emailMessage`), verified with test emails 2026-12-04
- Sends to the **franchise email** in Commissioner Setup > Franchise Setup
  (`FRANCHISE_EMAILnnnn`), not the account email. If that field is blank, MFL says OK and
  sends nothing.
- Arrives from `bounces@myfantasyleague.com`, subject prefixed with the league name. MFL
  appends a promo blurb and a "Manage Email Preferences" link (`csetup?C=FCONTACT`).
- HTML renders, but: comments are stripped greedily (first `<!--` to last `-->`),
  every `&` is escaped (so entities show literally), and non-ASCII is garbled.
  `src/email-template.js` therefore outputs plain ASCII with no entities or comments.
  Emoji in chat messages get dropped from emails.
- Gmail filed the test under Promotions (marketing-style HTML plus MFL's promo footer).

## Phase 1b — Chat + notifications (needs a server)
> **Contact info: use each owner's own MFL profile (verified 2026-12-04).**
> MFL account profiles require an email and have an optional cell phone field. The
> profile form (`/{year}/public?O=03`, fields `EMAIL`, `CELL_PHONE`, `USERNAME`) can be
> read from a league page for the **logged-in user only**. So the panel shows each owner
> their own email/cell, pre-filled, with one click to opt in. The owner confirms with
> a code or link sent to that address, which also proves the address works. Nobody
> collects anyone else's info. If the owner changes their MFL profile later, the panel
> notices and offers to update.
> Caveats: this reads an MFL page, not a documented API, so it may break if MFL redesigns
> the page (if that happens, the owner just types it in). The `league` export showed no
> emails because only Franchise 1 has an owner in the test league; recheck with a real
> owner before relying on it either way.
- Cloudflare Worker + D1 (free tier). Cloudflare Email Routing receives email
  replies, so owners can answer by replying to an alert email.
- Channels: League, direct messages, and per-trade threads (created
  automatically when the server sees a new pending trade).
- Identity: a one-click sign-in link sent to the franchise email stored in MFL.
- Per-owner settings: for each alert type, choose site / email / SMS, plus quiet hours.
- Off-site trade action: email or text has a "Review & respond" link that opens MFL with the
  trade showing. No one-click accept links (email security scanners open links automatically).
  "Reply ACCEPT" through commissioner impersonation is a possible later option.

## Phase 2 — Skin
A stylesheet layered on top of MFL's own CSS (`skins17/MFL`); details to be decided.

## Deploying
Host the built JS somewhere served over HTTPS (GitHub Pages or a Cloudflare Worker), then
add the following in MFL's commissioner appearance settings (header HTML):
```html
<script>window.MFLX_CONFIG = { };</script>
<script src="https://<host>/mfl-trades.js" defer></script>
```

## MFL League Chat (checked 2026-12-04): not usable for private trade chat
- All chat, including "Send Message To" one team, lives in one file:
  `https://www43.myfantasyleague.com/fflnetdynamic{YEAR}/{LEAGUE}_chat.xml`. It loads with no login.
- MFL's page hides other teams' private messages in the browser only (`parseChatXML` skips them),
  so anyone with the league id can read every "private" message.
- Posting: `GET /{YEAR}/chat_save?L=&MESSAGE=&TO_FID=`. 200-character limit; anyone can post
  `:clear:` to wipe the chat for everyone; only recent messages are kept.
- Decision (user, 2026-12-04): use MFL's chat anyway; the league won't go looking for that file.
  Built in v0.3.0: a chat thread per pair of teams on each trade card, unread badge and banner,
  each browser caches messages it has seen, and one email per conversation per 15 minutes.
  Dev mode can't chat as another team (posts come from the commissioner); use MFL's Become Owner.
- Fallback if MFL's chat proves unreliable: own store on Cloudflare.

## Daily alerts job (2026-12-11)
- GitHub Actions, once a day (hourly slots, first one after 8 AM ET does the work); MFL login stored as repository secrets (user chose this over
  browser-only nudges so non-trade alerts are possible).
- Trade nudges go to the team the offer is waiting on. "Activity" = offer time or the receiving
  team's latest private chat message to the offering team (MFL keeps only recent chat).
- MFL's league export has no draft or deadline dates; the job reads the `calendar` export.
  Its exact fields are unverified until the first dry run with a real login.
- Unverified: whether `APIKEY` works for `emailMessage` imports (exports accept it).
