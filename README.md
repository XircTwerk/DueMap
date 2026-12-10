# DueMap

DueMap turns class syllabi into one weekly plan. Paste a syllabus or upload a plain-text or searchable PDF file for each course. DueMap finds assignments, exams, quizzes and projects, shows their dates and stated grade weights, and saves checkmarks in your browser.

Select **Try a sample** to load three fictional courses and explore the planner in one click. [Open the live demo](https://duemap.vercel.app).

## Run locally

Use Node.js 24.

```sh
npm ci
npm run dev
```

```sh
npm test
npm run lint
npm run build
npm run preview
```

The production build goes to `dist/`. For Vercel, import the repository as a Vite project. The checked-in configuration runs `npm run build` and serves `dist/`. No environment variables are required.

## How it works

- Vite, React and TypeScript power the planner. PDF.js reads selectable text from PDFs in the browser and loads only when needed.
- The deterministic parser looks for deadline keywords, dates, week numbers and adjacent grade percentages. A first day of term helps resolve yearless dates and course weeks.
- Calendar weeks run Monday through Sunday. DueMap preserves uncertain items in **Needs a date** and surfaces extraction notes for review. Check the extracted schedule against your syllabus, especially for tables, unusual date formats and syllabus changes.
- Imported text stays in browser memory while you edit. Extracted items and checkmarks are saved in localStorage. DueMap needs no account, database or API key.
- Per syllabus, uploads accept up to 10 MB, 100 PDF pages and 250,000 text characters. Use a searchable PDF or paste the text for a scan. For ambiguous slash dates the parser reads month/day. Use an ISO date such as `2027-01-15` to be explicit.

See [ROADMAP.md](ROADMAP.md) for the remaining milestones.

## AI tools disclosure

Built with AI coding assistants. The current app uses a deterministic parser and runs without an AI service.

## Credit

Xirc
