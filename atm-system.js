// ===== AUTO ATM SYSTEM — ACB Bank =====
// Tự động nhận tiền hộ (GDTG) — phí 10%/giao dịch
// Polling ACB API → detect deposits → credit user balance

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ===== CONFIG =====
const ATM_CONFIG = {
    bankAccount: "24488671",
    bankName: "ACB",
    accountName: "TKT FIRST KHIN (CN) VND",
    apiToken: "ec4f8aeb9d87bc0ffa48f709365313d1",
    apiUrl: "https://api.sieuthicode.net/historyapiacb",
    feePercent: 10,          // 10% phí/giao dịch
    minDeposit: 10000,       // tối thiểu 10,000đ
    maxDeposit: 50000000,    // tối đa 50 triệu
    pollInterval: 30000,     // poll mỗi 30 giây
    codePrefix: "NAP",       // prefix cho mã nạp
};

const ATM_DATA_FILE = path.join(__dirname, "atm_data.json");

// ===== DATA =====
function loadATMData() {
    try {
        return JSON.parse(fs.readFileSync(ATM_DATA_FILE, "utf-8"));
    } catch {
        return {
            deposits: [],          // lịch sử nạp tiền (đã match)
            pendingCodes: [],      // mã nạp đang chờ
            withdrawals: [],       // lệnh rút tiền
            processedTxIds: [],    // transaction descriptions đã xử lý (tránh trùng)
            balances: {},          // userId -> balance
            stats: {
                totalDeposits: 0,
                totalAmount: 0,
                totalFee: 0,
                totalWithdrawals: 0
            }
        };
    }
}

function saveATMData(data) {
    fs.writeFileSync(ATM_DATA_FILE, JSON.stringify(data, null, 2));
}

// ===== HELPERS =====
function generateDepositCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = ATM_CONFIG.codePrefix;
    for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
}

function formatMoney(amount) {
    return new Intl.NumberFormat("vi-VN").format(amount) + "đ";
}

// ===== CORE FUNCTIONS =====

// Tạo mã nạp cho user
export function createDepositCode(userId, username, firstName) {
    const data = loadATMData();

    // Kiểm tra đã có mã pending chưa
    const existing = data.pendingCodes.find(c => c.userId === String(userId) && c.status === "pending");
    if (existing) {
        return existing;
    }

    const code = generateDepositCode();
    const deposit = {
        code,
        userId: String(userId),
        username: username || "",
        firstName: firstName || "",
        status: "pending",     // pending | matched | expired
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(), // hết hạn sau 30 phút
    };

    data.pendingCodes.push(deposit);
    saveATMData(data);
    return deposit;
}

// Lấy số dư user
export function getBalance(userId) {
    const data = loadATMData();
    return data.balances[String(userId)] || 0;
}

// Lấy lịch sử giao dịch user
export function getTransactionHistory(userId) {
    const data = loadATMData();
    const uid = String(userId);
    const deposits = data.deposits.filter(d => d.userId === uid);
    const withdrawals = data.withdrawals.filter(w => w.userId === uid);
    return { deposits, withdrawals };
}

// Tạo lệnh rút tiền
export function createWithdrawal(userId, username, amount, bankInfo) {
    const data = loadATMData();
    const uid = String(userId);
    const balance = data.balances[uid] || 0;

    if (amount > balance) return { success: false, error: "Số dư không đủ" };
    if (amount < 50000) return { success: false, error: "Tối thiểu rút 50,000đ" };

    // Trừ tiền
    data.balances[uid] -= amount;

    const withdrawal = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        userId: uid,
        username: username || "",
        amount,
        bankInfo,
        status: "pending",   // pending | completed | rejected
        createdAt: new Date().toISOString(),
    };

    data.withdrawals.push(withdrawal);
    data.stats.totalWithdrawals++;
    saveATMData(data);

    return { success: true, withdrawal, newBalance: data.balances[uid] };
}

// Admin: duyệt/từ chối rút tiền
export function processWithdrawal(withdrawalId, action, adminNote) {
    const data = loadATMData();
    const w = data.withdrawals.find(x => x.id === withdrawalId);
    if (!w) return { success: false, error: "Không tìm thấy" };
    if (w.status !== "pending") return { success: false, error: "Đã xử lý" };

    if (action === "approve") {
        w.status = "completed";
        w.processedAt = new Date().toISOString();
        w.adminNote = adminNote || "";
    } else if (action === "reject") {
        w.status = "rejected";
        w.processedAt = new Date().toISOString();
        w.adminNote = adminNote || "";
        // Hoàn tiền
        data.balances[w.userId] = (data.balances[w.userId] || 0) + w.amount;
    }

    saveATMData(data);
    return { success: true, withdrawal: w };
}

// ===== ACB API POLLING =====
let pollingInterval = null;
let onDepositCallback = null;  // callback khi detect deposit mới

