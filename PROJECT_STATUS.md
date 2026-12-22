# Project status

## Where the app is

Academic Cloud Library is a React + TypeScript study library with Supabase Auth, per-user profiles, and a confirmed timetable stored in Supabase. The timetable builds each user's module and section list. Each section currently has one generated folder. The same IDs are now used to attach uploaded documents.

## Implemented

- Google and email sign-in, profile setup, and user-specific profile display.
- Per-user timetable loading and saving, with editable sessions and persisted module names, types, rooms, and timetable structure.
- Private document metadata in Supabase and private file bytes in Cloudflare R2.
- Authenticated Edge Functions for upload URL creation, upload confirmation, secure preview/download URLs, and deletion.
- Document listing, upload progress and retry, rename, move, preview, download, and confirmed deletion in the existing library UI.
- The timetable recognition function remains separate and unchanged.

## Document storage flow

The browser asks Supabase for a five-minute presigned R2 PUT URL, uploads the file directly, then asks the function to verify its stored size and mark its metadata `ready`. Only ready documents appear in the signed-in library. R2 object keys and credentials stay inside the Edge Functions; downloads use ten-minute presigned GET URLs. The R2 bucket must remain private.

The `documents` table stores the owner, module ID, section, generated folder ID, name, MIME type, size, R2 key, status, and timestamps. Modules and folders are derived from the owner's confirmed timetable, so the database validates folder targets against that user's timetable session rows.

## Required configuration

Configure these Supabase Edge Function secrets in the Supabase dashboard:

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET`

The functions also use Supabase's function-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. R2 secrets are server-side only and must not be added to Vite variables or `.env.example`.

In Cloudflare R2, add bucket CORS for the deployed app origin and local app origin. Allow `PUT` and `GET`, and allow the `Content-Type` request header. The browser sends PUTs to presigned object URLs and previews files through presigned GET URLs. Do not enable public bucket access.

## Database and function rollout

Apply `supabase/migrations/202612200003_documents.sql` through the Supabase migration workflow. Deploy the `request-upload`, `confirm-upload`, `request-download`, and `delete-document` functions. Configure secrets before testing uploads. No database or deployment action was run while implementing this feature.

## Remaining checks

- Configure the real Supabase function secrets and R2 bucket CORS in the project dashboard.
- Apply the documents migration and deploy the four document functions.
- Manually verify upload, preview/download, rename, move, delete, and rejected file types/sizes in the connected Supabase project.
- Verify the deployed R2 API token is scoped to the intended private bucket.
