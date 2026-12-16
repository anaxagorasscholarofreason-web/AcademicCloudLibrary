# Project status

## Current phase

Phase 0 — project foundation. Phase 1 (visual prototype) has not started.

## Architecture

- React and TypeScript, bundled by Vite.
- Tailwind CSS is available for styling; current starter styles are plain CSS so
  the visual direction remains easy to change.
- React Router provides the initial home and library routes.
- No backend, authentication, cloud storage, or AI integration yet.

## Implemented

- Vite React/TypeScript scaffold.
- Responsive app shell and two placeholder routes (`/` and `/library`).
- Tailwind CSS plugin configured.
- Git repository initialized.

## Decisions

- Keep Phase 1 frontend-only and use mock data.
- Keep timetable recognition and AI as later suggestions that the student can
  review, not automatic decisions.
- Plan offline-first local saving before cloud sync; never label a file backed up
  until cloud sync succeeds.
- Revisit cloud provider limits and document-processing choices when those phases
  begin.

## Known issues

- No tests or real product workflows yet.
- No persistence; placeholder pages reset on refresh.

## Next tasks

1. Agree on the visual direction for Phase 1.
2. Build the library and timetable prototype with realistic mock data.
3. Add onboarding and editable academic structure in Phase 2.
