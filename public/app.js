// ===== BUFF REF PRO — App Controller =====
// Enterprise Admin Panel — Clean Architecture

// ===== SVG ICON HELPERS =====
const ICONS = {
    copy: '<svg class="icon icon-sm" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>',
    check: '<svg class="icon icon-sm" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
    trash: '<svg class="icon icon-sm" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>',
    shield: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    clock: '<svg class="icon icon-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    play: '<svg class="icon icon-sm" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
    stop: '<svg class="icon icon-sm" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>',
    rocket: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 00-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 012-3.95A12.88 12.88 0 0122 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 01-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 3 0 3 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-3 0-3"/></svg>',
    chevron: '<svg class="icon icon-sm" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>',
};

// ===== STATE =====
let currentPage = 1;
let currentFilter = "all";
let searchQuery = "";
let selectedIndices = new Set();
let eventSource = null;
let searchTimeout = null;

// ===== TABS =====
document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
        document.querySelectorAll(".tab-content").forEach(t => t.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(`tab-${tab}`).classList.add("active");
        if (tab === "accounts") loadAccounts();
        if (tab === "dashboard") loadDashboard();
        if (tab === "settings") loadSettingsUI();
        if (tab === "browsers") loadBrowsers();
        if (tab === "families") loadFamilies();
        if (tab === "autobuff") loadAutoBuffStatus();
    });
});

// ===== KEYBOARD SHORTCUTS =====
document.addEventListener("keydown", e => {
    // Ctrl+1..6 for tab switching
    if (e.ctrlKey && e.key >= "1" && e.key <= "6") {
        e.preventDefault();
        const tabs = ["dashboard", "accounts", "run", "autobuff", "browsers", "families", "settings"];
        const idx = parseInt(e.key) - 1;
        if (idx < tabs.length) {
            document.querySelector(`[data-tab="${tabs[idx]}"]`).click();
        }
    }
    // Ctrl+K for search focus
    if (e.ctrlKey && e.key === "k") {
        e.preventDefault();
        const searchInput = document.getElementById("search-input");
        if (searchInput) {
            document.querySelector('[data-tab="accounts"]').click();
            setTimeout(() => searchInput.focus(), 100);
        }
    }
    // Escape to close dropdowns
    if (e.key === "Escape") {
        document.querySelectorAll(".dropdown.open").forEach(d => d.classList.remove("open"));
    }
});

// ===== TOAST =====
function showToast(msg, type = "info") {
    const c = document.getElementById("toast-container");
    const t = document.createElement("div");
    t.className = `toast ${type}`;
    const iconMap = {
        success: '<svg class="icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
        error: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
        info: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
    };
    t.innerHTML = `${iconMap[type] || iconMap.info}<span>${esc(msg)}</span>`;
    c.appendChild(t);
    setTimeout(() => t.remove(), 3000);
}

// ===== COPY =====
function copyText(text, el) {
    navigator.clipboard.writeText(text).then(() => {
        el.classList.add("copied");
        el.innerHTML = ICONS.check;
        setTimeout(() => { el.classList.remove("copied"); el.innerHTML = ICONS.copy; }, 1200);
    });
}

// ===== DROPDOWN =====
function toggleDropdown(id) {
    const el = document.getElementById(id);
    el.classList.toggle("open");
}
document.addEventListener("click", e => {
    document.querySelectorAll(".dropdown.open").forEach(d => {
        if (!d.contains(e.target)) d.classList.remove("open");
    });
});

// ===== ACCOUNTS =====
async function loadAccounts() {
    try {
        const params = new URLSearchParams({ page: currentPage, limit: 50 });
        if (searchQuery) params.set("search", searchQuery);
        if (currentFilter !== "all") params.set("status", currentFilter);

        const res = await fetch(`/api/accounts?${params}`);
        const data = await res.json();
        renderAccounts(data);
        updateBulkUI();
    } catch (e) { showToast("Lỗi tải tài khoản", "error"); }
}

function renderAccounts(data) {
    const { items, total, page, totalPages } = data;
    const tbody = document.getElementById("accounts-tbody");
    const empty = document.getElementById("accounts-empty");
    const table = document.getElementById("accounts-table");

    if (total === 0) {
        table.style.display = "none";
        empty.style.display = "flex";
        document.getElementById("pagination").innerHTML = "";
        return;
    }

    table.style.display = "table";
    empty.style.display = "none";

    tbody.innerHTML = items.map((a, i) => {
        const globalIdx = (page - 1) * 50 + i;
        const checked = selectedIndices.has(globalIdx) ? "checked" : "";
        const date = a.createdAt ? new Date(a.createdAt).toLocaleDateString("vi-VN") : "—";
        const statusClass = a.verified ? "verified" : "pending";
        const statusIcon = a.verified
            ? '<svg class="icon" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
            : '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
        const statusText = a.verified ? "Đã xác minh" : "Chờ";
        return `<tr>
            <td><input type="checkbox" data-idx="${globalIdx}" ${checked} onchange="toggleSelect(${globalIdx})"></td>
            <td style="color:var(--text-tertiary);font-size:12px">${globalIdx + 1}</td>
            <td><span class="mono">${esc(a.email)}</span> <button class="copy-btn" onclick="copyText('${esc(a.email)}',this)">${ICONS.copy}</button></td>
            <td><span class="mono">${esc(a.password)}</span> <button class="copy-btn" onclick="copyText('${esc(a.password)}',this)">${ICONS.copy}</button></td>
            <td><span class="status-badge ${statusClass}">${statusIcon} ${statusText}</span></td>
            <td style="color:var(--text-tertiary);font-size:12px">${date}</td>
            <td><button class="delete-btn" onclick="deleteAccount(${globalIdx})" data-tooltip="Xóa">${ICONS.trash}</button></td>
        </tr>`;
    }).join("");

    renderPagination(page, totalPages, total);
}

function renderPagination(page, totalPages, total) {
    const el = document.getElementById("pagination");
    if (totalPages <= 1) { el.innerHTML = ""; return; }

    let html = `<button class="page-btn" onclick="gotoPage(${page - 1})" ${page <= 1 ? "disabled" : ""}>‹</button>`;
    for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - page) <= 2) {
            html += `<button class="page-btn ${i === page ? "active" : ""}" onclick="gotoPage(${i})">${i}</button>`;
        } else if (Math.abs(i - page) === 3) {
            html += `<span class="page-info">...</span>`;
        }
    }
    html += `<button class="page-btn" onclick="gotoPage(${page + 1})" ${page >= totalPages ? "disabled" : ""}>›</button>`;
    html += `<span class="page-info">${total} tài khoản</span>`;
    el.innerHTML = html;
}

function gotoPage(p) { currentPage = p; loadAccounts(); }

// ===== SEARCH & FILTER =====
function debounceSearch() {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
        searchQuery = document.getElementById("search-input").value.trim();
        currentPage = 1;
        loadAccounts();
    }, 300);
}

