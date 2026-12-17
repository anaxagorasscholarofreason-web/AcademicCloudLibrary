# Project status

## Current phase

Phase 2 — timetable setup prototype in progress. The review flow uses sample
recognition results; real timetable recognition is not connected.

## Architecture

- React and TypeScript, bundled by Vite.
- React Router handles home, library, module, folder, document, timetable, and
  search routes.
- Mock academic data lives in `src/data/library.ts`.
- Confirmed timetable structure is stored in this browser's localStorage. This is
  temporary prototype persistence for small metadata, not the planned offline
  database or cloud synchronization.
- Styling is responsive CSS with Tailwind available for future components.
- No backend, cloud sync, or document persistence yet.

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
- Timetable setup flow with PDF/image selection, proposal editing, module and
  class-session editing, and confirmation.
- Confirmed modules, sections, initial empty folders, and schedule persist in
  localStorage and replace the sample structure in the library.

## Prototype limits

- File selection does not save or upload files.
- Timetable file contents are not parsed; the review screen clearly identifies
  its entries as a sample proposal or the current saved structure.
- The selected timetable file is not uploaded or stored.
- Search reads mock descriptions; there is no document indexing or AI.
- Before confirmation, timetable cards and dates are demonstration data.
- Confirmed structure is stored only in browser localStorage. Document files are
  not stored locally or backed up in the cloud.

## Decisions

- Keep Phase 1 frontend-only and use realistic mock data.
- Keep timetable recognition and AI as suggestions students can review.
- Plan offline-first local saving before cloud sync; never report cloud backup
  until synchronization succeeds.
- Revisit cloud limits and document-processing choices when those phases begin.

## Next tasks

1. Add real timetable PDF/image extraction and recognition, with clear
   uncertainty and user review.
2. Improve schedule editing and validation; decide how students revise or reset
   a confirmed structure.
3. Later phases: authentication, cloud storage, document tools, and offline
   synchronization.
