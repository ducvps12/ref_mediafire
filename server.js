import express from "express";
import path from "path";
import fs from "fs";
import http from "http";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { loadAccounts, saveAccounts, loadSettings, saveSettings, runBuffRef, stopCurrentTask } from "./ref.js";
import { startTelegramBot } from "./telegram-bot.js";
import { autoBuffAllAccounts, stopAutoBuff, getAutoBuffStatus } from "./auto-buff.js";
import { getATMStats, getAllDeposits, getAllWithdrawals, getAllBalances, processWithdrawal as processATMWithdrawal } from "./atm-system.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

// --- State ---
let currentTask = null;
let taskLogs = [];
let sseClients = [];
let history = [];
const runningBrowsers = {}; // id -> { process, pid }

function broadcast(data) {
    const msg = `data: ${JSON.stringify(data)}\n\n`;
    sseClients.forEach(res => res.write(msg));
}

// --- Data helpers ---
const BROWSERS_FILE = path.join(__dirname, "browsers.json");
const FAMILIES_FILE = path.join(__dirname, "families.json");

function loadJSON(file) { try { return JSON.parse(fs.readFileSync(file, "utf-8")); } catch(_) { return []; } }
function saveJSON(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); }

// ===== ACCOUNTS API =====

app.get("/api/accounts", (req, res) => {
    const accounts = loadAccounts();
    const { search, status, page = 1, limit = 50 } = req.query;
    let filtered = [...accounts];
    if (search) { const q = search.toLowerCase(); filtered = filtered.filter(a => a.email.toLowerCase().includes(q) || (a.firstName||"").toLowerCase().includes(q)); }
    if (status === "verified") filtered = filtered.filter(a => a.verified);
    if (status === "pending") filtered = filtered.filter(a => !a.verified);
    const total = filtered.length;
    const totalPages = Math.ceil(total / parseInt(limit));
    const p = parseInt(page);
    const start = (p - 1) * parseInt(limit);
    const items = filtered.slice(start, start + parseInt(limit));
    res.json({ items, total, page: p, totalPages, limit: parseInt(limit) });
});

app.delete("/api/accounts/:index", (req, res) => {
    const accounts = loadAccounts(); const idx = parseInt(req.params.index);
    if (idx < 0 || idx >= accounts.length) return res.status(404).json({ error: "Not found" });
    accounts.splice(idx, 1); saveAccounts(accounts);
    res.json({ success: true, total: accounts.length });
});

app.delete("/api/accounts", (req, res) => { saveAccounts([]); res.json({ success: true }); });

app.post("/api/accounts/bulk-delete", (req, res) => {
    const { indices } = req.body;
    if (!indices || !Array.isArray(indices)) return res.status(400).json({ error: "Invalid" });
    const accounts = loadAccounts();
    [...indices].sort((a, b) => b - a).forEach(i => { if (i >= 0 && i < accounts.length) accounts.splice(i, 1); });
    saveAccounts(accounts); res.json({ success: true, total: accounts.length });
});

app.get("/api/stats", (req, res) => {
    const accounts = loadAccounts();
    const verified = accounts.filter(a => a.verified).length;
    const byDate = {};
    accounts.forEach(a => { const d = a.createdAt ? new Date(a.createdAt).toISOString().split("T")[0] : "unknown"; byDate[d] = (byDate[d]||0)+1; });
    res.json({ total: accounts.length, verified, pending: accounts.length - verified, byDate, historyCount: history.length, currentTask });
});

// ===== EXPORT API =====
app.get("/api/export/:format", (req, res) => {
    const accounts = loadAccounts(); const format = req.params.format;
    if (format === "txt") {
        let txt = accounts.map((a,i) => `${i+1}. ${a.email} | ${a.password} | ${a.verified?"Verified":"Pending"}`).join("\n");
        txt = `KHO TÃ€I KHOáº¢N MEDIAFIRE â€” ${new Date().toLocaleDateString("vi-VN")}\n${"=".repeat(50)}\n\n${txt}\n\nTá»•ng: ${accounts.length} tÃ i khoáº£n`;
        res.setHeader("Content-Type","text/plain; charset=utf-8"); res.setHeader("Content-Disposition","attachment; filename=tai-khoan-mediafire.txt"); res.send(txt);
    } else if (format === "csv") {
        let csv = "STT,Email,Password,Verified,CreatedAt\n" + accounts.map((a,i) => `${i+1},${a.email},${a.password},${a.verified||false},${a.createdAt||""}`).join("\n");
        res.setHeader("Content-Type","text/csv; charset=utf-8"); res.setHeader("Content-Disposition","attachment; filename=mediafire-accounts.csv"); res.send(csv);
    } else if (format === "json") { res.setHeader("Content-Disposition","attachment; filename=mediafire-accounts.json"); res.json(accounts); }
    else if (format === "clipboard") { res.json({ text: accounts.map(a => `${a.email}|${a.password}`).join("\n") }); }
    else { res.status(400).json({ error: "Not supported" }); }
});

