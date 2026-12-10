# DueMap roadmap

**Current milestone** M4 complete · Final Devpost review

## M0 · Scaffold and deploy

- [x] Set up Vite, React and TypeScript with lint, test and build scripts.
- [x] Configure Vercel to serve the static build from `dist/` without environment variables.
- [x] Deploy to Vercel and verify the hosted app.

## M1 · Parser and weekly plan

- [x] Parse dates, course weeks, deadline keywords and grade weights locally.
- [x] Import pasted text, plain-text files and searchable PDFs for multiple courses.
- [x] Add three fictional sample syllabi and a one-click demo.
- [x] Show a unified weekly plan with course filters and locally saved completion.
- [x] Pass parser tests, lint, production build and browser smoke checks.

## M2 · Priorities, clashes and calendar

- [x] Rank a “Do this tonight” list by urgency and size.
- [x] Warn when several high-impact items land in the same week.
- [x] Export dated items to an `.ics` calendar file.

## M3 · Optional AI mode

- [x] Add a server-side Vercel function that reads `OPENAI_API_KEY` only from the server environment.
- [x] Enforce rate limits and an input size cap.
- [x] Use the deterministic parser silently when the key is missing.

## M4 · Polish and submission

- [x] Polish the mobile experience and demo walkthrough.
- [x] Write `SUBMISSION.md` for the GenHacks Devpost entry.
- [x] Write `VIDEO_SCRIPT.md` for a 2–3 minute demo.
- [x] Add deadline corrections, verify the responsive planner, and test four additional fictional schedules.
- [x] Add undoable removal for deadlines, courses and sample data, plus a completed-items filter.
- [x] Add search, type and date filters, manual deadlines, title and assessment corrections, and visible calendar export feedback.
