# Writing a set of new questions

How one step of `../PLAN.md` is written, so that every step comes out alike. The reader of the questions is a UPSC
Prelims student who knows simple English and no jargon. A wrong fact is worse than no question.

## Order of work

1. **Read the topics** of the step in `../data/syllabus.json`. `"kind": "can-change"` means the facts need a date.
2. **See what exists**: `node scripts/list-questions.mjs --chapter=14` and `node scripts/list-questions.mjs "word|word"`.
   A new question must test something that none of these test, UPSC questions first of all.
3. **Collect sources** before writing: search, then open the page itself
   (`node scripts/get-page.mjs <work folder>/src "name=https://…"`) and read the lines the fact rests on.
4. **Draft** in one file, `<work folder>/draft.mjs`, with the functions of `scripts/question-kit.mjs`.
5. **Run the check**: `node scripts/check-new.mjs --draft=<work folder>/questions`. It must say "No problem found."
6. **Prove it**: go through every sentence of every explanation, not only the listed facts, against the saved pages.
7. **Blind check**: `node scripts/blind-set.mjs <work folder>/questions <other folder>` makes `blind.md` (no answers). A
   second AI solves that first. Then it gets `full.json` and checks every fact and link.
8. **Add** the set with `node scripts/add-questions.mjs <work folder>/questions`, then build and test the app.
   A number that is already used stops it; `--replace` puts a better version in the place of an old question.

## The mix, per 25 questions

- 12 "which statements are correct" (`code`), 5 `direct`, 3 "how many" (`howMany`), 3 Statement I and II (`reason`),
  2 `pairs` (one with coded options, one "how many pairs").
- Every topic of the step gets at least one question; the more important topics get two.
- Answers spread evenly: each letter 5 to 8 times in 25.
- `code`: 3 statements, or 2 (then the options are exactly `1 only`, `2 only`, `Both 1 and 2`, `Neither 1 nor 2`), or
  4. Vary which statements are true. All of them true in 2 to 4 of the 12; no pattern more than 4 times.
- `direct`: the right option must not be the longest one in more than 2 of the 5. Make the wrong options the same kind
  of thing, the same length and tempting for a clear reason.
- `reason`: use the answers a, b, c and d over time; b and d are the rare ones, so use them too.

## Facts

- **Every fact the answer depends on, and every other claim in the explanation, needs a source you have opened.** No
  source: leave the claim out. Good: the Act, NCERT, and pages of RBI, SEBI, PIB, Budget, IRDAI, PFRDA, IBBI, MCA,
  EPFO, MoSPI, sansad.in, BIS. A newspaper is fine for a recent event when no official page can be opened. Never
  Wikipedia, a coaching site, a search result's snippet or an AI summary.
- **Use the position of today**, not of the book (it stops around Budget 2025). Look for changes in 2025 and 2026 for
  every topic. Many old RBI circulars were replaced by Directions dated 28 November 2025; use the newest version. If
  something changed after the book, say so in the explanation: `**What changed after the book:** …`
- **A figure that moves often is never the answer** (repo rate, number of accounts, a year's total). Ask how the thing
  works. A limit fixed in law or a scheme rule may be asked if it matters and has been checked today.
- Check that every scheme, platform, rule or body you name still exists today. Search for "discontinued", "repealed" and
  "replaced" with its name. (A question about SEBI's IRRA platform was written seven months after SEBI had closed it.)
- `can-change` topics carry `asOf: 'YYYY-MM-DD'`, the day of the check. Give it to a settled topic too if its facts can
  change.
- A page behind a captcha, or one that answers 403, is left alone: no way around it, use another source.
- Nothing about the person who asked for the work goes into a search or a web address.

## Mistakes the second AI found in earlier sets

- "Not at all", "only", "never", "no limit" when there is a small exception. Name the exception, or write "as a rule".
- One cause given as the cause, when the source says "one of the reasons". An aim ("to stop leakages") told as a result.
- A rule for one kind of bank or company written as if it held for all of them.
- The name of the source did not match the page: copy the real title and date. A guessed link: open every link.
- A sentence in the explanation that no listed fact covers. That is where most errors were.
- A "how many" question in which one item is a matter of wording. There every single item must be beyond dispute.
- Two statements that are exact opposites, or a strong word such as "permanently" that gives the answer away.

## Words

- Simple, complete sentences. Say what a short form means the first time. Bold only the few words that carry the point.
- A wrong statement is wrong for a reason that can be checked, not because of a trick in the wording.
- The explanation starts with the idea that solves the question (`key`), then gives one reason for each statement
  (`why`: what is true, in one or two sentences, not "this is wrong"), then, if it helps, one more useful thing
  (`close`). 45 to 190 words in all.
- `₹` for rupees, "per cent" in statements, no "crore" confusion, Indian names in full the first time.

## The draft

```js
import { direct, code, howMany, reason, pairs, write } from 'file:///C:/…/economy-app/scripts/question-kit.mjs'
import path from 'node:path'
const out = path.join(import.meta.dirname, 'questions')
const asOf = '2026-12-21'

write('13', [
  code({ point: '13.4', answer: 'a', asOf, lead: 'With reference to …, consider the following statements:',
    items: [['A statement.', true, 'Why it is true.'], ['Another.', true, 'Why.'], ['A third.', false, 'What is true instead.']],
    options: { a: '1 and 2 only', b: '2 and 3 only', c: '1 and 3 only', d: '1, 2 and 3' },
    // for a list of things instead of statements:
    // ask: 'Which of the above are …?', word: 'Item', verdict: { yes: 'included', no: 'not included' },
    key: 'The idea that solves it.', close: 'One more useful thing.',
    facts: [['A claim, as the source has it.', 'Title of the page, date: https://…']] }),
  howMany({ point, answer: 'b', lead, items, ask, word, verdict, key, close, facts }),  // 3 or 4 items; the options are made for you
  reason({ point, answer: 'c', items: [['Statement I', true, 'why'], ['Statement II', false, 'why']], key, close, facts }),
  pairs({ point, answer: 'c', columns: ['Portal', 'Used for'], items: [['left', 'right', true, 'why'], …],
    options, key, close, facts }),   // leave options out for "how many pairs"
  direct({ point, answer: 'd', stem, options: { a, b, c, d }, key, others: 'Why the other options are wrong.', facts }),
], out, 15)   // 15 = the first free number: ids n13-15, n13-16 …
```

`reason` answers: a = both correct and II explains I; b = both correct, II does not explain I; c = only I is correct;
d = only II is correct. `howMany` answers with 3 items: a one, b two, c three, d none; with 4 items: a one, b two,
c three, d four.
