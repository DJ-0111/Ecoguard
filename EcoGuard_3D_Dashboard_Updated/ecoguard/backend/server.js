const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const nodemailer = require("nodemailer");
const fs = require("fs/promises");
const crypto = require("crypto");
const { promisify } = require("util");

const app = express();
const PORT = Number(process.env.PORT || 3002);
app.set("trust proxy", 1);

app.use(helmet({ contentSecurityPolicy: false }));
// Local static previews use a separate port from the API. Allow local browser
// origins to use the API and its HttpOnly session cookie; production stays same-origin.
app.use((req, res, next) => {
    const origin = req.get("origin");
    const localPreview = origin && /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin);
    if (localPreview) {
        res.set("Access-Control-Allow-Origin", origin);
        res.set("Access-Control-Allow-Credentials", "true");
        res.set("Vary", "Origin");
        res.set("Access-Control-Allow-Headers", "Content-Type, X-Team-Key");
        res.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        if (req.method === "OPTIONS") return res.sendStatus(204);
    }
    next();
});
app.use(express.json({ limit: "650kb" }));

const dataDirectory = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, "data");
const complaintStore = path.join(dataDirectory, "complaints.json");
const userStore = path.join(dataDirectory, "users.json");
const scrypt = promisify(crypto.scrypt);
const sessionLifetimeSeconds = 60 * 60 * 24 * 7;
const authSessions = new Map();
const verifiedEmailSessions = new Map();
const pendingEmailOtps = new Map();
const reportLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many reports from this connection. Please try again later." }
});
const allowedCategories = new Set([
    "Air Pollution", "Water Pollution", "Noise Pollution", "Garbage Management", "Other Environmental Issue"
]);
const environmentCache = new Map();
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    // Count failed logins toward the limit, but do not penalize successful use.
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many login attempts. Please wait and try again." }
});

app.get("/api/health", (req, res) => res.json({
    status: "ok",
    build: process.env.RAILWAY_GIT_COMMIT_SHA || "gmail-otp",
    emailOtp: "gmail",
    emailOtpConfigured: Boolean((process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL) || process.env.RESEND_API_KEY || (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD))
}));
const environmentLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many environmental data refreshes. Please wait and try again." }
});

async function readUsers() {
    try {
        const contents = await fs.readFile(userStore, "utf8");
        const users = JSON.parse(contents);
        return Array.isArray(users) ? users : [];
    } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
    }
}

let userWriteQueue = Promise.resolve();
function writeUser(user) {
    const write = userWriteQueue.then(async () => {
        const users = await readUsers();
        if (users.some(item => item.email === user.email)) {
            const error = new Error("An account with this email already exists.");
            error.code = "EMAIL_EXISTS";
            throw error;
        }
        users.push(user);
        await fs.mkdir(path.dirname(userStore), { recursive: true });
        await fs.writeFile(userStore, JSON.stringify(users, null, 2), "utf8");
    });
    userWriteQueue = write.catch(() => {});
    return write;
}

function sessionTokenFromRequest(req) {
    const cookie = req.headers.cookie || "";
    const match = cookie.match(/(?:^|;\s*)eg_session=([A-Za-z0-9_-]+)/);
    return match ? match[1] : "";
}

function setSessionCookie(res, token) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.set("Set-Cookie", `eg_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetimeSeconds}${secure}`);
}

