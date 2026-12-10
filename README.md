# DueMap

DueMap turns class syllabi into one weekly plan. Paste a syllabus or upload a plain-text or searchable PDF file for each course. DueMap finds assignments, exams, quizzes and projects, ranks unfinished work, flags busy weeks, and saves checkmarks in your browser.

## Try the demo

1. Select **Try a sample** to load 21 deadlines from three fictional courses. The demo starts in the week you load it.
2. Open an item from **Do this tonight** and check it off. Reload the page to see the saved checkmark.
3. Open the fourth sample week from **Clash warnings** for the two same-day midterms and the paper due the following day. Edit the paper’s date to see the clash update.
4. Search by title or course, filter by assessment type or date, or select **Hide completed**. Use **Remove sample** to clear the demo courses when you’re ready to plan your own work.
5. Select **Export calendar** to download the visible dated items. Select **All courses** and clear filters to export the full plan.

[Open the live demo](https://duemap.vercel.app).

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

The production build goes to `dist/`. For Vercel, import the repository as a Vite project. The checked-in configuration runs `npm run build`, serves `dist/`, and registers the optional extraction function. No environment variables are required for the default workflow.

## How it works

- Vite, React and TypeScript power the planner. PDF.js reads selectable text in the browser and loads only when needed. Recognized schedule tables keep each date, assessment and weight on the same row.
- The deterministic parser looks for deadline keywords, dates, week numbers and adjacent grade percentages. A first day of term helps resolve yearless dates and course weeks.
- Calendar weeks run Monday through Sunday. DueMap surfaces original extraction notes and keeps uncertain items visible for review. Edit a deadline’s title, assessment type, date or grade weight to update the plan and its exports.
- Use **Add a deadline** to add a missing item to an existing course or start a course manually. **Needs a date** shows items whose exact due date is unknown, including items already placed in a course week.
- The tonight list balances calendar urgency and grade weight. Every ten grade points can move an item about one day up the ranking, capped at four days. It estimates size from item type when weight is missing.
- A clash requires at least two unfinished major items in a current or upcoming week. A known weight of 20% or more counts as major. An exam or project with no listed weight also counts. Calendar export uses all-day entries for exact dates.
- Extracted items, corrections and checkmarks are saved in localStorage and sync between open tabs on the same browser. Pasted text stays in browser memory while you edit. DueMap needs no account, database or API key.
- Remove a deadline in its editor, or select a course and choose **Remove course**. **Undo** restores the most recent removal and its completion state before you reload or make another removal.
- Per syllabus, uploads accept up to 10 MB, 100 PDF pages and 250,000 text characters. Use a searchable PDF or paste the text for a scan. For ambiguous slash dates the parser reads month/day. Use an ISO date such as `2027-01-15` to be explicit.

## Optional AI extraction

To enable the opt-in control on your own Vercel deployment, add `OPENAI_API_KEY` as a server environment variable and redeploy. The app checks whether the function is available before exposing the control. It sends syllabus text only if the user selects AI extraction for that import. DueMap adds suggestions to the locally parsed plan and preserves fields the parser resolved. The local parser handles absent credentials, provider failures, rate limits and oversize text.

The function accepts up to 20,000 text characters and 128 KiB per request. Each warm instance allows up to four requests per client per minute, 24 total per minute, and two simultaneous upstream calls. Apply a project Firewall rule to `POST /api/extract` if you want a per-IP limit across instances. The default workflow and public sample require no paid API usage. [Vercel rate limit setup](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).

## Extraction checks

The [fictional fixture tests](src/lib/extraction-fixtures.test.ts) transcribe 19 expected deadline records across four schedules, separate from the public samples. The tests compare the full set of titles, dates and weights, including two items where the exact date should stay blank. Run them with `npm test -- src/lib/extraction-fixtures.test.ts`. These fixtures measure the checked cases only.

See [ROADMAP.md](ROADMAP.md), the [Devpost copy](SUBMISSION.md), and the [2:20 demo script](VIDEO_SCRIPT.md).

## AI tools disclosure

Built with AI coding assistants. The live sample uses deterministic extraction.

## Credit

Xirc