// ===== SETTINGS API =====
app.get("/api/settings", (req, res) => { res.json(loadSettings()); });
app.post("/api/settings", (req, res) => { const u = { ...loadSettings(), ...req.body }; saveSettings(u); res.json({ success: true, settings: u }); });

// ===== PROXY CHECK API =====

app.post("/api/proxy/check", async (req, res) => {
    const settings = loadSettings();
    const proxies = settings.proxies || [];
    if (proxies.length === 0) return res.json({ results: [], message: "Không có proxy nào" });

    const results = [];
    const checkProxy = (proxyStr) => {
        return new Promise((resolve) => {
            const parts = proxyStr.trim().split(":");
            const proxyHost = parts[0];
            const proxyPort = parseInt(parts[1]);
            const proxyUser = parts[2] || "";
            const proxyPass = parts[3] || "";

            if (!proxyHost || !proxyPort) {
                resolve({ proxy: proxyStr, status: "invalid", latency: -1, ip: null, error: "Format không hợp lệ" });
                return;
            }

            const startTime = Date.now();
            const targetUrl = "http://httpbin.org/ip";

            const options = {
                host: proxyHost,
                port: proxyPort,
                method: "CONNECT",
                path: "httpbin.org:80",
                timeout: 10000,
                headers: {}
            };

            if (proxyUser && proxyPass) {
                options.headers["Proxy-Authorization"] = "Basic " + Buffer.from(`${proxyUser}:${proxyPass}`).toString("base64");
            }

            // Try HTTP proxy with GET method (simpler, works with most proxies)
            const reqOptions = {
                host: proxyHost,
                port: proxyPort,
                path: targetUrl,
                method: "GET",
                timeout: 10000,
                headers: {
                    "Host": "httpbin.org"
                }
            };

            if (proxyUser && proxyPass) {
                reqOptions.headers["Proxy-Authorization"] = "Basic " + Buffer.from(`${proxyUser}:${proxyPass}`).toString("base64");
            }

            const proxyReq = http.request(reqOptions, (proxyRes) => {
                let body = "";
                proxyRes.on("data", chunk => body += chunk);
                proxyRes.on("end", () => {
                    const latency = Date.now() - startTime;
                    try {
                        const data = JSON.parse(body);
                        resolve({
                            proxy: proxyStr,
                            status: "live",
                            latency,
                            ip: data.origin || proxyHost,
                            error: null
                        });
                    } catch(e) {
                        // Response came back but wasn't JSON - still alive
                        if (proxyRes.statusCode === 200 || proxyRes.statusCode === 407) {
                            resolve({ proxy: proxyStr, status: proxyRes.statusCode === 407 ? "auth_fail" : "live", latency, ip: proxyHost, error: proxyRes.statusCode === 407 ? "Sai auth" : null });
                        } else {
                            resolve({ proxy: proxyStr, status: "error", latency, ip: null, error: `HTTP ${proxyRes.statusCode}` });
                        }
                    }
                });
            });

            proxyReq.on("error", (err) => {
                const latency = Date.now() - startTime;
                resolve({ proxy: proxyStr, status: "dead", latency, ip: null, error: err.message });
            });

            proxyReq.on("timeout", () => {
                proxyReq.destroy();
                const latency = Date.now() - startTime;
                resolve({ proxy: proxyStr, status: "timeout", latency, ip: null, error: "Timeout (10s)" });
            });

            proxyReq.end();
        });
    };

    // Check proxies in parallel, batches of 5
    const batchSize = 5;
    for (let i = 0; i < proxies.length; i += batchSize) {
        const batch = proxies.slice(i, i + batchSize);
        const batchResults = await Promise.all(batch.map(p => checkProxy(p)));
        results.push(...batchResults);
    }

    const live = results.filter(r => r.status === "live").length;
    const dead = results.filter(r => r.status === "dead" || r.status === "timeout").length;
    res.json({ results, summary: { total: results.length, live, dead, other: results.length - live - dead } });
});

