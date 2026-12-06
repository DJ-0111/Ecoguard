# EcoGuard Gmail OTP setup

Complaint submissions require a one-time code sent to the reporter's Gmail address. The backend sends mail through Gmail SMTP; OTPs expire after 10 minutes and are limited to five verification attempts.

## Configure Gmail

1. Turn on 2-Step Verification for the Gmail account that will send EcoGuard messages.
2. Create a Google App Password for EcoGuard (Google Account → Security → App passwords). Use this password, not your normal Gmail password.
3. In `backend`, copy `.env.example` to `.env` and set:

```env
GMAIL_USER=your.address@gmail.com
GMAIL_APP_PASSWORD=your_16_character_google_app_password
TEAM_ACCESS_KEY=replace_with_a_long_random_team_key
PORT=3002
```

Keep `.env` private. The sender Gmail account must have App Passwords available; Google Workspace policies may restrict them.

## Start EcoGuard

On Windows, run `START_ECOGUARD.bat`. Or open a terminal in `backend` and run:

```bash
npm install
npm start
```

Keep the backend running and open **http://localhost:3002**. The backend serves both the page and API. A static Live Server page cannot handle login, Gmail delivery, or report submission.

In the complaint form, enter a Gmail address, choose **Send Email OTP**, then enter the six-digit code from the inbox. Check Spam if it does not arrive.

## Reports and accounts

- Complaint records are saved in `backend/data/complaints.json`. The cleanup team can review them in the Admin Dashboard using `TEAM_ACCESS_KEY`.
- Reports include the verified contact email. The dashboard is a review queue and does not dispatch a crew or send alerts.
- Visitors still need an EcoGuard account to submit complaints. Account passwords are stored as salted scrypt hashes in `backend/data/users.json`.
- User and report files are local JSON files. Back them up securely if needed. The in-memory session and OTP verification state reset when the server restarts.

## Location and environmental data

The browser can request location permission to load model-based AQI and weather data through Open-Meteo. The AQI is a U.S. AQI model estimate, not a street-level sensor reading.

## Deploying on Railway

Use build command `cd backend && npm install` and start command `cd backend && npm start`. Configure `NODE_ENV=production`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and a private `TEAM_ACCESS_KEY`. Railway supplies `PORT`; attach a persistent volume at `/app/backend/data` for accounts and reports.
