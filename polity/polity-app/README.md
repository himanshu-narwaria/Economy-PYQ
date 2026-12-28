# Polity Practice

UPSC-style practice and short notes for Indian polity, in seven units and 31 chapters: the index of your book, and the topics it
leaves out that are in UPSC's syllabus or its papers. Runs in the browser from this folder and needs no server and no internet.

**Open it:** double-click `Open Polity Practice.html` in the folder above this one. In a copy without `polity-app/dist`, build the app
once first (`npm install`, then `npm run build`, below).

**Online and on a phone:** https://economy-app-eta.vercel.app/polity/ (the page above it, https://economy-app-eta.vercel.app, lets the student choose
Economy or Polity). It is built from the repository `Economy-PYQ`, which holds a copy of this folder; its `README.md` says how to bring changes there.
Progress online and in this folder are two different ones. To carry progress from one device to another: Me → Export progress, then import the file there.

## What is in it

- **303 topics.** 180 are from the index of the book, with its page numbers. 123 are marked "Added": the book does not have them.
- **UPSC's own questions:** the 185 polity questions of Prelims GS Paper 1, 2016 to 2026, each in one chapter. "Asked N×" counts only these.
- **New practice questions**, more where UPSC asks more. They are written by an AI and checked by a second AI, with the source of each
  fact under the answer. They are not UPSC questions, and each one says so. Me → About the data says how many there are.
- **Two rounds.** The first round is UPSC's own questions and the first 564 new ones, about 7 a day until 10 April. All other new questions
  are **extra**: for after the first round, and for timed tests. "12 of 25 done" always counts the first round; extra questions stand beside
  it ("25 of 25 done + 8 extra"), and you need not finish them.
- **Notes for each chapter:** key points, tables, traps, and what changed after the book. Recall mode hides the words that matter.
- **Memory cards:** 428, on Articles, cases, amendments, bodies, numbers and terms.

How it was planned and checked is in `../PLAN.md`.

## How it helps you prepare

- **Today** has one set to start: revision that is due, then new questions from at least three chapters, most from those UPSC asks often
  and those whose notes you have just opened. It counts the days to Prelims and says how many new questions a day finish the first round
  43 days before it. After the first round, extra questions take the places that revision leaves free, most from the chapters where you
  are weakest and UPSC asks most, until the last three weeks. They are never more than can come back in those weeks if you get them wrong.
  With the goal reached the day is done; a set left half way goes on where it stopped. In the last two days it only says: read the last
  day list, then stop.
- **Revision:** a question you got wrong or left blank comes back the next day, then after a week, then after six weeks. One you guessed
  right comes back after a week, one you were only fairly sure of once, after six weeks. Nothing is planned for after the exam. Today
  brings the part that matters most each day. In the last three weeks everything you ever got wrong comes back, before the last two days.
- **Timed tests** have UPSC's marking and 72 seconds a question: mixed, UPSC only, one for each unit, one for each paper from 2016 to 2026,
  and two unseen papers to keep for April and May. The mixed test and those on a unit take extra questions first, so that they measure you
  on questions you have never seen and leave the first round whole; Today leaves every tenth extra question to them. The result shows your
  score against the cut-off, what guessing gained or cost you, and a set to fix what went wrong.
- **Me** has your accuracy, all time and for the last 30 days, the date of the exam, the daily goal and the backup. Under the goal, one line
  for each choice says what it brings by the exam: whether the first round fits in, and about how many extra questions come after it.

**Your progress** is kept in this browser only. Me → Export progress saves a copy as a file; Today reminds you every week when there is
something new to save. This app, Economy Practice and Prelims PYQ keep their progress apart.

## For whoever changes it

Needs Node.js. From this folder:

| Command | What it does |
|---|---|
| `npm install` | once, to fetch the tools |
| `npm run build` | checks the data, then makes `dist/` (what the opener opens) |
| `npm test` | tests of the logic, among them a student who does today's set every day from December to the exam, with 20 and with 30 a day |
| `npm run check` | opens the built app in Chrome and uses it like a student: every question, every screen, both themes, laptop and phone (`browser-check.mjs`), then chapters, recall mode, cards, the search of the notes and the last-day list (`learn-check.mjs`). About two minutes, with never more than six Chrome windows at once (`windows.mjs`) |

`npm run check only=tests` does one part, and a wrong name lists them. With a folder at the end it saves screenshots there. The parts that
need many questions use a copy with made-up ones for as long as the data has too few.

The data is in `../data/`:

| File | What it holds |
|---|---|
| `syllabus.json` | units, chapters and topics; `"added": true` marks what the book does not have, and says why it is here |
| `upsc-questions.json` | the UPSC questions, copied from the Prelims PYQ app |
| `upsc-chapters.json`, `upsc-points.json` | the chapter and the topic of each UPSC question |
| `questions/<chapter>.json` | the new questions. `"round": 2` marks an extra one; `note` names the key point, table or trap that "Read this again" shows after a wrong answer, or is `null` for none |
| `notes/<chapter>.json` | the notes and the memory cards |
| `held-back.json` | the questions of the two unseen papers: `{ "1": [25 ids], "2": [25 ids] }` |
| `sources/` | the official texts the facts are checked against; start with its `README.md` |

`npm run build` puts all but the sources into one file, `public/data/bank.js`. The long texts are kept there as plain text for each chapter,
and the app reads a chapter when it needs it, so three times as many questions open as fast as before. The build stops if a question has a
missing or repeated option, no answer, statements that contradict its answer, no source, or no date on a fact that can change. A question
listed in `held-back.json` is shown nowhere else until its paper is taken. The build stops if the list names a question that does not exist,
a UPSC question or one question twice, or if a paper does not have 25. Without the file the app does not show the unseen papers.

**Writing questions and notes:** read `WRITING.md` first, and `CHECKING.md` to check a set. The scripts they use, all in `scripts/`:

| Script | What it does |
|---|---|
| `list-questions.mjs` | prints the questions that exist already on a chapter or a word |
| `get-page.mjs` | saves source pages as plain text, to check facts against |
| `question-kit.mjs` | turns a short draft into the full question or note, so that all its parts agree |
| `check-new.mjs --draft=<folder>` | checks a drafted set before it is added |
| `repeats.mjs` | lists the nearest pairs of questions, to find repeats; it compares words only, so read and search as well |
| `blind-set.mjs` | makes a copy without answers for the second checker |
| `add-questions.mjs` | puts the checked questions into `../data/questions`; one already there is replaced only with `--replace`. Notes are copied by hand into `../data/notes` |

`list-questions.mjs` and `check-new.mjs` also compare with the questions of the Prelims PYQ app, if its folder (`UPSC`) is next to this
project. Without it they go on.

On Windows, if `npm test` says it "failed to find the runner", open the terminal at `C:\…` with a capital C.
