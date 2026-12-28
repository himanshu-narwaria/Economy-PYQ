# Polity Practice: the plan

An app for UPSC Prelims polity, made the way Economy Practice was, and better: it teaches a chapter, tests it the way UPSC does
now, and brings back what you forget before 23 May 2027. Opens by double-click, needs no internet.

Written 26 December 2026.

## What is in it

| | Economy Practice | Polity Practice |
|---|---|---|
| Topics | the book's index | the book's index (22 chapters, 180 topics) **and 123 topics it leaves out**, nine more chapters |
| UPSC questions | 222 | 185, 2016 to 2026, each on its topic, with the scanned page |
| New questions | 907 | **1596**: 564 in the first round (50 of them held back as two unseen papers) and 1032 extra ones |
| Notes | none | **every chapter**: 358 key points, 70 comparison tables, 131 traps, 100 changes after the book |
| Memory cards | none | **428**: Articles, cases, amendments, bodies, numbers, terms, with spaced revision |
| UPSC's 2026 question forms | not used | "Which conclusion is correct?", tables of three columns, situations with 'X' and 'Y' |
| Exam date | not known to the app | days left, and a pace that finishes in time |

**Where the added topics come from:** UPSC's own syllabus lines ("Constitution, Political System, Panchayati Raj, Public Policy, Rights
Issues"; Mains GS Paper II), the 185 questions UPSC asked, the subjects of the standard textbook on polity, and NCERT. The app
marks each one "Added", and `data/syllabus.json` says why it is there.

## The seven units

1. **Making and basics of the Constitution**: chapters 1 to 5; added 23 Parts, Schedules and key amendments
2. **Territory, citizenship and rights**: 6 to 10
3. **Centre, States and local government**: 11, 12, 18, 19
4. **Executive and legislature**: 13 to 16
5. **Judiciary and landmark judgments**: 17; added 24 Landmark judgments and doctrines
6. **Bodies, services and elections**: 20, 21, 22; added 25 Statutory and investigating bodies, 26 Civil services
7. **Beyond the book**: added 27 Political ideas, 28 Rights and key laws, 29 Criminal justice and security laws, 30 Governance,
   and 31 Polity in Trends, a heading the book has without any topics

## How errors are kept out

1. **One set of official texts** in `data/sources/`: the Constitution, about 45 Acts, rules, NCERT. Everyone checks against the same words.
2. **Two researchers** list everything that changed from 2024 to December 2026, with links.
3. **Ten writers**, each two to four chapters, by the rules in `polity-app/WRITING.md`. A script rejects broken formats, guessable
   patterns and wording close to an existing question.
4. **Ten checkers**, never the writer. Each solves the set blind first, then checks every fact, note and card, then judges it as a
   critic: is it what UPSC would ask, is it fair, is it clear?
5. **Final critics**: one on the whole set (repeats, contradictions between chapters, gaps), one on the app as a student uses it.

**What the checks gave (26 December 2026).** Every one of the 564 new questions was solved blind by someone who had not written it, before the
key was seen: no wrong key was left at the end. The two critics of the whole set found 8 contradictions between chapters, 8 repeated cards and 14
questions that asked nearly the same thing twice: all corrected or rewritten, and the rewritten ones solved blind again. The critic of the app
played a student from today to the exam and found that the day had no end, that revision piled up, and that the last days were not calm: repaired.

**What can still change before the exam:** `data/recheck-2027.md` lists the facts to look up again in the second half of April 2027.

This makes errors rare. It cannot promise zero, so each question has its sources and "Report an error", and is labelled AI-written.

## New questions by chapter: the first round

More where UPSC asks more. The 24 questions that mix chapters, as UPSC does, are counted in the chapter they lean on.

- Unit 1: ch. 1: 10, 2: 12, 3: 13, 4: 10, 5: 8, 23: 23
- Unit 2: ch. 6: 13, 7: 12, 8: 35, 9: 14, 10: 6
- Unit 3: ch. 11: 29, 12: 13, 18: 19, 19: 24
- Unit 4: ch. 13: 32, 14: 10, 15: 51, 16: 8
- Unit 5: ch. 17: 26, 24: 16
- Unit 6: ch. 20: 22, 21: 10, 22: 29, 25: 20, 26: 17
- Unit 7: ch. 27: 19, 28: 20, 29: 20, 30: 6, 31: 17

Total 564.

The plan's critic compared the first version with the real questions. Changed after that: more on tribes, the President and criminal law, less on judgments and
theory of federalism; longer questions, as UPSC's are now; 16 UPSC questions found under other subjects; four topics added; shorter notes; every fact on the
Constitution carries its own words, which a script finds in the text; two papers held back unseen for April and May.

## The app

Same look as the Economy and UPSC apps: white, Lexend and Atkinson Hyperlegible, dark theme, phone width, progress kept in the browser
(under its own names, `polity-…`), export and import.

