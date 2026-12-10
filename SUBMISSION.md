# DueMap

## Short description

Turn multiple syllabi into one weekly plan, see what to do tonight, and spot deadline clashes early.

## Inspiration

A syllabus tells you what one course expects. Planning gets harder when each course uses a different format and all the dates matter at once. A student can miss the week when two midterms and a major paper converge, even after reading every syllabus.

## What it does

Paste a syllabus or upload a searchable PDF or text file for each course. DueMap extracts assignments, quizzes, exams, and projects into a shared weekly plan. Filter by course, check off finished work, or export the current view's dated items as an `.ics` calendar file. Checkmarks are saved in the browser.

**Do this tonight** ranks unfinished work using time until its deadline and estimated size. **Clash warnings** show the weeks with multiple major deadlines so students can plan ahead.

## How it works

A React and TypeScript app runs a deterministic parser in the browser. It reads date formats, course week numbers, assessment keywords, and grade percentages. A term start helps resolve dates when the syllabus gives a week number or omits the year. Items with uncertain timing stay visible for review. PDF.js extracts selectable text from PDF uploads.

The sample and default workflow run without a sign-in, database, or API key. Optional AI extraction uses a Vercel function with a request size cap and rate limiting. The key stays on the server and the local parser remains available.

## What was challenging

Syllabus rows can mix grading policies, course weeks, and real due dates. The parser tests cover these cases and preserve uncertainty when a specific date cannot be determined. The planner can put week-only items in a weekly view while keeping calendar export limited to items with exact dates.

## Try it

Select **Try a sample** to load 21 deadlines across three fictional courses. The sample starts in the current calendar week. Jump to the fourth sample week to see two midterms on the same day and a position paper due the next day. Check off a deadline to see how progress and priorities update. [Open the live demo](https://duemap.vercel.app).

## Built with

Vite, React, TypeScript, PDF.js, Vitest, ESLint, Vercel, and the optional OpenAI API.

## AI tools disclosure

Built with AI coding assistants. The live sample uses deterministic extraction.

## Credit

Xirc