// ===== TASK API =====
app.get("/api/status", (req, res) => { res.json({ task: currentTask, logs: taskLogs.slice(-100) }); });
app.get("/api/history", (req, res) => { res.json(history.slice(-30)); });
app.get("/api/logs", (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "Connection": "keep-alive" });
    res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);
    sseClients.push(res); req.on("close", () => { sseClients = sseClients.filter(c => c !== res); });
});

app.post("/api/run", (req, res) => {
    if (currentTask && currentTask.status === "running") return res.status(400).json({ error: "Äang cÃ³ task cháº¡y rá»“i!" });
    const { uid, count, threads } = req.body;
    if (!uid || !count || !threads) return res.status(400).json({ error: "Thiáº¿u thÃ´ng tin" });
    currentTask = { uid, count: parseInt(count), threads: parseInt(threads), status: "running", startedAt: new Date().toISOString(), completed: 0, failed: 0, verified: 0 };
    taskLogs = [];
    res.json({ success: true });
    const onLog = (msg) => { const e = { time: new Date().toISOString(), msg }; taskLogs.push(e); broadcast({ type: "log", ...e }); };
    const onProgress = (p) => { if (currentTask) { Object.assign(currentTask, p); broadcast({ type: "progress", ...p }); } };
    const onDone = (r) => { Object.assign(currentTask, { status: "done", ...r, finishedAt: new Date().toISOString() }); history.push({...currentTask}); broadcast({ type: "done", result: r }); };
    runBuffRef(uid, parseInt(count), parseInt(threads), onLog, onProgress, onDone).catch(err => { if (currentTask) currentTask.status = "error"; onLog(`ðŸ’¥ ${err.message}`); broadcast({ type: "error", error: err.message }); });
});

app.post("/api/run/stop", (req, res) => {
    const s = stopCurrentTask();
    if (s) { if (currentTask) currentTask.status = "stopped"; broadcast({ type: "stopped" }); res.json({ success: true }); }
    else res.status(400).json({ error: "KhÃ´ng cÃ³ task nÃ o" });
});

// ===== AUTO BUFF 50GB API =====
let autoBuffLogs = [];

app.get("/api/autobuff/status", (req, res) => {
    const status = getAutoBuffStatus();
    res.json({ ...status, logs: autoBuffLogs.slice(-50) });
});

app.post("/api/autobuff", (req, res) => {
    const status = getAutoBuffStatus();
    if (status.running) return res.status(400).json({ error: "Auto buff đang chạy rồi!" });

    autoBuffLogs = [];
    res.json({ success: true });

    const onLog = (msg) => {
        const e = { time: new Date().toISOString(), msg };
        autoBuffLogs.push(e);
        broadcast({ type: "autobuff_log", ...e });
    };

    const onProgress = (p) => {
        broadcast({ type: "autobuff_progress", ...p });
    };

    autoBuffAllAccounts(onLog, onProgress).then(() => {
        const st = getAutoBuffStatus();
        broadcast({ type: "autobuff_done", progress: st.progress });
    }).catch(err => {
        broadcast({ type: "autobuff_error", error: err.message });
    });
});

app.post("/api/autobuff/stop", (req, res) => {
    if (stopAutoBuff()) {
        res.json({ success: true });
        broadcast({ type: "autobuff_stopped" });
    } else {
        res.status(400).json({ error: "Không có auto buff đang chạy" });
    }
});

// ===== BROWSER MANAGER API =====

app.get("/api/browsers", (req, res) => {
    const browsers = loadJSON(BROWSERS_FILE);
    // Mark running status
    browsers.forEach(b => { b.running = !!runningBrowsers[b.id]; });
    res.json(browsers);
});

app.post("/api/browsers", (req, res) => {
    const browsers = loadJSON(BROWSERS_FILE);
    const { email, password, proxy, note } = req.body;
    if (!email) return res.status(400).json({ error: "Email required" });
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    browsers.push({ id, email, password: password || "", proxy: proxy || "", note: note || "", createdAt: new Date().toISOString() });
    saveJSON(BROWSERS_FILE, browsers);
    res.json({ success: true, id });
});

