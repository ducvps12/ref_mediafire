import puppeteerExtra from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import fs from "fs";
import { faker } from "@faker-js/faker";
import axios from "axios";

// Apply stealth plugin — hides puppeteer fingerprints
puppeteerExtra.use(StealthPlugin());

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const ACCOUNTS_FILE = "mediafire_accounts.json";
const SETTINGS_FILE = "settings.json";

// ===== SETTINGS =====
export function loadSettings() {
    try {
        if (fs.existsSync(SETTINGS_FILE)) return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf-8"));
    } catch (_) {}
    return {
        chromePath: CHROME_PATH,
        headless: false,
        useTempMail: true,
        useProxy: false,
        proxies: [],
        delayBetween: 2000,
        captchaApiKey: ""
    };
}

export function saveSettings(s) {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2));
}

// ===== ACCOUNTS =====
export function loadAccounts() {
    try {
        if (fs.existsSync(ACCOUNTS_FILE)) return JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf-8"));
    } catch (_) {}
    return [];
}

export function saveAccounts(accounts) {
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2));
}

// ===== TEMP MAIL (mail.tm) =====
const MAIL_API = "https://api.mail.tm";

async function getMailDomain() {
    const res = await axios.get(`${MAIL_API}/domains`);
    const domains = res.data["hydra:member"];
    if (!domains || domains.length === 0) throw new Error("No temp mail domain available");
    return domains[0].domain;
}

async function createTempMail() {
    const domain = await getMailDomain();
    const username = faker.internet.username().toLowerCase().replace(/[^a-z0-9]/g, "") + Math.floor(Math.random() * 999);
    const email = `${username}@${domain}`;
    const password = "TempPass123!";

    const res = await axios.post(`${MAIL_API}/accounts`, { address: email, password });
    // Get token
    const tokenRes = await axios.post(`${MAIL_API}/token`, { address: email, password });
    return { email, password: "TempPass123!", token: tokenRes.data.token, mailId: res.data.id };
}