function setFilter(f) {
    currentFilter = f;
    currentPage = 1;
    document.querySelectorAll(".pill").forEach(p => p.classList.remove("active"));
    document.querySelector(`.pill[data-filter="${f}"]`).classList.add("active");
    loadAccounts();
}

// ===== BULK SELECT =====
function toggleSelect(idx) {
    if (selectedIndices.has(idx)) selectedIndices.delete(idx);
    else selectedIndices.add(idx);
    updateBulkUI();
}

function toggleSelectAll() {
    const all = document.getElementById("select-all");
    document.querySelectorAll("#accounts-tbody input[type=checkbox]").forEach(cb => {
        const idx = parseInt(cb.dataset.idx);
        if (all.checked) selectedIndices.add(idx);
        else selectedIndices.delete(idx);
        cb.checked = all.checked;
    });
    updateBulkUI();
}

function updateBulkUI() {
    const ba = document.getElementById("bulk-actions");
    if (selectedIndices.size > 0) {
        ba.style.display = "flex";
        document.getElementById("selected-count").textContent = `${selectedIndices.size} đã chọn`;
    } else {
        ba.style.display = "none";
    }
}

async function bulkDelete() {
    if (!confirm(`Xóa ${selectedIndices.size} tài khoản đã chọn?`)) return;
    try {
        await fetch("/api/accounts/bulk-delete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ indices: [...selectedIndices] })
        });
        selectedIndices.clear();
        showToast("Đã xóa", "success");
        loadAccounts();
    } catch (e) { showToast("Lỗi", "error"); }
}

async function deleteAccount(idx) {
    if (!confirm("Xóa tài khoản này?")) return;
    try {
        await fetch(`/api/accounts/${idx}`, { method: "DELETE" });
        showToast("Đã xóa", "success");
        loadAccounts();
    } catch (e) { showToast("Lỗi", "error"); }
}

async function clearAccounts() {
    if (!confirm("Xóa TẤT CẢ tài khoản?")) return;
    await fetch("/api/accounts", { method: "DELETE" });
    showToast("Đã xóa toàn bộ", "success");
    loadAccounts();
}

// ===== EXPORT =====
function exportAs(format) {
    if (format === "clipboard") {
        copyAll();
        return;
    }
    window.open(`/api/export/${format}`, "_blank");
    document.querySelectorAll(".dropdown").forEach(d => d.classList.remove("open"));
}

async function copyAll() {
    const res = await fetch("/api/export/clipboard");
    const { text } = await res.json();
    navigator.clipboard.writeText(text);
    showToast("Đã copy tất cả!", "success");
    document.querySelectorAll(".dropdown").forEach(d => d.classList.remove("open"));
}

// ===== SAVE LOG =====
function saveLog() {
    const container = document.getElementById("log-container");
    const lines = container.querySelectorAll(".log-line");
    if (lines.length === 0) {
        showToast("Chưa có log nào để lưu", "info");
        return;
    }
    const text = Array.from(lines).map(line => line.textContent).join("\n");
    const now = new Date();
    const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `buff-ref-log-${timestamp}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Đã lưu log: ${a.download}`, "success");
}

// ===== RUN =====
async function startRun() {
    const uid = document.getElementById("input-uid").value.trim();
    const count = parseInt(document.getElementById("input-count").value);
    const threads = parseInt(document.getElementById("input-threads").value);
    if (!uid) { showToast("Nhập UID ref!", "error"); return; }

    document.getElementById("btn-start").style.display = "none";
    document.getElementById("btn-stop").style.display = "flex";
    document.getElementById("progress-wrapper").style.display = "block";
    document.getElementById("log-badge").className = "badge running";
    document.getElementById("log-badge").textContent = "Đang chạy";
    updateProgress(0, 0, 0, count);
    clearLogs();
    connectSSE();

    try {
        const res = await fetch("/api/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uid, count, threads })
        });
        const data = await res.json();
        if (!res.ok) { showToast(data.error, "error"); resetRunUI(); }
    } catch (e) { showToast("Lỗi server", "error"); resetRunUI(); }
}

async function stopRun() {
    try {
        await fetch("/api/run/stop", { method: "POST" });
        showToast("Đã gửi lệnh dừng", "info");
    } catch (_) {}
}

function resetRunUI() {
    document.getElementById("btn-start").style.display = "flex";
    document.getElementById("btn-stop").style.display = "none";
}

function updateProgress(ok, fail, verified, total) {
    const done = ok + fail;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    document.getElementById("progress-text").textContent = `${done}/${total}`;
    document.getElementById("progress-percent").textContent = `${pct}%`;
    document.getElementById("progress-fill").style.width = `${pct}%`;
    document.getElementById("ps-ok").textContent = ok;
    document.getElementById("ps-fail").textContent = fail;
    document.getElementById("ps-verified").textContent = verified;
}

// ===== LOG =====
function clearLogs() { document.getElementById("log-container").innerHTML = ""; }

function appendLog(msg) {
    const c = document.getElementById("log-container");
    const line = document.createElement("div");
    line.className = "log-line";
    // Determine log level from content
    if (msg.includes("✅") || msg.includes("success") || msg.includes("thành công")) line.classList.add("success");
    else if (msg.includes("❌") || msg.includes("💥") || msg.includes("error") || msg.includes("lỗi")) line.classList.add("error");
    else if (msg.includes("🚀") || msg.includes("🎉") || msg.includes("📧") || msg.includes("info")) line.classList.add("info");
    else if (msg.includes("📊") || msg.includes("progress")) line.classList.add("progress");
    const now = new Date().toLocaleTimeString("vi-VN");
    line.innerHTML = `<span class="time">${now}</span>${esc(msg)}`;
    c.appendChild(line);
    c.scrollTop = c.scrollHeight;
}

// ===== SSE =====
function connectSSE() {
    if (eventSource) eventSource.close();
    eventSource = new EventSource("/api/logs");
    eventSource.onmessage = (e) => {
        const d = JSON.parse(e.data);
        if (d.type === "log") appendLog(d.msg);
        else if (d.type === "progress") {
            updateProgress(d.completed, d.failed, d.verified || 0, d.total);
        } else if (d.type === "done") {
            document.getElementById("log-badge").className = "badge done";
            document.getElementById("log-badge").textContent = "Hoàn thành";
            resetRunUI();
            showToast(`Hoàn thành! ${d.result.completed} TK (${d.result.verified || 0} verified)`, "success");
            loadAccounts();
            loadDashboard();
        } else if (d.type === "error" || d.type === "stopped") {
            document.getElementById("log-badge").className = "badge error";
            document.getElementById("log-badge").textContent = d.type === "stopped" ? "Đã dừng" : "Lỗi";
            resetRunUI();
        }
        // --- Auto-buff events ---
        else if (d.type === "autobuff_log") {
            appendAutoBuffLog(d.msg);
        } else if (d.type === "autobuff_progress") {
            updateAutoBuffProgress(d.done, d.failed, d.total);
        } else if (d.type === "autobuff_done") {
            const p = d.progress || {};
            document.getElementById("ab-log-badge").className = "badge done";
            document.getElementById("ab-log-badge").textContent = "Hoàn thành";
            resetAutoBuffUI();
            showToast(`Auto Buff xong! ${p.done || 0} thành công, ${p.failed || 0} lỗi`, "success");
        } else if (d.type === "autobuff_error") {
            document.getElementById("ab-log-badge").className = "badge error";
            document.getElementById("ab-log-badge").textContent = "Lỗi";
            resetAutoBuffUI();
            showToast(`Auto Buff lỗi: ${d.error}`, "error");
        } else if (d.type === "autobuff_stopped") {
            document.getElementById("ab-log-badge").className = "badge error";
            document.getElementById("ab-log-badge").textContent = "Đã dừng";
            resetAutoBuffUI();
        }
    };
}