| Screen | What it does |
|---|---|
| **Today** | Tells you when the day's work is done. Days to the exam; one set to start: revision due, cards due, new questions spread over chapters; the seven units |
| **Unit** | Its chapters as cards: asked N times, progress, "Learn" and "Practise" |
| **Chapter** | *Learn*: how UPSC asks it, key points, tables, traps, what changed. **Recall mode** hides the bold words, table cells and the truth behind each trap until you tap. *Topics*: every topic with its questions and a practise button. *Questions*. |
| **Cards** | Drills by kind (Articles, cases, amendments, bodies, numbers, terms) or by unit; "Knew it / Not yet"; comes back after 1, 3, 7, 21 and 60 days, never planned after the exam |
| **Last day** | The first four points and two traps of every chapter on one page, also to print |
| **What changed** | Every rule that changed after the book, newest first, with date and source |
| **Questions, Tests, Revise, Me** | As in Economy, with the faults below repaired |

**Faults known from Economy Practice, repaired here:** the search box loses letters while typing; "Retry the N wrong now" does nothing; a right
guess before its date pushes revision later; wrong text for "Fairly sure"; a verdict on a test too short to judge; "0 of 0" after looking through
blanks; the chapter label that sticks; a held arrow key logs skips; leaving a set loses the place in the list; UPSC questions without a key counted
as untried; today's set stays in a few chapters; no exam date; blank answers in tests and "just show the answer" never come back for revision.

**When a question comes back:** wrong or blank, the next day, then after a week, then after six weeks. Guessed right: after a week, then six
weeks. Fairly sure and right: once, after six weeks. Sure and right: not again. The first plan (1, 3, 7, 21, 60 days) was played through to the
exam with a model student: at 20 questions a day 462 were waiting on 10 April. Now it is 37 at the most, and everything ever wrong comes back once more in May.

## Data

`data/syllabus.json`, `data/upsc-questions.json`, `data/upsc-chapters.json`, `data/upsc-points.json`, `data/questions/<chapter>.json`,
`data/notes/<chapter>.json`. `npm run build` puts them into one file, `bank.js`, and stops if anything is wrong. `bank.notes[chapter]` is
`{ chapter, asOf, about, howAsked, points[{id,point,text,basis}], tables[{id,title,columns,rows,basis}], traps[{id,wrong,right,basis}],
changes[{id,before,now,date,basis}], cards[{id,type,front,back,basis}] }`; ids are k, t, x, g, c plus chapter and number (`c13-4`).

## The second round: 1032 extra questions (26 December 2026)

The wish: three times as many new questions, without loss of quality, only what UPSC needs, no repeats. Three times 564 would be 1,692; there are now
**1596**, that is 2.83 times. It stops there on purpose: the last searches found hardly anything that was new and that UPSC would ask.

**How they were made** (rules in `polity-app/ROUND-2.md`):
1. 21 writers first wrote only ideas, about 1,300. Critics threw out what was asked already, trivial or disputed, before a question was written.
2. Every question was solved blind by someone who had not written it. One key was wrong in law; that question is out. What was rewritten was solved blind again by another one.
3. Five critics read the whole set across the chapters and took out the repeats that word comparison misses.
4. Then twelve searchers looked for gaps from outside: UPSC Prelims 1995 to 2015, CAPF, CDS, NDA and EPFO papers from 2014 to 2026, 14 years of Mains GS II, NCERT classes 7 to 12,
   the news of 2025 and 2026, and every topic of the index that had fewer than five questions. Their finds went through the same steps, and two more critics compared them with the whole set.

**How much of UPSC's own ground is covered** (estimates of the searchers): about 95% of the polity facts asked in Prelims 2010 to 2015, about 95% of some 520 polity questions in 42 papers
of CAPF, CDS, NDA and EPFO, about 95% of the polity news of 2025 and 2026. The gaps they found are now filled where a good source could be opened.

**In the app** the extra questions carry their own mark. The first round comes first, and "done" counts only that; the extra ones follow where the student is weakest, and in the timed tests.

Extra questions by chapter:
- Unit 1: ch. 1: 25, 2: 18, 3: 17, 4: 17, 5: 3, 23: 29
- Unit 2: ch. 6: 26, 7: 22, 8: 59, 9: 19, 10: 10
- Unit 3: ch. 11: 62, 12: 22, 18: 40, 19: 43
- Unit 4: ch. 13: 39, 14: 20, 15: 94, 16: 21
- Unit 5: ch. 17: 65, 24: 30
- Unit 6: ch. 20: 35, 21: 13, 22: 63, 25: 40, 26: 30
- Unit 7: ch. 27: 33, 28: 66, 29: 50, 30: 12, 31: 9

Total 1032.