async function waitForVerificationEmail(token, maxWait = 60000) {
    const start = Date.now();
    while (Date.now() - start < maxWait) {
        try {
            const res = await axios.get(`${MAIL_API}/messages`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const messages = res.data["hydra:member"];
            if (messages && messages.length > 0) {
                // Get the first message
                const msgRes = await axios.get(`${MAIL_API}/messages/${messages[0].id}`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                const body = msgRes.data.text || msgRes.data.html || "";
                // Find verification link
                const linkMatch = body.match(/https?:\/\/[^\s"'<>]+confirm[^\s"'<>]*/i)
                    || body.match(/https?:\/\/[^\s"'<>]+verif[^\s"'<>]*/i)
                    || body.match(/https?:\/\/[^\s"'<>]+activate[^\s"'<>]*/i)
                    || body.match(/https?:\/\/www\.mediafire\.com[^\s"'<>]+/i);
                if (linkMatch) return linkMatch[0];
            }
        } catch (_) {}
        await new Promise(r => setTimeout(r, 3000));
    }
    return null;
}

// ===== PROXY HELPERS =====
function parseProxy(proxyStr) {
    const trimmed = proxyStr.trim();
    if (!trimmed) return null;

    // socks5://ip:port or http://ip:port
    if (trimmed.startsWith("socks5://") || trimmed.startsWith("http://")) {
        return trimmed;
    }

    const parts = trimmed.split(":");
    if (parts.length === 2) return `http://${parts[0]}:${parts[1]}`;
    if (parts.length === 4) {
        return { server: `http://${parts[0]}:${parts[1]}`, username: parts[2], password: parts[3] };
    }
    return `http://${trimmed}`;
}

function getRandomProxy(proxies) {
    if (!proxies || proxies.length === 0) return null;
    return proxies[Math.floor(Math.random() * proxies.length)];
}

// ===== CAPTCHA SOLVER (2captcha) =====
async function solveCaptcha(page, siteKey, pageUrl, apiKey, onLog) {
    if (!apiKey) return null;
    onLog("🤖 Đang gửi captcha cho 2captcha...");

    try {
        // Step 1: Submit captcha task
        const submitRes = await axios.get(`http://2captcha.com/in.php`, {
            params: {
                key: apiKey,
                method: "userrecaptcha",
                googlekey: siteKey,
                pageurl: pageUrl,
                invisible: 1,
                json: 1
            },
            timeout: 15000
        });

        if (submitRes.data.status !== 1) {
            onLog(`⚠️ 2captcha lỗi: ${submitRes.data.request}`);
            return null;
        }

        const taskId = submitRes.data.request;
        onLog(`🔄 Captcha task: ${taskId} — đợi giải...`);

        // Step 2: Poll for result (max 120 seconds)
        for (let i = 0; i < 24; i++) {
            await new Promise(r => setTimeout(r, 5000));
            const resultRes = await axios.get(`http://2captcha.com/res.php`, {
                params: { key: apiKey, action: "get", id: taskId, json: 1 },
                timeout: 10000
            });
            if (resultRes.data.status === 1) {
                onLog("✅ Captcha đã giải xong!");
                return resultRes.data.request; // g-recaptcha-response token
            }
            if (resultRes.data.request !== "CAPCHA_NOT_READY") {
                onLog(`⚠️ Captcha lỗi: ${resultRes.data.request}`);
                return null;
            }
        }
        onLog("⚠️ Captcha timeout (120s)");
        return null;
    } catch (e) {
        onLog(`⚠️ 2captcha error: ${e.message}`);
        return null;
    }
}

// ===== HUMAN-LIKE HELPERS =====
async function humanType(page, selector, text) {
    await page.click(selector);
    await new Promise(r => setTimeout(r, 200 + Math.random() * 300));
    for (const char of text) {
        await page.type(selector, char, { delay: 50 + Math.random() * 100 });
    }
}

async function humanMove(page) {
    // Random mouse movements
    const x = 200 + Math.floor(Math.random() * 400);
    const y = 200 + Math.floor(Math.random() * 300);
    await page.mouse.move(x, y, { steps: 5 + Math.floor(Math.random() * 10) });
}

async function randomDelay(min = 800, max = 2000) {
    await new Promise(r => setTimeout(r, min + Math.random() * (max - min)));
}

// ===== GENERATE ACCOUNT =====
export async function generateAccount({ page }, refLink, settings, onLog) {
    const useTempMail = settings?.useTempMail !== false;
    let tempMailData = null;
    let email, mfPassword;

    if (useTempMail) {
        onLog("📧 Đang tạo email tạm...");
        tempMailData = await createTempMail();
        email = tempMailData.email;
        mfPassword = faker.internet.password(12);
        onLog(`📧 Email: ${email}`);
    } else {
        email = `${faker.internet.username()}@gmail.com`;
        mfPassword = faker.internet.password(12);
    }

    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();

    await page.goto(refLink, { waitUntil: "networkidle2", timeout: 30000 });

    // Dismiss cookie banner
    try {
        const cookieBtn = await page.$("a.CookieAcceptance-accept");
        if (cookieBtn) await cookieBtn.click();
    } catch (_) {}

    await randomDelay(1000, 2000);
    await humanMove(page);

    await page.waitForSelector("#reg_first_name", { timeout: 15000 });

    // Human-like form filling
    await humanType(page, "#reg_first_name", firstName);
    await randomDelay(500, 1000);
    await humanMove(page);

    await humanType(page, "#reg_last_name", lastName);
    await randomDelay(500, 1000);

    await humanType(page, "#reg_email", email);
    await randomDelay(800, 1500);
    await humanMove(page);

    await humanType(page, "#reg_pass", mfPassword);
    await randomDelay(500, 1200);

    // Scroll down a bit (human behavior)
    await page.evaluate(() => window.scrollBy(0, 200));
    await randomDelay(500, 1000);

    // Try to solve captcha with 2captcha if API key is provided
    const captchaApiKey = settings?.captchaApiKey || "";
    if (captchaApiKey) {
        // Find reCAPTCHA sitekey
        const siteKey = await page.evaluate(() => {
            const el = document.querySelector('[data-sitekey]');
            if (el) return el.getAttribute('data-sitekey');
            // Try to find in scripts
            const scripts = document.querySelectorAll('script');
            for (const s of scripts) {
                const match = s.textContent.match(/sitekey['"]?\s*[:=]\s*['"]([^'"]+)/);
                if (match) return match[1];
            }
            return null;
        });

        if (siteKey) {
            onLog(`🔑 reCAPTCHA sitekey: ${siteKey.slice(0, 20)}...`);
            const captchaToken = await solveCaptcha(page, siteKey, refLink, captchaApiKey, onLog);
            if (captchaToken) {
                // Inject captcha response
                await page.evaluate((token) => {
                    const el = document.getElementById('g-recaptcha-response');
                    if (el) { el.value = token; el.style.display = 'block'; }
                    // Also try textarea (common)
                    const ta = document.querySelector('textarea[name="g-recaptcha-response"]');
                    if (ta) ta.value = token;
                    // Trigger callback if exists
                    if (typeof window.captchaCallback === 'function') window.captchaCallback(token);
                    if (typeof window.___grecaptcha_cfg !== 'undefined') {
                        const clients = window.___grecaptcha_cfg.clients;
                        if (clients) {
                            Object.keys(clients).forEach(k => {
                                const c = clients[k];
                                // Deep search for callback
                                const findCb = (obj, depth = 0) => {
                                    if (depth > 5 || !obj) return;
                                    Object.keys(obj).forEach(key => {
                                        if (typeof obj[key] === 'function') obj[key](token);
                                        else if (typeof obj[key] === 'object') findCb(obj[key], depth + 1);
                                    });
                                };
                                findCb(c);
                            });
                        }
                    }
                }, captchaToken);
                onLog("✅ Captcha token đã inject!");
            }
        } else {
            onLog("ℹ️ Không tìm thấy reCAPTCHA sitekey — có thể stealth đã bypass");
        }
    }

    // Click submit
    await humanMove(page);
    await page.waitForSelector("#signup_continue", { timeout: 10000 });
    await page.click("#signup_continue");

    await new Promise(r => setTimeout(r, 5000));

    // Check for captcha error
    const pageText = await page.evaluate(() => document.body.innerText);
    if (pageText.includes("Invalid Captcha") && !captchaApiKey) {
        onLog("⚠️ Captcha chặn! Cần API key 2captcha — xem tab Cài đặt");
    }

    let verified = false;

    // Auto verify email if using temp mail
    if (useTempMail && tempMailData) {
        onLog("📨 Chờ email xác minh từ MediaFire...");
        const verifyLink = await waitForVerificationEmail(tempMailData.token, 45000);
        if (verifyLink) {
            onLog("🔗 Tìm thấy link xác minh, đang click...");
            try {
                await axios.get(verifyLink, { maxRedirects: 5, timeout: 15000 });
                verified = true;
                onLog("✅ Đã xác minh email thành công!");
            } catch (e) {
                try {
                    await page.goto(verifyLink, { waitUntil: "networkidle2", timeout: 15000 });
                    verified = true;
                    onLog("✅ Đã xác minh email thành công (via browser)!");
                } catch (_) {
                    onLog("⚠️ Không thể xác minh email qua link");
                }
            }
        } else {
            onLog("⚠️ Không nhận được email xác minh (timeout)");
        }
    }

    const account = {
        firstName, lastName, email,
        password: mfPassword,
        verified,
        createdAt: new Date().toISOString()
    };

    onLog(`✅ Tạo thành công: ${email} | ${mfPassword} ${verified ? "🔒Verified" : "⏳Pending"}`);
    return account;
}

// ===== RUN BUFF REF =====
let abortController = null;

export function stopCurrentTask() {
    if (abortController) {
        abortController.abort = true;
        return true;
    }
    return false;
}

export async function runBuffRef(uid, numAccounts, numThreads, onLog, onProgress, onDone) {
    const settings = loadSettings();
    const refLink = `https://www.mediafire.com/upgrade/registration.php?pid=free&r=${uid}`;
    const newAccounts = [];
    let completed = 0;
    let failed = 0;
    let verified = 0;
    let proxyIndex = 0;

    abortController = { abort: false };

    onLog(`🚀 Bắt đầu: UID=${uid} | ${numAccounts} TK | ${numThreads} luồng`);
    if (settings.useTempMail) onLog("📧 Chế độ Temp Mail: BẬT (sẽ tự xác minh email)");
    if (settings.useProxy) onLog(`🌐 Proxy: BẬT (${settings.proxies.length} proxy — xoay vòng mỗi TK)`);

    // Task runner: each task launches its own browser with its own proxy
    async function runSingle(taskIndex) {
        if (abortController.abort) return;

        const launchArgs = ["--no-sandbox", "--disable-blink-features=AutomationControlled"];
        let proxyUsed = "No proxy";
        let proxyAuth = null;

        // Rotate proxy for THIS specific task
        if (settings.useProxy && settings.proxies.length > 0) {
            const proxyStr = settings.proxies[proxyIndex % settings.proxies.length];
            proxyIndex++;
            const parsed = parseProxy(proxyStr);

            if (typeof parsed === "string") {
                launchArgs.push(`--proxy-server=${parsed}`);
                proxyUsed = parsed;
            } else if (parsed) {
                launchArgs.push(`--proxy-server=${parsed.server}`);
                proxyAuth = { username: parsed.username, password: parsed.password };
                proxyUsed = `${parsed.server} (auth:${parsed.username})`;
            }
        }

        onLog(`🌐 [#${taskIndex + 1}] Proxy: ${proxyUsed}`);
        if (settings.captchaApiKey) onLog(`🤖 [#${taskIndex + 1}] 2captcha: BẬT`);

        let browser;
        try {
            browser = await puppeteerExtra.launch({
                headless: settings.headless ? "new" : false,
                executablePath: settings.chromePath || CHROME_PATH,
                args: launchArgs,
                defaultViewport: { width: 1280, height: 800 }
            });

            const page = await browser.newPage();

            // Authenticate proxy if has user/pass
            if (proxyAuth) {
                await page.authenticate(proxyAuth);
            }

            // Anti-detection
            await page.evaluateOnNewDocument(() => {
                Object.defineProperty(navigator, 'webdriver', { get: () => false });
            });

            const account = await generateAccount({ page }, refLink, settings, onLog);
            newAccounts.push(account);
            completed++;
            if (account.verified) verified++;
        } catch (error) {
            failed++;
            onLog(`❌ [#${taskIndex + 1}] Lỗi: ${error.message}`);
        } finally {
            if (browser) try { await browser.close(); } catch(_) {}
        }
        onProgress({ completed, failed, verified, total: numAccounts });
        onLog(`📊 Tiến độ: ${completed + failed}/${numAccounts} (✅${completed} ❌${failed} 🔒${verified})`);
    }

    // Run with concurrency limit
    const queue = [];
    for (let i = 0; i < numAccounts; i++) {
        if (abortController.abort) break;

        queue.push(runSingle(i));

        // Concurrency limiter: when we hit the thread limit, wait for one to finish
        if (queue.length >= numThreads) {
            await Promise.race(queue);
            // Remove resolved promises
            for (let j = queue.length - 1; j >= 0; j--) {
                const status = await Promise.race([queue[j].then(() => "done"), Promise.resolve("pending")]);
                if (status === "done") queue.splice(j, 1);
            }
        }

        // Random delay between launches to avoid 429 — chậm hơn cho ổn định
        if (i < numAccounts - 1) {
            const delay = 8000 + Math.floor(Math.random() * 7000);
            await new Promise(r => setTimeout(r, delay));
        }
    }

    // Wait for remaining
    await Promise.allSettled(queue);

    abortController = null;

    // Merge with existing accounts
    const existing = loadAccounts();
    const all = [...existing, ...newAccounts];
    saveAccounts(all);

    const result = { completed, failed, verified, total: all.length, newCount: newAccounts.length };
    onLog(`🎉 Hoàn thành! Tạo ${completed}/${numAccounts} TK (${verified} đã xác minh). Tổng kho: ${all.length}`);
    onDone(result);
}


// CLI standalone mode
if (process.argv[1] && process.argv[1].endsWith("ref.js")) {
    const args = process.argv.slice(2);
    if (args.length < 3) {
        console.log("Usage: node ref.js <UID_REF> <NUM_ACCOUNTS> <NUM_THREADS>");
        process.exit(1);
    }
    runBuffRef(args[0], parseInt(args[1]), parseInt(args[2]), console.log, () => {}, (result) => {
        console.log("💾 Đã lưu vào mediafire_accounts.json");
    });
}