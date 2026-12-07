# EcoGuard

EcoGuard is a Node.js environmental complaint portal. The backend serves the website and API from the same Railway service.

## Deploy on Railway

1. Create a Railway project from this GitHub repository. Keep the service root directory set to the repository root; [`railway.json`](railway.json) contains the build, start, and health check settings.
2. Add these variables in the Railway service settings:
   - `NODE_ENV=production`
   - `GMAIL_USER` — Gmail address used to send verification codes
   - `GMAIL_APP_PASSWORD` — Google App Password for that account
   - `TEAM_ACCESS_KEY` — a long, private key for the cleanup dashboard
3. Add a Railway Volume mounted at `/data`. Set `DATA_DIR=/data` so user accounts and complaints persist across deploys.
4. Deploy and open the service's public domain. Railway checks `/api/health` during deployment.

Railway supplies `PORT` automatically. Do not commit `.env` files or expose the Gmail App Password or team key. For local setup and application details, see [the backend guide](EcoGuard_3D_Dashboard_Updated/ecoguard/backend/README_SMS_OTP.md).
