# mfl-league

Add-ons for a MyFantasyLeague league. See [DESIGN.md](DESIGN.md) for the plan and the
MFL behaviour we've verified.

## What's here
| Path | What it is |
|---|---|
| `src/mfl-trades.js` | Trade panel: floating **Trades** button, offer cards, Accept / Decline / Counter / Withdraw, plus email alerts |
| `src/email-template.js` | Trade email template (ASCII-only HTML that survives MFL's mail system) |
| `dist/mfl-league.js` | **The file the league loads.** Both sources combined by `node build.js` |
| `preview/email-preview.html` | Preview of every email type, desktop and phone |
| `build.js` | Builds `dist/mfl-league.js` |

## What the panel does
- Shows the logged-in owner's pending trades, with a badge and a banner for new offers.
- Accept, decline (with a note), counter (roster picker), or withdraw, with no page reloads.
- Emails the other team through MFL's own email (`emailMessage`) when an offer is made,
  countered, accepted, declined or withdrawn. MFL sends to the franchise email in
  Commissioner Setup > Franchise Setup; this code never sees an address.
- Email "Review Trade" links (`#mflx-trade=<id>`) open the panel on that trade.
- Chat with the other team on each trade card, using MFL's private League Chat messages.
  New messages raise the badge and a banner; the other team gets at most one email per
  conversation every 15 minutes. `#mflx-chat=<franchise>` links open that conversation.
- The panel has two collapsible sections: **Trade Activity** (active trades and the selected trade) and
  **Negotiations** (open negotiations and the start form). One **Private Trade Chat** sits below both:
  a team picker in its header switches between teams (one thread per team), a tag shows what that thread
  is right now (Offer from / Offer to / Negotiation / Message), and a "New from" strip flags unread
  messages from other teams.
- **Negotiations > Start a trade chat:** pick a team, add their players (Interested in) and yours (Available assets), write a message
  (up to 1,000 characters, sent as several 200-character chat messages). It's kept in the
  same private League Chat, marked `[Negotiation] Get: Name (POS); ...`, `[Negotiation+] Give: ...` and `[Negotiation closed]`,
  so both teams' panels see it. One open negotiation per pair of teams; the X closes it.

## Build
```powershell
node build.js
```
Commit `dist/mfl-league.js` along with the source changes.

## Install on a league (commissioner)
1. Host `dist/mfl-league.js` at an HTTPS URL. GitHub Pages works once the repo is public.
2. Add to the league (exact MFL spot to be confirmed; a Home Page Message is the candidate):
   ```html
   <script src="https://YOUR-HOST/mfl-league.js" defer></script>
   ```
3. **Test league only:** let the commissioner act as any team:
   ```html
   <script>window.MFLX_CONFIG = { devImpersonate: true };</script>
   ```
   Never enable this on the real league.
4. To turn emails off: `window.MFLX_CONFIG = { emails: false }`.
5. Testers only: `window.MFLX_CONFIG = { onlyFor: ['0003'], emails: false }` shows the panel to
   franchise 0003 alone and sends no emails. Remove `onlyFor` to open it to everyone.

## Demo (sample data, nothing sent)
On a real MFL league page, from the console (with the `mfl-league-preview` server running):
  ```js
  for (const f of ['preview/demo-mock.js', 'dist/mfl-league.js']) await new Promise((ok) => {
    const s = document.createElement('script'); s.src = 'http://localhost:8766/' + f; s.onload = ok; document.head.appendChild(s);
  });
  ```
  `demo-mock.js` answers the panel's MFL API calls itself, so trades, rosters and emails are all fake.

## Local testing
Run the `mfl-league-preview` launch config (serves this folder on http://localhost:8766).
On a league page, logged in, load the build from the console:
```js
window.MFLX_CONFIG = { devImpersonate: true };
const s = document.createElement('script');
s.src = 'http://localhost:8766/dist/mfl-league.js?' + Date.now();
document.head.appendChild(s);
```

## Daily alerts (GitHub Actions)
`.github/workflows/daily.yml` runs `job/daily.js` once a day, after 8 AM ET.
GitHub starts scheduled runs late (often by hours), so there is a slot every hour: the first one
after 8 AM does the day's work and the rest stop right away. Dropped connections are retried, and
if a run fails the next slots try again (up to 4 times a day). It emails through MFL, like the panel:
- **Trade nudges:** the team an offer is waiting on, after 2 and 5 days with no reply
  (a chat message from that team restarts the clock), and once more when the offer expires within 36 hours.
- **League calendar:** 10, 3 and 1 day before calendar events matching `calendarMatch`
  (draft, auction, deadlines, keepers, free agency, roster limits), to every team.
- **Custom alerts:** lines in [`alerts.txt`](alerts.txt), sent on their date.
- **Game-day lineup check** (Thursday, Saturday, Sunday and Monday mornings): starters who are
  Out (O), Doubtful (D), on IR, not available (NA: suspended, inactive) or on a bye, and
  empty starting spots (fewer starters than the league's lineup size, named by position or FLEX).
  Each owner gets one email listing theirs. Thursday covers Thu/Fri games, Saturday covers
  Sat/Sun/Mon, Sunday covers Sunday, Monday covers Mon/Tue; byes and empty spots show in every run.
  The team set in `commissionerFranchise` gets a report on Thursday, Sunday and Monday
  (not Saturday) with each flagged team's owner name, email and phone, and their players
  in that day's games (byes and empty spots in the Sunday report). Owner contact details need a commissioner
  login and are never written to the run log. `lineupStatuses` sets which statuses count.
  To test another day: Actions > Daily league alerts > Run workflow > pick a "lineup day".

Settings are in `job/config.json`:
| Setting | Meaning |
|---|---|
| `host`, `league` | The league's server and id (from its URL) |
| `year` | `auto` uses this year's league, or last year's until it renews |
| `live` | `false` = scheduled runs only log what they would send |
| `sendTo` | `["0001"]` = only these franchises get email (testing); `"all"` = everyone |
| `nudgeDays`, `expiringHours`, `calendarAlertDays`, `calendarMatch` | When to remind |

Login, saved as repository secrets (Settings > Secrets and variables > Actions), for an
account that is commissioner of the league: `MFL_USERNAME` + `MFL_PASSWORD` (MFL API keys
can't send email or read commissioner data, so they don't work here).

Run it by hand from the Actions tab (Daily league alerts > Run workflow). "Only show what
would be sent" is on by default. `job/state.json` records what was sent, so nothing repeats.

Locally: `DRY_RUN=1 MFL_USERNAME=... MFL_PASSWORD=... node job/daily.js` writes email previews to `job/out/`.
