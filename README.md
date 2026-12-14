# Due Process

**Because knowing when it's due isn't knowing when to start.**

Due Process is an assignment planner that works backward from a deadline. It estimates how long an assignment will take, fits that time around your classes, job, and other assignments, and gives you a start date, daily milestones, and a to-do list for each day.

## Pages

| Page | File | What it does |
|---|---|---|
| Home | `index.html` | Problem statement, how it works, tool links, testing results log |
| My Profile | `profile.html` | Classes (difficulty + meeting days), commitments, study hours, study days, session length, buffer, pace |
| New Assignment | `new.html` | **Tool 1: Start Date Calculator.** Live recommended start date, estimate breakdown, and milestone preview |
| My Action Plan | `plan.html` | **Tool 2: Step-by-Step Planner.** Checkable milestones, day-by-day schedule, actual-time logging, copy/print/.ics export |
| My Dashboard | `dashboard.html` | **Tool 3: Workload Dashboard.** Today's to-do, workload warnings, daily workload chart, all assignments, estimate accuracy tracker |
| Settings | `settings.html` | Estimation multipliers, hours per assignment type, early-completion mode, weekends off, days off, backup/import/reset |

## Optional details & custom steps

- **More details** (New Assignment): your own time estimate (replaces the calculator), max hours per day on this assignment, a "can't start before" date, an instructions/rubric link, and notes.
- **Customize steps**: rename, reorder, remove or add steps; set your own minutes for any step (blank = suggested time); give a step a "finish by" checkpoint date.
- **After the plan is built**: on My Action Plan, use **Edit steps & times** or **+ Add step**. The schedule recalculates live as you edit.

## How the scheduling works

1. **Estimate:** `(setup hours + hours per unit × length)` × difficulty × class difficulty × research × grade weight × personal pace, rounded to the nearest half hour. Every factor can be changed in Settings.
2. **Availability:** for each day, `min(max study hours, free waking hours − class meetings − commitments)`, or 0 on non-study days and days off.
3. **Reverse scheduling:** each assignment is placed as late as possible while still finishing by `deadline − buffer`. Assignments are handled latest-deadline first, so when two compete for the same days, the earlier one gets pushed earlier. If there isn't enough time, the extra work is spread out and flagged as over the limit.
4. **Milestones:** steps are placed in reverse order, from the last one back. A step with a "finish by" checkpoint pulls everything before it earlier. Each step's date is the last day it's worked on.
5. **Catch-up mode:** plans are always recalculated from today, so missed milestones are redistributed automatically and marked against their original dates.

Plans are saved only in the browser (`localStorage`).

## AI features

- **AI Planner** (`breakdown.html`): paste or upload directions (PDF, .docx, .txt, .md). AI returns deliverables and work sessions with minutes and dates that fit your free time. Everything is editable (time, day, deliverable or not, include/exclude, order). You get edit, to-do list and calendar views, plus **Fit to my schedule**, **Save to my plans**, `.ics` export, Google Calendar links, copy and print.
- **Study coach** (every page): a chatbot for assignment and school questions, personalized with your saved plans (you can turn that off).
- Both run on **Cloudflare Workers AI** (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`) through `worker/ai.js`. It's free on Cloudflare's free plan and needs no API key. Where AI isn't available (GitHub Pages, a local file), both fall back to built-in offline helpers.

## Deploy on Cloudflare (gives a `*.workers.dev` link)

1. dash.cloudflare.com → **Workers & Pages** → **Create** → **Import a repository** → pick this repo, production branch `main`.
2. Leave the build command empty. The deploy command is `npx wrangler deploy` (the default). `wrangler.jsonc` already sets up the static site, the `/api/*` Worker, and the Workers AI binding.
3. Deploy. Your link is `https://due-process.<your-subdomain>.workers.dev`. Every push to `main` redeploys within a minute or two.
4. To check AI, open `/api/health` on your link. It should show `"ai": true`.

Deploying as a **Pages** project instead also works: `functions/api/[[path]].js` handles `/api/*`. Add a Workers AI binding named `AI` under the Pages project's Settings → Bindings, then redeploy.

## Files

- `*.html`, `css/`, `js/`: the static site (`js/core.js` is the data and scheduling engine, `js/ai.js` is the AI client and chat widget)
- `worker/`: the Cloudflare Worker (`/api/chat`, `/api/breakdown`, `/api/health`)
- `presentation.html`, `takeaways.html`: the final presentation slides