// ===== DASHBOARD =====
async function loadDashboard() {
    try {
        const [statsRes, historyRes] = await Promise.all([fetch("/api/stats"), fetch("/api/history")]);
        const stats = await statsRes.json();
        const history = await historyRes.json();

        // Animate stat values
        animateValue("stat-total", stats.total);
        animateValue("stat-verified", stats.verified);
        animateValue("stat-pending", stats.pending);
        animateValue("stat-runs", stats.historyCount);

        renderChart(stats.byDate);
        renderActivity(history);
    } catch (_) {}
}

// Smooth number animation
function animateValue(elementId, endValue) {
    const el = document.getElementById(elementId);
    const start = parseInt(el.textContent) || 0;
    const duration = 600;
    const startTime = performance.now();

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        // Ease out quad
        const eased = 1 - (1 - progress) * (1 - progress);
        const current = Math.round(start + (endValue - start) * eased);
        el.textContent = current;
        if (progress < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
}

function renderChart(byDate) {
    const el = document.getElementById("chart-container");
    const entries = Object.entries(byDate || {}).filter(([k]) => k !== "unknown").sort();
    if (entries.length === 0) {
        el.innerHTML = '<div class="empty-state"><p>Chưa có dữ liệu</p></div>';
        return;
    }
    const maxVal = Math.max(...entries.map(([, v]) => v), 1);
    el.innerHTML = entries.slice(-14).map(([date, count]) => {
        const h = Math.max((count / maxVal) * 150, 4);
        const label = date.slice(5); // MM-DD
        return `<div class="chart-bar-group">
            <span class="chart-value">${count}</span>
            <div class="chart-bar" style="height:${h}px" data-tooltip="${date}: ${count} TK"></div>
            <span class="chart-label">${label}</span>
        </div>`;
    }).join("");
}

function renderActivity(history) {
    const el = document.getElementById("recent-activity");
    if (!history || history.length === 0) {
        el.innerHTML = '<div class="empty-state"><p>Chưa có hoạt động nào</p></div>';
        return;
    }
    el.innerHTML = [...history].reverse().slice(0, 10).map(h => {
        const cls = h.status === "done" ? "success" : h.status === "error" ? "error" : "running";
        const time = h.finishedAt ? new Date(h.finishedAt).toLocaleString("vi-VN") : new Date(h.startedAt).toLocaleString("vi-VN");
        return `<div class="activity-item">
            <div class="activity-dot ${cls}"></div>
            <span class="activity-text">UID: <strong>${esc(h.uid)}</strong> — ${h.completed}/${h.count} TK (${h.verified || 0} verified, ${h.threads} luồng)</span>
            <span class="activity-time">${time}</span>
        </div>`;
    }).join("");
}

// ===== SETTINGS =====
async function loadSettingsUI() {
    try {
        const res = await fetch("/api/settings");
        const s = await res.json();
        document.getElementById("set-chrome").value = s.chromePath || "";
        document.getElementById("set-headless").checked = !!s.headless;
        document.getElementById("set-tempmail").checked = s.useTempMail !== false;
        document.getElementById("set-useproxy").checked = !!s.useProxy;
        document.getElementById("set-proxies").value = (s.proxies || []).join("\n");
        document.getElementById("set-captcha").value = s.captchaApiKey || "";
    } catch (_) {}
}

async function saveSettingsUI() {
    const proxiesRaw = document.getElementById("set-proxies").value;
    const settings = {
        chromePath: document.getElementById("set-chrome").value.trim(),
        headless: document.getElementById("set-headless").checked,
        useTempMail: document.getElementById("set-tempmail").checked,
        useProxy: document.getElementById("set-useproxy").checked,
        proxies: proxiesRaw.split("\n").map(l => l.trim()).filter(Boolean),
        captchaApiKey: document.getElementById("set-captcha").value.trim()
    };
    try {
        await fetch("/api/settings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(settings)
        });
        showToast("Đã lưu cài đặt!", "success");
    } catch (_) { showToast("Lỗi lưu", "error"); }
}

// ===== PROXY CHECK =====
let lastProxyResults = [];

