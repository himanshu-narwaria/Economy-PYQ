# The second round: three times the questions, none of them padding

The student asked for three times as many questions "without compromising quality, only questions needed for UPSC, no repeat".
There were 564 questions and about 1,130 more were wanted; 1,032 passed (26 December 2026). `WRITING.md` holds in full; this page says what is different.

**The number is a ceiling, not a duty.** If a chapter has fewer good ideas than its target, hand in fewer and say so. One padded question
costs the student more than ten missing ones.

## Step 1. Ideas before questions

Write `<your folder>/ideas.json`, a list, best first, about 1.3 times your target:

```json
{ "id": "p15-101", "point": "15.8", "grade": "A", "form": "code", "hard": 2,
  "idea": "The one thing that decides the question, as a full sentence.",
  "tests": ["Each fact or statement the question would put, true ones as they are", "false ones as they would be printed, with (false) at the end"],
  "basis": "Constitution, Article 101(3)(b) and its proviso",
  "why": "like 2024-gs-093, but for resignation instead of absence",
  "note": "k15-3" }
```

- `id`: p, chapter, then a number from 101 (from 201 if your brief says so). `form`: direct, code, howMany, conclusion, rows, pairs, reason, situation. `hard`: 1 to 3.
- `grade` **A**: UPSC has asked this kind of thing, or it is a central rule every good book teaches and no question here tests yet. **B**: less central, but at the depth
  UPSC used in 2023 to 2026, and a sibling of something it asked. Anything else is a **C: do not list it.**
- `why` names a real UPSC question it is modelled on or next to, or says which line of the syllabus makes it needed. If you can write neither, it is a C.
- `note`: the key point, table or trap of the chapter's notes that teaches the idea, or null when none does (`node -e` over `../data/notes/<chapter>.json`).

**C, never written:** serial numbers and dates for their own sake; names of commission members; headquarters; numbers of sections; year of a minor Act; who was the first …; counts that change; a scheme's
budget; a detail nobody would use to understand how the State works; anything a coaching test would ask only because it is hard to know.

**Where good new ideas come from** (go through all of these for your topics):
1. the Articles of your topics, clause by clause, with provisos and exceptions (`constitution-index.md`): who, what, when, by what majority, what happens then;
2. each UPSC question of the chapter (`upsc-map.md`): what is its *sibling*? Same rule for the State, the other House, the other office, the reverse case;
3. the Acts, rules and NCERT chapters in `sources/`; what they say beyond the Constitution;
4. what changed from 2024 to 2026 (`whats-new-*.md`, `amendment-107.md`);
5. differences between two things students mix up; the chain "what follows if …"; the line between Constitution, law, rule and convention;
6. a real situation in which the rule has to be used;
7. the topics with no or one question so far: `node scripts/list-questions.mjs --chapter=<n>`.

## What a repeat is

**Two questions repeat each other when a student who remembers the first can answer the second without knowing anything more.** Another form, another order or the reverse
wording does not make it new.

- The idea of each question is tested nowhere else: not by the UPSC questions, the 564, the "From the options" questions, the mock papers, nor the other writers.
- A single statement may touch a fact that another question also uses **only if this question is decided by something else**, and at most one such statement in a question.
- Tool: `node scripts/repeats.mjs <your folder>/ideas.json --with=<folder of all writers>` lists the nearest facts; run it again on `<your folder>/out`. It only points; read each pair and decide.
  Search as well: `node scripts/list-questions.mjs "word|word"`.
- The table "Who writes what" in `WRITING.md` holds. If your idea belongs to another chapter, leave it there.

## Step 2. The gate

Critics read all the ideas side by side and mark each: `keep`, `drop`, `change` (how) or `move`. You get the result as `<your folder>/verdict.json`. Write only what was kept or changed.

## Step 3. The questions

- `write(chapter, [...], out, 101)` (or 201): the numbers from 101 on are the second round. Each question also has `plan: 'p15-101'`, `idea: '…'` (the final one) and `note: 'k15-3'` or `note: null`.
- The mix, the length, the answer pattern and the rules on facts are those of `WRITING.md`. Two or three in 25 are situations.
- Go deeper, not narrower: prefer a question that needs two rules together, or a rule and its exception, to one that needs a rarer fact.
- An explanation must stand alone: the student may meet this question months after reading the chapter.
- Then `node scripts/check-new.mjs --draft=<your folder>/out` until "No problem found.", then the repeat-finder on `out`, then every sentence against its source, then `doubts.md`.
- Save after every ten questions, so that nothing is lost if you are stopped.

## Step 4. Blind check

As in `CHECKING.md`, by somebody else. The checker also asks of every question: *is it needed?* and *does another question already answer it?* and may throw it out.
In `report.json` add `"dropped": [{"id","why"}]`.

## Step 5. The whole set, and the gaps

- Critics read whole groups of chapters side by side, with every older question, and look for repeats in other words, contradictions and weak questions. Word comparison misses most of these.
- Then others look from outside for what is still missing: older UPSC papers, CAPF, CDS, NDA and EPFO papers, Mains GS II, NCERT, the news, and the topics of the index with few questions.
  For a topic, fill a grid: the rule, its exception, the steps, who decides, what follows if it is not done, what it is taken for, why it is so. Only an empty box that UPSC would ask gives an idea.
- Their ideas go through steps 2 to 4 like all others. Whoever changes an option or a statement after the blind check gives the question to a new blind solver.

**What went wrong most often** (26 December 2026), so look for it first:
- one plainly false statement stands in all three wrong options, so the rest never decides;
- the stem or another statement gives the answer away, or a hint word does ("whenever", "every", "may order");
- the point was already asked in a "From the options" or mock question, in other words;
- a statement is a little wider than its source, one Judge's opinion is told as the Court's, or a ruling is known only from a news page;
- `note` names a key point that is on the same subject but does not teach what decides the question: then it must be null.
