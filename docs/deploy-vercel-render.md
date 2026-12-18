# Deployment: Vercel frontend + Render API

The frontend and API are deployed separately. Browser requests stay on the Vercel origin (`/api` and `/uploads`); `vercel.json` proxies them to the Render web service. This keeps refresh cookies same-origin and preserves the current API paths, SSE chat stream, and image URLs.

## Persistent storage and existing data

The demo Blueprint uses Render Free without a persistent disk. SQLite uses `/tmp/phongtro-demo.sqlite`, and uploads use `/tmp/phongtro-demo-uploads`. Render's free filesystem is ephemeral: the demo database and uploaded files can disappear after a restart, spin-down, or redeploy. On a fresh filesystem, startup creates the schema and seeds the bundled sample locations, amenities, and rooms. Demo seed accounts use invalid email domains, blank phone numbers, and random unshared passwords. Optional admin and owner demo accounts can be provisioned by setting the four `DEMO_*_EMAIL` and `DEMO_*_PASSWORD` environment variables in Render; those values are applied to the database at startup and never belong in GitHub. Use only sample data in this environment; never import the local database or real user uploads. This keeps SQLite and does not migrate the database engine.

The demo deploy does not copy the workspace's `data/` or `uploads/` to Render. Do not transfer real records or uploads to this demo. Since its storage is temporary, use it only for testing; do not rely on accounts, chats, rooms, or uploaded images surviving a restart or redeploy.

For a later production deployment, persistent storage or a managed database will be needed. Any migration of the local database or change of database engine is a separate task and requires explicit approval.

## Render setup

1. Push the reviewed source to a GitHub repository. The root `render.yaml` declares a Node 24 API-only Free web service, `/api/health` health check, temporary SQLite and uploads paths, and a generated JWT secret.
2. In Render, create a Blueprint from that repository. Set `APP_ORIGIN` to the Vercel production origin when prompted. Render generates `JWT_SECRET`; enter AI provider keys in the Render Dashboard if needed for LLM features. Never put them in the repository or Vercel.
3. To provision admin and owner demo logins, set `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASSWORD`, `DEMO_OWNER_EMAIL`, and `DEMO_OWNER_PASSWORD` together in the service's Environment settings, then save and redeploy. Use distinct emails and strong passwords of at least 12 characters. Do not send passwords in chat. The startup process updates only the bundled demo seed accounts and rejects email collisions with other users.
4. If Render cannot allocate the requested service name, note the actual `onrender.com` hostname and update the two Render destinations in `vercel.json` before deploying the frontend.
5. Confirm the Render service starts on its injected `PORT` and binds `0.0.0.0`. Check `/api/health`; it must report `status: healthy` and `db_connected: true` before routing production traffic.

## Vercel setup

1. Import the same GitHub repository into Vercel. Use the repository root, Vite framework, `npm run build:frontend`, and `dist`; these are also declared in `vercel.json`.
2. Deploy after the Render hostname is confirmed. `vercel.json` proxies `/api/*` and `/uploads/*` to Render before the SPA fallback, so direct navigation and browser refreshes serve `index.html`.
3. Set Render `APP_ORIGIN` to the exact Vercel production origin, such as `https://your-project.vercel.app` (comma-separate any additional trusted production custom domains). Since the browser calls Vercel same-origin, the HttpOnly `SameSite=Lax; Secure` refresh cookie continues to work. Do not set a cookie domain for the Render hostname.
4. In Google OAuth settings, add the deployed site's origins if Google sign-in is enabled. Keep `GOOGLE_CLIENT_ID` on the backend; the existing config endpoint supplies only the public client ID to the browser.

## Validation and account access

Run `npm run lint`, `npm run test:ai`, and `npm run build` before pushing. After deployment, verify Vercel deep-link refresh, `GET /api/health`, room search, AI chat with a configured provider, SSE streaming, login/refresh/logout, room image upload/read, and admin endpoints with authorized credentials. A Vercel page loading by itself does not mean the full application is deployed.

GitHub repository access and Render Blueprint creation require your account login. Complete those steps in the provider dashboards or authenticated CLIs; never share passwords, API keys, OAuth tokens, or database backups in chat.
