// ===== AUTO BUFF PIPELINE =====
// Login MediaFire → Get Referral UID → Run Buff → 50GB

import puppeteerExtra from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import fs from "fs";
import { runBuffRef, loadSettings } from "./ref.js";

puppeteerExtra.use(StealthPlugin());

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const ACCOUNTS_FILE = "mediafire_accounts.json";

let autoBuff = { running: false, abort: false, current: null, progress: { done: 0, total: 0, failed: 0 } };

export function getAutoBuffStatus() { return autoBuff; }

export function stopAutoBuff() {
    if (autoBuff.running) { autoBuff.abort = true; return true; }
    return false;
}

function loadAccounts() {
    try { return JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf-8")); }
    catch { return []; }
}
function saveAccounts(accs) {
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accs, null, 2));
}

// ===== LOGIN & GET REFERRAL UID =====
async function loginAndGetUID(email, password, onLog) {
    const settings = loadSettings();
    let browser;
    try {
        browser = await puppeteerExtra.launch({
            headless: false,
            executablePath: settings.chromePath || CHROME_PATH,
            args: [
                "--no-sandbox",
                "--disable-blink-features=AutomationControlled",
                "--disable-infobars",
                "--window-size=1280,900"
            ],
            defaultViewport: { width: 1280, height: 800 },
            ignoreDefaultArgs: ["--enable-automation"]
        });

        // Reuse default tab — NO browser.newPage() to avoid duplicate tabs
        const pages = await browser.pages();
        const page = pages[0];

        await page.evaluateOnNewDocument(() => {
            Object.defineProperty(navigator, 'webdriver', { get: () => false });
        });

        // ===== LOAD LOGIN PAGE =====
        onLog(`🔐 Đăng nhập: ${email.slice(0, 5)}***`);
        await page.goto("https://www.mediafire.com/login/", { waitUntil: "networkidle2", timeout: 45000 });
        await new Promise(r => setTimeout(r, 2000));

        // Dismiss cookie banner
        await page.evaluate(() => {
            for (const el of document.querySelectorAll("a, button")) {
                const t = (el.textContent || "").trim();
                if (t === "I Accept" || t === "Dismiss" || t === "Accept") {
                    el.click(); break;
                }
            }
        });
        await new Promise(r => setTimeout(r, 500));

        // ===== FILL EMAIL =====
        // Detect which email selector exists
        const emailSel = await page.evaluate(() => {
            if (document.querySelector("#widget_login_email")) return "#widget_login_email";
            if (document.querySelector("#login_email")) return "#login_email";
            // Fallback: find by placeholder
            const inp = document.querySelector("input[placeholder*='Email'], input[placeholder*='email']");
            if (inp) {
                if (inp.id) return "#" + inp.id;
                if (inp.name) return "input[name='" + inp.name + "']";
                return "input[placeholder*='Email']";
            }
            return null;
        });

        if (!emailSel) {
            onLog(`❌ Không tìm thấy field email`);
            await browser.close();
            return null;
        }

        await page.waitForSelector(emailSel, { visible: true, timeout: 10000 });
        await page.click(emailSel, { clickCount: 3 });
        await page.keyboard.type(email, { delay: 20 });
        onLog(`📝 Email: OK`);
        await new Promise(r => setTimeout(r, 300));

        // ===== FILL PASSWORD =====
        // Detect password field dynamically
        const passSel = await page.evaluate(() => {
            if (document.querySelector("#widget_login_pass")) return "#widget_login_pass";
            if (document.querySelector("#login_pass")) return "#login_pass";
            // Fallback: find ALL password inputs
            const pwInputs = document.querySelectorAll("input[type='password']");
            if (pwInputs.length > 0) {
                const inp = pwInputs[0];
                if (inp.id) return "#" + inp.id;
                return "input[type='password']";
            }
            return null;
        });

        if (!passSel) {
            onLog(`❌ Không tìm thấy field password`);
            await browser.close();
            return null;
        }

        await page.waitForSelector(passSel, { visible: true, timeout: 5000 });
        await page.click(passSel, { clickCount: 3 });
        await page.keyboard.type(password, { delay: 20 });
        onLog(`📝 Password: OK`);
        await new Promise(r => setTimeout(r, 500));

        // ===== CLICK LOGIN BUTTON =====
        onLog(`🖱 Click LOG IN...`);

        let clickSuccess = false;
        const btnSelectors = ["button.gbtnTertiary", ".gbtnTertiary", "#submit_login", "input[type='submit']", "button[type='submit']"];

        // Method 1: Direct element .click() (most reliable)
        for (const sel of btnSelectors) {
            try {
                const btn = await page.$(sel);
                if (btn) {
                    // Scroll into view first
                    await btn.evaluate(el => el.scrollIntoView({ block: "center" }));
                    await new Promise(r => setTimeout(r, 300));
                    await btn.click();
                    onLog(`📍 Clicked: ${sel} (element.click)`);
                    clickSuccess = true;
                    break;
                }
            } catch (_) {}
        }

        // Method 2: Mouse click on bounding box center
        if (!clickSuccess) {
            for (const sel of btnSelectors) {
                try {
                    const btn = await page.$(sel);
                    if (btn) {
                        const box = await btn.boundingBox();
                        if (box && box.width > 0) {
                            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
                            onLog(`📍 Clicked: ${sel} (mouse)`);
                            clickSuccess = true;
                            break;
                        }
                    }
                } catch (_) {}
            }
        }

        // Method 3: Find by text and click via JS
        if (!clickSuccess) {
            clickSuccess = await page.evaluate(() => {
                for (const el of document.querySelectorAll("a, button, input, div")) {
                    const text = (el.textContent || el.value || "").trim().toUpperCase();
                    if (text === "LOG IN" || text === "LOGIN" || text === "ĐĂNG NHẬP") {
                        el.click();
                        return true;
                    }
                }
                return false;
            });
            if (clickSuccess) onLog(`📍 Clicked by text`);
        }

        // Method 4: Submit the form directly
        if (!clickSuccess) {
            await page.evaluate(() => {
                const forms = document.querySelectorAll("form");
                for (const f of forms) {
                    if (f.querySelector("input[type='password']")) {
                        f.submit();
                        return;
                    }
                }
            });
            onLog(`📍 Form submitted directly`);
        }

        // Wait for navigation with retry
        try {
            await page.waitForNavigation({ waitUntil: "networkidle2", timeout: 20000 });
        } catch (_) {
            // If still on login page, try clicking again + Enter key as fallback
            if (page.url().includes("/login")) {
                onLog(`🔄 Retry: pressing Enter...`);
                await page.focus(passSel);
                await page.keyboard.press("Enter");
                try {
                    await page.waitForNavigation({ waitUntil: "networkidle2", timeout: 15000 });
                } catch (_2) {
                    await new Promise(r => setTimeout(r, 5000));
                }
            }
        }

        const afterUrl = page.url();
        onLog(`📍 URL: ${afterUrl}`);

        if (afterUrl.includes("/login")) {
            const errMsg = await page.evaluate(() => {
                const el = document.querySelector(".error_message, .error, #error_message, .message");
                return el ? el.textContent.trim() : "";
            });
            onLog(`❌ Login thất bại${errMsg ? ": " + errMsg : ""}`);
            await browser.close();
            return null;
        }

        onLog(`✅ Login OK!`);

        // ===== GO TO EARN SPACE =====
        onLog(`📎 Lấy link referral...`);
        await page.goto("https://www.mediafire.com/earnspace/refer.php", { waitUntil: "networkidle2", timeout: 45000 });
        await new Promise(r => setTimeout(r, 3000));

        let currentUrl = page.url();

        if (!currentUrl.includes("earnspace") && !currentUrl.includes("refer")) {
            onLog(`🔄 Redirect → thử lại...`);
            await page.goto("https://www.mediafire.com/myfiles/", { waitUntil: "networkidle2", timeout: 30000 });
            await new Promise(r => setTimeout(r, 2000));
            if (page.url().includes("/login")) {
                onLog(`❌ Session mất`);
                await browser.close();
                return null;
            }
            await page.goto("https://www.mediafire.com/earnspace/refer.php", { waitUntil: "networkidle2", timeout: 30000 });
            await new Promise(r => setTimeout(r, 3000));
            currentUrl = page.url();
        }

        onLog(`📄 Page: ${currentUrl}`);

        // ===== EXTRACT UID =====
        const refUID = await page.evaluate(() => {
            const html = document.documentElement.innerHTML || "";
            const m = html.match(/mediafire\.com\/\?([a-zA-Z0-9_]{3,30})/);
            return m ? m[1] : null;
        });

        await browser.close();

        if (refUID) {
            onLog(`✅ UID: ${refUID}`);
            return refUID;
        }

        onLog(`⚠️ Không tìm UID`);
        return null;

    } catch (err) {
        if (browser) try { await browser.close(); } catch (_) {}
        onLog(`❌ Lỗi: ${err.message}`);
        return null;
    }
}

