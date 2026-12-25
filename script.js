// أسماء يوتيوب مدخلات خارجية: نعقّمها قبل عرضها
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

async function loadDashboard() {
    try {
        const response = await fetch('data/data.json?t=' + new Date().getTime());
        if (!response.ok) throw new Error(response.status);
        const data = await response.json();

        document.getElementById("currentMonthBadge").innerText = 
            `موسم: ${data.current_month} (تُصفّر النقاط نهاية كل شهر)`;

        window.usersList = Object.entries(data.users || {}).map(([name, info]) => ({
            name: name,
            points: Number(info.points) || 0
        })).sort((a, b) => b.points - a.points);

        renderLeaderboards(window.usersList);
        renderHall(data.hall_of_fame || []);
        searchUser();
        showTab(currentTab);
    } catch (error) {
        console.error("شغّل الموقع عبر سيرفر بايثون (python -m http.server 8000):", error);
    }
}

function getRankInfo(points, sortedList, userName) {
    if (points >= 120) {
        const elites = sortedList.filter(u => u.points >= 120);
        const elitePos = elites.findIndex(u => u.name === userName);
        const shieldImg = (elitePos >= 0 && elitePos < 5) ? `images/elite${elitePos + 1}.jpg` : `images/elite5.jpg`;
        return { title: "👑 نخبة المختبر", color: "#ffd700", shield: shieldImg, next: "أنت في أعلى رتبة بالمختبر!" };
    } 
    if (points >= 70) {
        const pros = sortedList.filter(u => u.points >= 70 && u.points < 120);
        const isFirst = pros.length > 0 && pros[0].name === userName;
        return { title: "⚡ كبير الباحثين", color: "#b829ea", shield: isFirst ? "images/s3_top.jpg" : "images/s3.jpg", next: `باقي لك ${120 - points} نقطة للوصول إلى (نخبة المختبر)` };
    } 
    if (points >= 30) {
        const mids = sortedList.filter(u => u.points >= 30 && u.points < 70);
        const isFirst = mids.length > 0 && mids[0].name === userName;
        return { title: "🔹 باحث المختبر", color: "#00a8ff", shield: isFirst ? "images/s2_top.jpg" : "images/s2.jpg", next: `باقي لك ${70 - points} نقطة للوصول إلى (كبير الباحثين)` };
    } 
    if (points >= 10) {
        const begs = sortedList.filter(u => u.points >= 10 && u.points < 30);
        const isFirst = begs.length > 0 && begs[0].name === userName;
        return { title: "🧪 مُتدرّب المختبر", color: "#00e676", shield: isFirst ? "images/s1_top.jpg" : "images/s1.jpg", next: `باقي لك ${30 - points} نقطة للوصول إلى (باحث المختبر)` };
    }
    return { title: "متابع جديد", color: "#94a3b8", shield: null, next: `باقي لك ${10 - points} نقطة لدخول أول رتبة (مُتدرّب المختبر)` };
}

function searchUser() {
    const query = document.getElementById("searchInput").value.trim().toLowerCase();
    const resultBox = document.getElementById("searchResult");

    if (!query || !window.usersList) {
        resultBox.style.display = "none";
        return;
    }

    // التطابق الكامل أولاً، ثم الجزئي
    let foundIndex = window.usersList.findIndex(u => u.name.toLowerCase() === query);
    if (foundIndex < 0) foundIndex = window.usersList.findIndex(u => u.name.toLowerCase().includes(query));
    resultBox.style.display = "block";

    if (foundIndex !== -1) {
        const user = window.usersList[foundIndex];
        const rank = getRankInfo(user.points, window.usersList, user.name);
        const shieldHtml = rank.shield ? `<img src="${rank.shield}" class="shield-large" alt="درع الرتبة">` : "";
        
        resultBox.innerHTML = `
            ${shieldHtml}
            <h3>👤 ${esc(user.name)}</h3>
            <div class="rank-tag" style="background: ${rank.color}22; color: ${rank.color}; border: 1px solid ${rank.color};">${rank.title}</div>
            <p>النقاط الحالية: <strong style="color: var(--primary);">${user.points} نقطة</strong> (المركز #${foundIndex + 1})</p>
            <p class="muted-sub" style="margin-top: 5px;">${rank.next}</p>
        `;
    } else {
        resultBox.innerHTML = `<p style="color: #f87171;">❌ لم يتم العثور على هذا الاسم بعد!</p>`;
    }
}

