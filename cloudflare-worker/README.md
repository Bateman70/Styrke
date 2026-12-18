# MyStrength Cloudflare Worker + D1 Sync

Replaces Supabase and Render's ephemeral `data/sync_db.json` with a free-tier Cloudflare Worker + D1 SQLite database.

## Setup (one-time)

From the `cloudflare-worker/` directory:

1. Create the D1 database:
   ```bash
   npx wrangler d1 create mystrength-sync-db
   ```
   Copy the `database_id` from the output into `wrangler.toml`.

2. Initialize the `workout_sync` table:
   ```bash
   npx wrangler d1 execute mystrength-sync-db --remote --file=./schema.sql
   ```

3. Deploy the Worker:
   ```bash
   npx wrangler deploy
   ```
   Note the deployed URL (e.g. `https://mystrength-sync.<your-subdomain>.workers.dev`).

4. Connect the app to the Worker:
   - Either set `VITE_CLOUDFLARE_WORKER_URL=https://mystrength-sync.<your-subdomain>.workers.dev` when building the frontend, **or**
   - Paste the Worker URL in the app's **Cloud Sync** modal (or open `https://your-app/?cf_url=https://mystrength-sync.<your-subdomain>.workers.dev`).