function clearSessionCookie(res) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.set("Set-Cookie", `eg_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

async function optionalAuth(req, res, next) {
    try {
        const token = sessionTokenFromRequest(req);
        const session = authSessions.get(token);
        if (!session) return next();
        if (session.expiresAt <= Date.now()) {
            authSessions.delete(token);
            return next();
        }
        const users = await readUsers();
        const user = users.find(item => item.id === session.userId);
        if (user) req.user = { id: user.id, name: user.name, email: user.email };
        else authSessions.delete(token);
        return next();
    } catch (error) {
        return next(error);
    }
}

function requireAuth(req, res, next) {
    optionalAuth(req, res, () => {
        if (!req.user) return res.status(401).json({ error: "Please log in or sign up to continue." });
        return next();
    });
}

async function readComplaints() {
    try {
        const contents = await fs.readFile(complaintStore, "utf8");
        const reports = JSON.parse(contents);
        return Array.isArray(reports) ? reports : [];
    } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
    }
}

let complaintWriteQueue = Promise.resolve();
function writeComplaint(report) {
    const write = complaintWriteQueue.then(async () => {
        const reports = await readComplaints();
        reports.push(report);
        await fs.mkdir(path.dirname(complaintStore), { recursive: true });
        await fs.writeFile(complaintStore, JSON.stringify(reports, null, 2), "utf8");
    });
    complaintWriteQueue = write.catch(() => {});
    return write;
}

function deleteComplaintsForUser(userId) {
    const deletion = complaintWriteQueue.then(async () => {
        const reports = await readComplaints();
        const remaining = reports.filter(report => report.userId !== userId);
        const deletedCount = reports.length - remaining.length;
        if (deletedCount > 0) {
            await fs.mkdir(path.dirname(complaintStore), { recursive: true });
            await fs.writeFile(complaintStore, JSON.stringify(remaining, null, 2), "utf8");
        }
        return deletedCount;
    });
    complaintWriteQueue = deletion.catch(() => {});
    return deletion;
}

function validTeamKey(provided) {
    const expected = process.env.TEAM_ACCESS_KEY || "";
    if (!expected || typeof provided !== "string") return false;
    const left = Buffer.from(provided);
    const right = Buffer.from(expected);
    return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function createAuthSession(res, user) {
    const token = crypto.randomBytes(32).toString("base64url");
    authSessions.set(token, { userId: user.id, expiresAt: Date.now() + sessionLifetimeSeconds * 1000 });
    setSessionCookie(res, token);
    return { id: user.id, name: user.name, email: user.email };
}

app.post("/api/auth/signup", authLimiter, async (req, res) => {
    const name = String(req.body && req.body.name || "").trim();
    const email = String(req.body && req.body.email || "").trim().toLowerCase();
    const password = req.body && req.body.password;
    if (!name || name.length > 60 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        typeof password !== "string" || password.length < 8 || password.length > 128) {
        return res.status(400).json({ error: "Enter your name, a valid email, and a password with at least 8 characters." });
    }
    try {
        const salt = crypto.randomBytes(16);
        const passwordHash = await scrypt(password, salt, 64);
        const user = {
            id: crypto.randomUUID(), name, email,
            passwordSalt: salt.toString("hex"), passwordHash: passwordHash.toString("hex"),
            createdAt: new Date().toISOString()
        };
        await writeUser(user);
        return res.status(201).json({ success: true, user: createAuthSession(res, user) });
    } catch (error) {
        if (error.code === "EMAIL_EXISTS") return res.status(409).json({ error: error.message });
        console.error("Signup error:", error.message);
        return res.status(500).json({ error: "Could not create your account. Please try again." });
    }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
    const email = String(req.body && req.body.email || "").trim().toLowerCase();
    const password = req.body && req.body.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== "string" || password.length > 128) {
        return res.status(400).json({ error: "Enter a valid email and password." });
    }
    try {
        const users = await readUsers();
        const user = users.find(item => item.email === email);
        if (!user) return res.status(401).json({ error: "Email or password is incorrect." });
        const candidate = await scrypt(password, Buffer.from(user.passwordSalt, "hex"), 64);
        const expected = Buffer.from(user.passwordHash, "hex");
        if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
            return res.status(401).json({ error: "Email or password is incorrect." });
        }
        return res.json({ success: true, user: createAuthSession(res, user) });
    } catch (error) {
        console.error("Login error:", error.message);
        return res.status(500).json({ error: "Could not log in. Please try again." });
    }
});

app.get("/api/auth/me", optionalAuth, (req, res) => {
    return res.json({ user: req.user || null });
});

app.post("/api/auth/logout", optionalAuth, (req, res) => {
    authSessions.delete(sessionTokenFromRequest(req));
    clearSessionCookie(res);
    return res.json({ success: true });
});

app.get("/api/environment/current", environmentLimiter, async (req, res) => {
    const latitude = Number(req.query.latitude);
    const longitude = Number(req.query.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        return res.status(400).json({ error: "A valid GPS latitude and longitude are required." });
    }
    const cacheKey = `${latitude.toFixed(2)},${longitude.toFixed(2)}`;
    const cached = environmentCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return res.json(cached.data);

    const weatherUrl = new URL("https://api.open-meteo.com/v1/forecast");
    weatherUrl.search = new URLSearchParams({
        latitude: String(latitude), longitude: String(longitude),
        current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m",
        timezone: "auto"
    });
    const airUrl = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
    airUrl.search = new URLSearchParams({
        latitude: String(latitude), longitude: String(longitude),
        current: "us_aqi,pm2_5,pm10,ozone", timezone: "auto", domains: "auto"
    });
    try {
        const [weatherResponse, airResponse] = await Promise.all([
            fetch(weatherUrl, { signal: AbortSignal.timeout(12000) }),
            fetch(airUrl, { signal: AbortSignal.timeout(12000) })
        ]);
        if (!weatherResponse.ok || !airResponse.ok) throw new Error("Open-Meteo returned an unavailable response.");
        const [weather, air] = await Promise.all([weatherResponse.json(), airResponse.json()]);
        if (!weather.current || !air.current || !Number.isFinite(air.current.us_aqi) || !Number.isFinite(weather.current.temperature_2m)) {
            throw new Error("Current AQI or temperature is not available for these coordinates.");
        }
        const data = {
            latitude, longitude,
            locationLabel: `${latitude.toFixed(4)}°, ${longitude.toFixed(4)}°`,
            aqi: air.current.us_aqi,
            aqiScale: "US AQI",
            pm2_5: air.current.pm2_5,
            pm10: air.current.pm10,
            temperature: weather.current.temperature_2m,
            apparentTemperature: weather.current.apparent_temperature,
            humidity: weather.current.relative_humidity_2m,
            windSpeed: weather.current.wind_speed_10m,
            weatherCode: weather.current.weather_code,
            observedAt: air.current.time || weather.current.time,
            timezone: weather.timezone,
            source: "Open-Meteo · CAMS",
            cachedUntil: new Date(Date.now() + 10 * 60 * 1000).toISOString()
        };
        if (environmentCache.size >= 500) environmentCache.delete(environmentCache.keys().next().value);
        environmentCache.set(cacheKey, { data, expiresAt: Date.now() + 10 * 60 * 1000 });
        res.set("Cache-Control", "public, max-age=600");
        return res.json(data);
    } catch (error) {
        console.error("Environment data error:", error.message);
        return res.status(502).json({ error: "Live AQI or weather data could not be loaded right now. Try refreshing in a moment." });
    }
});

const otpSendLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many OTP emails. Wait 10 minutes before requesting another code." }
});
const otpVerifyLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many OTP checks. Wait 10 minutes, then request a fresh code." }
});

function validEmail(email) {
    return typeof email === "string" && email.length <= 254 && /^[^\s@]+@gmail\.com$/i.test(email);
}

function emailOtpKey(userId, email) {
    // Bind verification to the signed-in account and address. Request IPs can
    // differ between calls when a local proxy changes IPv4/IPv6 representation.
    return `${userId}:${email.trim().toLowerCase()}`;
}

function getMailTransport() {
    const { GMAIL_USER, GMAIL_APP_PASSWORD } = process.env;
    if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
        throw new Error("Gmail is not configured. Add GMAIL_USER and GMAIL_APP_PASSWORD to backend/.env.");
    }
    return nodemailer.createTransport({
        service: "gmail",
        auth: { user: GMAIL_USER.trim(), pass: GMAIL_APP_PASSWORD.replace(/\s/g, "") }
    });
}

app.post("/api/complaints", requireAuth, reportLimiter, async (req, res) => {
    const { name, email, category, location, description } = req.body || {};
    const photo = req.body && req.body.photo;
    const latitudeRaw = String(req.body && req.body.latitude || "").trim();
    const longitudeRaw = String(req.body && req.body.longitude || "").trim();
    const latitude = Number(latitudeRaw);
    const longitude = Number(longitudeRaw);

    if (typeof name !== "string" || !name.trim() || name.length > 60 || !validEmail(email) ||
        !allowedCategories.has(category) || typeof location !== "string" || !location.trim() || location.length > 300 ||
        typeof description !== "string" || !description.trim() || description.length > 1000) {
        return res.status(400).json({ error: "Please check the required report details and try again." });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const verificationKey = emailOtpKey(req.user.id, normalizedEmail);
    const verifiedUntil = verifiedEmailSessions.get(verificationKey) || 0;
    if (verifiedUntil < Date.now()) {
        verifiedEmailSessions.delete(verificationKey);
        return res.status(403).json({ error: "Verify this Gmail address with email OTP before sending a report." });
    }
    if (category === "Garbage Management" && (typeof photo !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo))) {
        return res.status(400).json({ error: "Please attach a photo for a garbage report." });
    }
    if (photo && (typeof photo !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > 430000)) {
        return res.status(400).json({ error: "Photo is too large or uses an unsupported format. Choose a smaller image." });
    }
    const hasCoordinates = latitudeRaw !== "" && longitudeRaw !== "" && Number.isFinite(latitude) && Number.isFinite(longitude) &&
        latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
    const report = {
        id: "EG-" + Date.now().toString().slice(-8) + "-" + crypto.randomBytes(2).toString("hex").toUpperCase(),
        name: req.user.name, email: req.user.email, userId: req.user.id,
        contactEmail: normalizedEmail, category, location: location.trim(), description: description.trim(),
        latitude: hasCoordinates ? latitude : null,
        longitude: hasCoordinates ? longitude : null,
        photo: photo || "",
        status: "Pending",
        date: new Date().toISOString()
    };
    try {
        await writeComplaint(report);
        verifiedEmailSessions.delete(verificationKey);
        return res.status(201).json({ success: true, id: report.id, message: "Report received by the EcoGuard server." });
    } catch (error) {
        console.error("Complaint save error:", error.message);
        return res.status(500).json({ error: "The report could not be saved. Please try again." });
    }
});

app.delete("/api/complaints/mine", requireAuth, reportLimiter, async (req, res) => {
    try {
        const deletedCount = await deleteComplaintsForUser(req.user.id);
        return res.json({ success: true, deletedCount, message: "Your submitted reports have been deleted." });
    } catch (error) {
        console.error("User report deletion error:", error.message);
        return res.status(500).json({ error: "Your reports could not be deleted. Please try again." });
    }
});

app.get("/api/team/complaints", async (req, res) => {
    if (!process.env.TEAM_ACCESS_KEY) {
        return res.status(503).json({ error: "Team dashboard is not configured. Set TEAM_ACCESS_KEY in the server .env file." });
    }
    if (!validTeamKey(req.get("x-team-key"))) {
        return res.status(401).json({ error: "Team access key is incorrect." });
    }
    try {
        res.set("Cache-Control", "no-store");
        const reports = await readComplaints();
        return res.json({ reports: reports.slice().reverse() });
    } catch (error) {
        console.error("Team report read error:", error.message);
        return res.status(500).json({ error: "Could not load reports." });
    }
});

async function sendOtpEmail(to, code) {
    const subject = "Your EcoGuard verification code";
    const text = `Your EcoGuard email verification code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`;
    const html = `<p>Your EcoGuard email verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>This code expires in 10 minutes. If you did not request it, ignore this email.</p>`;
    // Railway blocks outbound SMTP on many plans, so prefer an HTTPS email API.
    if (process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL) {
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            headers: { "api-key": process.env.BREVO_API_KEY.trim(), "Content-Type": "application/json", "accept": "application/json" },
            body: JSON.stringify({
                sender: { name: "EcoGuard", email: process.env.BREVO_SENDER_EMAIL.trim() },
                to: [{ email: to }],
                subject,
                textContent: text,
                htmlContent: html
            }),
            signal: AbortSignal.timeout(15000)
        });
        if (!response.ok) {
            throw new Error(`Brevo error ${response.status}: ${(await response.text()).slice(0, 200)}`);
        }
        return;
    }
    if (process.env.RESEND_API_KEY) {
        const from = process.env.RESEND_FROM || "EcoGuard <onboarding@resend.dev>";
        const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { "Authorization": `Bearer ${process.env.RESEND_API_KEY.trim()}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from, to: [to], subject, text, html }),
            signal: AbortSignal.timeout(15000)
        });
        if (!response.ok) {
            throw new Error(`Resend error ${response.status}: ${(await response.text()).slice(0, 200)}`);
        }
        return;
    }
    await getMailTransport().sendMail({ from: `EcoGuard <${process.env.GMAIL_USER}>`, to, subject, text, html });
}

