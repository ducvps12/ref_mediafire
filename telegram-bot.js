// ===== TELEGRAM AFFILIATE BOT — MediaFire 50GB =====
// Bot: @mediafire50gb_bot
// Hệ thống affiliate: mời bạn bè → kiếm điểm → đổi voucher

import TelegramBot from "node-telegram-bot-api";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { runBuffRef, stopCurrentTask } from "./ref.js";
import { autoBuffAllAccounts, stopAutoBuff, getAutoBuffStatus } from "./auto-buff.js";
import { createDepositCode, getBalance, getTransactionHistory, createWithdrawal, processWithdrawal, startATMPolling, ATM_CONFIG, formatMoney } from "./atm-system.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOT_TOKEN = "8748136098:AAGfGz26xV7gpu0qofW26pFVZVDd5LtD2YM";
const DATA_FILE = path.join(__dirname, "bot_data.json");
const ADMIN_IDS = []; // sẽ tự detect admin đầu tiên dùng /admin
let buffRunning = false; // track buff task status
let buffQueue = []; // queue for auto-buff requests

// ===== CONFIG =====
const ADMIN_PASSWORD = "admin2024";

const CONFIG = {
    pointsPerRef: 1,
    pointsToActivate: 1,  // cần ít nhất 1 điểm (mời 1 người) mới dùng /activate
    voucherCost: 5,
    maxActiveSlots: 10,
    numAccountsPerUser: 20,  // giảm từ 40 → 20 cho VPS 8GB
    botUsername: "mediafire50gb_bot",
    links: {
        zalo: "https://zalo.me/g/hglvos938",
        telegram: "https://t.me/+o6KRHMd59As0OTE1",
        website: "http://oshioxi.com/",
        buff: "http://thientongtai.com/",
        support: "@Tinachan007",
        shopee: "https://s.shopee.vn/AKW6cQHkIO"
    },
    vouchers: [
        { id: "gemini_ultra", name: "🔥 Gemini Ultra", price: "300k", desc: "Kích hoạt Gemini Ultra chính chủ" },
        { id: "chatgpt_plus", name: "💬 ChatGPT Plus", price: "36k", desc: "Tài khoản ChatGPT Plus chính chủ" }
    ],
    toolPrice: "495k",
    toolDesc: "Tool Buff 50GB + Tài khoản Antigravity Ultra",
    antigravityPitch: `💡 *Trải nghiệm Antigravity Ultra!*

Bạn là dân lao động, không phải coder?
Chỉ cần biết tiếng Việt + có laptop/PC!

✅ Tự làm web, tool, phần mềm, game
✅ Không cần thuê đội dev 5-10tr
✅ Vibe coding bằng Antigravity ULTRA

🏷 Giá gốc: 3-6tr/TK
🔥 *Qua mình chỉ: 495k* (kích hoạt + cài đặt + hỗ trợ 1-1)
🎁 Tặng kèm Tool Buff 50GB MediaFire!

📩 Inbox: @Tinachan007`
};

// ===== DATA LAYER =====
function loadData() {
    try {
        return JSON.parse(fs.readFileSync(DATA_FILE, "utf-8"));
    } catch {
        return { users: {}, redemptions: [], stats: { totalReferrals: 0, totalRedemptions: 0 } };
    }
}

function saveData(data) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function getUser(data, chatId) {
    const id = String(chatId);
    if (!data.users[id]) {
        data.users[id] = {
            chatId: id,
            username: "",
            firstName: "",
            points: 0,
            proxy: "",
            referrals: [],
            referredBy: null,
            joinedAt: new Date().toISOString()
        };
    }
    return data.users[id];
}

// ===== LOG SANITIZER =====
function sanitizeLog(msg) {
    let clean = msg;
    // Remove entire lines with sensitive content
    if (/Proxy:\s*http/i.test(clean)) return null;
    if (/Email:/i.test(clean) && /@/.test(clean)) return null;
    if (/token|sitekey|captcha.*task/i.test(clean)) return null;
    if (/stderr:/i.test(clean)) return null;
    if (/C:\\|AppData|puppeteer|crashpad|chrome\.dll/i.test(clean)) return null;
    if (/TROUBLESHOOTING|pptr\.dev/i.test(clean)) return null;
    if (/userDataDir|paging file/i.test(clean)) return null;
    if (/ERROR:.*\.cc:/i.test(clean)) return null;
    // Remove email addresses
    clean = clean.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "***");
    // Remove IP:port
    clean = clean.replace(/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}:\d+/g, "***.***");
    // Remove auth patterns
    clean = clean.replace(/auth:[^)\s]+/g, "auth:***");
    return clean;
}

function generateRefCode(chatId) {
    return Buffer.from(String(chatId)).toString("base64").replace(/=/g, "");
}

function decodeRefCode(code) {
    try {
        return Buffer.from(code, "base64").toString("utf-8");
    } catch { return null; }
}

