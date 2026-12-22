# Academic Cloud Library

A study library for students, built with React, TypeScript, and Supabase. Signed-in users can organize and persist their timetable and store private documents in Cloudflare R2 with metadata in Supabase.

## Local development

1. Install Node.js.
2. Run `npm install`.
3. Set the frontend Supabase URL and publishable/anon key in the local Vite environment as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Run `npm run dev`.

Use `npm run lint` and `npm run build` for code checks and a production build. Never use an R2 secret as a `VITE_` variable.

## Document storage setup

The bucket must be private. Add these secrets under the Supabase project's Edge Function secrets; do not put them in browser environment files:

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET`

The Edge Functions also use Supabase's `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` function environment values. The browser receives only short-lived presigned object URLs.

Configure CORS on the R2 bucket for the deployed app origin and the local Vite origin. Allow `PUT` and `GET` and allow the `Content-Type` request header. Keep the bucket private and do not enable public URLs.

Apply the migration and deploy the functions from the project root after linking the Supabase CLI to the intended project:

```sh
npx supabase db push
npx supabase functions deploy request-upload
npx supabase functions deploy confirm-upload
npx supabase functions deploy request-download
npx supabase functions deploy delete-document
```

The migration adds `public.documents`, owner-scoped RLS, and a check that links each document to a module/section/folder derived from the owner's timetable. Pending uploads older than 24 hours can be found with the query documented in the migration for future cleanup.

See [PROJECT_STATUS.md](./PROJECT_STATUS.md) for the current implementation and remaining project setup.