app.post("/api/otp/send", requireAuth, otpSendLimiter, async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!validEmail(email)) {
        return res.status(400).json({ error: "Enter a valid Gmail address ending in @gmail.com." });
    }
    const key = emailOtpKey(req.user.id, email);
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    try {
        await sendOtpEmail(email, code);
        pendingEmailOtps.set(key, { hash: crypto.createHash("sha256").update(code).digest("hex"), expiresAt: Date.now() + 10 * 60 * 1000, attempts: 0 });
        return res.json({ success: true, message: "OTP sent to Gmail." });
    } catch (error) {
        console.error("Email OTP send error:", error.message);
        return res.status(502).json({ error: error.message.includes("not configured") ? error.message : "Could not send the OTP email. Please try again later." });
    }
});

app.post("/api/otp/verify", requireAuth, otpVerifyLimiter, async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();
    if (!validEmail(email) || !/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: "Enter a valid Gmail address and 6-digit OTP." });
    }
    const key = emailOtpKey(req.user.id, email);
    const pending = pendingEmailOtps.get(key);
    if (!pending || pending.expiresAt < Date.now()) {
        pendingEmailOtps.delete(key);
        return res.status(400).json({ error: "OTP expired or not requested. Request a new OTP." });
    }
    const suppliedHash = crypto.createHash("sha256").update(code).digest();
    const expectedHash = Buffer.from(pending.hash, "hex");
    pending.attempts++;
    if (!crypto.timingSafeEqual(suppliedHash, expectedHash)) {
        if (pending.attempts >= 5) pendingEmailOtps.delete(key);
        return res.status(400).json({ error: "Incorrect OTP. Check your email and try again." });
    }
    pendingEmailOtps.delete(key);
    verifiedEmailSessions.set(key, Date.now() + 10 * 60 * 1000);
    return res.json({ success: true, verified: true, message: "Gmail address verified." });
});

// Serve the existing front-end. Keep the old misspelled URL as an alias so
// bookmarks using /frontned still load the application from this API server.
const frontendPath = path.join(__dirname, "..", "frontend");
app.use("/frontned", express.static(frontendPath));
app.use(express.static(frontendPath));

app.get("*", (req, res) => {
    res.sendFile(path.join(frontendPath, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`EcoGuard is running at http://localhost:${PORT}`);
});