async function checkProxies() {
    const btn = document.getElementById("btn-check-proxy");
    btn.disabled = true;
    btn.innerHTML = `<svg class="icon icon-sm spin" viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/></svg> Đang kiểm tra...`;

    const resultsDiv = document.getElementById("proxy-check-results");
    const summaryDiv = document.getElementById("proxy-check-summary");
    const listDiv = document.getElementById("proxy-check-list");
    resultsDiv.style.display = "block";
    summaryDiv.innerHTML = '<span style="color:var(--accent)">Đang kiểm tra proxy...</span>';
    listDiv.innerHTML = "";

    try {
        const res = await fetch("/api/proxy/check", { method: "POST" });
        const data = await res.json();
        lastProxyResults = data.results || [];
        const s = data.summary;

        // Summary
        summaryDiv.innerHTML = `
            <span style="color:var(--success)">● Live: ${s.live}</span>
            <span style="color:var(--danger)">● Dead: ${s.dead}</span>
            ${s.other > 0 ? `<span style="color:var(--warning)">● Khác: ${s.other}</span>` : ''}
            <span style="color:var(--text-tertiary)">Tổng: ${s.total}</span>
        `;

        // List
        listDiv.innerHTML = lastProxyResults.map(r => {
            const parts = r.proxy.split(":");
            const display = parts[0] + ":" + parts[1];
            let statusColor, statusIcon, statusLabel, latencyColor;

            if (r.status === "live") {
                statusColor = "var(--success)";
                statusIcon = '<svg class="icon icon-sm" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>';
                statusLabel = "Live";
                latencyColor = r.latency < 2000 ? "var(--success)" : r.latency < 5000 ? "var(--warning)" : "var(--danger)";
            } else if (r.status === "dead") {
                statusColor = "var(--danger)";
                statusIcon = '<svg class="icon icon-sm" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
                statusLabel = "Dead";
                latencyColor = "var(--danger)";
            } else if (r.status === "timeout") {
                statusColor = "var(--warning)";
                statusIcon = '<svg class="icon icon-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
                statusLabel = "Timeout";
                latencyColor = "var(--warning)";
            } else if (r.status === "auth_fail") {
                statusColor = "var(--warning)";
                statusIcon = '<svg class="icon icon-sm" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>';
                statusLabel = "Auth Fail";
                latencyColor = "var(--warning)";
            } else {
                statusColor = "var(--text-tertiary)";
                statusIcon = '<svg class="icon icon-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
                statusLabel = r.status;
                latencyColor = "var(--text-tertiary)";
            }

            return `<div class="proxy-row" style="display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid var(--border-light);font-size:13px">
                <span style="color:${statusColor};display:flex;align-items:center;gap:4px;min-width:90px;font-weight:600">${statusIcon} ${statusLabel}</span>
                <span class="mono" style="flex:1;font-size:12px;color:var(--text-primary)">${esc(display)}</span>
                ${r.ip ? `<span style="font-size:11px;color:var(--text-tertiary)">IP: ${esc(r.ip)}</span>` : ''}
                <span style="font-size:11px;color:${latencyColor};min-width:60px;text-align:right;font-weight:500">${r.latency > 0 ? r.latency + 'ms' : '—'}</span>
                ${r.error ? `<span style="font-size:10px;color:var(--danger);max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.error)}">${esc(r.error)}</span>` : ''}
            </div>`;
        }).join("");

        // Show remove dead button if there are dead proxies
        const deadBtn = document.getElementById("btn-remove-dead");
        if (s.dead > 0) {
            deadBtn.style.display = "inline-flex";
        } else {
            deadBtn.style.display = "none";
        }

        showToast(`Check xong: ${s.live} live, ${s.dead} dead`, s.dead > 0 ? "error" : "success");

    } catch (e) {
        summaryDiv.innerHTML = '<span style="color:var(--danger)">Lỗi kiểm tra proxy</span>';
        showToast("Lỗi kiểm tra proxy", "error");
    }

    btn.disabled = false;
    btn.innerHTML = `<svg class="icon icon-sm" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> Check Proxy Live`;
}

function removeDeadProxies() {
    if (lastProxyResults.length === 0) return;
    const liveProxies = lastProxyResults.filter(r => r.status === "live").map(r => r.proxy);
    const removed = lastProxyResults.length - liveProxies.length;
    if (!confirm(`Xóa ${removed} proxy không hoạt động? Chỉ giữ lại ${liveProxies.length} proxy live.`)) return;

    document.getElementById("set-proxies").value = liveProxies.join("\n");
    document.getElementById("btn-remove-dead").style.display = "none";
    document.getElementById("proxy-check-results").style.display = "none";
    lastProxyResults = [];
    showToast(`Đã xóa ${removed} proxy chết, giữ ${liveProxies.length} live`, "success");
}

// ===== UTILS =====
function esc(s) {
    const d = document.createElement("div");
    d.textContent = s || "";
    return d.innerHTML;
}

// ===== BROWSER MANAGER =====
let selectedBrowserIds = new Set();
let proxyAssignBrowserId = null;
let cachedBrowserList = [];

async function loadBrowsers() {
    try {
        const res = await fetch("/api/browsers");
        const browsers = await res.json();
        cachedBrowserList = browsers;
        renderBrowsers(browsers);
    } catch (_) { showToast("Lỗi tải browsers", "error"); }
}

