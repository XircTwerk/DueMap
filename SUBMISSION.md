# DueMap

## Short description

Turn your syllabi into one plan. See what to do tonight and spot deadlines that pile up across courses.

## Inspiration

Two midterms fall on the same day. One is worth 20% of its course grade, the other 25%. The next day, a third course has a paper worth 20%. Each syllabus shows one piece of that week. DueMap puts the three together so a student can start the paper while there’s still time.

## What it does

Paste a syllabus or upload a searchable PDF or text file for each course. DueMap pulls the assignments, quizzes, exams and projects it recognizes into one weekly plan. **Do this tonight** ranks unfinished work by urgency and grade weight. **Clash warnings** show the dates and course names for major deadlines that fall in the same week.

When a syllabus changes, edit the title, assessment type, due date or grade weight. Add a missing deadline or start a course by hand. DueMap updates priorities, clashes and calendar export from the plan and saves changes in the browser.

Search titles and courses, filter by type and date, or hide finished work. Export the dated results to an all-day `.ics` calendar. Remove an outdated deadline, a course, or the sample courses, then undo the removal if needed.

## How it works

A deterministic TypeScript parser runs in the browser. It reads dates, course weeks, assessment keywords and grade percentages. The term start helps place dates without a year and deadlines that only list a course week. When DueMap knows the week but has no exact date, the item stays visible and can be dated later. PDF.js reads selectable text from uploads.

The public demo works without a sign-in, database or API key. Deployments with credentials can offer opt-in AI suggestions through a server-side Vercel function with rate limiting and a request size cap. The local parser remains available.

## What we verified

In four fictional fixture schedules separate from the public demo, the parser matched all 19 expected records on title, date and grade weight. Two deadlines correctly remained without an exact date. The fixtures cover distinct date formats, week-relative rows, split title and due-date lines, and grading policies mixed with schedules. The test cases are reproducible from the source code.

## Try it

Select **Try a sample** to load 21 deadlines across three fictional courses. Open the first clash, then edit the position paper to a week later to see that clash shrink to the two midterms. [Open DueMap](https://duemap.vercel.app).

## Built with

Vite, React, TypeScript, PDF.js, Vitest, ESLint, Vercel and the optional OpenAI API.

## AI tools disclosure

Built with AI coding assistants. The live sample uses deterministic extraction.

## Credit

Xirc