// Batch launch - open multiple Chrome instances (MUST be before :id routes)
app.post("/api/browsers/batch/launch", async (req, res) => {
    const { ids } = req.body;
    const browsers = loadJSON(BROWSERS_FILE);
    const settings = loadSettings();
    const chromePath = settings.chromePath || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    
    const tolaunch = ids && ids.length > 0 
        ? browsers.filter(b => ids.includes(b.id) && !runningBrowsers[b.id])
        : browsers.filter(b => !runningBrowsers[b.id]);
    
    if (tolaunch.length === 0) return res.json({ success: true, launched: 0, message: "Không có Chrome nào cần mở" });
    
    let launched = 0;
    const results = [];
    
    for (const b of tolaunch) {
        try {
            const profileDir = path.join(__dirname, "chrome_profiles", b.id);
            if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });
            
            // Check if 2FA ext needs install
            const markerFile = path.join(profileDir, ".2fa_ext_installed");
            const needsExtInstall = !fs.existsSync(markerFile);
            
            const args = [
                `--user-data-dir=${profileDir}`,
                "--no-first-run",
                "--no-default-browser-check",
                `--window-size=1280,800`
            ];
            
            if (b.proxy) {
                const parts = b.proxy.trim().split(":");
                const proxyHost = parts[0];
                const proxyPort = parts[1];
                const proxyUser = parts[2] || "";
                const proxyPass = parts[3] || "";
                
                if (proxyHost && proxyPort) {
                    args.push(`--proxy-server=http://${proxyHost}:${proxyPort}`);
                    if (proxyUser && proxyPass) {
                        const extDir = path.join(profileDir, "proxy_auth_ext");
                        if (!fs.existsSync(extDir)) fs.mkdirSync(extDir, { recursive: true });
                        fs.writeFileSync(path.join(extDir, "manifest.json"), JSON.stringify({
                            version: "1.0.1", manifest_version: 3, name: "Proxy Auth Helper",
                            permissions: ["webRequest", "webRequestAuthProvider"],
                            host_permissions: ["<all_urls>"],
                            background: { service_worker: "background.js" }
                        }, null, 2));
                        fs.writeFileSync(path.join(extDir, "background.js"),
`chrome.webRequest.onAuthRequired.addListener(
    function(details, callbackFn) {
        callbackFn({ authCredentials: { username: "${proxyUser}", password: "${proxyPass}" } });
    },
    { urls: ["<all_urls>"] },
    ["asyncBlocking"]
);`);
                        args.push(`--load-extension=${extDir}`);
                    }
                }
            }
            
            if (needsExtInstall) {
                args.push("https://chromewebstore.google.com/detail/2fa-authenticator/gmohoglkppnemohbcgjakmgengkeaphi");
                fs.writeFileSync(markerFile, new Date().toISOString());
            } else {
                args.push("https://www.google.com");
            }
            
            const proc = spawn(chromePath, args, { detached: true, stdio: "ignore" });
            proc.unref();
            runningBrowsers[b.id] = { process: proc, pid: proc.pid, startedAt: new Date().toISOString() };
            proc.on("exit", () => { delete runningBrowsers[b.id]; });
            
            launched++;
            results.push({ id: b.id, email: b.email, success: true });
            
            if (launched < tolaunch.length) {
                await new Promise(resolve => setTimeout(resolve, 1500));
            }
        } catch (err) {
            results.push({ id: b.id, email: b.email, success: false, error: err.message });
        }
    }
    
    res.json({ success: true, launched, total: tolaunch.length, results });
});

// Batch close - close all running browsers (MUST be before :id routes)
app.post("/api/browsers/batch/close", (req, res) => {
    const ids = Object.keys(runningBrowsers);
    let closed = 0;
    for (const id of ids) {
        try { runningBrowsers[id].process.kill(); closed++; } catch(_) {}
        delete runningBrowsers[id];
    }
    res.json({ success: true, closed });
});

app.put("/api/browsers/:id", (req, res) => {
    const browsers = loadJSON(BROWSERS_FILE);
    const b = browsers.find(x => x.id === req.params.id);
    if (!b) return res.status(404).json({ error: "Not found" });
    Object.assign(b, req.body);
    saveJSON(BROWSERS_FILE, browsers);
    res.json({ success: true });
});

