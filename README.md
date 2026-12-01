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

## How the scheduling works

1. **Estimate:** `(setup hours + hours per unit × length)` × difficulty × class difficulty × research × grade weight × personal pace, rounded to the nearest half hour. Every factor can be changed in Settings.
2. **Availability:** for each day, `min(max study hours, free waking hours − class meetings − commitments)`, or 0 on non-study days and days off.
3. **Reverse scheduling:** each assignment is placed as late as possible while still finishing by `deadline − buffer`. Assignments are handled latest-deadline first, so when two compete for the same days, the earlier one gets pushed earlier. If there isn't enough time, the extra work is spread out and flagged as over the limit.
4. **Milestones:** the assignment type's steps are laid onto those hours in order, which gives each step a date.
5. **Catch-up mode:** plans are always recalculated from today, so missed milestones are redistributed automatically and marked against their original dates.

Data is saved only in the browser (`localStorage`). No server, no build step. Open `index.html` or serve the folder with GitHub Pages.
