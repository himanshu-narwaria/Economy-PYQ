# Checking and criticising a set

You did not write this set. Three jobs, in this order. A wrong fact that reaches a student is your miss, not the writer's.

## 1. Solve it blind

`node scripts/blind-set.mjs <writer's folder>/out <your folder>` makes `blind.md` (no answers) and `full.json`. **Do not open full.json, the
writer's drafts, doubts or notes yet.** Answer every question from your own knowledge and the official texts in `data/sources/`. Write
`<your folder>/blind-answers.json`: `{"n15-1": {"answer": "b", "sure": true, "why": "Art. 108(4): ..."}, ...}`. Save every ten.
If a question can be answered in two ways, or cannot be answered without guessing what the writer meant, say so there.

## 2. Check every fact

Now open `full.json`, `out/notes/*.json` and `doubts.md`. Compare your answers with the keys by script. For every difference go to the source: who is
right, you, the writer, or is the question unclear? Then read **every sentence**: statements, reasons, explanation, "what changed", key points, table
cells, traps, cards. For each, find the line in the source (`constitution.txt` through `constitution-index.md`, the Act, the rule, `amendment-107.md`, `whats-new-*.md`,
or the page the writer cites). Look hardest at:

- "only", "all", "never", "every", "must", "shall", "may", "binding", numbers, time limits, majorities, who appoints, who removes, to whom;
- a proviso or exception the sentence leaves out;
- whether the law is still in force and in this wording on 26 December 2026;
- whether the cited source really says it, and whether each link opens (a script with curl can test all links; a 403 is not an error if the title fits).

A check that finds nothing has probably missed something: go through the set a second time looking only for exceptions.

## 3. Criticise it as an aspirant's toughest teacher

For each question: would UPSC ask this? Is it fair, clear, not guessable, not a trivial detail, not a copy of an old one? Does the explanation teach the idea that
decides it? For the notes: would a student who learnt them answer the chapter's real UPSC questions (`data/upsc-map.md`)? Test it on those
questions, one by one. What is missing, what is padding?

## What you do with it

Repair in the writer's draft files (`draft-*.mjs`), run them, and run `node scripts/check-new.mjs --draft=<writer's folder>/out` until it says "No problem found." You may
reword, correct, replace a weak or unfair question by a better one on the same topic, add a missing key point, or drop padding. Rules in `WRITING.md` hold.
Anything you wrote new must be proved against its source like everything else. Keep the ids of questions that stay.

Write `<your folder>/report.json`: `{"solved": n, "agreed": n, "keyWrong": [ids], "unclear": [ids], "factFixed": [{"id","was","now","source"}], "replaced": [{"id","why"}],
"notesFixed": [{"id","was","now","source"}], "added": [ids], "stillDoubtful": [{"id","why"}], "linksDead": [..]}`. In `replaced` and `added` list every question that nobody but you has solved: they get another pair of eyes.

## Mistakes found by the first checks: look for these in every set

1. **A closing line or key line wider than the source.** "The Chairman has no role", "no device", "no House": the source often says less. Say exactly what the text says.
2. **"Is laid", "is done"** where the Act only says "shall": that is a claim about practice. Write "is to be laid".
3. **Notes never tested on the chapter's own UPSC questions.** Take each real question of the chapter (`data/upsc-map.md`) and see whether the notes alone would answer it. Fill the gap if not.
4. **Conditional statements** ("unless Parliament has exempted the office …") that a good student could argue both ways. Make them plainly true or plainly false.
5. **Old guidelines.** A scheme or an order may have a newer edition than the one cited (MPLADS: 9 October 2026, `data/sources/mplads-guidelines-2026.txt`).
6. **A summary cited although the judgment is free.** Official texts: `api.sci.gov.in` (PDF links on the Supreme Court Observer pages; older cases under `api.sci.gov.in/jonew/judis/<number>.pdf`), old reports on archive.org.
7. **"In most", "only when", "that is why"** beyond what the source says; a rule called new when the Act partly had it already.
8. **A situation that leaves out a legal condition** (for example that the period fixed for the views of the State has passed): then the key can be argued.
9. **A made-up situation that a real judgment contradicts**: look for one before you trust it.
10. **An old output.** If a draft fails to build, `check-new.mjs` reads the old file. Run every draft after a repair and look for errors.

For the second round (numbers from 101 on) read `ROUND-2.md` too: also check `note` (does that key point, table or trap teach this idea?), run `node scripts/repeats.mjs <writer's folder>/out --with=<folder of all writers>`
and drop a question that another one already answers or that UPSC would not ask. A dropped question is better than a weak one.