app.delete("/api/browsers/:id", (req, res) => {
    let browsers = loadJSON(BROWSERS_FILE);
    browsers = browsers.filter(x => x.id !== req.params.id);
    saveJSON(BROWSERS_FILE, browsers);
    // Kill if running
    if (runningBrowsers[req.params.id]) { try { runningBrowsers[req.params.id].process.kill(); } catch(_) {} delete runningBrowsers[req.params.id]; }
    res.json({ success: true });
});

app.post("/api/browsers/:id/launch", (req, res) => {
    const browsers = loadJSON(BROWSERS_FILE);
    const b = browsers.find(x => x.id === req.params.id);
    if (!b) return res.status(404).json({ error: "Not found" });
    if (runningBrowsers[b.id]) return res.status(400).json({ error: "Äang má»Ÿ rá»“i" });

    const settings = loadSettings();
    const chromePath = settings.chromePath || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    const profileDir = path.join(__dirname, "chrome_profiles", b.id);
    if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });

    // Check if 2FA Authenticator ext needs install (first launch opens CWS page)
    const markerFile = path.join(profileDir, ".2fa_ext_installed");
    const needsExtInstall = !fs.existsSync(markerFile);

    const args = [
        `--user-data-dir=${profileDir}`,
        "--no-first-run",
        "--no-default-browser-check",
        `--window-size=1280,800`
    ];

    // Parse proxy: ip:port or ip:port:user:pass
    if (b.proxy) {
        const parts = b.proxy.trim().split(":");
        const proxyHost = parts[0];
        const proxyPort = parts[1];
        const proxyUser = parts[2] || "";
        const proxyPass = parts[3] || "";

        if (proxyHost && proxyPort) {
            args.push(`--proxy-server=http://${proxyHost}:${proxyPort}`);

            // If proxy has auth, create a Chrome extension for it
            if (proxyUser && proxyPass) {
                const extDir = path.join(profileDir, "proxy_auth_ext");
                if (!fs.existsSync(extDir)) fs.mkdirSync(extDir, { recursive: true });

                // manifest.json — Manifest V3 (required by Chrome 127+)
                fs.writeFileSync(path.join(extDir, "manifest.json"), JSON.stringify({
                    version: "1.0.1",
                    manifest_version: 3,
                    name: "Proxy Auth Helper",
                    permissions: ["webRequest", "webRequestAuthProvider"],
                    host_permissions: ["<all_urls>"],
                    background: { service_worker: "background.js" }
                }, null, 2));

                // background.js — MV3 service worker for proxy auth
                fs.writeFileSync(path.join(extDir, "background.js"),
`chrome.webRequest.onAuthRequired.addListener(
    function(details, callbackFn) {
        callbackFn({ authCredentials: { username: "${proxyUser}", password: "${proxyPass}" } });
    },
    { urls: ["<all_urls>"] },
    ["asyncBlocking"]
);`);

                args.push(`--load-extension=${extDir}`);
            }
        }
    }

    // Open with 2FA ext install page on first launch, then google
    if (needsExtInstall) {
        args.push("https://chromewebstore.google.com/detail/2fa-authenticator/gmohoglkppnemohbcgjakmgengkeaphi");
        fs.writeFileSync(markerFile, new Date().toISOString());
    } else {
        args.push("https://www.google.com");
    }

    const proc = spawn(chromePath, args, { detached: true, stdio: "ignore" });
    proc.unref();

    runningBrowsers[b.id] = { process: proc, pid: proc.pid, startedAt: new Date().toISOString() };

    proc.on("exit", () => { delete runningBrowsers[b.id]; });

    res.json({ success: true, pid: proc.pid });
});

app.post("/api/browsers/:id/close", (req, res) => {
    const rb = runningBrowsers[req.params.id];
    if (!rb) return res.status(400).json({ error: "KhÃ´ng Ä‘ang má»Ÿ" });
    try { rb.process.kill(); } catch(_) {}
    delete runningBrowsers[req.params.id];
    res.json({ success: true });
});



// ===== FAMILY TRACKER API =====

app.get("/api/families", (req, res) => {
    const families = loadJSON(FAMILIES_FILE);
    // Calculate stats for each family
    families.forEach(f => {
        f.addedCount = (f.members || []).filter(m => m.added).length;
        f.totalMembers = (f.members || []).length;
    });
    res.json(families);
});

