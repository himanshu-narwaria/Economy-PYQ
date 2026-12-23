# Add the 150 questions that Pillars 1 and 2 still need

I am preparing for UPSC Prelims 2027 with the app in `economy-app/`. I want Pillar 1 (Money, Banking, Finance, Insurance) and
Pillar 2 (Budget, Tax, Finance Commission, GST, FRBM) to cover every important idea UPSC can ask from them. Add only
questions that matter, make them as good as UPSC's own, and repeat nothing I already have.

Read `economy-app/WRITING.md` first: its rules on facts, wording and checking all apply here. The ideas to write on are in
`PILLARS-1-2-IDEAS.md`, 150 lines in six steps of 25.

## What the question bank shows

Counted on 22 December 2026 in the UPSC papers of 2016-2026 and in this app.

- UPSC asked **105 questions** from these two pillars in 11 years (84 and 21), about 10 a year. That is about half of its Economy questions.
- The app has **350 new questions** here, so the number is not the problem. They follow the book's index, about one per
  topic, and the book spends many topics on rules and schemes. UPSC does not:

| What the question tests | UPSC, 2016-2026 | UPSC, since 2022 | This app |
|---|---|---|---|
| An idea: a concept, cause and effect, a sum | 35% | 35% | 22% |
| An instrument or type of institution: what it is and may do | 29% | 35% | 13% |
| Who is in charge: body, parent, law | 11% | 12% | 9% |
| A rule: a limit, list or formula in a law | 10% | 10% | **35%** |
| A scheme | 11% | 4% | 10% |
| News, a trend or history | 4% | 4% | 11% |

  (Sorted by hand, one label per question, so read it as "about".)
- I searched the app for 140 core ideas of these pillars by their usual words. **90 brought up no question at all**: public
  goods, moral hazard, gross and net NPA, mutual fund basics, tax buoyancy, the Contingency Fund, principles of insurance, and so on.
- UPSC almost never repeats a question, but it returns to its ideas. In the UPSC app's test on the papers of 2021-2026, 57 to 77 of
  every 100 questions took an idea asked before and asked a **new fact** about it. Only 2 to 5 asked the same fact again.

So the job is to add ideas and instruments, not more rules.

## Which ideas count as important

An idea is on the list only if one of these is true:

1. UPSC has asked about it, and the new question asks something it has not asked yet (98 of the 150).
2. UPSC has not asked it, but it stands next to something it did ask and is standard textbook ground (52 of the 150).

Leave out what a coaching handout would ask and UPSC would not: a portal's name, a launch date, a scheme's exact outlay, a rate
that moves. If you find a better idea than one on the list, tell me and swap it. Do not just add it.

## No repetition

Four sets of questions exist already: the UPSC papers, this app, "From the options" and the four mock papers in the UPSC app.

- Before writing, read **in full** every question named under "Keep away from", and search all four sets for the idea's main
  words. When this list was made, reading in full showed that several first ideas had been asked already.
- The new question must need a fact that none of them needs. New wording for the same fact is a repeat.
- If an idea turns out to be covered, drop it, say so, and put another idea in its place.
- `check-new.mjs` compares with three of the four sets but **not with the mock papers**. Add them before step A.
- After each step, compare the 25 with each other and with the earlier steps by eye. The script sees wording, not ideas.

## How the questions should read

- **Per 25:** 13 "which statements are correct", 6 direct, 2 pairs, 2 "how many", 2 Statement I and II. This follows UPSC's 49
  questions here since 2022. Its 2026 paper had no Statement I and II at all.
- **Shorter.** UPSC's middle question here has 69 words with its options, ours has 88. Aim for 70, and keep each step's middle at 75 or less.
- **Make me think.** Use small cases, sums and "what happens next" instead of definitions. At least 5 in every 25 should be a
  case or a sum. Hard should mean that it needs reasoning, never that it is obscure.
- **No free clues.** Do not let the first statement be true too often, or "how many" always come to two or three. Use "None"
  and "Only one" as answers too. The right option must not stand out by its length.
- **The explanation teaches the idea**, then settles each statement. End with one more fact about the same idea that UPSC
  could ask next.

## Accuracy comes first

There is no answer key behind these questions, so a wrong fact would simply be learnt.

- Every fact needs a source that you have opened. Lines marked **(look up)** can have changed: use the position of today, with its date.
- A second AI answers all 25 without seeing the answers, then checks every fact and link. If it disagrees, fix the question and check it
  again, or drop it.
- Do every sum twice, by two different routes.
- For each "only", "never", "all" and "cannot", look for the exception before you keep the word.

## Order of work

| Step | What | Pillar |
|---|---|---|
| A | Bonds and markets (UPSC's favourite here since 2022, so it goes first) | 1 |
| B | Money and monetary policy | 1 |
| C | Banks and bad loans | 1 |
| D | Companies, insurance and pensions | 1 |
| E | Budget, deficits and the States | 2 |
| F | Taxes and black money | 2 |

One step per "go". Each step ends with its 25 questions in the app and a short report. Save finished questions early: a temporary
folder was wiped once in the middle of a step.

A step is done when:

- `check-new.mjs` finds no problem, the second AI agrees on all 25, and `npm run build`, `npm test` and `npm run check` pass.
- The report gives me: written, fixed, swapped and dropped; anything doubtful; and **three of the questions in full**, so that I can judge the level.
- After step F, `PLAN.md` and `economy-app/README.md` carry the new totals, and the facts that can change are added to the tables in `PLAN.md`.

## Do not

- Change the questions that exist. Another session is checking their explanations and has edits in `data/questions/` that are not
  committed. Add new questions only while that session is idle, under the next free number of each chapter.
- Commit or push until I ask in that message. Never put the SEBI edits that are on hold in `16.json` into a commit by accident.
- Claim that these questions predict the paper. They cover the ideas; UPSC chooses the facts.