function renderBrowsers(browsers) {
    const tbody = document.getElementById("browser-tbody");
    const empty = document.getElementById("browser-empty");
    const table = document.getElementById("browser-table");

    // Update stats bar
    const total = browsers.length;
    const online = browsers.filter(b => b.running).length;
    const offline = total - online;
    document.getElementById("br-stat-total").textContent = total;
    document.getElementById("br-stat-online").textContent = online;
    document.getElementById("br-stat-offline").textContent = offline;

    if (browsers.length === 0) {
        table.style.display = "none";
        empty.style.display = "flex";
        return;
    }

    table.style.display = "table";
    empty.style.display = "none";

    tbody.innerHTML = browsers.map((b, i) => {
        const proxyShort = b.proxy ? (() => {
            const parts = b.proxy.split(":");
            return parts[0] + ":" + parts[1];
        })() : '—';
        const checked = selectedBrowserIds.has(b.id) ? 'checked' : '';
        const statusClass = b.running ? 'online' : 'offline';
        const statusText = b.running ? 'Đang mở' : 'Tắt';
        // Extract 2FA from note
        const note = b.note || '';
        const twoFaMatch = note.match(/2FA:\s*(.+)/i);
        const twoFa = twoFaMatch ? twoFaMatch[1].trim() : '';
        const noteClean = twoFaMatch ? note.replace(/\|\s*2FA:.+/i, '').trim() : note;
        // Date
        const dateStr = b.createdAt ? new Date(b.createdAt).toLocaleDateString('vi-VN', { day:'2-digit', month:'2-digit' }) : '—';
        return `<tr class="browser-row ${b.running ? 'row-running' : ''} ${checked ? 'row-selected' : ''}">
            <td><input type="checkbox" class="br-cb" data-id="${b.id}" ${checked} onchange="toggleBrSelect('${b.id}')"></td>
            <td style="color:var(--text-tertiary);font-size:12px;font-weight:500">${i + 1}</td>
            <td><span class="mono br-email">${esc(b.email)}</span></td>
            <td><span class="mono" style="font-size:12px">${esc(b.password || '—')}</span></td>
            <td>
                <span class="mono br-proxy-cell" title="${esc(b.proxy || '')}">${esc(proxyShort)}</span>
                <button class="btn-proxy-edit" onclick="openProxyAssign('${b.id}')" data-tooltip="Đổi proxy">
                    <svg class="icon" viewBox="0 0 24 24" style="width:13px;height:13px"><path d="M17 3a2.828 2.828 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
                </button>
            </td>
            <td><span class="br-note-cell">${esc(noteClean || '—')}</span></td>
            <td>${twoFa
                ? `<span class="br-2fa-cell mono" title="${esc(twoFa)}">${esc(twoFa)}</span><button class="copy-btn" onclick="copyText('${esc(twoFa).replace(/'/g,"\\'")}',this)">${ICONS.copy}</button>`
                : '<span style="color:var(--text-disabled)">—</span>'
            }</td>
            <td style="color:var(--text-tertiary);font-size:11px;white-space:nowrap">${dateStr}</td>
            <td><span class="status-badge ${statusClass === 'online' ? 'verified' : 'pending'}"><span class="dot-sm ${statusClass}"></span>${statusText}</span></td>
            <td class="br-actions-cell">
                ${b.running
                    ? `<button class="btn btn-close-br btn-sm" onclick="closeBrowser('${b.id}')">${ICONS.stop} Đóng</button>`
                    : `<button class="btn btn-launch btn-sm" onclick="launchBrowser('${b.id}')">${ICONS.rocket} Mở</button>`
                }
                <button class="btn btn-danger-outline btn-sm btn-icon-only" onclick="deleteBrowser('${b.id}')" data-tooltip="Xóa">${ICONS.trash}</button>
            </td>
        </tr>`;
    }).join("");

    updateBrBulkBar();

    // Toggle batch buttons visibility
    const runningCount = browsers.filter(b => b.running).length;
    const batchCloseBtn = document.getElementById("btn-batch-close");
    const batchLaunchBtn = document.getElementById("btn-batch-launch");
    if (batchCloseBtn) batchCloseBtn.style.display = runningCount > 0 ? "inline-flex" : "none";
    if (batchLaunchBtn) {
        const notRunning = browsers.length - runningCount;
        batchLaunchBtn.style.display = notRunning > 0 ? "inline-flex" : "none";
    }
}

function showAddBrowserForm() {
    const f = document.getElementById("browser-add-form");
    f.style.display = f.style.display === "none" ? "block" : "none";
}

async function addBrowser() {
    const email = document.getElementById("br-email").value.trim();
    const password = document.getElementById("br-pass").value.trim();
    const proxy = document.getElementById("br-proxy").value.trim();
    const note = document.getElementById("br-note").value.trim();
    if (!email) { showToast("Nhập email!", "error"); return; }
    try {
        await fetch("/api/browsers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password, proxy, note })
        });
        showToast("Đã thêm!", "success");
        document.getElementById("br-email").value = "";
        document.getElementById("br-pass").value = "";
        document.getElementById("br-proxy").value = "";
        document.getElementById("br-note").value = "";
        document.getElementById("browser-add-form").style.display = "none";
        loadBrowsers();
    } catch (_) { showToast("Lỗi", "error"); }
}

async function launchBrowser(id) {
    try {
        const res = await fetch(`/api/browsers/${id}/launch`, { method: "POST" });
        const data = await res.json();
        if (res.ok) {
            showToast("Đã mở Chrome với proxy!", "success");
            loadBrowsers();
        } else {
            showToast(data.error, "error");
        }
    } catch (_) { showToast("Lỗi mở Chrome", "error"); }
}

async function closeBrowser(id) {
    try {
        await fetch(`/api/browsers/${id}/close`, { method: "POST" });
        showToast("Đã đóng", "info");
        loadBrowsers();
    } catch (_) { showToast("Lỗi", "error"); }
}

async function deleteBrowser(id) {
    if (!confirm("Xóa tài khoản browser này?")) return;
    try {
        await fetch(`/api/browsers/${id}`, { method: "DELETE" });
        showToast("Đã xóa", "success");
        loadBrowsers();
    } catch (_) { showToast("Lỗi", "error"); }
}

// ===== BROWSER CHECKBOX SELECTION =====
function toggleBrSelect(id) {
    if (selectedBrowserIds.has(id)) selectedBrowserIds.delete(id);
    else selectedBrowserIds.add(id);
    updateBrBulkBar();
    // Update row highlight
    const cb = document.querySelector(`.br-cb[data-id="${id}"]`);
    if (cb) cb.closest('tr').classList.toggle('row-selected', selectedBrowserIds.has(id));
}

function toggleBrSelectAll() {
    const all = document.getElementById('br-select-all');
    document.querySelectorAll('.br-cb').forEach(cb => {
        const id = cb.dataset.id;
        if (all.checked) selectedBrowserIds.add(id);
        else selectedBrowserIds.delete(id);
        cb.checked = all.checked;
        cb.closest('tr').classList.toggle('row-selected', all.checked);
    });
    updateBrBulkBar();
}

function clearBrSelection() {
    selectedBrowserIds.clear();
    document.getElementById('br-select-all').checked = false;
    document.querySelectorAll('.br-cb').forEach(cb => {
        cb.checked = false;
        cb.closest('tr').classList.remove('row-selected');
    });
    updateBrBulkBar();
}

function updateBrBulkBar() {
    const bar = document.getElementById('br-bulk-bar');
    if (selectedBrowserIds.size > 0) {
        bar.style.display = 'flex';
        document.getElementById('br-bulk-count').textContent = `${selectedBrowserIds.size} đã chọn`;
    } else {
        bar.style.display = 'none';
    }
}

async function batchLaunchSelected() {
    const ids = [...selectedBrowserIds];
    if (ids.length === 0) { showToast('Chưa chọn tài khoản nào!', 'error'); return; }
    if (!confirm(`Mở ${ids.length} Chrome đã chọn? Hệ thống sẽ mở tuần tự mỗi 1.5 giây.`)) return;
    showToast(`Đang mở ${ids.length} Chrome...`, 'info');
    try {
        const res = await fetch('/api/browsers/batch/launch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids })
        });
        const data = await res.json();
        if (data.launched > 0) {
            showToast(`Đã mở ${data.launched}/${data.total} Chrome thành công!`, 'success');
        } else {
            showToast(data.message || 'Không có Chrome nào cần mở', 'info');
        }
        selectedBrowserIds.clear();
        loadBrowsers();
    } catch (_) {
        showToast('Lỗi mở Chrome hàng loạt', 'error');
    }
}

async function batchLaunchBrowsers() {
    if (!confirm("Mở tất cả Chrome cùng lúc? Hệ thống sẽ mở tuần tự mỗi 1.5 giây.")) return;
    const btn = document.getElementById("btn-batch-launch");
    btn.disabled = true;
    btn.innerHTML = `<svg class="icon icon-sm spin" viewBox="0 0 24 24"><path d="M21 12a9 9 0 11-6.219-8.56"/></svg> Đang mở...`;
    showToast("Đang mở Chrome hàng loạt...", "info");
    
    try {
        const res = await fetch("/api/browsers/batch/launch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({})
        });
        const data = await res.json();
        if (data.launched > 0) {
            showToast(`Đã mở ${data.launched}/${data.total} Chrome thành công!`, "success");
        } else {
            showToast(data.message || "Không có Chrome nào cần mở", "info");
        }
        loadBrowsers();
    } catch (_) {
        showToast("Lỗi mở Chrome hàng loạt", "error");
    }
    
    btn.disabled = false;
    btn.innerHTML = `<svg class="icon icon-sm" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg> Mở tất cả`;
}

// ===== PROXY QUICK-ASSIGN =====
async function openProxyAssign(browserId) {
    proxyAssignBrowserId = browserId;
    const b = cachedBrowserList.find(x => x.id === browserId);
    document.getElementById('proxy-assign-email').textContent = `Tài khoản: ${b ? b.email : browserId}`;
    document.getElementById('proxy-assign-input').value = b ? (b.proxy || '') : '';

    // Populate dropdown from settings proxies
    try {
        const res = await fetch('/api/settings');
        const settings = await res.json();
        const sel = document.getElementById('proxy-quick-select');
        sel.innerHTML = '<option value="">— Chọn proxy —</option>' +
            '<option value="__NONE__">❌ Xóa proxy (không dùng)</option>' +
            (settings.proxies || []).map(p => {
                const parts = p.split(':');
                const label = parts[0] + ':' + parts[1];
                const selected = b && b.proxy === p ? ' selected' : '';
                return `<option value="${esc(p)}"${selected}>${esc(label)} (${parts[2] || 'no-auth'})</option>`;
            }).join('');
    } catch (_) {}

    document.getElementById('proxy-assign-overlay').classList.add('active');
}

function onProxyQuickSelect() {
    const val = document.getElementById('proxy-quick-select').value;
    if (val === '__NONE__') {
        document.getElementById('proxy-assign-input').value = '';
    } else if (val) {
        document.getElementById('proxy-assign-input').value = val;
    }
}

function closeProxyAssign() {
    document.getElementById('proxy-assign-overlay').classList.remove('active');
    proxyAssignBrowserId = null;
}

async function saveProxyAssign() {
    if (!proxyAssignBrowserId) return;
    const proxy = document.getElementById('proxy-assign-input').value.trim();
    try {
        await fetch(`/api/browsers/${proxyAssignBrowserId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ proxy })
        });
        showToast(proxy ? 'Đã gán proxy!' : 'Đã xóa proxy!', 'success');
        closeProxyAssign();
        loadBrowsers();
    } catch (_) { showToast('Lỗi lưu proxy', 'error'); }
}

