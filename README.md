# UPSC Practice: Economy and Polity

Practice for UPSC Prelims, one app for each subject. The first page asks what you want to study and opens that app.

**Open it:** https://economy-app-eta.vercel.app

| Subject | What is in it | Folder |
|---|---|---|
| Economy | 222 UPSC questions (2016 to 2026) and 907 new ones, revision, timed tests | `economy-app`, questions in `data`, plan in `PLAN.md` |
| Polity | 185 UPSC questions (2016 to 2026) and 1,596 new ones, notes, memory cards, revision, timed tests | `polity` |

The new questions are written by an AI and checked by a second AI, with the sources under each one. They are not UPSC questions.
Your answers stay in your own browser, separately for each subject.

## For whoever changes it

Needs Node.js.

| Command | Where | What it does |
|---|---|---|
| `npm ci` | in `economy-app` and in `polity/polity-app` | once, to fetch the tools |
| `npm run site` | in `economy-app` | builds both apps and the start page into `economy-app/site`; then `Open UPSC Practice.html` opens it without a server |
| `node ../start/check.mjs` | in `economy-app` | uses the finished website in Chrome like a student; give it an address to check the one online |

- **The start page** is `start/index.html`. A new subject needs a card there, a line in `apps` in `start/build.mjs`, and its packages in `economy-app/vercel.json`.
- **A push to `main` puts the website online.** Vercel builds it from `economy-app`, as `economy-app/vercel.json` says.
- **Polity** is written in a folder of its own, `Polity-UPSC`, next to this one. Change it there, then run `node start/copy-polity.mjs`: it replaces the folder
  `polity`. The official texts its facts were checked against (`data/sources`) are not in this repository.
- Each app has its own readme: `economy-app/README.md` and `polity/polity-app/README.md`.
