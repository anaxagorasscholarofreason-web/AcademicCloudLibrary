# Project status

## Current phase

Phase 1 — visual prototype implemented. This build uses mock data and has no
connected storage, timetable recognition, AI, or authentication.

## Architecture

- React and TypeScript, bundled by Vite.
- React Router handles home, library, module, folder, document, timetable, and
  search routes.
- Mock academic data lives in `src/data/library.ts`.
- Styling is responsive CSS with Tailwind available for future components.
- No backend or persistence yet.

## Implemented

- Dark, focused study-space visual direction for desktop and mobile.
- Home with module cards and recent documents.
- Library with module filtering and empty-result state.
- Module views with Lectures, TD, and TP tabs, folders, and document lists.
- Folder navigation and sample document preview/detail pages.
- Timetable week view using sample classes.
- Search by document title, module, section, and sample content description.
- Upload and timetable import dialogs with file selection UI.
- Mobile bottom navigation and responsive layouts.

## Prototype limits

- File selection does not save or upload files.
- Timetable import does not read or store a schedule.
- Search reads mock descriptions; there is no document indexing or AI.
- Timetable cards, counts, and dates are demonstration data.
- Status indicators are prototype labels and do not mean data is persisted
  locally or in the cloud.

## Decisions

- Keep Phase 1 frontend-only and use realistic mock data.
- Keep timetable recognition and AI as suggestions students can review.
- Plan offline-first local saving before cloud sync; never report cloud backup
  until synchronization succeeds.
- Revisit cloud limits and document-processing choices when those phases begin.

## Next tasks

1. Review and refine the Phase 1 screens and visual direction.
2. Phase 2: timetable upload, recognition proposal, editing, and persistent
   academic structure.
3. Later phases: authentication, cloud storage, document tools, and offline
   synchronization.
