# EcoGuard – SMS OTP Complaint System

The complaint form uses Twilio Verify for real SMS OTP delivery and verification.

## Important: open the correct server

**Do not use VS Code Live Server** (for example `127.0.0.1:3002/frontned/index.html`). That server only serves static files and cannot run the SMS API. If you use it, the Send OTP request will fail.

Use the included `START_ECOGUARD.bat` on Windows, or follow the manual steps below. The correct website address is:

**http://localhost:3002**

## A. One-time setup

1. Install Node.js LTS: https://nodejs.org/
2. Create/sign in to a Twilio account: https://www.twilio.com/try-twilio
3. In Twilio Console, open **Verify → Services** and create a Verify Service with SMS enabled.
4. Copy the Account SID, Auth Token, and Verify Service SID from Twilio Console.
5. In the `backend` folder, copy `.env.example` and rename the copy to `.env`.
6. Open `.env` and replace all sample values with your own real values:

```env
TWILIO_ACCOUNT_SID=AC_your_real_account_sid
TWILIO_AUTH_TOKEN=your_real_auth_token
TWILIO_VERIFY_SERVICE_SID=VA_your_real_verify_service_sid
TEAM_ACCESS_KEY=replace_with_a_long_random_team_key
PORT=3002
```

Do not share `.env` or upload it publicly. The sample `AC...` / `VA...` values are placeholders and will not work.

## B. Start on Windows (easiest)

Double-click `START_ECOGUARD.bat`. It installs packages (first run), starts the backend, and opens the browser at `http://localhost:3002`.

## C. Start manually

Open the `backend` folder in a terminal and run:

```bash
npm install
npm start
```

Keep the terminal running and open **http://localhost:3002** in Chrome. Do not open an HTML file directly and do not use Live Server; it cannot provide the signup/login or SMS API.

## D. Test

1. Enter a mobile number with country code, e.g. `+919876543210`.
2. Click **Send OTP**.
3. Enter the code received by SMS and click **Verify OTP**.
4. Submit the complaint after the mobile number is verified.

## If SMS still fails

- Check that `backend/.env` exists beside `backend/server.js` and contains real values.
- Restart the server after editing `.env` (Ctrl+C, then `npm start`).
- Check Twilio Console → Verify logs / error logs.
- Trial accounts may only send to verified destination numbers. Confirm India is enabled/permitted for SMS in your Twilio account and review Twilio charges.

## Data and security

- Twilio Verify generates, sends, expires, and checks the OTP. The app does not expose the Twilio secret in browser code.
- OTP endpoints have a basic rate limit.
- Complaint records are saved as a JSON file on the server; this lightweight prototype does not use a managed database.
- Real SMS cannot be sent until you provide your own valid Twilio credentials and enable the relevant destination-country permissions.

## Garbage photo and cleanup-team reports

- Select **Garbage Management** in the complaint form to require a photo. On a phone, the photo control can open the camera; on other devices, choose an image file.
- Use **Use my current location** to attach GPS coordinates. The browser asks for location permission; a landmark can also be entered manually.
- Reports are written to `backend/data/complaints.json` on the EcoGuard server. That folder is private and excluded from Git.
- Set `TEAM_ACCESS_KEY` in `.env`. In the site's **Admin Dashboard** module, the cleanup team enters this key to load reports, photos, reporter contact details, and GPS links.
- The team dashboard is a review queue; it does not send SMS/email alerts or dispatch a crew automatically. The site must be deployed on a server the team can reach, and the team must check its dashboard. Use HTTPS for a deployed site so report details and the team key are protected in transit.

## User accounts

- Visitors can sign up with a name, email, and password, then log in from the top navigation.
- Passwords are stored as salted scrypt hashes in `backend/data/users.json`; the browser receives an HttpOnly session cookie.
- Account and report files are local JSON files in this project and are excluded from Git. Back them up securely if you need to preserve accounts and reports.
- The current session list is held in server memory, so restarting the server signs users out. Use HTTPS when deploying the app publicly.

## Location-based AQI and temperature

- On page load, the browser asks for location permission. If allowed, EcoGuard requests current weather and AQI model data for those coordinates. Use the dashboard refresh button to try again.
- The coordinates are sent through the EcoGuard backend to Open-Meteo to retrieve the data.
- The AQI is shown on the **U.S. AQI scale**. It is a model estimate from Open-Meteo/CAMS, not a nearby physical sensor measurement. Temperature is also model-based.
- The app sends coordinates to its backend, which requests Open-Meteo data and caches it for 10 minutes. The page links to the data source and attribution.
- Open-Meteo's free endpoint requires no API key for non-commercial use. Its published limits and commercial licensing terms may change; check the official pricing page before public/commercial deployment.

## Deploying a public link on Railway

The repository root is the `ecoguard` folder. In the Railway service settings, leave the root directory at `/`, set the build command to `cd backend && npm install`, and set the start command to `cd backend && npm start`.

Add these service variables:

- `NODE_ENV=production`
- `TEAM_ACCESS_KEY` set to a long random private value
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` with real Twilio credentials (required for SMS OTP)
- Railway supplies `PORT` automatically

Attach a persistent volume to the service at `/app/backend/data`. The server uses Railway's volume mount variable automatically so accounts and reports persist across deploys. Then generate a public domain in Railway's networking settings. Do not publish until the required Twilio values and team key are configured.
