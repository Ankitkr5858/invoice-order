<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/1rX6UUAv9tzJ0gvgLztBioDIe6gvcchLi

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in `.env.local` to your Gemini API key (optional; used for the Dashboard + PO extraction)
3. (For Invoice database storage) create a Supabase project and run the SQL in `supabase/schema.sql`
4. Add Supabase env vars in `.env.local`:

   - `VITE_SUPABASE_URL=...`
   - `VITE_SUPABASE_ANON_KEY=...`
5. (For Order photo uploads) create a Supabase Storage bucket:

   - **Bucket name**: `order-attachments`
   - **Public**: ON (simplest for client-side apps)
   - Then uploads from Order Entry → Manual → Photos will store images in Supabase Storage.
6. (For Media Library) run:

   - `supabase/schema.sql` (adds `media_assets`)
   - If you already created `media_assets` earlier, run `supabase/media_assets_migration.sql` to prevent duplicate "default" images and make Replace truly replace
   - `supabase/storage_policies.sql` (enables public upload/delete policies for `order-attachments`)
   - Media files are stored in the same bucket under `media/...` paths
   - If you see “schema cache” errors, run: `NOTIFY pgrst, 'reload schema';` in Supabase SQL editor, then refresh the app.
7. Run the app:
   `npm run dev`

## Deploy to Netlify

This repo includes `netlify.toml` configured for a Vite SPA (publish `dist/` + redirect to `index.html`).

1. Create a new Netlify site from this repo.
2. In Netlify → Site settings → Environment variables, add:
   - `GEMINI_API_KEY` (optional; enables AI features)
   - `VITE_SUPABASE_URL` (required for DB/storage features)
   - `VITE_SUPABASE_ANON_KEY` (required for DB/storage features)
3. Deploy. Netlify will run `npm run build` and publish `dist/`.