app.post("/api/families", (req, res) => {
    const families = loadJSON(FAMILIES_FILE);
    const { famEmail, members, note } = req.body;
    if (!famEmail) return res.status(400).json({ error: "Family email required" });
    const existing = families.find(f => f.famEmail.toLowerCase() === famEmail.toLowerCase());
    if (existing) return res.status(400).json({ error: "Family Ä‘Ã£ tá»“n táº¡i" });
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    families.push({ id, famEmail, members: members || [], note: note || "", createdAt: new Date().toISOString() });
    saveJSON(FAMILIES_FILE, families);
    res.json({ success: true, id });
});

app.post("/api/families/import", (req, res) => {
    const { csvData } = req.body;
    if (!csvData) return res.status(400).json({ error: "No data" });

    const families = loadJSON(FAMILIES_FILE);
    const lines = csvData.split("\n").map(l => l.replace(/\r/g, ""));
    let imported = 0;

    for (const line of lines.slice(1)) { // skip header
        const cols = line.split(",");
        if (cols.length < 7) continue;
        const mail = (cols[5] || "").trim();
        const famEmail = (cols[6] || "").trim();
        const paid = cols[7] === "TRUE";
        if (!mail || !famEmail || !paid) continue;

        let fam = families.find(f => f.famEmail.toLowerCase() === famEmail.toLowerCase());
        if (!fam) {
            const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + imported;
            fam = { id, famEmail, members: [], note: "", createdAt: new Date().toISOString() };
            families.push(fam);
        }

        if (!fam.members.find(m => m.email.toLowerCase() === mail.toLowerCase())) {
            fam.members.push({ email: mail, added: false, date: cols[2] || "" });
            imported++;
        }
    }

    saveJSON(FAMILIES_FILE, families);
    res.json({ success: true, imported, totalFamilies: families.length });
});

app.post("/api/families/:id/toggle/:memberIdx", (req, res) => {
    const families = loadJSON(FAMILIES_FILE);
    const fam = families.find(f => f.id === req.params.id);
    if (!fam) return res.status(404).json({ error: "Not found" });
    const idx = parseInt(req.params.memberIdx);
    if (idx < 0 || idx >= fam.members.length) return res.status(400).json({ error: "Invalid" });
    fam.members[idx].added = !fam.members[idx].added;
    saveJSON(FAMILIES_FILE, families);
    res.json({ success: true, added: fam.members[idx].added });
});

app.delete("/api/families/:id", (req, res) => {
    let families = loadJSON(FAMILIES_FILE);
    families = families.filter(f => f.id !== req.params.id);
    saveJSON(FAMILIES_FILE, families);
    res.json({ success: true });
});

app.get("/api/families/stats", (req, res) => {
    const families = loadJSON(FAMILIES_FILE);
    const totalFamilies = families.length;
    const totalMembers = families.reduce((s, f) => s + (f.members||[]).length, 0);
    const totalAdded = families.reduce((s, f) => s + (f.members||[]).filter(m => m.added).length, 0);
    const completeFamilies = families.filter(f => f.members.length > 0 && f.members.every(m => m.added)).length;
    res.json({ totalFamilies, totalMembers, totalAdded, completeFamilies, pct: totalMembers > 0 ? Math.round(totalAdded/totalMembers*100) : 0 });
});

// ===== ATM SYSTEM API =====

app.get("/api/atm/stats", (req, res) => {
    res.json(getATMStats());
});

app.get("/api/atm/deposits", (req, res) => {
    res.json(getAllDeposits());
});

app.get("/api/atm/withdrawals", (req, res) => {
    res.json(getAllWithdrawals());
});

app.get("/api/atm/balances", (req, res) => {
    res.json(getAllBalances());
});

app.post("/api/atm/withdrawals/:id", (req, res) => {
    const { action, note } = req.body;
    const result = processATMWithdrawal(req.params.id, action, note || "");
    if (result.success) res.json(result);
    else res.status(400).json(result);
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`🚀 Admin Panel: http://localhost:${PORT}`);
    // Start Telegram bot
    try {
        startTelegramBot();
    } catch (err) {
        console.error("❌ Telegram Bot error:", err.message);
    }
});
