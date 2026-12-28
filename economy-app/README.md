# Economy Practice

UPSC-style practice for the Economy book's index, in six pillars and 55 chapters. Runs in the browser from this
folder and needs no server.

**Open it:** double-click `Open Economy Practice.html` in the folder above this one. In a fresh copy from GitHub, build the app
once first (`npm install`, then `npm run build`, below), because the built app is not kept there.

**What is in it:** the 222 Economy questions of UPSC Prelims GS Paper 1, 2016 to 2026, each in one chapter, and 907 new
practice questions: at least one on each of the 638 topics of the index that can have a question, and 154 more on the
ideas UPSC asks most in pillars 1 and 2. How they were made, and
which facts will change first, is in `../PLAN.md`.
The new questions are written by an AI and checked by a second AI, with the source under each one. They are not UPSC
questions, and "Asked N×" counts UPSC questions only.

**Timed tests:** 25 questions in 30 minutes with UPSC's marking, one test for each pillar and one mixed. A test takes
questions you have not tried yet; afterwards it shows your score against recent cut-offs and what to fix.

**Your answers** are kept in this browser only. Me → Export progress saves a copy as a file. This app and the Prelims
PYQ app keep their progress apart.

## For whoever changes it

Needs Node.js. From this folder:

| Command | What it does |
|---|---|
| `npm install` | once, to fetch the tools |
| `npm run build` | checks the data, then makes `dist/` (what the opener opens) |
| `npm run site` | builds the whole website, this app, Polity and the start page, into `site/` (see `../README.md`) |
| `npm test` | tests of the logic |
| `node scripts/check-new.mjs 10 11` | checks the new questions of those chapters: one key each, answers spread over a to d, no wording close to another question |
| `npm run check` | opens the built app in Chrome and uses it: every question, UPSC and new, every screen, and a timed test from start to result |

The data is in `../data/`:

- `syllabus.json`: pillars, chapters and every line of the index
- `upsc-questions.json`: the UPSC questions, copied from the Prelims PYQ app
- `upsc-chapters.json`: which chapter each UPSC question is in
- `questions/<chapter>.json`: the new questions

**Writing new questions:** read `WRITING.md` first. It has the order of work, the rules for facts and the format of a draft.
The scripts it uses, all in `scripts/`:

| Script | What it does |
|---|---|
| `list-questions.mjs` | prints the questions that exist already on a chapter or a word |
| `get-page.mjs` | saves source pages as plain text, to check facts against |
| `question-kit.mjs` | turns a short draft into the full question, so the text, the options, the "judge each statement" data and the explanation always agree |
| `check-new.mjs --draft=<folder>` | checks a drafted set before it is added |
| `blind-set.mjs` | makes a copy without answers for the second checker |
| `add-questions.mjs` | puts a checked set into `../data/questions`; a question already there is replaced only with `--replace` |

`list-questions.mjs` and `check-new.mjs` also compare with the "From the options" questions of the Prelims PYQ app, if its
folder (`UPSC`) is next to this project. Without it they say so and go on.

`npm run build` stops if a question has a missing or repeated option, no answer, statements that contradict its answer,
no source, or no date on a fact that can change.

On Windows, if `npm test` says it "failed to find the runner", open the terminal at `C:\…` with a capital C.
