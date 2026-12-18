# Deployment: Vercel frontend + Render API

The frontend and API are deployed separately. Browser requests stay on the Vercel origin (`/api` and `/uploads`); `vercel.json` proxies them to the Render web service. This keeps refresh cookies same-origin and preserves the current API paths, SSE chat stream, and image URLs.

## Persistent storage and existing data

The backend Blueprint mounts a 1 GB Render Persistent Disk at `/var/data`. SQLite uses `/var/data/phongtro.sqlite`, and local uploads use `/var/data/uploads`. A Render disk is required: Render's default filesystem is ephemeral, and persistent disks are available only on paid web services. This configuration keeps SQLite; it does not migrate the database engine.

The deploy does not copy the workspace's `data/` or `uploads/` to Render. Do not point production at an empty database if the current local database contains records you need. Before cutover, create a consistent SQLite backup while writes are stopped, transfer it and any local upload files to the Render disk using the Render SSH/SFTP procedure, restore them while the API is stopped, then start the service and verify `/api/health`, room counts, and representative image URLs. Keep a second backup outside the repository and do not put it in GitHub, Vercel, or a build artifact. The app runs its auth migration on startup, so keep the generated `*.before-auth-*.sqlite` backup as well.

Render disks are single-instance storage and require downtime during deploys; do not scale this SQLite service horizontally. For managed database or multi-instance hosting, a database migration is a separate project and requires explicit approval.

## Render setup

1. Push the reviewed source to a GitHub repository. The root `render.yaml` declares a Node 24 API-only web service, `/api/health` health check, SQLite path, upload path, generated JWT secret, and persistent disk.
2. In Render, create a Blueprint from that repository and review the paid `starter` service and disk before confirming. Set `APP_ORIGIN` to the final Vercel production origin when prompted. Render generates `JWT_SECRET`; enter AI provider keys in the Render Dashboard after creation if you want LLM features. Never put them in the repository or Vercel.
3. If Render cannot allocate the requested service name, note the actual `onrender.com` hostname and update the two Render destinations in `vercel.json` before deploying the frontend.
4. Confirm the Render service starts on its injected `PORT` and binds `0.0.0.0`. Check `/api/health`; it must report `status: healthy` and `db_connected: true` before routing production traffic.

## Vercel setup

1. Import the same GitHub repository into Vercel. Use the repository root, Vite framework, `npm run build:frontend`, and `dist`; these are also declared in `vercel.json`.
2. Deploy after the Render hostname is confirmed. `vercel.json` proxies `/api/*` and `/uploads/*` to Render before the SPA fallback, so direct navigation and browser refreshes serve `index.html`.
3. Set Render `APP_ORIGIN` to the exact Vercel production origin, such as `https://your-project.vercel.app` (comma-separate any additional trusted production custom domains). Since the browser calls Vercel same-origin, the HttpOnly `SameSite=Lax; Secure` refresh cookie continues to work. Do not set a cookie domain for the Render hostname.
4. In Google OAuth settings, add the deployed site's origins if Google sign-in is enabled. Keep `GOOGLE_CLIENT_ID` on the backend; the existing config endpoint supplies only the public client ID to the browser.

## Validation and account access

Run `npm run lint`, `npm run test:ai`, and `npm run build` before pushing. After deployment, verify Vercel deep-link refresh, `GET /api/health`, room search, AI chat with a configured provider, SSE streaming, login/refresh/logout, room image upload/read, and admin endpoints with authorized credentials. A Vercel page loading by itself does not mean the full application is deployed.

GitHub repository access, Render Blueprint creation (including the paid plan), and Vercel project import require your account login. Complete those steps in the provider dashboards or authenticated CLIs; never share passwords, API keys, OAuth tokens, or database backups in chat.