async function batchCloseBrowsers() {
    if (!confirm("Đóng tất cả Chrome đang mở?")) return;
    try {
        const res = await fetch("/api/browsers/batch/close", { method: "POST" });
        const data = await res.json();
        showToast(`Đã đóng ${data.closed} Chrome`, "success");
        loadBrowsers();
    } catch (_) { showToast("Lỗi", "error"); }
}

// ===== FAMILY TRACKER =====
async function loadFamilies() {
    try {
        const [famRes, statsRes] = await Promise.all([fetch("/api/families"), fetch("/api/families/stats")]);
        const families = await famRes.json();
        const stats = await statsRes.json();
        renderFamilyStats(stats);
        renderFamilies(families);
    } catch (_) { showToast("Lỗi tải families", "error"); }
}

function renderFamilyStats(s) {
    document.getElementById("fam-total").textContent = s.totalFamilies;
    document.getElementById("fam-members").textContent = s.totalMembers;
    document.getElementById("fam-added").textContent = s.totalAdded;
    document.getElementById("fam-pct").textContent = s.pct + "%";
}

// Avatar gradient colors
const AVATAR_COLORS = [
    'linear-gradient(135deg,#3B82F6,#6366F1)',
    'linear-gradient(135deg,#DC2626,#F59E0B)',
    'linear-gradient(135deg,#7C3AED,#3B82F6)',
    'linear-gradient(135deg,#16A34A,#065F46)',
    'linear-gradient(135deg,#D97706,#DC2626)',
    'linear-gradient(135deg,#1E40AF,#6D28D9)',
    'linear-gradient(135deg,#0D9488,#3B82F6)',
    'linear-gradient(135deg,#BE123C,#7C3AED)',
    'linear-gradient(135deg,#CA8A04,#16A34A)',
    'linear-gradient(135deg,#1D4ED8,#1E40AF)',
];

function getInitials(email) {
    const name = email.split('@')[0];
    const parts = name.replace(/[^a-zA-Z]/g, ' ').trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
}

function svgRing(size, pct, strokeW, colorStroke) {
    const r = (size - strokeW) / 2;
    const c = 2 * Math.PI * r;
    const offset = c - (pct / 100) * c;
    return `<svg width="${size}" height="${size}"><circle cx="${size/2}" cy="${size/2}" r="${r}" class="fam-ring-bg" stroke-width="${strokeW}"/><circle cx="${size/2}" cy="${size/2}" r="${r}" class="fam-ring-fill" stroke="${colorStroke}" stroke-dasharray="${c}" stroke-dashoffset="${offset}" stroke-width="${strokeW}"/></svg>`;
}

function renderFamilies(families) {
    const el = document.getElementById("families-list");
    if (families.length === 0) {
        el.innerHTML = `<div class="empty-state" style="padding:60px 20px">
            <svg class="icon" viewBox="0 0 24 24" style="width:36px;height:36px;color:var(--text-disabled)"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            <p>Chưa có dữ liệu. Hãy import từ Google Sheet!</p>
        </div>`;
        return;
    }

    // Overview card
    const totalM = families.reduce((s, f) => s + f.totalMembers, 0);
    const totalA = families.reduce((s, f) => s + f.addedCount, 0);
    const overallPct = totalM > 0 ? Math.round(totalA / totalM * 100) : 0;

    let html = `<div class="family-overview">
        <div class="fo-ring">
            ${svgRing(68, overallPct, 4, '#fff')}
            <div class="fo-ring-text">${overallPct}%</div>
        </div>
        <div class="fo-detail">
            <div class="fo-title">Tiến độ tổng quan</div>
            <div class="fo-stats">
                <div class="fo-stat"><span class="fo-stat-value">${families.length}</span><span class="fo-stat-label">Families</span></div>
                <div class="fo-stat"><span class="fo-stat-value">${totalM}</span><span class="fo-stat-label">Members</span></div>
                <div class="fo-stat"><span class="fo-stat-value">${totalA}</span><span class="fo-stat-label">Đã add</span></div>
                <div class="fo-stat"><span class="fo-stat-value">${families.filter(f => f.totalMembers > 0 && f.addedCount === f.totalMembers).length}</span><span class="fo-stat-label">Hoàn thành</span></div>
            </div>
        </div>
    </div>`;

    // Family cards
    html += families.map((f, fi) => {
        const pct = f.totalMembers > 0 ? Math.round(f.addedCount / f.totalMembers * 100) : 0;
        const isComplete = f.totalMembers > 0 && f.addedCount === f.totalMembers;
        const isEmpty = f.addedCount === 0;
        const ringColor = isComplete ? '#16A34A' : isEmpty ? '#DC2626' : '#D97706';
        const initials = getInitials(f.famEmail);
        const avatarBg = AVATAR_COLORS[fi % AVATAR_COLORS.length];
        const countClass = isComplete ? 'complete' : isEmpty ? 'empty' : 'partial';

        return `
        <div class="family-card" data-fid="${f.id}">
            <div class="family-card-header" onclick="toggleFamily('${f.id}')">
                <div class="fam-avatar" style="background:${avatarBg}">${initials}</div>
                <div class="fam-info">
                    <span class="fam-email">${esc(f.famEmail)}</span>
                    <span class="fam-subtitle">
                        <span class="fam-count ${countClass}">${f.addedCount}/${f.totalMembers}</span>
                        ${isComplete ? 'Đã đủ' : `Còn ${f.totalMembers - f.addedCount} chưa add`}
                    </span>
                </div>
                <div class="fam-ring">
                    ${svgRing(38, pct, 3.5, ringColor)}
                    <div class="fam-ring-text">${pct}%</div>
                </div>
                <span class="fam-chevron">${ICONS.chevron}</span>
            </div>
            <div class="family-card-members">
                <div class="members-inner">
                ${(f.members || []).map((m, mi) => `
                    <div class="member-row ${m.added ? 'added' : ''}" onclick="toggleMember('${f.id}',${mi})">
                        <div class="member-check ${m.added ? 'checked' : ''}">${m.added ? '✓' : ''}</div>
                        <span class="member-email">${esc(m.email)}</span>
                        ${m.added ? '<span class="member-badge">Đã add</span>' : ''}
                        <span class="member-date">${m.date || ''}</span>
                    </div>
                `).join("")}
                </div>
            </div>
        </div>`;
    }).join("");

    el.innerHTML = html;
}