function renderLeaderboards(sorted) {
    const elites = sorted.filter(u => u.points >= 120).slice(0, 5);
    document.getElementById("eliteList").innerHTML = elites.length
        ? elites.map((u, i) => `
            <div class="user-row">
                <div class="user-info-flex">
                    <img src="images/elite${i + 1}.jpg" class="shield-icon" alt="درع #${i + 1}">
                    <span><strong>#${i + 1}</strong> ${esc(u.name)}</span>
                </div>
                <span class="pts gold">${u.points} نقطة</span>
            </div>`).join("")
        : `<p class="muted-sub">لا يوجد متأهلون بعد لهذا الشهر</p>`;

    document.getElementById("eliteList").insertAdjacentHTML("beforeend",
        sorted.filter(u => u.points >= 120).slice(5).map((u, i) => `
            <div class="user-row extra"><span>#${i + 6} ${esc(u.name)}</span><span class="pts gold">${u.points} نقطة</span></div>`).join(""));

    const pro = sorted.find(u => u.points >= 70 && u.points < 120);
    document.getElementById("proLeader").innerHTML = pro
        ? `<div class="user-row"><div class="user-info-flex"><img src="images/s3_top.jpg" class="shield-icon"><span>${esc(pro.name)}</span></div><span class="pts">${pro.points} نقطة</span></div>`
        : `<p class="muted-sub">المركز الأول شاغر حالياً</p>`;

    const mid = sorted.find(u => u.points >= 30 && u.points < 70);
    document.getElementById("midLeader").innerHTML = mid
        ? `<div class="user-row"><div class="user-info-flex"><img src="images/s2_top.jpg" class="shield-icon"><span>${esc(mid.name)}</span></div><span class="pts">${mid.points} نقطة</span></div>`
        : `<p class="muted-sub">المركز الأول شاغر حالياً</p>`;

    const beg = sorted.find(u => u.points >= 10 && u.points < 30);
    document.getElementById("begLeader").innerHTML = beg
        ? `<div class="user-row"><div class="user-info-flex"><img src="images/s1_top.jpg" class="shield-icon"><span>${esc(beg.name)}</span></div><span class="pts">${beg.points} نقطة</span></div>`
        : `<p class="muted-sub">المركز الأول شاغر حالياً</p>`;
}

const LEVELS = {
    pro: { title: "⚡ كبير الباحثين", min: 70, max: 119, img: "s3" },
    mid: { title: "🔹 باحث المختبر", min: 30, max: 69, img: "s2" },
    beg: { title: "🧪 مُتدرّب المختبر", min: 10, max: 29, img: "s1" }
};
let currentTab = "home";

function showTab(tab) {
    currentTab = tab;
    const level = LEVELS[tab];
    const panel = document.getElementById("levelPanel");
    document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    document.getElementById("home").hidden = !!level;
    document.querySelector(".hall").hidden = !!level;
    panel.hidden = !level;
    if (!level) return;

    const users = (window.usersList || []).filter(u => u.points >= level.min && u.points <= level.max);
    const rows = users.map((u, i) => `
        <div class="user-row">
            <div class="user-info-flex">
                <img src="images/${level.img}${i === 0 ? "_top" : ""}.jpg" class="shield-icon" alt="">
                <span><strong>#${i + 1}</strong> ${esc(u.name)}</span>
            </div>
            <span class="pts">${u.points} نقطة</span>
        </div>`).join("");
    panel.innerHTML = `
        <div class="leader-card level-list ${tab}">
            <h3><span>${level.title} (${users.length})</span><span class="muted-sub">${level.min} - ${level.max} نقطة</span></h3>
            ${rows || '<p class="muted-sub">ما في حدا بهالمستوى بعد</p>'}
        </div>`;
}

document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));

function renderHall(hall) {
    const line = (label, name, cls) => `<li class="${cls}"><span>${label}</span><b>${esc(name || "لا يوجد")}</b></li>`;
    document.getElementById("hallOfFame").innerHTML = hall.length
        ? hall.map(m => `
            <article class="hall-card">
                <h3>${esc(m.month)}</h3>
                <ul>
                    ${(m.elites || []).map((n, i) => line(`👑 النخبة #${i + 1}`, n, "elite")).join("")}
                    ${line("⚡ كبير الباحثين", m.pro_winner, "pro")}
                    ${line("🔹 باحث المختبر", m.mid_winner, "mid")}
                    ${line("🧪 المتدرّب", m.beg_winner, "beg")}
                </ul>
            </article>`).join("")
        : `<p class="hall-empty">أول أبطال يُسجَّلون هنا عند نهاية هذا الموسم.</p>`;
}

loadDashboard();