async function fetchACBTransactions() {
    try {
        const url = `${ATM_CONFIG.apiUrl}/${ATM_CONFIG.apiToken}`;
        const response = await fetch(url, { timeout: 15000 });
        const json = await response.json();

        if (json.data && Array.isArray(json.data)) {
            return json.data;
        }
        return [];
    } catch (err) {
        console.error("❌ ACB API error:", err.message);
        return [];
    }
}

async function checkForDeposits() {
    const data = loadATMData();

    // Lọc pending codes chưa hết hạn
    const now = new Date();
    const pendingCodes = data.pendingCodes.filter(c => {
        if (c.status !== "pending") return false;
        if (new Date(c.expiresAt) < now) {
            c.status = "expired";
            return false;
        }
        return true;
    });

    if (pendingCodes.length === 0) {
        saveATMData(data); // save expired statuses
        return;
    }

    // Fetch transactions from ACB
    const transactions = await fetchACBTransactions();
    if (transactions.length === 0) return;

    let matched = 0;

    for (const tx of transactions) {
        // Only look at incoming transactions
        if (tx.type !== "IN") continue;

        const desc = (tx.description || "").toUpperCase();
        const txKey = `${tx.description}_${tx.amount}_${tx.postingDate}`;

        // Skip already processed
        if (data.processedTxIds.includes(txKey)) continue;

        // Match against pending codes
        for (const pending of pendingCodes) {
            if (pending.status !== "pending") continue;

            if (desc.includes(pending.code)) {
                // MATCHED! 🎉
                const amount = tx.amount;
                const fee = Math.round(amount * ATM_CONFIG.feePercent / 100);
                const credited = amount - fee;

                // Credit user balance
                data.balances[pending.userId] = (data.balances[pending.userId] || 0) + credited;

                // Record deposit
                const deposit = {
                    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                    code: pending.code,
                    userId: pending.userId,
                    username: pending.username,
                    firstName: pending.firstName,
                    amount,
                    fee,
                    credited,
                    bankDescription: tx.description,
                    senderName: tx.senderName || tx.accountName || "",
                    postingDate: tx.postingDate,
                    matchedAt: new Date().toISOString(),
                };

                data.deposits.push(deposit);
                data.stats.totalDeposits++;
                data.stats.totalAmount += amount;
                data.stats.totalFee += fee;

                // Mark pending as matched
                pending.status = "matched";
                pending.matchedAt = new Date().toISOString();
                pending.depositId = deposit.id;

                // Mark transaction as processed
                data.processedTxIds.push(txKey);

                // Keep processedTxIds from growing too large
                if (data.processedTxIds.length > 1000) {
                    data.processedTxIds = data.processedTxIds.slice(-500);
                }

                matched++;

                // Callback to notify bot
                if (onDepositCallback) {
                    onDepositCallback(deposit);
                }

                console.log(`💰 ATM: Matched ${pending.code} — ${formatMoney(amount)} → credited ${formatMoney(credited)} (fee ${formatMoney(fee)})`);
                break;
            }
        }
    }

    if (matched > 0 || data.pendingCodes.some(c => c.status === "expired")) {
        saveATMData(data);
    }
}

// Start/stop polling
export function startATMPolling(depositCallback) {
    if (pollingInterval) return;
    onDepositCallback = depositCallback;
    console.log(`🏧 ATM System started — Polling every ${ATM_CONFIG.pollInterval / 1000}s`);
    console.log(`🏦 Bank: ${ATM_CONFIG.bankName} — Account: ${ATM_CONFIG.bankAccount}`);
    console.log(`💸 Fee: ${ATM_CONFIG.feePercent}%`);

    // Initial check
    checkForDeposits();

    pollingInterval = setInterval(checkForDeposits, ATM_CONFIG.pollInterval);
}

export function stopATMPolling() {
    if (pollingInterval) {
        clearInterval(pollingInterval);
        pollingInterval = null;
        console.log("🏧 ATM System stopped");
    }
}

// ===== EXPORTS FOR SERVER =====
export function getATMStats() {
    const data = loadATMData();
    const pendingWithdrawals = data.withdrawals.filter(w => w.status === "pending");
    return {
        ...data.stats,
        pendingDeposits: data.pendingCodes.filter(c => c.status === "pending").length,
        pendingWithdrawals: pendingWithdrawals.length,
        totalUsers: Object.keys(data.balances).length,
        totalBalance: Object.values(data.balances).reduce((s, b) => s + b, 0),
    };
}

export function getAllDeposits() {
    const data = loadATMData();
    return data.deposits.slice().reverse();
}

export function getAllWithdrawals() {
    const data = loadATMData();
    return data.withdrawals.slice().reverse();
}

export function getAllBalances() {
    const data = loadATMData();
    return data.balances;
}

export { ATM_CONFIG, formatMoney };