// ===== AUTO BUFF ALL ACCOUNTS =====
export async function autoBuffAllAccounts(onLog, onProgress) {
    if (autoBuff.running) {
        onLog("⚠️ Auto buff đang chạy rồi!");
        return;
    }

    const accounts = loadAccounts();
    const verifiedAccounts = accounts.filter(a => a.verified === true && !a.buffed);

    if (verifiedAccounts.length === 0) {
        onLog("ℹ️ Không có TK verified nào chưa buff.");
        return;
    }

    autoBuff = { running: true, abort: false, current: null, progress: { done: 0, total: verifiedAccounts.length, failed: 0 } };

    onLog(`🚀 Auto Buff: ${verifiedAccounts.length} TK`);
    onLog(`━━━━━━━━━━━━━━━━━━`);

    for (let i = 0; i < verifiedAccounts.length; i++) {
        if (autoBuff.abort) {
            onLog("🛑 Đã dừng!");
            break;
        }

        const acc = verifiedAccounts[i];
        autoBuff.current = acc.email;
        onLog(`\n📌 [${i + 1}/${verifiedAccounts.length}] ${acc.email.slice(0, 8)}***`);

        const uid = await loginAndGetUID(acc.email, acc.password, onLog);

        if (!uid) {
            autoBuff.progress.failed++;
            onLog(`⏭ Bỏ qua`);
            onProgress(autoBuff.progress);
            continue;
        }

        onLog(`🔄 Buff 40 refs cho UID: ${uid}`);

        await new Promise((resolve) => {
            runBuffRef(uid, 40, 1,
                (logMsg) => onLog(`   ${logMsg}`),
                () => {},
                (result) => {
                    onLog(`✅ Buff xong: ${result.completed}/${result.verified}`);
                    const allAccs = loadAccounts();
                    const found = allAccs.find(a => a.email === acc.email);
                    if (found) {
                        found.buffed = true;
                        found.refUID = uid;
                        found.buffedAt = new Date().toISOString();
                        found.buffResult = { completed: result.completed, verified: result.verified };
                        saveAccounts(allAccs);
                    }
                    autoBuff.progress.done++;
                    onProgress(autoBuff.progress);
                    resolve();
                }
            ).catch(err => {
                onLog(`❌ Buff lỗi: ${err.message}`);
                autoBuff.progress.failed++;
                onProgress(autoBuff.progress);
                resolve();
            });
        });

        if (i < verifiedAccounts.length - 1 && !autoBuff.abort) {
            onLog(`⏳ Nghỉ 30s...`);
            await new Promise(r => setTimeout(r, 30000));
        }
    }

    onLog(`\n━━━━━━━━━━━━━━━━━━`);
    onLog(`🎉 Xong! ✅${autoBuff.progress.done} ❌${autoBuff.progress.failed} 📦${verifiedAccounts.length}`);
    autoBuff.running = false;
    autoBuff.current = null;
}
