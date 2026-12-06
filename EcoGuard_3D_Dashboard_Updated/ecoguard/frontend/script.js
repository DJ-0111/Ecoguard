// EcoGuard JavaScript

console.log("Welcome to EcoGuard!");

// Delete the signed-in user's server reports and the matching local cache.
document.addEventListener("click", async function (event) {
    const button = event.target.closest("#clearComplaints");
    if (!button) return;

    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = "Deleting records...";
    const feedback = document.getElementById("complaintFeedback");
    try {
        const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
        const apiBase = isLocalHost && window.location.port !== "3002"
            ? `${window.location.protocol}//127.0.0.1:3002`
            : window.location.origin;
        const response = await fetch(`${apiBase}/api/complaints/mine`, {
            method: "DELETE",
            credentials: "include"
        });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401) {
            feedback.textContent = "Please log in again to delete your submitted reports.";
            document.getElementById("openLoginButton")?.click();
            return;
        }
        if (!response.ok) throw new Error(result.error || `Could not delete reports (HTTP ${response.status}).`);

        localStorage.removeItem("ecoguard_complaints_v1");
        const list = document.getElementById("complaintList");
        if (list) list.innerHTML = '<p class="empty-complaints">No submitted complaints.</p>';
        ["complaintTotal", "complaintPending", "dashComplaintTotal", "dashPending", "dashResolved"].forEach((id) => {
            const value = document.getElementById(id);
            if (value) value.textContent = "0";
        });
        const ring = document.getElementById("complaintRing");
        if (ring) ring.style.background = "conic-gradient(#eac66b 0deg 360deg)";
        if (feedback) feedback.textContent = `${result.deletedCount || 0} submitted report(s) deleted from your account and the cleanup team queue.`;
    } catch (error) {
        console.error("Could not clear saved complaints:", error);
        if (feedback) feedback.textContent = error.message || "Could not delete your reports. Please try again.";
    } finally {
        button.disabled = false;
        button.textContent = originalText;
    }
});