function toggleFamily(id) {
    const card = document.querySelector(`.family-card[data-fid="${id}"]`);
    card.classList.toggle("open");
}

async function toggleMember(famId, memberIdx) {
    try {
        const res = await fetch(`/api/families/${famId}/toggle/${memberIdx}`, { method: "POST" });
        const data = await res.json();
        if (res.ok) {
            loadFamilies(); // Reload to show updated state
        }
    } catch (_) { showToast("Lỗi", "error"); }
}

function showImportModal() {
    const m = document.getElementById("import-modal");
    m.style.display = m.style.display === "none" ? "block" : "none";
}

async function importCSV() {
    const csv = document.getElementById("import-csv").value.trim();
    if (!csv) { showToast("Paste CSV data!", "error"); return; }
    try {
        const res = await fetch("/api/families/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ csvData: csv })
        });
        const data = await res.json();
        if (res.ok) {
            showToast(`Import thành công! ${data.imported} members, ${data.totalFamilies} families`, "success");
            document.getElementById("import-csv").value = "";
            document.getElementById("import-modal").style.display = "none";
            loadFamilies();
        } else {
            showToast(data.error, "error");
        }
    } catch (_) { showToast("Lỗi import", "error"); }
}

// ===== POPUP MODAL =====
let popupStatsCache = null;
let popupAccountsCache = null;
let popupHistoryCache = null;

async function showPopup(type) {
    const overlay = document.getElementById('popup-overlay');
    const iconEl = document.getElementById('popup-icon');
    const titleEl = document.getElementById('popup-title');
    const bodyEl = document.getElementById('popup-body');
    const footerEl = document.getElementById('popup-footer');

    // Show loading
    overlay.classList.add('active');
    bodyEl.innerHTML = '<div style="text-align:center;padding:32px;color:var(--text-tertiary)"><svg class="icon spin" viewBox="0 0 24 24" style="width:28px;height:28px"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/></svg><p style="margin-top:10px;font-size:13px">Đang tải...</p></div>';

    try {
        // Fetch data
        const [statsRes, accountsRes, historyRes] = await Promise.all([
            fetch('/api/stats'),
            fetch('/api/accounts?limit=200'),
            fetch('/api/history')
        ]);
        popupStatsCache = await statsRes.json();
        popupAccountsCache = await accountsRes.json();
        popupHistoryCache = await historyRes.json();

        // Build popup content based on type
        const config = {
            total: {
                icon: '<svg class="icon" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>',
                iconClass: 'blue',
                title: 'Tổng tài khoản'
            },
            verified: {
                icon: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
                iconClass: 'green',
                title: 'Tài khoản đã xác minh'
            },
            pending: {
                icon: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
                iconClass: 'orange',
                title: 'Tài khoản chưa xác minh'
            },
            runs: {
                icon: '<svg class="icon" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
                iconClass: 'purple',
                title: 'Lịch sử chạy buff'
            }
        };

        const c = config[type];
        iconEl.className = `popup-icon ${c.iconClass}`;
        iconEl.innerHTML = c.icon;
        titleEl.textContent = c.title;

        if (type === 'total') {
            bodyEl.innerHTML = buildTotalPopup();
        } else if (type === 'verified') {
            bodyEl.innerHTML = buildAccountListPopup(true);
        } else if (type === 'pending') {
            bodyEl.innerHTML = buildAccountListPopup(false);
        } else if (type === 'runs') {
            bodyEl.innerHTML = buildRunsPopup();
        }

        footerEl.innerHTML = `<button class="btn btn-outline" onclick="closePopup()">Đóng</button>`;

    } catch (e) {
        bodyEl.innerHTML = '<div style="text-align:center;padding:32px;color:var(--danger)"><p>Lỗi tải dữ liệu</p></div>';
        footerEl.innerHTML = `<button class="btn btn-outline" onclick="closePopup()">Đóng</button>`;
    }
}

function buildTotalPopup() {
    const s = popupStatsCache;
    const verifiedPct = s.total > 0 ? Math.round(s.verified / s.total * 100) : 0;
    return `
        <div class="popup-stat-big">
            <div class="big-value">${s.total}</div>
            <div class="big-label">Tổng số tài khoản trong hệ thống</div>
        </div>
        <div class="popup-divider"></div>
        <div class="popup-detail-list">
            <div class="popup-detail-row">
                <span class="detail-label">
                    <svg class="icon" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                    Đã xác minh
                </span>
                <span class="detail-value" style="color:var(--success)">${s.verified}</span>
            </div>
            <div class="popup-detail-row">
                <span class="detail-label">
                    <svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                    Chưa xác minh
                </span>
                <span class="detail-value" style="color:var(--warning)">${s.pending}</span>
            </div>
            <div class="popup-detail-row">
                <span class="detail-label">
                    <svg class="icon" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
                    Tỉ lệ xác minh
                </span>
                <span class="detail-value">${verifiedPct}%</span>
            </div>
            <div class="popup-detail-row">
                <span class="detail-label">
                    <svg class="icon" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                    Tổng lượt chạy
                </span>
                <span class="detail-value">${s.historyCount}</span>
            </div>
        </div>
    `;
}

function buildAccountListPopup(isVerified) {
    const items = (popupAccountsCache.items || []).filter(a => isVerified ? a.verified : !a.verified);
    const count = isVerified ? popupStatsCache.verified : popupStatsCache.pending;
    const label = isVerified ? 'đã xác minh' : 'chưa xác minh';

    let html = `
        <div class="popup-stat-big">
            <div class="big-value">${count}</div>
            <div class="big-label">Tài khoản ${label}</div>
        </div>
        <div class="popup-divider"></div>
    `;

    if (items.length === 0) {
        html += `<div style="text-align:center;padding:24px;color:var(--text-tertiary)">
            <p>Không có tài khoản ${label} nào</p>
        </div>`;
    } else {
        html += `<div style="font-size:12px;color:var(--text-tertiary);margin-bottom:8px;font-weight:500">Hiển thị ${items.length} tài khoản (tối đa 200)</div>`;
        html += `<div class="popup-account-list">`;
        html += items.map((a, i) => `
            <div class="popup-account-item">
                <span class="account-idx">${i + 1}</span>
                <span class="account-email">${esc(a.email)}</span>
                <span class="account-status ${isVerified ? 'verified' : 'pending'}">${isVerified ? 'Đã xác minh' : 'Chờ'}</span>
            </div>
        `).join('');
        html += `</div>`;
    }

    return html;
}