// ===== START BOT =====
export function startTelegramBot() {
    const bot = new TelegramBot(BOT_TOKEN, { polling: true });
    console.log("🤖 Telegram Bot @mediafire50gb_bot started!");
    console.log("🔑 Admin login: /login admin2024");

    // Start ATM polling — auto detect deposits
    startATMPolling((deposit) => {
        // Notify user when deposit matched
        bot.sendMessage(deposit.userId,
            `✅ *NẠP TIỀN THÀNH CÔNG!*\n\n` +
            `💰 Số tiền: *${formatMoney(deposit.amount)}*\n` +
            `💸 Phí ${ATM_CONFIG.feePercent}%: *-${formatMoney(deposit.fee)}*\n` +
            `✅ Thực nhận: *${formatMoney(deposit.credited)}*\n\n` +
            `🏦 Mã nạp: \`${deposit.code}\`\n` +
            `👤 Người gửi: ${deposit.senderName}\n\n` +
            `💎 Số dư hiện tại: *${formatMoney(getBalance(deposit.userId))}*\n\n` +
            `Gõ /sodu để xem số dư\nGõ /rutien để rút tiền`,
            { parse_mode: "Markdown" }
        ).catch(() => {});

        // Notify admins
        ADMIN_IDS.forEach(adminId => {
            bot.sendMessage(adminId,
                `🏧 *DEPOSIT DETECTED!*\n\n` +
                `👤 User: ${deposit.firstName} (@${deposit.username || deposit.userId})\n` +
                `💰 Amount: ${formatMoney(deposit.amount)}\n` +
                `💸 Fee: ${formatMoney(deposit.fee)}\n` +
                `✅ Credited: ${formatMoney(deposit.credited)}\n` +
                `🏦 Code: \`${deposit.code}\`\n` +
                `📝 Bank desc: ${deposit.bankDescription}`,
                { parse_mode: "Markdown" }
            ).catch(() => {});
        });
    });

    // ---- /start ----
    bot.onText(/\/start(.*)/, (msg, match) => {
        const chatId = msg.chat.id;
        const data = loadData();
        const user = getUser(data, chatId);
        user.username = msg.from.username || "";
        user.firstName = msg.from.first_name || "";

        // Check referral
        const param = (match[1] || "").trim();
        if (param && !user.referredBy) {
            const referrerId = decodeRefCode(param);
            if (referrerId && referrerId !== String(chatId) && data.users[referrerId]) {
                user.referredBy = referrerId;
                const referrer = data.users[referrerId];
                referrer.points += CONFIG.pointsPerRef;
                referrer.referrals.push({
                    userId: String(chatId),
                    username: user.username,
                    name: user.firstName,
                    date: new Date().toISOString()
                });
                data.stats.totalReferrals++;
                saveData(data);

                // Notify referrer
                bot.sendMessage(referrerId,
                    `🎉 *Bạn có referral mới!*\n\n` +
                    `👤 ${user.firstName} (@${user.username || "N/A"}) đã tham gia qua link của bạn!\n` +
                    `💰 +${CONFIG.pointsPerRef} điểm → Tổng: *${referrer.points} điểm*\n\n` +
                    `${referrer.points >= CONFIG.voucherCost ? "🏆 Bạn đủ điểm đổi voucher! Gõ /redeem" : `📊 Cần thêm ${CONFIG.voucherCost - referrer.points} điểm nữa để đổi voucher`}`,
                    { parse_mode: "Markdown" }
                ).catch(() => {});
            }
        }

        saveData(data);

        const refLink = `https://t.me/${CONFIG.botUsername}?start=${generateRefCode(chatId)}`;

        const welcome = `🚀 *Chào mừng đến với MediaFire 50GB!*

━━━━━━━━━━━━━━━━━━
📦 *Đăng ký MIỄN PHÍ 50GB lưu trữ MediaFire vĩnh viễn!*
━━━━━━━━━━━━━━━━━━

📖 *Hướng dẫn kích hoạt 50GB:*
1️⃣ Đăng ký tài khoản MediaFire tại [mediafire.com](https://www.mediafire.com/)
2️⃣ Vào trang [Earn Space](https://www.mediafire.com/earnspace/refer.php) để lấy link referral
3️⃣ Copy UID từ link (VD: mediafire.com/?*h17vall* → UID = \`h17vall\`)
4️⃣ Thêm proxy: /addproxy \`ip:port:user:pass\`
   🌐 Mua tại [mtdproxy.com](https://mtdproxy.com/)
5️⃣ Gõ lệnh: /activate \`UID\` (VD: /activate h17vall)
6️⃣ Bot tự động chạy buff trên VPS → Tài khoản lên *50GB*! 🎉

━━━━━━━━━━━━━━━━━━
${CONFIG.antigravityPitch}
━━━━━━━━━━━━━━━━━━

✅ Mời bạn bè tham gia → Kiếm điểm thưởng
✅ ${CONFIG.voucherCost} điểm = 1 voucher giá trị

🏆 *Voucher có thể đổi:*
🔥 Gemini Ultra — trị giá 300k
💬 ChatGPT Plus — trị giá 36k

━━━━━━━━━━━━━━━━━━
🔗 *Link giới thiệu của bạn:*
\`${refLink}\`

Gửi link trên cho bạn bè — mỗi người tham gia = +1 điểm!
━━━━━━━━━━━━━━━━━━

🧡 *Ủng hộ mình nhé!*
Bot hoàn toàn *MIỄN PHÍ* — nếu thấy hữu ích,
hãy mua sắm qua link Shopee của mình nha 🥺
👉 [Mua sắm ủng hộ trên Shopee](${CONFIG.links.shopee})
(Bạn không mất thêm gì, mình nhận hoa hồng nhỏ 🫶)

━━━━━━━━━━━━━━━━━━
📌 *Liên kết hữu ích:*
🌐 Website: [oshioxi.com](${CONFIG.links.website})
🛒 Buff tim/follow: [thientongtai.com](${CONFIG.links.buff})
💬 Nhóm Zalo: [Tham gia](${CONFIG.links.zalo})
📢 Nhóm Telegram: [Tham gia](${CONFIG.links.telegram})
🆘 Hỗ trợ: ${CONFIG.links.support}

Gõ /help để xem danh sách lệnh\nGõ /donate để ủng hộ shop 🧡`;

        bot.sendMessage(chatId, welcome, {
            parse_mode: "Markdown",
            disable_web_page_preview: true,
            reply_markup: {
                inline_keyboard: [
                    [
                        { text: "📦 Kích hoạt 50GB", url: "https://www.mediafire.com/earnspace/refer.php" },
                        { text: "💰 Xem điểm", callback_data: "points" }
                    ],
                    [
                        { text: "🧡 Ủng hộ Shopee", url: CONFIG.links.shopee },
                        { text: "📋 Copy Link Ref", callback_data: "copy_ref" }
                    ],
                    [
                        { text: "💬 Nhóm Zalo", url: CONFIG.links.zalo },
                        { text: "📢 Nhóm Telegram", url: CONFIG.links.telegram }
                    ]
                ]
            }
        });
    });

    // ---- /points ----
    bot.onText(/\/points/, (msg) => {
        const data = loadData();
        const user = getUser(data, msg.chat.id);
        const refLink = `https://t.me/${CONFIG.botUsername}?start=${generateRefCode(msg.chat.id)}`;

        let refList = "";
        if (user.referrals.length > 0) {
            refList = "\n\n👥 *Danh sách referral:*\n" +
                user.referrals.slice(-10).map((r, i) =>
                    `${i + 1}. ${r.name} (@${r.username || "N/A"}) — ${new Date(r.date).toLocaleDateString("vi-VN")}`
                ).join("\n");
        }

        const progress = Math.min(user.points, CONFIG.voucherCost);
        const bar = "█".repeat(progress) + "░".repeat(CONFIG.voucherCost - progress);

        bot.sendMessage(msg.chat.id,
            `💰 *Thống kê điểm của bạn*\n\n` +
            `📊 Điểm hiện tại: *${user.points}*\n` +
            `👥 Đã mời: *${user.referrals.length}* người\n` +
            `🏆 Voucher khả dụng: *${Math.floor(user.points / CONFIG.voucherCost)}*\n\n` +
            `Tiến độ voucher tiếp theo:\n[${bar}] ${progress}/${CONFIG.voucherCost}\n\n` +
            `🔗 Link ref: \`${refLink}\`` +
            refList,
            { parse_mode: "Markdown", disable_web_page_preview: true }
        );
    });

    // ---- /redeem ----
    bot.onText(/\/redeem/, (msg) => {
        const data = loadData();
        const user = getUser(data, msg.chat.id);

        if (user.points < CONFIG.voucherCost) {
            bot.sendMessage(msg.chat.id,
                `❌ *Chưa đủ điểm!*\n\n` +
                `Bạn có: *${user.points}* điểm\n` +
                `Cần: *${CONFIG.voucherCost}* điểm\n\n` +
                `Mời thêm *${CONFIG.voucherCost - user.points}* người nữa!\n` +
                `Gõ /start để lấy link giới thiệu`,
                { parse_mode: "Markdown" }
            );
            return;
        }

        bot.sendMessage(msg.chat.id,
            `🏆 *Đổi voucher!*\n\n` +
            `Bạn có *${user.points}* điểm (cần ${CONFIG.voucherCost} điểm/voucher)\n` +
            `Chọn voucher muốn đổi:`,
            {
                parse_mode: "Markdown",
                reply_markup: {
                    inline_keyboard: CONFIG.vouchers.map(v => ([
                        { text: `${v.name} — ${v.price} (${CONFIG.voucherCost} điểm)`, callback_data: `redeem_${v.id}` }
                    ]))
                }
            }
        );
    });

    // ---- /links ----
    bot.onText(/\/links/, (msg) => {
        bot.sendMessage(msg.chat.id,
            `📌 *Tất cả liên kết hữu ích*\n\n` +
            `🌐 *Website chính:* [oshioxi.com](${CONFIG.links.website})\n` +
            `   → Kích hoạt Gemini Ultra 300k chính chủ\n` +
            `   → ChatGPT Plus 36k\n\n` +
            `🛒 *Buff tim / Follow:* [thientongtai.com](${CONFIG.links.buff})\n` +
            `   → Buff tim, follow full nền tảng\n\n` +
            `💬 *Nhóm Zalo:* [Tham gia ngay](${CONFIG.links.zalo})\n` +
            `📢 *Nhóm Telegram:* [Tham gia ngay](${CONFIG.links.telegram})\n\n` +
            `🆘 *Hỗ trợ:* ${CONFIG.links.support}`,
            {
                parse_mode: "Markdown",
                disable_web_page_preview: true,
                reply_markup: {
                    inline_keyboard: [
                        [
                            { text: "🌐 oshioxi.com", url: CONFIG.links.website },
                            { text: "🛒 thientongtai.com", url: CONFIG.links.buff }
                        ],
                        [
                            { text: "💬 Nhóm Zalo", url: CONFIG.links.zalo },
                            { text: "📢 Nhóm Telegram", url: CONFIG.links.telegram }
                        ]
                    ]
                }
            }
        );
    });

    // ---- /help ----
    bot.onText(/\/help/, (msg) => {
        bot.sendMessage(msg.chat.id,
            `📖 *Hướng dẫn sử dụng Bot*\n\n` +
            `📦 *CÁCH KÍCH HOẠT 50GB MEDIAFIRE:*\n` +
            `1️⃣ Đăng ký tại [mediafire.com](https://www.mediafire.com/)\n` +
            `2️⃣ Vào [Earn Space](https://www.mediafire.com/earnspace/refer.php)\n` +
            `3️⃣ Copy UID từ link referral (VD: \`h17vall\`)\n` +
            `4️⃣ Thêm proxy: /addproxy \`ip:port:user:pass\`\n` +
            `   🌐 Mua tại [mtdproxy.com](https://mtdproxy.com/)\n` +
            `5️⃣ Kiếm điểm: mời *${CONFIG.pointsToActivate}* bạn bè qua link ref\n` +
            `6️⃣ Gõ: /activate \`UID\` (cần ${CONFIG.pointsToActivate} điểm)\n` +
            `7️⃣ Bot tự động chạy buff → *50GB* vĩnh viễn! 🎉\n\n` +
            `━━━━━━━━━━━━━━━━━━\n\n` +
            `🔹 /start — Bắt đầu + Lấy link giới thiệu\n` +
            `🔹 /addproxy — Thêm proxy\n` +
            `🔹 /myproxy — Xem proxy hiện tại\n` +
            `🔹 /activate \`UID\` — Kích hoạt 50GB tự động\n` +
            `🔹 /queue — Xem hàng đợi buff\n` +
            `🔹 /points — Xem điểm & lịch sử mời\n` +
            `🔹 /redeem — Đổi điểm lấy voucher\n` +
            `🔹 /links — Xem tất cả link PR\n` +
            `🔹 /donate — Ủng hộ shop\n` +
            `🔹 /help — Xem hướng dẫn này\n\n` +
            `🏧 *AUTO ATM (Nhận tiền hộ):*\n` +
            `🔹 /naptien — Nạp tiền vào tài khoản\n` +
            `🔹 /sodu — Xem số dư\n` +
            `🔹 /lichsu — Lịch sử giao dịch\n` +
            `🔹 /rutien — Rút tiền về ngân hàng\n\n` +
            `📌 *Cách kiếm điểm:*\n` +
            `1️⃣ Gõ /start để nhận link giới thiệu\n` +
            `2️⃣ Gửi link cho bạn bè\n` +
            `3️⃣ Bạn bè bấm link & nhấn Start = +1 điểm\n` +
            `4️⃣ Đủ ${CONFIG.voucherCost} điểm → đổi voucher!\n\n` +
            `🏆 *Voucher có thể đổi:*\n` +
            CONFIG.vouchers.map(v => `   ${v.name} — ${v.price} (${v.desc})`).join("\n") +
            `\n\n🆘 Hỗ trợ: ${CONFIG.links.support}`,
            { parse_mode: "Markdown", disable_web_page_preview: true }
        );
    });

    // ---- /login ----
    bot.onText(/\/login (.+)/, (msg, match) => {
        const chatId = msg.chat.id;
        const password = match[1].trim();
        if (password === ADMIN_PASSWORD) {
            if (!ADMIN_IDS.includes(chatId)) {
                ADMIN_IDS.push(chatId);
                console.log(`👑 Admin logged in: ${chatId} (${msg.from.username})`);
            }
            bot.sendMessage(chatId, `✅ *Đăng nhập admin thành công!*\n\nGõ /admin để xem dashboard\nGõ /addpoints [số] để cộng điểm test`, { parse_mode: "Markdown" });
        } else {
            bot.sendMessage(chatId, "❌ Mật khẩu sai!");
        }
    });

    // ---- /addpoints (admin) ----
    bot.onText(/\/addpoints(\s+\d+)?/, (msg, match) => {
        const chatId = msg.chat.id;
        if (!ADMIN_IDS.includes(chatId)) {
            bot.sendMessage(chatId, "⛔ Bạn không có quyền. Gõ /login [mật khẩu] trước.");
            return;
        }
        const amount = parseInt((match[1] || "").trim()) || 5;
        const data = loadData();
        const user = getUser(data, chatId);
        user.points += amount;
        saveData(data);
        bot.sendMessage(chatId, `✅ Đã cộng *+${amount}* điểm!\nTổng: *${user.points}* điểm\n\nGõ /redeem để đổi voucher test`, { parse_mode: "Markdown" });
    });

    // ===== AUTO BUFF SYSTEM =====

    function processBuffQueue(bot) {
        if (buffRunning || buffQueue.length === 0) return;

        const task = buffQueue.shift();
        const { chatId, uid, numAccounts, username } = task;
        buffRunning = true;
        let logBuffer = [];
        let lastSendTime = 0;

        bot.sendMessage(chatId,
            `🚀 *Đang chạy Buff Ref cho bạn!*\n\n` +
            `📎 UID: \`${uid}\`\n` +
            `👥 Số TK: *${numAccounts}*\n\n` +
            `⏳ Quá trình sẽ mất khoảng 5-15 phút...\nBot sẽ thông báo khi xong!`,
            { parse_mode: "Markdown" }
        ).catch(() => {});

        // Notify admins
        ADMIN_IDS.forEach(adminId => {
            bot.sendMessage(adminId,
                `🔔 *BUFF TASK STARTED*\n\n` +
                `👤 User: @${username || chatId}\n` +
                `📎 UID: \`${uid}\`\n` +
                `👥 Số TK: ${numAccounts}\n` +
                `📊 Queue còn: ${buffQueue.length}`,
                { parse_mode: "Markdown" }
            ).catch(() => {});
        });

        const onLog = (logMsg) => {
            logBuffer.push(logMsg);
            const now = Date.now();
            if (now - lastSendTime > 10000 && logBuffer.length > 0) {
                // Sanitize logs for regular users — strip sensitive info
                const cleanLogs = logBuffer.splice(0, 8)
                    .map(sanitizeLog)
                    .filter(l => l !== null);
                if (cleanLogs.length > 0) {
                    bot.sendMessage(chatId, `\`\`\`\n${cleanLogs.join("\n")}\n\`\`\``, { parse_mode: "Markdown" }).catch(() => {});
                }
                lastSendTime = now;
            }
        };

        const onProgress = () => {};

        const onDone = (result) => {
            buffRunning = false;
            if (logBuffer.length > 0) {
                const batch = logBuffer.join("\n");
                bot.sendMessage(chatId, `\`\`\`\n${batch}\n\`\`\``, { parse_mode: "Markdown" }).catch(() => {});
            }
            bot.sendMessage(chatId,
                `🎉 *Buff Ref hoàn thành!*\n\n` +
                `✅ Thành công: *${result.completed}*\n` +
                `🔒 Đã xác minh: *${result.verified}*\n\n` +
                `📦 Tài khoản MediaFire của bạn đang được nâng lên *50GB*!\n` +
                `Vào [mediafire.com/earnspace](https://www.mediafire.com/earnspace/refer.php) để kiểm tra dung lượng.\n\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `🧡 *Bot miễn phí — ủng hộ mình nhé!*\n` +
                `Nếu thấy bot hữu ích, hãy mua sắm qua Shopee của mình nha 🫶\n` +
                `👉 [Ủng hộ qua Shopee](${CONFIG.links.shopee})\n\n` +
                `🆘 Gặp vấn đề? Liên hệ: ${CONFIG.links.support}`,
                { parse_mode: "Markdown", disable_web_page_preview: true }
            ).catch(() => {});

            // Process next in queue — nghỉ 5-15 phút cho VPS 8GB thở
            const queueDelay = 300000 + Math.floor(Math.random() * 600000); // 5-15 min
            if (buffQueue.length > 0) {
                bot.sendMessage(buffQueue[0].chatId,
                    `⏳ *Sắp đến lượt bạn!*\n\nBot nghỉ ${Math.round(queueDelay/60000)} phút rồi tự chạy tiếp...\n📊 Vị trí: #1 trong hàng đợi`,
                    { parse_mode: "Markdown" }
                ).catch(() => {});
            }
            setTimeout(() => processBuffQueue(bot), queueDelay);
        };

        runBuffRef(uid, numAccounts, 1, onLog, onProgress, onDone).catch(err => {
            buffRunning = false;
            bot.sendMessage(chatId, `💥 *Lỗi Buff:* ${err.message}\n\nVui lòng thử lại sau hoặc liên hệ ${CONFIG.links.support}`, { parse_mode: "Markdown" }).catch(() => {});
            const errDelay = 300000 + Math.floor(Math.random() * 600000);
            setTimeout(() => processBuffQueue(bot), errDelay);
        });
    }

    // ---- /activate <UID> ----
    bot.onText(/\/activate\s+(.+)/, (msg, match) => {
        const chatId = msg.chat.id;
        const uid = match[1].trim();
        const data = loadData();
        const user = getUser(data, chatId);
        user.username = msg.from.username || "";
        user.firstName = msg.from.first_name || "";
        saveData(data);

        // Validate UID
        if (uid.length < 3 || uid.length > 30 || /[^a-zA-Z0-9_]/.test(uid)) {
            bot.sendMessage(chatId, `❌ *UID không hợp lệ!*\n\nUID phải là mã từ link MediaFire referral.\nVD: mediafire.com/?\`h17vall\` → UID = \`h17vall\`\n\nVào [Earn Space](https://www.mediafire.com/earnspace/refer.php) để lấy UID của bạn.`, { parse_mode: "Markdown", disable_web_page_preview: true });
            return;
        }

        // ===== CHECK POINTS — phải có điểm mới chạy được =====
        if (user.points < CONFIG.pointsToActivate && !ADMIN_IDS.includes(chatId)) {
            const refLink = `https://t.me/${CONFIG.botUsername}?start=${generateRefCode(chatId)}`;
            bot.sendMessage(chatId,
                `🔒 *Cần có điểm mới sử dụng được!*\n\n` +
                `Bạn cần ít nhất *${CONFIG.pointsToActivate} điểm* để kích hoạt buff.\n` +
                `Bạn hiện có: *${user.points}* điểm\n\n` +
                `📌 *Cách kiếm điểm:*\n` +
                `1️⃣ Gửi link giới thiệu cho bạn bè\n` +
                `2️⃣ Bạn bè bấm link & nhấn Start = +1 điểm\n` +
                `3️⃣ Đủ ${CONFIG.pointsToActivate} điểm → dùng /activate!\n\n` +
                `🔗 *Link giới thiệu của bạn:*\n\`${refLink}\`\n\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `💡 *Hoặc mua Tool Buff 50GB — ${CONFIG.toolPrice}*\n` +
                `✅ Chạy không giới hạn, không cần điểm\n` +
                `🎁 Tặng kèm tài khoản *Antigravity Ultra*\n` +
                `📩 Inbox: ${CONFIG.links.support}`,
                { parse_mode: "Markdown", disable_web_page_preview: true }
            );
            return;
        }

        // Check if user has proxy
        if (!user.proxy) {
            bot.sendMessage(chatId,
                `⚠️ *Bạn cần thêm proxy trước!*\n\n` +
                `Để chạy buff, bạn cần cung cấp proxy riêng.\n\n` +
                `🌐 Mua proxy tại: [mtdproxy.com](https://mtdproxy.com/)\n\n` +
                `Sau đó gõ: /addproxy \`ip:port:user:pass\`\n` +
                `VD: /addproxy 118.70.171.107:19028:nemark:quanghacute1\n\n` +
                `Rồi gõ lại: /activate \`${uid}\``,
                { parse_mode: "Markdown", disable_web_page_preview: true }
            );
            return;
        }

        // Check slot availability
        const activeSlots = buffQueue.length + (buffRunning ? 1 : 0);
        if (activeSlots >= CONFIG.maxActiveSlots) {
            bot.sendMessage(chatId,
                `⚠️ *Hiện tại FULL SLOT!*\n\n` +
                `Đang có *${activeSlots}/${CONFIG.maxActiveSlots}* slot hoạt động.\n` +
                `Vui lòng thử lại sau hoặc...\n\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `🛒 *MUA TOOL BUFF 50GB — ${CONFIG.toolPrice}*\n\n` +
                `✅ Tool chạy không giới hạn slot\n` +
                `✅ Tặng kèm tài khoản *Antigravity Ultra*\n` +
                `✅ Hỗ trợ cài đặt + kẹp 1-1\n\n` +
                `${CONFIG.antigravityPitch}\n\n` +
                `📩 *Inbox ngay:* ${CONFIG.links.support}`,
                { parse_mode: "Markdown", disable_web_page_preview: true }
            );
            return;
        }

        // Check if already in queue
        if (buffQueue.some(t => t.uid === uid)) {
            bot.sendMessage(chatId, `⚠️ UID \`${uid}\` đã có trong hàng đợi rồi! Gõ /queue để xem.`, { parse_mode: "Markdown" });
            return;
        }

        // Trừ điểm khi activate (admin miễn)
        if (!ADMIN_IDS.includes(chatId)) {
            user.points -= CONFIG.pointsToActivate;
            saveData(data);
        }

        const numAccounts = CONFIG.numAccountsPerUser;
        buffQueue.push({ chatId, uid, numAccounts, proxy: user.proxy, username: msg.from.username || "", name: msg.from.first_name || "" });

        if (buffRunning) {
            const pos = buffQueue.length;
            bot.sendMessage(chatId,
                `✅ *Đã thêm vào hàng đợi!*\n\n` +
                `📎 UID: \`${uid}\`\n` +
                `📊 Vị trí: #${pos} trong hàng đợi\n\n` +
                `⏳ Bot đang chạy task khác, bạn sẽ được thông báo khi đến lượt!`,
                { parse_mode: "Markdown" }
            );
        } else {
            bot.sendMessage(chatId,
                `✅ *Đã nhận UID!*\n\n` +
                `📎 UID: \`${uid}\`\n` +
                `👥 Số referral: *${numAccounts}*\n\n` +
                `🚀 Đang khởi động buff tự động...\n\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `🧡 *Trong lúc chờ, ủng hộ mình nhé!*\n` +
                `Mua sắm qua link Shopee giúp mình duy trì bot 🥺\n` +
                `👉 [Bấm đây mua sắm ủng hộ](${CONFIG.links.shopee})`,
                { parse_mode: "Markdown", disable_web_page_preview: true }
            );
            processBuffQueue(bot);
        }
    });

    // ---- /addproxy ----
    bot.onText(/\/addproxy\s+(.+)/, (msg, match) => {
        const chatId = msg.chat.id;
        const proxyStr = match[1].trim();

        // Validate format ip:port:user:pass or ip:port
        const parts = proxyStr.split(":");
        if (parts.length < 2 || parts.length > 4) {
            bot.sendMessage(chatId,
                `❌ *Định dạng proxy không hợp lệ!*\n\n` +
                `Định dạng đúng:\n` +
                `\`ip:port:user:pass\`\n` +
                `\`ip:port\`\n\n` +
                `VD: /addproxy 118.70.171.107:19028:nemark:quanghacute1\n\n` +
                `🌐 Mua proxy tại: [mtdproxy.com](https://mtdproxy.com/)`,
                { parse_mode: "Markdown", disable_web_page_preview: true }
            );
            return;
        }

        const data = loadData();
        const user = getUser(data, chatId);
        user.proxy = proxyStr;
        saveData(data);

        bot.sendMessage(chatId,
            `✅ *Đã lưu proxy!*\n\n` +
            `🌐 Proxy: \`${proxyStr.split(":").slice(0,2).join(":")}\`\n\n` +
            `Bạn có thể dùng /activate \`UID\` để kích hoạt 50GB ngay!`,
            { parse_mode: "Markdown" }
        );
    });

    // ---- /myproxy ----
    bot.onText(/\/myproxy/, (msg) => {
        const chatId = msg.chat.id;
        const data = loadData();
        const user = getUser(data, chatId);

        if (!user.proxy) {
            bot.sendMessage(chatId,
                `ℹ️ *Bạn chưa có proxy.*\n\n` +
                `Gõ /addproxy \`ip:port:user:pass\` để thêm.\n` +
                `🌐 Mua proxy tại: [mtdproxy.com](https://mtdproxy.com/)`,
                { parse_mode: "Markdown", disable_web_page_preview: true }
            );
        } else {
            bot.sendMessage(chatId,
                `🌐 *Proxy của bạn:*\n\n\`${user.proxy.split(":").slice(0,2).join(":")}\`\n\n` +
                `Gõ /addproxy \`proxy_mới\` để đổi proxy.`,
                { parse_mode: "Markdown" }
            );
        }
    });

    // ---- /queue ----
    bot.onText(/\/queue/, (msg) => {
        const chatId = msg.chat.id;
        if (buffQueue.length === 0 && !buffRunning) {
            bot.sendMessage(chatId, "ℹ️ Không có task nào trong hàng đợi.\nGõ /activate \`UID\` để bắt đầu!", { parse_mode: "Markdown" });
            return;
        }
        let msg_text = `📊 *Hàng đợi Buff*\n\n`;
        if (buffRunning) msg_text += `🟢 *Đang chạy:* 1 task\n`;
        msg_text += `⏳ *Chờ:* ${buffQueue.length} task\n`;
        if (buffQueue.length > 0) {
            msg_text += "\n" + buffQueue.map((t, i) => `${i + 1}. UID: \`${t.uid}\` (@${t.username || "N/A"})`).join("\n");
        }
        bot.sendMessage(chatId, msg_text, { parse_mode: "Markdown" });
    });

    // ---- /buff <UID> [số_tài_khoản] (admin) ----
    bot.onText(/\/buff\s+(.+)/, (msg, match) => {
        const chatId = msg.chat.id;
        if (!ADMIN_IDS.includes(chatId)) {
            bot.sendMessage(chatId, "⛔ Chỉ admin mới dùng được. Gõ /login [mật khẩu] trước.");
            return;
        }
        if (buffRunning) {
            bot.sendMessage(chatId, "⚠️ Đang có task buff đang chạy! Gõ /stopbuff để dừng.");
            return;
        }

        const parts = match[1].trim().split(/\s+/);
        const uid = parts[0];
        const numAccounts = parseInt(parts[1]) || 40;
        const numThreads = 2;

        buffRunning = true;
        let logBuffer = [];
        let lastSendTime = 0;

        bot.sendMessage(chatId,
            `🚀 *Bắt đầu Buff Ref!*\n\n` +
            `📎 UID: \`${uid}\`\n` +
            `👥 Số TK: *${numAccounts}*\n` +
            `🔧 Luồng: *${numThreads}*\n\n` +
            `⏳ Đang chạy... gõ /stopbuff để dừng`,
            { parse_mode: "Markdown" }
        );

        const onLog = (logMsg) => {
            logBuffer.push(logMsg);
            const now = Date.now();
            // Send batch every 8 seconds to avoid Telegram rate limit
            if (now - lastSendTime > 8000 && logBuffer.length > 0) {
                const batch = logBuffer.splice(0, 10).join("\n");
                bot.sendMessage(chatId, `\`\`\`\n${batch}\n\`\`\``, { parse_mode: "Markdown" }).catch(() => {});
                lastSendTime = now;
            }
        };

        const onProgress = (p) => {
            // Progress tracked internally
        };

        const onDone = (result) => {
            buffRunning = false;
            // Send remaining logs
            if (logBuffer.length > 0) {
                const batch = logBuffer.join("\n");
                bot.sendMessage(chatId, `\`\`\`\n${batch}\n\`\`\``, { parse_mode: "Markdown" }).catch(() => {});
            }
            bot.sendMessage(chatId,
                `🎉 *Buff Ref hoàn thành!*\n\n` +
                `✅ Thành công: *${result.completed}*\n` +
                `❌ Thất bại: *${result.failed}*\n` +
                `🔒 Đã xác minh: *${result.verified}*\n` +
                `📦 Tổng TK trong kho: *${result.total}*\n\n` +
                `UID \`${uid}\` đã được buff thêm *${result.completed}* referrals!`,
                { parse_mode: "Markdown" }
            );
        };

        runBuffRef(uid, numAccounts, numThreads, onLog, onProgress, onDone).catch(err => {
            buffRunning = false;
            bot.sendMessage(chatId, `💥 *Lỗi Buff:* ${err.message}`, { parse_mode: "Markdown" });
        });
    });

    // ---- /stopbuff ----
    bot.onText(/\/stopbuff/, (msg) => {
        const chatId = msg.chat.id;
        if (!ADMIN_IDS.includes(chatId)) {
            bot.sendMessage(chatId, "⛔ Chỉ admin.");
            return;
        }
        if (!buffRunning) {
            bot.sendMessage(chatId, "ℹ️ Không có task nào đang chạy.");
            return;
        }
        const stopped = stopCurrentTask();
        if (stopped) {
            buffRunning = false;
            bot.sendMessage(chatId, "🛑 *Đã dừng buff task!*", { parse_mode: "Markdown" });
        } else {
            bot.sendMessage(chatId, "⚠️ Không thể dừng.");
        }
    });

    // ---- /autobuff (admin) ----
    bot.onText(/\/autobuff/, (msg) => {
        const chatId = msg.chat.id;
        if (!ADMIN_IDS.includes(chatId)) {
            bot.sendMessage(chatId, "⛔ Chỉ admin. Gõ /login trước.");
            return;
        }

        const status = getAutoBuffStatus();
        if (status.running) {
            bot.sendMessage(chatId, `⚠️ Auto buff đang chạy!\nĐang xử lý: ${status.current || "..."}\nTiến độ: ${status.progress.done}/${status.progress.total}\n\nGõ /stopautobuff để dừng.`);
            return;
        }

        bot.sendMessage(chatId,
            `🚀 *Bắt đầu Auto Buff Pipeline!*\n\n` +
            `📦 Sẽ login từng TK verified → lấy UID ref → chạy 40 refs\n` +
            `🔧 1 luồng, nghỉ 30s giữa mỗi TK\n\n` +
            `⏳ Quá trình sẽ mất khá lâu...\nGõ /stopautobuff để dừng bất cứ lúc nào`,
            { parse_mode: "Markdown" }
        );

        let lastSendTime = 0;
        let logBuffer = [];

        const onLog = (logMsg) => {
            logBuffer.push(logMsg);
            const now = Date.now();
            if (now - lastSendTime > 10000 && logBuffer.length > 0) {
                const batch = logBuffer.splice(0, 10).join("\n");
                bot.sendMessage(chatId, `\`\`\`\n${batch}\n\`\`\``, { parse_mode: "Markdown" }).catch(() => {});
                lastSendTime = now;
            }
        };

        const onProgress = (p) => {
            bot.sendMessage(chatId,
                `📊 *Tiến độ:* ${p.done}/${p.total} hoàn thành | ${p.failed} lỗi`,
                { parse_mode: "Markdown" }
            ).catch(() => {});
        };

        autoBuffAllAccounts(onLog, onProgress).then(() => {
            if (logBuffer.length > 0) {
                bot.sendMessage(chatId, `\`\`\`\n${logBuffer.join("\n")}\n\`\`\``, { parse_mode: "Markdown" }).catch(() => {});
            }
            const st = getAutoBuffStatus();
            bot.sendMessage(chatId,
                `🎉 *Auto Buff hoàn tất!*\n\n` +
                `✅ Thành công: *${st.progress.done}*\n` +
                `❌ Lỗi: *${st.progress.failed}*\n` +
                `📦 Tổng: *${st.progress.total}*`,
                { parse_mode: "Markdown" }
            );
        }).catch(err => {
            bot.sendMessage(chatId, `💥 Auto buff lỗi: ${err.message}`);
        });
    });

    // ---- /stopautobuff ----
    bot.onText(/\/stopautobuff/, (msg) => {
        const chatId = msg.chat.id;
        if (!ADMIN_IDS.includes(chatId)) return;
        if (stopAutoBuff()) {
            bot.sendMessage(chatId, "🛑 *Đang dừng auto buff...*\n(Sẽ dừng sau khi TK hiện tại xong)", { parse_mode: "Markdown" });
        } else {
            bot.sendMessage(chatId, "ℹ️ Không có auto buff đang chạy.");
        }
    });

    // ===== ATM SYSTEM COMMANDS =====

    // ---- /naptien ----
    bot.onText(/\/naptien/, (msg) => {
        const chatId = msg.chat.id;
        const deposit = createDepositCode(String(chatId), msg.from.username || "", msg.from.first_name || "");

        // Generate VietQR URL
        const qrUrl = `https://img.vietqr.io/image/ACB-${ATM_CONFIG.bankAccount}-compact2.png?amount=0&addInfo=${encodeURIComponent(deposit.code)}&accountName=${encodeURIComponent(ATM_CONFIG.accountName)}`;

        // Send QR image first
        bot.sendPhoto(chatId, qrUrl, {
            caption:
                `🏧 *NẠP TIỀN TỰ ĐỘNG — Auto ATM*\n\n` +
                `Quét mã QR hoặc chuyển khoản thủ công:\n\n` +
                `🏦 Ngân hàng: *${ATM_CONFIG.bankName}*\n` +
                `💳 STK: \`${ATM_CONFIG.bankAccount}\`\n` +
                `👤 Chủ TK: *${ATM_CONFIG.accountName}*\n` +
                `📝 Nội dung CK: \`${deposit.code}\`\n\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `💸 Phí: *${ATM_CONFIG.feePercent}%* | Tối thiểu: *${formatMoney(ATM_CONFIG.minDeposit)}*\n` +
                `⏰ Mã hết hạn sau *30 phút*\n` +
                `🔄 Bot tự động xác nhận sau 30 giây\n\n` +
                `⚠️ *Ghi đúng nội dung:* \`${deposit.code}\`\n` +
                `Ghi sai → không nhận được tiền!`,
            parse_mode: "Markdown",
            reply_markup: {
                inline_keyboard: [
                    [{ text: `📋 Copy mã: ${deposit.code}`, callback_data: `copy_atm_${deposit.code}` }],
                    [{ text: "💎 Xem số dư", callback_data: "atm_balance" }, { text: "📜 Lịch sử GD", callback_data: "atm_history" }]
                ]
            }
        }).catch(err => {
            // Fallback if QR image fails — send text only
            bot.sendMessage(chatId,
                `🏧 *NẠP TIỀN TỰ ĐỘNG*\n\n` +
                `🏦 *${ATM_CONFIG.bankName}* | STK: \`${ATM_CONFIG.bankAccount}\`\n` +
                `👤 Chủ TK: *${ATM_CONFIG.accountName}*\n` +
                `📝 Nội dung CK: \`${deposit.code}\`\n\n` +
                `💸 Phí: ${ATM_CONFIG.feePercent}% | ⏰ Hết hạn: 30 phút`,
                { parse_mode: "Markdown" }
            );
        });
    });

    // ---- /sodu ----
    bot.onText(/\/sodu/, (msg) => {
        const chatId = msg.chat.id;
        const balance = getBalance(String(chatId));
        const history = getTransactionHistory(String(chatId));

        const recentDeposits = history.deposits.slice(-3);
        let depositList = "";
        if (recentDeposits.length > 0) {
            depositList = "\n\n📥 *Nạp gần đây:*\n" +
                recentDeposits.map(d =>
                    `  • ${formatMoney(d.amount)} → +${formatMoney(d.credited)} (${new Date(d.matchedAt).toLocaleDateString("vi-VN")})`
                ).join("\n");
        }

        bot.sendMessage(chatId,
            `💎 *SỐ DƯ TÀI KHOẢN*\n\n` +
            `💰 Số dư: *${formatMoney(balance)}*\n` +
            `📥 Tổng nạp: *${history.deposits.length}* lần\n` +
            `📤 Tổng rút: *${history.withdrawals.length}* lần` +
            depositList +
            `\n\n📜 Gõ /lichsu để xem chi tiết\n💸 Gõ /rutien để rút tiền\n🏧 Gõ /naptien để nạp thêm`,
            { parse_mode: "Markdown" }
        );
    });

    // ---- /lichsu ----
    bot.onText(/\/lichsu/, (msg) => {
        const chatId = msg.chat.id;
        const history = getTransactionHistory(String(chatId));

        let text = `📜 *LỊCH SỬ GIAO DỊCH*\n\n`;

        if (history.deposits.length === 0 && history.withdrawals.length === 0) {
            text += `Chưa có giao dịch nào.\nGõ /naptien để bắt đầu!`;
        } else {
            if (history.deposits.length > 0) {
                text += `📥 *NẠP TIỀN:*\n`;
                history.deposits.slice(-10).forEach((d, i) => {
                    const date = new Date(d.matchedAt).toLocaleDateString("vi-VN");
                    text += `${i + 1}. ${formatMoney(d.amount)} → +${formatMoney(d.credited)} (phí ${formatMoney(d.fee)}) — ${date}\n`;
                });
            }

            if (history.withdrawals.length > 0) {
                text += `\n📤 *RÚT TIỀN:*\n`;
                history.withdrawals.slice(-10).forEach((w, i) => {
                    const date = new Date(w.createdAt).toLocaleDateString("vi-VN");
                    const statusIcon = w.status === "completed" ? "✅" : w.status === "rejected" ? "❌" : "⏳";
                    text += `${i + 1}. ${formatMoney(w.amount)} ${statusIcon} ${w.status} — ${date}\n`;
                });
            }

            text += `\n💎 Số dư: *${formatMoney(getBalance(String(chatId)))}*`;
        }

        bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
    });

    // ---- /rutien <số tiền> <stk> <ngân hàng> <tên chủ TK> ----
    bot.onText(/\/rutien(.*)/, (msg, match) => {
        const chatId = msg.chat.id;
        const args = (match[1] || "").trim();

        if (!args) {
            const balance = getBalance(String(chatId));
            bot.sendMessage(chatId,
                `💸 *RÚT TIỀN*\n\n` +
                `💎 Số dư hiện tại: *${formatMoney(balance)}*\n\n` +
                `📝 *Cú pháp:*\n` +
                `\`/rutien [số tiền] [STK] [ngân hàng] [tên chủ TK]\`\n\n` +
                `*Ví dụ:*\n` +
                `\`/rutien 100000 0123456789 Vietcombank Nguyen Van A\`\n\n` +
                `⚠️ Tối thiểu: ${formatMoney(50000)}\n` +
                `⏳ Admin sẽ xử lý trong vòng 1-24h`,
                { parse_mode: "Markdown" }
            );
            return;
        }

        const parts = args.split(/\s+/);
        if (parts.length < 4) {
            bot.sendMessage(chatId, `❌ Thiếu thông tin!\n\nCú pháp: \`/rutien [số tiền] [STK] [ngân hàng] [tên chủ TK]\`\nVD: \`/rutien 100000 0123456789 Vietcombank Nguyen Van A\``, { parse_mode: "Markdown" });
            return;
        }

        const amount = parseInt(parts[0]);
        if (isNaN(amount) || amount <= 0) {
            bot.sendMessage(chatId, `❌ Số tiền không hợp lệ!`);
            return;
        }

        const bankInfo = {
            stk: parts[1],
            bank: parts[2],
            name: parts.slice(3).join(" "),
        };

        const result = createWithdrawal(String(chatId), msg.from.username || "", amount, bankInfo);

        if (!result.success) {
            bot.sendMessage(chatId, `❌ *Lỗi:* ${result.error}\n\n💎 Số dư: *${formatMoney(getBalance(String(chatId)))}*`, { parse_mode: "Markdown" });
            return;
        }

        bot.sendMessage(chatId,
            `✅ *ĐÃ TẠO LỆNH RÚT TIỀN!*\n\n` +
            `💰 Số tiền: *${formatMoney(amount)}*\n` +
            `🏦 STK: \`${bankInfo.stk}\`\n` +
            `🏛 Ngân hàng: *${bankInfo.bank}*\n` +
            `👤 Chủ TK: *${bankInfo.name}*\n\n` +
            `💎 Số dư còn lại: *${formatMoney(result.newBalance)}*\n\n` +
            `⏳ Admin sẽ xử lý trong vòng 1-24h\n` +
            `📜 Gõ /lichsu để theo dõi`,
            { parse_mode: "Markdown" }
        );

        // Notify admins
        ADMIN_IDS.forEach(adminId => {
            bot.sendMessage(adminId,
                `🔔 *YÊU CẦU RÚT TIỀN MỚI!*\n\n` +
                `👤 User: ${msg.from.first_name} (@${msg.from.username || chatId})\n` +
                `💰 Số tiền: *${formatMoney(amount)}*\n` +
                `🏦 STK: \`${bankInfo.stk}\`\n` +
                `🏛 Ngân hàng: *${bankInfo.bank}*\n` +
                `👤 Chủ TK: *${bankInfo.name}*\n` +
                `📋 ID: \`${result.withdrawal.id}\`\n\n` +
                `Gõ:\n` +
                `\`/duyetrut ${result.withdrawal.id} ok\` → Duyệt\n` +
                `\`/duyetrut ${result.withdrawal.id} reject\` → Từ chối`,
                { parse_mode: "Markdown" }
            ).catch(() => {});
        });
    });

    // ---- /duyetrut <id> <ok|reject> [ghi chú] (admin) ----
    bot.onText(/\/duyetrut\s+(\S+)\s+(ok|reject)(.*)?/, (msg, match) => {
        const chatId = msg.chat.id;
        if (!ADMIN_IDS.includes(chatId)) {
            bot.sendMessage(chatId, "⛔ Chỉ admin.");
            return;
        }

        const wId = match[1];
        const action = match[2] === "ok" ? "approve" : "reject";
        const note = (match[3] || "").trim();

        const result = processWithdrawal(wId, action, note);
        if (!result.success) {
            bot.sendMessage(chatId, `❌ ${result.error}`);
            return;
        }

        const w = result.withdrawal;
        const statusText = action === "approve" ? "✅ ĐÃ DUYỆT" : "❌ ĐÃ TỪ CHỐI";

        bot.sendMessage(chatId,
            `${statusText}\n\n` +
            `💰 ${formatMoney(w.amount)} → @${w.username || w.userId}\n` +
            `${note ? `📝 Ghi chú: ${note}` : ""}`,
            { parse_mode: "Markdown" }
        );

        // Notify user
        const userMsg = action === "approve"
            ? `✅ *LỆNH RÚT TIỀN ĐÃ DUYỆT!*\n\n💰 Số tiền: *${formatMoney(w.amount)}*\n🏦 ${w.bankInfo.bank} — ${w.bankInfo.stk}\n\nTiền sẽ được chuyển sớm!${note ? "\n📝 " + note : ""}`
            : `❌ *LỆNH RÚT TIỀN BỊ TỪ CHỐI*\n\n💰 Số tiền: *${formatMoney(w.amount)}* đã được hoàn lại\n💎 Số dư: *${formatMoney(getBalance(w.userId))}*${note ? "\n📝 Lý do: " + note : ""}`;

        bot.sendMessage(w.userId, userMsg, { parse_mode: "Markdown" }).catch(() => {});
    });

    // ---- /atmstats (admin) ----
    bot.onText(/\/atmstats/, async (msg) => {
        const chatId = msg.chat.id;
        if (!ADMIN_IDS.includes(chatId)) {
            bot.sendMessage(chatId, "⛔ Chỉ admin.");
            return;
        }

        const stats = (await import("./atm-system.js")).getATMStats();

        bot.sendMessage(chatId,
            `🏧 *ATM DASHBOARD*\n\n` +
            `💰 Tổng nạp: *${stats.totalDeposits}* lần — *${formatMoney(stats.totalAmount)}*\n` +
            `💸 Tổng phí: *${formatMoney(stats.totalFee)}*\n` +
            `📤 Tổng rút: *${stats.totalWithdrawals}* lần\n\n` +
            `⏳ Đang chờ nạp: *${stats.pendingDeposits}*\n` +
            `⏳ Đang chờ rút: *${stats.pendingWithdrawals}*\n` +
            `👥 Users có số dư: *${stats.totalUsers}*\n` +
            `💎 Tổng số dư: *${formatMoney(stats.totalBalance)}*`,
            { parse_mode: "Markdown" }
        );
    });

    // ---- ATM callback queries ----
    // (will be handled in existing callback_query handler)

    // ---- /donate ----
    bot.onText(/\/donate/, (msg) => {
        const chatId = msg.chat.id;
        bot.sendMessage(chatId,
            `🧡 *Ủng hộ shop — Tiếp Thị Liên Kết*\n\n` +
            `Bot Buff 50GB MediaFire hoàn toàn *MIỄN PHÍ*!\n` +
            `Mình duy trì VPS, proxy, code... tốn kha khá chi phí 😅\n\n` +
            `Nếu bạn thấy bot hữu ích, hãy giúp mình bằng cách:\n` +
            `🛒 *Mua sắm trên Shopee qua link bên dưới!*\n\n` +
            `✅ Bạn không mất thêm đồng nào\n` +
            `✅ Mình nhận được hoa hồng nhỏ từ Shopee\n` +
            `✅ Giúp mình duy trì bot lâu dài 🫶\n\n` +
            `━━━━━━━━━━━━━━━━━━\n` +
            `👉 *Bấm nút bên dưới rồi mua sắm bình thường nhé!*\n` +
            `Cảm ơn bạn rất nhiều! 🥺💕`,
            {
                parse_mode: "Markdown",
                disable_web_page_preview: true,
                reply_markup: {
                    inline_keyboard: [
                        [{ text: "🛒 Mua sắm ủng hộ trên Shopee 🧡", url: CONFIG.links.shopee }],
                        [{ text: "📢 Chia sẻ bot cho bạn bè", callback_data: "copy_ref" }]
                    ]
                }
            }
        );
    });

    // ---- /admin ----
    bot.onText(/\/admin/, (msg) => {
        const chatId = msg.chat.id;
        const data = loadData();

        if (!ADMIN_IDS.includes(chatId)) {
            bot.sendMessage(chatId, "⛔ Bạn không có quyền admin.");
            return;
        }

        const totalUsers = Object.keys(data.users).length;
        const totalPoints = Object.values(data.users).reduce((s, u) => s + u.points, 0);
        const totalRefs = data.stats.totalReferrals;
        const totalRedemptions = data.redemptions.length;

        // Top referrers
        const topUsers = Object.values(data.users)
            .sort((a, b) => b.referrals.length - a.referrals.length)
            .slice(0, 5);

        let topList = topUsers.length > 0
            ? topUsers.map((u, i) => `${i + 1}. ${u.firstName} (@${u.username || "N/A"}) — ${u.referrals.length} refs, ${u.points} pts`).join("\n")
            : "Chưa có dữ liệu";

        bot.sendMessage(chatId,
            `👑 *ADMIN DASHBOARD*\n\n` +
            `👥 Tổng users: *${totalUsers}*\n` +
            `🔗 Tổng referrals: *${totalRefs}*\n` +
            `💰 Tổng điểm phát: *${totalPoints}*\n` +
            `🎁 Tổng voucher đã đổi: *${totalRedemptions}*\n\n` +
            `🏆 *Top referrers:*\n${topList}`,
            { parse_mode: "Markdown" }
        );
    });

    // ---- Callback queries ----
    bot.on("callback_query", (query) => {
        const chatId = query.message.chat.id;
        const action = query.data;

        if (action === "copy_ref") {
            const refLink = `https://t.me/${CONFIG.botUsername}?start=${generateRefCode(chatId)}`;
            bot.sendMessage(chatId, `🔗 Link giới thiệu của bạn:\n\n\`${refLink}\`\n\nCopy link trên & gửi cho bạn bè!`, { parse_mode: "Markdown" });
            bot.answerCallbackQuery(query.id, { text: "Link đã gửi!" });
        }

        if (action === "points") {
            // Trigger /points
            bot.emit("text", { ...query.message, from: query.from, text: "/points" });
            bot.answerCallbackQuery(query.id);
        }

        // ATM callbacks
        if (action.startsWith("copy_atm_")) {
            const code = action.replace("copy_atm_", "");
            bot.sendMessage(chatId, `📋 Mã nạp tiền:\n\n\`${code}\`\n\n🏦 STK: \`${ATM_CONFIG.bankAccount}\` (${ATM_CONFIG.bankName})\n📝 Ghi nội dung CK đúng mã trên!`, { parse_mode: "Markdown" });
            bot.answerCallbackQuery(query.id, { text: "Đã gửi mã!" });
        }

        if (action === "atm_balance") {
            const balance = getBalance(String(chatId));
            bot.answerCallbackQuery(query.id, { text: `💎 Số dư: ${formatMoney(balance)}`, show_alert: true });
        }

        if (action === "atm_history") {
            bot.emit("text", { ...query.message, from: query.from, text: "/lichsu" });
            bot.answerCallbackQuery(query.id);
        }

        if (action.startsWith("redeem_")) {
            const voucherId = action.replace("redeem_", "");
            const voucher = CONFIG.vouchers.find(v => v.id === voucherId);
            if (!voucher) return bot.answerCallbackQuery(query.id, { text: "Voucher không tồn tại!" });

            const data = loadData();
            const user = getUser(data, chatId);

            if (user.points < CONFIG.voucherCost) {
                bot.answerCallbackQuery(query.id, { text: `Không đủ điểm! Cần ${CONFIG.voucherCost}, bạn có ${user.points}`, show_alert: true });
                return;
            }

            user.points -= CONFIG.voucherCost;
            const redemption = {
                userId: String(chatId),
                username: user.username,
                voucherId: voucher.id,
                voucherName: voucher.name,
                date: new Date().toISOString(),
                status: "pending"
            };
            data.redemptions.push(redemption);
            data.stats.totalRedemptions++;
            saveData(data);

            bot.sendMessage(chatId,
                `✅ *Đổi voucher thành công!*\n\n` +
                `🎁 Voucher: ${voucher.name} — ${voucher.price}\n` +
                `💰 Điểm còn lại: *${user.points}*\n\n` +
                `📩 Admin sẽ liên hệ bạn sớm để giao voucher.\n` +
                `🆘 Nếu cần hỗ trợ: ${CONFIG.links.support}`,
                { parse_mode: "Markdown" }
            );
            bot.answerCallbackQuery(query.id, { text: "Đổi thành công! 🎉" });

            // Notify admins
            ADMIN_IDS.forEach(adminId => {
                bot.sendMessage(adminId,
                    `🔔 *VOUCHER REDEMPTION*\n\n` +
                    `👤 User: ${user.firstName} (@${user.username || chatId})\n` +
                    `🎁 Voucher: ${voucher.name} — ${voucher.price}\n` +
                    `📅 ${new Date().toLocaleString("vi-VN")}`,
                    { parse_mode: "Markdown" }
                ).catch(() => {});
            });
        }
    });

    // ---- Handle plain text (unknown commands) ----
    bot.on("message", (msg) => {
        if (msg.text && msg.text.startsWith("/") && 
            !["/start", "/points", "/redeem", "/links", "/help", "/admin", "/login", "/addpoints", "/buff", "/stopbuff", "/activate", "/queue", "/addproxy", "/myproxy", "/autobuff", "/stopautobuff", "/donate", "/naptien", "/sodu", "/lichsu", "/rutien", "/duyetrut", "/atmstats"].some(c => msg.text.startsWith(c))) {
            bot.sendMessage(msg.chat.id, "❓ Lệnh không hợp lệ. Gõ /help để xem danh sách lệnh.");
        }
    });

    return bot;
}