document.addEventListener("DOMContentLoaded", function () {
    console.log("EcoGuard website loaded successfully.");

    const authDialog = document.getElementById("authDialog");
    const authFeedback = document.getElementById("authFeedback");
    const loginForm = document.getElementById("loginForm");
    const signupForm = document.getElementById("signupForm");
    let currentUser = null;
    // Local static previews (Live Server, file://, etc.) need to reach the API
    // server directly. Deployed sites and the backend's own page stay same-origin.
    const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
    const isBackendOrigin = window.location.port === "3002";
    const authApiBase = isLocalHost && !isBackendOrigin
        ? `${window.location.protocol === "file:" ? "http:" : window.location.protocol}//127.0.0.1:3002`
        : window.location.origin;
    const apiUrl = (path) => `${authApiBase}${path}`;

    function showAuthTab(tab) {
        const isSignup = tab === "signup";
        loginForm.hidden = isSignup;
        signupForm.hidden = !isSignup;
        document.getElementById("loginTab").classList.toggle("is-active", !isSignup);
        document.getElementById("signupTab").classList.toggle("is-active", isSignup);
        document.getElementById("loginTab").setAttribute("aria-selected", String(!isSignup));
        document.getElementById("signupTab").setAttribute("aria-selected", String(isSignup));
        document.getElementById("authDialogTitle").textContent = isSignup ? "Create your account" : "Welcome back";
        authFeedback.textContent = "";
        authFeedback.classList.remove("is-error");
    }

    function setCurrentUser(user) {
        currentUser = user;
        document.getElementById("openLoginButton").hidden = Boolean(user);
        document.getElementById("openSignupButton").hidden = Boolean(user);
        document.getElementById("accountGreeting").hidden = !user;
        document.getElementById("logoutButton").hidden = !user;
        document.getElementById("accountGreeting").textContent = user ? `Hi, ${user.name}` : "";
        const complaintName = document.getElementById("complaintName");
        if (user && complaintName && !complaintName.value.trim()) complaintName.value = user.name;
        if (!user) {
            const submitButton = document.getElementById("submitComplaintButton");
            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = "Log in and verify your email";
            }
        }
    }

    function openAuth(tab = "login") {
        showAuthTab(tab);
        if (!authDialog.open) authDialog.showModal();
    }

    document.getElementById("openLoginButton").addEventListener("click", () => openAuth("login"));
    document.getElementById("openSignupButton").addEventListener("click", () => openAuth("signup"));
    document.getElementById("closeAuthDialog").addEventListener("click", () => authDialog.close());
    document.getElementById("loginTab").addEventListener("click", () => showAuthTab("login"));
    document.getElementById("signupTab").addEventListener("click", () => showAuthTab("signup"));

    async function submitAuthForm(form, endpoint, payload) {
        const submitButton = form.querySelector("button[type=submit]");
        submitButton.disabled = true;
        authFeedback.textContent = "Please wait…";
        authFeedback.classList.remove("is-error");
        try {
            const response = await fetch(`${authApiBase}${endpoint}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify(payload)
            });
            const contentType = response.headers.get("content-type") || "";
            if (!contentType.includes("application/json")) {
                if (response.status === 404) {
                    throw new Error("Signup/login API nahi mila. EcoGuard backend chala hua hona chahiye (local backend: port 3002).");
                }
                throw new Error(`Auth API returned a non-JSON response (HTTP ${response.status}). Check that EcoGuard backend is running on port 3002.`);
            }
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || `Could not authenticate (HTTP ${response.status}). Please try again.`);
            setCurrentUser(data.user);
            form.reset();
            authFeedback.textContent = `You're logged in as ${data.user.name}.`;
            window.setTimeout(() => authDialog.close(), 650);
        } catch (error) {
            authFeedback.textContent = error instanceof TypeError ? "Server not connected. Start EcoGuard with npm start." : error.message;
            authFeedback.classList.add("is-error");
        } finally {
            submitButton.disabled = false;
        }
    }

    loginForm.addEventListener("submit", (event) => {
        event.preventDefault();
        submitAuthForm(loginForm, "/api/auth/login", {
            email: document.getElementById("loginEmail").value,
            password: document.getElementById("loginPassword").value
        });
    });
    signupForm.addEventListener("submit", (event) => {
        event.preventDefault();
        submitAuthForm(signupForm, "/api/auth/signup", {
            name: document.getElementById("signupName").value,
            email: document.getElementById("signupEmail").value,
            password: document.getElementById("signupPassword").value
        });
    });

    document.getElementById("logoutButton").addEventListener("click", async () => {
        try { await fetch(apiUrl("/api/auth/logout"), { method: "POST", credentials: "include" }); } catch (error) { /* Clear this page's account state regardless. */ }
        setCurrentUser(null);
    });

    fetch(apiUrl("/api/auth/me"), { credentials: "include" }).then(response => response.json()).then(data => setCurrentUser(data.user || null)).catch(() => {});

    const environmentStatus = document.getElementById("environmentStatus");
    const environmentRefreshButton = document.getElementById("refreshEnvironmentButton");
    let environmentReading = null;

    function describeAqi(value) {
        if (value <= 50) return "Good";
        if (value <= 100) return "Moderate";
        if (value <= 150) return "Unhealthy for sensitive groups";
        if (value <= 200) return "Unhealthy";
        if (value <= 300) return "Very unhealthy";
        return "Hazardous";
    }

    async function getLocationName(latitude, longitude) {
        const url = new URL("https://api.bigdatacloud.net/data/reverse-geocode-client");
        url.search = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), localityLanguage: "en" });
        const response = await fetch(url);
        if (!response.ok) throw new Error("Could not look up the location name.");
        const place = await response.json();
        const locality = place.locality || place.city || place.localityInfo?.administrative?.find(item => item.adminLevel === 8)?.name;
        return [locality, place.principalSubdivision, place.countryName].filter(Boolean).filter((part, index, all) => all.indexOf(part) === index).join(", ");
    }

    async function fetchEnvironmentDirectly(latitude, longitude) {
        const coordinates = { latitude: String(latitude), longitude: String(longitude) };
        const weatherUrl = new URL("https://api.open-meteo.com/v1/forecast");
        weatherUrl.search = new URLSearchParams({ ...coordinates, current: "temperature_2m,relative_humidity_2m,apparent_temperature", timezone: "auto" });
        const airUrl = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
        airUrl.search = new URLSearchParams({ ...coordinates, current: "us_aqi", timezone: "auto", domains: "auto" });
        const [weatherResponse, airResponse] = await Promise.all([fetch(weatherUrl), fetch(airUrl)]);
        if (!weatherResponse.ok || !airResponse.ok) throw new Error("Open-Meteo data is unavailable. Try refreshing in a moment.");
        const [weather, air] = await Promise.all([weatherResponse.json(), airResponse.json()]);
        if (!weather.current || !air.current || !Number.isFinite(air.current.us_aqi) || !Number.isFinite(weather.current.temperature_2m)) {
            throw new Error("Current AQI or temperature is unavailable for this location.");
        }
        return {
            latitude, longitude,
            locationLabel: `${latitude.toFixed(4)}°, ${longitude.toFixed(4)}°`,
            aqi: air.current.us_aqi,
            temperature: weather.current.temperature_2m,
            apparentTemperature: weather.current.apparent_temperature,
            humidity: weather.current.relative_humidity_2m,
            observedAt: air.current.time || weather.current.time,
            timezone: weather.timezone
        };
    }

    async function loadEnvironmentAt(latitude, longitude) {
        environmentStatus.textContent = "Fetching nearby AQI and weather model data…";
        environmentStatus.classList.remove("is-error");
        const query = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude) });
        const response = await fetch(apiUrl(`/api/environment/current?${query}`));
        let data;
        if (response.status === 404) {
            data = await fetchEnvironmentDirectly(latitude, longitude);
        } else {
            data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || `Environmental data unavailable (HTTP ${response.status}).`);
        }
        environmentReading = data;

        let locationLabel = data.locationLabel;
        try {
            locationLabel = await getLocationName(latitude, longitude) || locationLabel;
        } catch (error) {
            // Keep the coordinates from the weather response if reverse geocoding is unavailable.
        }
        data.locationLabel = locationLabel;
        const complaintLocation = document.getElementById("complaintLocation");
        const complaintLocationStatus = document.getElementById("locationStatus");
        if (complaintLocation && (!complaintLocation.value.trim() || complaintLocation.value.startsWith("GPS:"))) {
            complaintLocation.value = locationLabel || `GPS: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
            if (complaintLocationStatus) complaintLocationStatus.textContent = `Current location detected: ${complaintLocation.value}`;
        }

        const aqi = Math.round(data.aqi);
        const aqiState = `${describeAqi(aqi)} · model estimate · US AQI`;
        document.getElementById("aqiValue").textContent = aqi;
        document.getElementById("aqiState").textContent = aqiState;
        document.getElementById("aqiMeter").style.width = `${Math.min(100, Math.max(0, aqi / 5))}%`;
        document.getElementById("temperatureValue").textContent = Number(data.temperature).toFixed(1);
        document.getElementById("temperatureState").textContent = Number.isFinite(data.apparentTemperature)
            ? `Feels like ${Number(data.apparentTemperature).toFixed(1)}°C · Humidity ${data.humidity}%`
            : `Humidity ${data.humidity}% · Weather model estimate`;
        document.getElementById("temperatureMeter").style.width = `${Math.min(100, Math.max(0, (Number(data.temperature) + 10) * 2))}%`;
        document.getElementById("environmentLocation").textContent = `Your current location · ${data.locationLabel}`;
        document.getElementById("heroAqiValue").textContent = aqi;
        document.getElementById("heroAqiState").textContent = aqiState;
        const mapLink = document.getElementById("environmentMapLink");
        mapLink.href = `https://www.google.com/maps?q=${encodeURIComponent(data.latitude)},${encodeURIComponent(data.longitude)}`;
        mapLink.hidden = false;
        document.querySelector(".air-card .metric-dot").classList.add("is-live");
        document.querySelector(".water-card .metric-dot").classList.add("is-live");
        const time = new Date(data.observedAt);
        const localTime = Number.isNaN(time.getTime()) ? "updated recently" : new Intl.DateTimeFormat(undefined, {
            timeStyle: "short", ...(data.timezone ? { timeZone: data.timezone } : {})
        }).format(time);
        environmentStatus.textContent = `Updated ${localTime} · Source: Open-Meteo / CAMS · Model data, not a street sensor.`;
    }

    function applyGpsPositionToComplaint(position) {
        const latitude = position.coords.latitude.toFixed(6);
        const longitude = position.coords.longitude.toFixed(6);
        const complaintLatitude = document.getElementById("complaintLatitude");
        const complaintLongitude = document.getElementById("complaintLongitude");
        const complaintLocation = document.getElementById("complaintLocation");
        const status = document.getElementById("locationStatus");
        if (!complaintLatitude || !complaintLongitude) return;

        complaintLatitude.value = latitude;
        complaintLongitude.value = longitude;
        if (complaintLocation && !complaintLocation.value.trim()) {
            complaintLocation.value = `GPS: ${latitude}, ${longitude}`;
        }
        if (status) status.textContent = `Current location added: ${latitude}, ${longitude}`;
    }

    function refreshEnvironmentalData() {
        environmentRefreshButton.disabled = true;
        environmentStatus.textContent = "Requesting your browser location…";
        environmentStatus.classList.remove("is-error");
        if (!navigator.geolocation) {
            environmentStatus.textContent = "Geolocation is unavailable in this browser. Enable location access and try again.";
            environmentStatus.classList.add("is-error");
            environmentRefreshButton.disabled = false;
            return;
        }
        navigator.geolocation.getCurrentPosition(async (position) => {
            // Reuse the page-load location fix in the complaint form.
            applyGpsPositionToComplaint(position);
            try {
                await loadEnvironmentAt(position.coords.latitude, position.coords.longitude);
            } catch (error) {
                environmentStatus.textContent = error instanceof TypeError
                    ? "EcoGuard server or live data service is unreachable. Start the backend and retry."
                    : error.message;
                environmentStatus.classList.add("is-error");
            } finally {
                environmentRefreshButton.disabled = false;
            }
        }, (error) => {
            environmentStatus.textContent = error.code === error.PERMISSION_DENIED
                ? "Location permission was denied. Allow location for this site, then refresh."
                : "Could not read your location. Check device location settings and retry.";
            environmentStatus.classList.add("is-error");
            const complaintLocationStatus = document.getElementById("locationStatus");
            if (complaintLocationStatus) {
                complaintLocationStatus.textContent = error.code === error.PERMISSION_DENIED
                    ? "Location permission is blocked for this site. Allow it in Chrome Site settings, then reload."
                    : "Could not get GPS automatically. Click Use my current location to retry, or enter a landmark.";
            }
            environmentRefreshButton.disabled = false;
        }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 });
    }

    environmentRefreshButton.addEventListener("click", refreshEnvironmentalData);
    refreshEnvironmentalData();

    // Module dashboards open inline, keeping navigation on this page.
    const moduleDetails = {
        "Air Pollution": {
            icon: "🌫️", eyebrow: "AIR QUALITY INDEX", title: "Air Quality Monitor", value: "78", unit: "AQI", state: "Moderate · Sample reading", label: "Main Statistics",
            detail: "AQI is an easy way to understand how clean or polluted the air is. This sample dashboard is ready to connect to a verified local sensor or air-quality API.",
            secondary: ["PM2.5", "32 µg/m³", "Dominant pollutant"], action: "Report air pollution"
        },
        "Water Pollution": {
            icon: "💧", eyebrow: "WATER QUALITY", title: "Water Quality Monitor", value: "86", unit: "/ 100", state: "Good · Sample reading", label: "Quality Score",
            detail: "Review sample water-quality indicators and flag contamination near a river, lake, or drinking-water source. The readings shown are illustrative demo values.",
            secondary: ["Turbidity", "4.2 NTU", "Sample indicator"], action: "Report water pollution"
        },
        "Noise Pollution": {
            icon: "🔊", eyebrow: "AMBIENT SOUND", title: "Noise Level Monitor", value: "54", unit: "dB", state: "Typical · Sample reading", label: "Current Level",
            detail: "Understand noise levels around a location and record disturbances. This example reading is not connected to a microphone or live sound sensor.",
            secondary: ["Reference", "55 dB", "Residential daytime guide"], action: "Report noise pollution"
        },
        "Garbage Management": {
            icon: "♻️", eyebrow: "WASTE & CLEANLINESS", title: "Garbage Management", value: "24", unit: "reports", state: "Example monthly reports", label: "Community Reports",
            detail: "Report overflowing bins, illegal dumping, or missed collections. New reports with a photo and location are sent to the EcoGuard server for the cleanup team to review.",
            secondary: ["Most reported", "Missed pickup", "Example category"], action: "Submit a waste report"
        },
        "Tree Plantation": {
            icon: "🌳", eyebrow: "GREEN COMMUNITIES", title: "Tree Plantation", value: "128", unit: "trees", state: "Example community total", label: "Trees Planted",
            detail: "Explore community planting activity and keep track of local green initiatives. These sample totals are illustrative and are not linked to a shared registry.",
            secondary: ["Survival rate", "82%", "Example statistic"], action: "Share a plantation update"
        },
        "Admin Dashboard": {
            icon: "📊", eyebrow: "COMMUNITY OVERVIEW", title: "Cleanup Team Reports", value: "—", unit: "reports", state: "Protected team report queue", label: "Server Reports",
            detail: "Enter the private team access key to review reports received by this EcoGuard server, including reporter details, attached photos, and GPS map links.",
            secondary: ["Access", "Team key", "Private server setting"], action: "Load team reports"
        }
    };
    document.querySelectorAll(".module-card").forEach((card) => {
        const button = card.querySelector(".module-open");
        const heading = card.querySelector("h3");
        if (!button || !heading) return;
        button.addEventListener("click", () => {
            const title = heading.textContent.trim();
            const details = moduleDetails[title];
            if (!details) return;
            const workspace = document.getElementById("moduleWorkspace");
            const view = { ...details };
            if (title === "Air Pollution" && environmentReading) {
                view.value = String(Math.round(environmentReading.aqi));
                view.state = `${describeAqi(environmentReading.aqi)} · model estimate · US AQI`;
                view.secondary = ["PM2.5", environmentReading.pm2_5 == null ? "n/a" : `${Number(environmentReading.pm2_5).toFixed(1)} µg/m³`, "Open-Meteo model estimate"];
                view.detail = `Location: ${environmentReading.locationLabel}. Current modeled air-quality data for your browser location; not a street-level sensor reading.`;
            }
            const moduleMeterWidth = title === "Air Pollution" && environmentReading
                ? Math.min(100, Math.max(0, Math.round(environmentReading.aqi / 5)))
                : title === "Air Pollution" ? 39 : title === "Water Pollution" ? 86 : 54;
            document.querySelectorAll(".module-card").forEach(item => item.classList.remove("is-active"));
            card.classList.add("is-active");
            workspace.innerHTML = `
                <div class="module-view-head"><div><span class="eyebrow">${view.eyebrow} · DEMO DATA</span><h3>${view.icon} ${view.title}</h3><p>${view.detail}</p></div><span class="sample-tag">SAMPLE VIEW</span></div>
                <div class="module-view-grid">
                    <article class="module-stat-card"><span>${view.label}</span><strong>${view.value}<small>${view.unit}</small></strong><p>${view.state}</p><div class="meter"><span style="width:${moduleMeterWidth}%"></span></div><small class="metric-foot">${title === "Air Pollution" && environmentReading ? "Current model estimate · Not a street sensor" : "Illustrative value · Not a live sensor"}</small></article>
                    <article class="module-stat-card module-stat-secondary"><span>${view.icon} MODULE INSIGHT</span><strong>${view.secondary[1]}</strong><p>${view.secondary[0]} · ${view.secondary[2]}</p><div class="module-orbit-art" aria-hidden="true">${view.icon}</div></article>
                </div>
                ${title === "Admin Dashboard" ? `<div class="team-dashboard"><div class="team-login"><label for="teamAccessKey">Team access key</label><input id="teamAccessKey" type="password" autocomplete="current-password" placeholder="Enter key set by the server admin"><button type="button" class="team-load-button" id="loadTeamReports">Load team reports</button></div><p class="team-dashboard-status" id="teamDashboardStatus" role="status" aria-live="polite">Set TEAM_ACCESS_KEY in the server .env file, then enter it here.</p><div class="team-report-list" id="teamReportList"></div></div>` : `<div class="module-view-actions"><a class="main-button module-report-link" href="#complaints" data-module-title="${title}">${view.action} <span>↗</span></a><span>EcoGuard · One page workspace</span></div>`}`;
            if (title === "Admin Dashboard") {
                const keyInput = document.getElementById("teamAccessKey");
                keyInput.value = sessionStorage.getItem("ecoguard_team_key") || "";
                document.getElementById("loadTeamReports").addEventListener("click", async () => {
                    const teamStatus = document.getElementById("teamDashboardStatus");
                    const reportList = document.getElementById("teamReportList");
                    const accessKey = keyInput.value.trim();
                    teamStatus.textContent = "Loading reports…";
                    teamStatus.classList.remove("is-error");
                    reportList.innerHTML = "";
                    try {
                        const response = await fetch(apiUrl("/api/team/complaints"), { headers: { "x-team-key": accessKey } });
                        const data = await response.json().catch(() => ({}));
                        if (!response.ok) throw new Error(data.error || "Could not load team reports.");
                        sessionStorage.setItem("ecoguard_team_key", accessKey);
                        teamStatus.textContent = `${data.reports.length} report(s) received by the EcoGuard server.`;
                        reportList.innerHTML = data.reports.length ? data.reports.map(report => `
                            <article class="team-report-card"><div class="team-report-heading"><div><strong>${escapeHTML(report.category)}</strong><span>${escapeHTML(report.id)} · ${escapeHTML(new Date(report.date).toLocaleString())}</span></div><b>${escapeHTML(report.status)}</b></div>
                            <p>${escapeHTML(report.description)}</p><p><strong>Reporter:</strong> ${escapeHTML(report.name)} · ${escapeHTML(report.contactEmail || report.email || "")}</p><p><strong>Location:</strong> ${escapeHTML(report.location)}</p>
                            ${report.latitude !== null && report.longitude !== null ? `<a href="https://maps.google.com/?q=${encodeURIComponent(report.latitude)},${encodeURIComponent(report.longitude)}" target="_blank" rel="noopener noreferrer" class="team-map-link">📍 Open GPS location in Maps</a>` : ""}
                            ${report.photo ? `<img class="team-report-photo" src="${report.photo}" alt="Photo attached to ${escapeHTML(report.id)}">` : "<p>No photo attached</p>"}</article>`).join("") : '<p class="empty-complaints">No reports have been submitted yet.</p>';
                    } catch (error) {
                        sessionStorage.removeItem("ecoguard_team_key");
                        teamStatus.textContent = error.message;
                        teamStatus.classList.add("is-error");
                    }
                });
            }
            workspace.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
        });
    });

    document.getElementById("moduleWorkspace").addEventListener("click", (event) => {
        const link = event.target.closest(".module-report-link");
        if (!link) return;
        const categoryByModule = {
            "Air Pollution": "Air Pollution",
            "Water Pollution": "Water Pollution",
            "Noise Pollution": "Noise Pollution",
            "Garbage Management": "Garbage Management",
            "Tree Plantation": "Other Environmental Issue"
        };
        const category = categoryByModule[link.dataset.moduleTitle];
        if (category) {
            const categoryInput = document.getElementById("complaintCategory");
            categoryInput.value = category;
            categoryInput.dispatchEvent(new Event("change", { bubbles: true }));
        }
        if (link.dataset.moduleTitle === "Admin Dashboard") {
            document.querySelector(".complaint-list-wrap").scrollIntoView({ behavior: "smooth", block: "start" });
        }
    });

    // Let visitors gently turn the globe with a mouse or touch drag.
    const earthStage = document.querySelector(".earth-stage");
    const earthGlobe = document.querySelector(".earth-globe");
    if (earthStage && earthGlobe) {
        let dragging = false;
        let lastX = 0;
        let lastY = 0;
        let rotationX = -8;
        let rotationY = -14;
        earthStage.addEventListener("pointerdown", (event) => {
            dragging = true;
            lastX = event.clientX;
            lastY = event.clientY;
            earthStage.setPointerCapture(event.pointerId);
        });
        earthStage.addEventListener("pointermove", (event) => {
            if (!dragging) return;
            rotationY += (event.clientX - lastX) * 0.45;
            rotationX = Math.max(-35, Math.min(35, rotationX - (event.clientY - lastY) * 0.35));
            lastX = event.clientX;
            lastY = event.clientY;
            earthGlobe.style.setProperty("--earth-rx", `${rotationX}deg`);
            earthGlobe.style.setProperty("--earth-ry", `${rotationY}deg`);
        });
        earthStage.addEventListener("pointerup", () => { dragging = false; });
        earthStage.addEventListener("pointercancel", () => { dragging = false; });
    }


    // Complaint registration: saves records in this browser using localStorage.
    const complaintForm = document.getElementById("complaintForm");
    const complaintList = document.getElementById("complaintList");
    const complaintFeedback = document.getElementById("complaintFeedback");
    const complaintTotal = document.getElementById("complaintTotal");
    const complaintPending = document.getElementById("complaintPending");
    const STORAGE_KEY = "ecoguard_complaints_v1";

    function getComplaints() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
            return Array.isArray(saved) ? saved : [];
        } catch (error) {
            console.error("Could not read saved complaints:", error);
            return [];
        }
    }

    function saveComplaints(complaints) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(complaints));
            return true;
        } catch (error) {
            console.error("Could not save complaints:", error);
            if (complaintFeedback) {
                complaintFeedback.textContent = "Could not save this complaint. Please check your browser storage settings.";
            }
            return false;
        }
    }

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, function (character) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            }[character];
        });
    }

    function renderComplaints() {
        if (!complaintList) return;

        const complaints = getComplaints();
        if (complaintTotal) complaintTotal.textContent = complaints.length;
        if (complaintPending) {
            complaintPending.textContent = complaints.filter(item => item.status === "Pending").length;
        }

        if (complaints.length === 0) {
            complaintList.innerHTML = '<p class="empty-complaints">No complaints submitted yet.</p>';
            return;
        }

        complaintList.innerHTML = complaints.slice().reverse().map(item => `
            <article class="complaint-item">
                <div class="complaint-item-top">
                    <div>
                        <h4>${escapeHTML(item.category)}</h4>
                        <span class="complaint-id">Complaint ID: ${escapeHTML(item.id)}</span>
                    </div>
                    <span class="complaint-status">${escapeHTML(item.status)}</span>
                </div>
                <p>${escapeHTML(item.description)}</p>
                <div class="complaint-meta">
                    ${escapeHTML(item.name)} · ${escapeHTML(item.location)} · ${escapeHTML(item.date)}
                </div>
            </article>
        `).join("");
    }

    const emailInput = document.getElementById("complaintEmail");
    const otpInput = document.getElementById("otpCode");
    const sendOtpButton = document.getElementById("sendOtpButton");
    const verifyOtpButton = document.getElementById("verifyOtpButton");
    const otpStatus = document.getElementById("otpStatus");
    const submitComplaintButton = document.getElementById("submitComplaintButton");
    const photoInput = document.getElementById("complaintPhoto");
    const photoPreview = document.getElementById("photoPreview");
    const photoPreviewWrap = document.getElementById("photoPreviewWrap");
    const removePhotoButton = document.getElementById("removePhotoButton");
    const categoryInput = document.getElementById("complaintCategory");
    const locationButton = document.getElementById("getLocationButton");
    const locationStatus = document.getElementById("locationStatus");
    const latitudeInput = document.getElementById("complaintLatitude");
    const longitudeInput = document.getElementById("complaintLongitude");
    let verifiedEmail = "";
    let photoData = "";

    categoryInput.addEventListener("change", () => {
        const isGarbageReport = categoryInput.value === "Garbage Management";
        photoInput.required = isGarbageReport;
        document.getElementById("photoRequiredHint").textContent = isGarbageReport ? "(required)" : "(optional)";
    });

    photoInput.addEventListener("change", async () => {
        const file = photoInput.files && photoInput.files[0];
        photoData = "";
        photoPreviewWrap.hidden = true;
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            setOtpMessage("Please select an image file.", true);
            photoInput.value = "";
            return;
        }
        try {
            const bitmap = await createImageBitmap(file);
            const maxSide = 1200;
            const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(bitmap.width * scale);
            canvas.height = Math.round(bitmap.height * scale);
            canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            bitmap.close();
            photoData = canvas.toDataURL("image/jpeg", 0.68);
            if (photoData.length > 420000) photoData = canvas.toDataURL("image/jpeg", 0.48);
            if (photoData.length > 420000) throw new Error("This photo is too large. Choose a smaller image.");
            photoPreview.src = photoData;
            photoPreviewWrap.hidden = false;
        } catch (error) {
            setOtpMessage(error.message || "Could not prepare this photo. Try another image.", true);
            photoInput.value = "";
            photoData = "";
        }
    });

    removePhotoButton.addEventListener("click", () => {
        photoInput.value = "";
        photoData = "";
        photoPreview.removeAttribute("src");
        photoPreviewWrap.hidden = true;
    });

    locationButton.addEventListener("click", () => {
        if (!navigator.geolocation) {
            locationStatus.textContent = "Location is unavailable. Open this page on localhost/HTTPS, allow browser location access, or enter a landmark.";
            return;
        }
        if (!window.isSecureContext) {
            locationStatus.textContent = "Browser location requires localhost or HTTPS. Open EcoGuard at http://localhost:3002 or enter a landmark.";
            return;
        }
        locationButton.disabled = true;
        locationStatus.textContent = "Finding your location… Allow location access if your browser asks.";
        navigator.geolocation.getCurrentPosition((position) => {
            applyGpsPositionToComplaint(position);
            locationButton.disabled = false;
        }, (error) => {
            if (error.code === error.PERMISSION_DENIED) {
                locationStatus.textContent = "Location blocked. In Chrome, click the icon beside the address bar → Site settings → Location → Allow, then retry.";
            } else if (error.code === error.POSITION_UNAVAILABLE) {
                locationStatus.textContent = "Device location is unavailable. Turn on Windows Location services and check Wi-Fi, or enter a landmark.";
            } else {
                locationStatus.textContent = "Location request timed out. Turn on Windows Location services and try again, or enter a landmark.";
            }
            locationButton.disabled = false;
        }, { enableHighAccuracy: false, timeout: 25000, maximumAge: 120000 });
    });

    function setOtpMessage(message, isError = false) {
        if (!otpStatus) return;
        otpStatus.textContent = message;
        otpStatus.style.color = isError ? "#ff9b9b" : "#65db8f";
    }

    function normalizeEmail(value) {
        return value.trim().toLowerCase();
    }

    async function callOtpApi(endpoint, payload) {
        let response;
        try {
            response = await fetch(apiUrl(endpoint), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify(payload)
            });
        } catch (networkError) {
            throw new Error("EcoGuard backend is not connected. Keep the backend running, then reload this page.");
        }
        const data = await response.json().catch(() => ({}));
        if (response.status === 401) openAuth("login");
        if (!response.ok) throw new Error(data.error || `OTP request failed (HTTP ${response.status}).`);
        return data;
    }

    if (emailInput) {
        emailInput.addEventListener("input", function () {
            verifiedEmail = "";
            if (submitComplaintButton) {
                submitComplaintButton.disabled = true;
                submitComplaintButton.textContent = "Verify email first";
            }
            if (verifyOtpButton) verifyOtpButton.disabled = true;
            if (verifyOtpButton) verifyOtpButton.textContent = "Verify OTP";
            if (otpInput) otpInput.value = "";
            setOtpMessage("Email address changed. Please request a new OTP.");
        });
    }

    if (sendOtpButton) {
        sendOtpButton.addEventListener("click", async function () {
            const email = normalizeEmail(emailInput.value);
            if (!/^[^\s@]+@gmail\.com$/i.test(email)) {
                setOtpMessage("Enter a valid Gmail address ending in @gmail.com.", true);
                emailInput.focus();
                return;
            }

            sendOtpButton.disabled = true;
            if (verifyOtpButton) verifyOtpButton.disabled = true;
            if (otpInput) otpInput.value = "";
            setOtpMessage("Sending email OTP...");
            try {
                await callOtpApi("/api/otp/send", { email });
                setOtpMessage("OTP sent. Enter the newest 6-digit code; it will verify automatically. Check Spam if needed.");
                verifyOtpButton.textContent = "Verify OTP";
                verifyOtpButton.disabled = false;
                otpInput.focus();
            } catch (error) {
                setOtpMessage(error.message, true);
            } finally {
                sendOtpButton.disabled = false;
            }
        });
    }

    let isVerifyingEmailOtp = false;
    async function verifyComplaintEmailOtp() {
            if (isVerifyingEmailOtp) return;
            const email = normalizeEmail(emailInput.value);
            const code = otpInput.value.trim();
            if (!/^[^\s@]+@gmail\.com$/i.test(email)) {
                setOtpMessage("Enter a valid Gmail address first.", true);
                return;
            }
            if (!/^\d{6}$/.test(code)) {
                setOtpMessage("Enter the 6-digit OTP received by email.", true);
                otpInput.focus();
                return;
            }

            isVerifyingEmailOtp = true;
            verifyOtpButton.disabled = true;
            setOtpMessage("Verifying OTP...");
            try {
                await callOtpApi("/api/otp/verify", { email, code });
                verifiedEmail = email;
                setOtpMessage("Gmail address verified successfully.");
                verifyOtpButton.textContent = "Email verified ✓";
                submitComplaintButton.disabled = false;
                submitComplaintButton.textContent = "Submit Complaint →";
            } catch (error) {
                setOtpMessage(error.message, true);
            } finally {
                isVerifyingEmailOtp = false;
                verifyOtpButton.disabled = Boolean(verifiedEmail);
            }
    }

    if (verifyOtpButton) {
        verifyOtpButton.addEventListener("click", verifyComplaintEmailOtp);
    }
    if (otpInput) {
        otpInput.addEventListener("input", () => {
            if (/^\d{6}$/.test(otpInput.value.trim()) && !verifiedEmail) {
                verifyComplaintEmailOtp();
            }
        });
    }

    if (complaintForm) {
        complaintForm.addEventListener("submit", async function (event) {
            event.preventDefault();

            if (!complaintForm.reportValidity()) return;

            const formData = new FormData(complaintForm);
            const email = normalizeEmail(String(formData.get("email") || ""));
            if (!verifiedEmail || email !== verifiedEmail) {
                setOtpMessage("Please verify this Gmail address before submitting the complaint.", true);
                return;
            }

            const newComplaint = {
                id: "EG-" + Date.now().toString().slice(-8),
                name: String(formData.get("name")).trim(),
                email: email,
                category: String(formData.get("category")).trim(),
                location: String(formData.get("location")).trim(),
                description: String(formData.get("description")).trim(),
                latitude: latitudeInput.value,
                longitude: longitudeInput.value,
                photo: photoData,
                status: "Pending",
                date: new Date().toLocaleString()
            };

            if (!newComplaint.name || !newComplaint.category ||
                !newComplaint.location || !newComplaint.description) {
                complaintFeedback.textContent = "Please fill in all required fields.";
                return;
            }

            const complaints = getComplaints();
            submitComplaintButton.disabled = true;
            submitComplaintButton.textContent = "Sending report…";
            try {
                const response = await fetch(apiUrl("/api/complaints"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify(newComplaint)
                });
                const result = await response.json().catch(() => ({}));
                if (response.status === 401) openAuth("login");
                if (!response.ok) throw new Error(result.error || "Could not send this report to the EcoGuard server.");
                newComplaint.id = result.id;
                delete newComplaint.photo;
                complaints.push(newComplaint);
                saveComplaints(complaints);
                complaintForm.reset();
                photoData = "";
                photoPreviewWrap.hidden = true;
                photoPreview.removeAttribute("src");
                photoInput.required = false;
                document.getElementById("photoRequiredHint").textContent = "(required for garbage reports)";
                latitudeInput.value = "";
                longitudeInput.value = "";
                locationStatus.textContent = "Add a landmark or use GPS so the cleanup team can find the spot.";
                verifiedEmail = "";
                submitComplaintButton.disabled = true;
                submitComplaintButton.textContent = "Verify email first";
                verifyOtpButton.disabled = true;
                setOtpMessage("Verify your Gmail address before submitting.");
                complaintFeedback.textContent = "Report received by the EcoGuard server. The team can now review it. Your ID is " + newComplaint.id;
                renderComplaints();
                updateDashboardStats();
            } catch (error) {
                setOtpMessage(error instanceof TypeError ? "EcoGuard server is not connected. Run 'npm start' in the backend folder and open http://localhost:3002." : error.message, true);
                submitComplaintButton.disabled = false;
                submitComplaintButton.textContent = "Submit Complaint →";
            }
        });
    }

    window.addEventListener("storage", (event) => {
        if (event.key === STORAGE_KEY || event.key === null) {
            renderComplaints();
            updateDashboardStats();
        }
    });

    function updateDashboardStats() {
        const records = getComplaints();
        const total = records.length;
        const pending = records.filter(item => item.status === "Pending").length;
        const resolved = records.filter(item => item.status === "Resolved").length;
        const totalEl = document.getElementById("dashComplaintTotal");
        const pendingEl = document.getElementById("dashPending");
        const resolvedEl = document.getElementById("dashResolved");
        const ring = document.getElementById("complaintRing");
        if (totalEl) totalEl.textContent = total;
        if (pendingEl) pendingEl.textContent = pending;
        if (resolvedEl) resolvedEl.textContent = resolved;
        if (ring) {
            const resolvedAngle = total ? Math.round((resolved / total) * 360) : 0;
            ring.style.background = `conic-gradient(#5de99b 0deg ${resolvedAngle}deg, #eac66b ${resolvedAngle}deg 360deg)`;
        }
    }

    renderComplaints();
    updateDashboardStats();

});
