# Take-Home Pay Calculator (2026 · 2027)

**▶ Live: https://calvintirrell.github.io/take-home-pay/**

An interactive web app that models take-home pay and taxes for a single W-2 earner, for
**tax year 2026 or 2027** (switch at the top of the page),
comparing three locations side by side: **New York City**, **Seattle (WA)**, and the
**SF Bay Area (CA)**. It is a faithful recreation of an Excel tax model, rebuilt as a
client-side React app with editable rate tables and added charts/sharing.

> Estimates for planning only — **not tax advice**. Confirm with a CPA before relying on these figures.

The page opens in light colours; the **Theme** switch at the top turns on a dark mode, and the
choice is remembered on that device.

### What it opens on

A first visit opens on a **starting scenario** so that both tabs show a worked example straight
away: tax year 2027, a single filer on $140,000 with a 401(k) contribution, an employer match
of 50% of the first 6% and a $10,000 RSU grant vesting over three years; on the Budget tab,
renting in Seattle with 25% of take-home for housing and a set of monthly spending lines. These
are round example figures, kept in one file, `src/state/startingScenario.ts`. A share link, a
budget saved on the device and the tax year picked last time all take precedence over it.

**Reset to defaults**, in the header beside the theme and tax-year switches, puts both tabs and
the tax year back to the starting scenario in one click, so a new scenario can be tried from a
clean slate. It is greyed out while everything already shows the defaults. It leaves the theme
alone, and edited rate tables too — those have their own reset inside the rate-tables box.
Right after a reset an **Undo** link appears beside the button and brings the earlier scenario
back; it stays until the next change to any number or choice.

## Privacy and security

- **Nothing you type leaves your browser.** The app is a static page with no server, no account,
  no analytics and no outside requests; every figure is worked out on your device.
- **What is kept on your device:** your Budget tab choices, the tax year, the theme and any rate
  tables you edit, in the browser's local storage for this site. Calculator numbers are not kept
  between visits. Clearing the site's data in the browser removes all of it.
- **Share links carry the numbers.** "Copy shareable link" puts the Calculator inputs in the
  link itself, so anyone you send it to can read them. They sit in the part of the address after
  the `#`, which a browser keeps to itself and does not send to the server, so they do not pass
  through GitHub's logs. Share a link only if you are happy to share those numbers.
- **Hardening:** the built page ships a Content-Security-Policy (own scripts and styles only, no
  outside connections) and a no-referrer policy; numbers from links and from storage are
  checked and bounded before use; the build installs dependencies exactly as locked, without
  running their install scripts, and only the deploy step can publish.

## Tech stack

- **Vite + React + TypeScript** — static SPA, no backend
- **Tailwind CSS v4** — styling
- **Recharts** — breakdown charts
- **Vitest** — engine parity tests
- **GitHub Actions → GitHub Pages** — free hosting

## Local development

```bash
npm install      # install dependencies
npm run dev      # start the dev server (http://localhost:5173)
npm test         # run the engine + parity test suite
npm run build    # produce a static production build in dist/
npm run preview  # preview the production build locally
npm run check:browsers  # build, then serve a by-hand check page for any browser
```

`npm run check:browsers` is for browsers the automated tests cannot drive (Safari, for one).
Open `http://localhost:4173/take-home-pay/check.html` in the browser to be tested and keep its
tab in front for about 90 seconds: it loads the built app at four widths in light and dark,
clicks through the main functions and lists PASS / FAIL lines (`tools/browser-check.html`).

## Project status

Built in phases — see [`GAME_PLAN.md`](./GAME_PLAN.md) for the full plan and
[`PROGRESS.md`](./PROGRESS.md) for the current phase and changelog.

## How the model works

All computation is deterministic and runs entirely in the browser. The calculation engine
(`src/engine/`) is a pure, framework-free TypeScript module validated to the cent against the
original spreadsheet. The rate tables (federal / NY / NYC / CA brackets and parameters)
are editable in the UI and persisted locally, separately for each tax year.

### Tax years

- **2026** — ported verbatim from the source workbook (the parity baseline).
- **2027** — compiled December 2026 from the published figures: IRS Rev. Proc. 2026-35,
  the SSA wage base, New York's 2027 rate step, California's latest indexed brackets (the
  ones its 2027 withholding schedules use — the FTB publishes tax-year-2027 values in autumn
  2027), and the 2027 CA SDI / WA PFML / NY PFL rates. The federal and California tables are
  tested against the cumulative amounts printed in those documents.

The year travels in share links as `y=`; links made before the switch existed open on 2026.

### Bonus and RSUs

A cash bonus and vesting RSUs are added to salary and taxed as the ordinary wages they are. The
results show what that pay adds in tax (it sits on top of the salary, in its highest brackets),
what is kept, and how the real tax compares with the flat rates employers usually withhold
(federal 22%, NY 11.70% + NYC 4.25%, California 10.23%) — the difference is what gets settled
at filing. Per-paycheck figures stay on salary alone.

### RSU vesting schedule

Instead of typing the RSU value for the year, switch on "Work RSUs out from a grant": enter the
grant's value, how many years it vests over (1 to 5) and how it is split across them — equal,
front-loaded, back-loaded, or your own percentage for each year — then pick which year the
results show. A vesting year runs from one grant anniversary to the next, not January to
December.

### Itemized deductions

Off by default (the spreadsheet's standard-deduction model). Switch it on and enter mortgage
interest, property tax, charitable gifts and any other deductions; the federal, New York and
California returns each take the larger of standard and itemized. The federal side applies the
state-and-local-tax cap and its phase-down, the 0.5% charitable floor and the top-bracket trim;
New York and California apply their own high-income cut-backs. The results show which method
each return used and what itemizing saves.

### Employer 401(k) match

Two percentages under the 401(k) field describe the match ("50% of the first 6%" is 50 and 6).
A summary shows how much of the year's employee limit your own contributions use, what the
employer adds on top, and whether any of the match is going unclaimed. The match is the
employer's money: it changes no tax or take-home figure and does not count toward your limit.

### Insurance premiums and pay schedule

Enter your share of the medical, dental and vision premiums per paycheck. How often you are
paid (monthly, twice a month, every two weeks or weekly) is picked in the "Cash per paycheck"
bar at the top of the Calculator tab; the premiums section names the schedule in use. The
premiums are multiplied up to a year, taken out before tax (so they lower income tax and FICA)
and out of take-home. The same pay schedule sets the cash-per-paycheck figures.

### Budget tab

Pick the city you would move to and the app turns its take-home into a monthly, six-month and
yearly budget built around housing: a rent target as a share of take-home, the most a landlord's
usual income rule would approve (40× the rent in NYC, 3× monthly elsewhere), your other spending
and move-in costs, what is left, and how long an emergency fund would take to build. Rules of
thumb for planning, not advice.

A salary slider at the top tries a raise or a cut without leaving the tab: it moves the gross
salary up to $20,000 either side of the figure typed on the Calculator tab, in $5,000 steps,
and the whole budget follows.