function buildRunsPopup() {
    const history = popupHistoryCache || [];
    const total = history.length;
    const completed = history.filter(h => h.status === 'done').length;
    const totalAccounts = history.reduce((s, h) => s + (h.completed || 0), 0);
    const totalVerified = history.reduce((s, h) => s + (h.verified || 0), 0);

    let html = `
        <div class="popup-stat-big">
            <div class="big-value">${total}</div>
            <div class="big-label">Tổng lượt chạy buff</div>
        </div>
        <div class="popup-divider"></div>
        <div class="popup-detail-list" style="margin-bottom:16px">
            <div class="popup-detail-row">
                <span class="detail-label">
                    <svg class="icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
                    Hoàn thành
                </span>
                <span class="detail-value" style="color:var(--success)">${completed}</span>
            </div>
            <div class="popup-detail-row">
                <span class="detail-label">
                    <svg class="icon" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
                    Tổng TK đã tạo
                </span>
                <span class="detail-value">${totalAccounts}</span>
            </div>
            <div class="popup-detail-row">
                <span class="detail-label">
                    <svg class="icon" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                    Tổng TK đã verify
                </span>
                <span class="detail-value" style="color:var(--success)">${totalVerified}</span>
            </div>
        </div>
    `;

    if (history.length > 0) {
        html += `<div style="font-size:12px;color:var(--text-tertiary);margin-bottom:8px;font-weight:500">Lịch sử gần đây</div>`;
        html += `<div class="popup-account-list">`;
        html += [...history].reverse().slice(0, 20).map((h, i) => {
            const cls = h.status === 'done' ? 'verified' : 'pending';
            const label = h.status === 'done' ? 'Xong' : h.status === 'error' ? 'Lỗi' : 'Chạy';
            const time = h.finishedAt ? new Date(h.finishedAt).toLocaleString('vi-VN') : new Date(h.startedAt).toLocaleString('vi-VN');
            return `
                <div class="popup-account-item">
                    <span class="account-idx">${i + 1}</span>
                    <span class="account-email" style="font-family:inherit">${esc(h.uid)} — ${h.completed}/${h.count} TK</span>
                    <span class="account-status ${cls}">${label}</span>
                </div>
            `;
        }).join('');
        html += `</div>`;
    }

    return html;
}

function closePopup() {
    const overlay = document.getElementById('popup-overlay');
    overlay.classList.remove('active');
}

// Close popup on Escape
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        closePopup();
    }
});

// ===== AUTO BUFF 50GB =====
async function startAutoBuff() {
    if (!confirm('Bắt đầu auto buff tất cả TK verified? Quá trình sẽ mất khá lâu.')) return;

    document.getElementById('btn-autobuff-start').style.display = 'none';
    document.getElementById('btn-autobuff-stop').style.display = 'flex';
    document.getElementById('ab-progress-wrapper').style.display = 'block';
    document.getElementById('ab-log-badge').className = 'badge running';
    document.getElementById('ab-log-badge').textContent = 'Đang chạy';
    document.getElementById('ab-log-container').innerHTML = '';
    connectSSE();

    try {
        const res = await fetch('/api/autobuff', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) {
            showToast(data.error, 'error');
            resetAutoBuffUI();
        }
    } catch (e) {
        showToast('Lỗi server', 'error');
        resetAutoBuffUI();
    }
}

async function stopAutoBuff() {
    try {
        await fetch('/api/autobuff/stop', { method: 'POST' });
        showToast('Đã gửi lệnh dừng', 'info');
    } catch (_) {}
}

function resetAutoBuffUI() {
    document.getElementById('btn-autobuff-start').style.display = 'flex';
    document.getElementById('btn-autobuff-stop').style.display = 'none';
}

function appendAutoBuffLog(msg) {
    const c = document.getElementById('ab-log-container');
    const line = document.createElement('div');
    line.className = 'log-line';
    if (msg.includes('✅') || msg.includes('thành công')) line.classList.add('success');
    else if (msg.includes('❌') || msg.includes('💥') || msg.includes('Lỗi') || msg.includes('lỗi')) line.classList.add('error');
    else if (msg.includes('🚀') || msg.includes('🎉') || msg.includes('📧')) line.classList.add('info');
    else if (msg.includes('📊')) line.classList.add('progress');
    const now = new Date().toLocaleTimeString('vi-VN');
    line.innerHTML = `<span class="time">${now}</span>${esc(msg)}`;
    c.appendChild(line);
    c.scrollTop = c.scrollHeight;
}

function updateAutoBuffProgress(done, failed, total) {
    const all = done + failed;
    const pct = total > 0 ? Math.round((all / total) * 100) : 0;
    document.getElementById('ab-progress-text').textContent = `${all}/${total}`;
    document.getElementById('ab-progress-percent').textContent = `${pct}%`;
    document.getElementById('ab-progress-fill').style.width = `${pct}%`;
    document.getElementById('ab-ps-ok').textContent = done;
    document.getElementById('ab-ps-fail').textContent = failed;
}

async function loadAutoBuffStatus() {
    try {
        const res = await fetch('/api/autobuff/status');
        const data = await res.json();

        // Load account stats
        const accRes = await fetch('/api/accounts?limit=9999');
        const accData = await accRes.json();
        const accounts = accData.items || [];
        const verified = accounts.filter(a => a.verified);
        const buffed = accounts.filter(a => a.buffed);
        const unbuffed = verified.filter(a => !a.buffed);

        document.getElementById('ab-verified').textContent = verified.length;
        document.getElementById('ab-done').textContent = buffed.length;
        document.getElementById('ab-pending').textContent = unbuffed.length;
        document.getElementById('ab-failed').textContent = data.progress?.failed || 0;

        if (data.running) {
            document.getElementById('btn-autobuff-start').style.display = 'none';
            document.getElementById('btn-autobuff-stop').style.display = 'flex';
            document.getElementById('ab-progress-wrapper').style.display = 'block';
            document.getElementById('ab-log-badge').className = 'badge running';
            document.getElementById('ab-log-badge').textContent = 'Đang chạy';
            updateAutoBuffProgress(data.progress.done, data.progress.failed, data.progress.total);

            // Restore logs
            const logContainer = document.getElementById('ab-log-container');
            if (logContainer.children.length === 0 && data.logs) {
                data.logs.forEach(l => appendAutoBuffLog(l.msg || l));
            }
        }
    } catch (_) {}
}

// ===== INIT =====
loadDashboard();
loadAccounts();
connectSSE();
