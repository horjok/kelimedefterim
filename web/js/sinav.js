// ===== Sınav sayfası (sinav.html): sekmeler, seviye, genel bakış, taktikler, puan hesaplayıcı, yol haritası, gramer =====
// Almancada dijital TestDaF, İspanyolcada DELE. İçerik sinav-data.js (EXAM_DATA), çalışma alanları sinav-practice.js.
// İngilizcede bu sayfa yoktur: lang.js ziyaretçiyi ielts.html'e gönderir (IELTS kodu ayrı ve değişmedi).
// Ortak parçalar quiz.js içinde: ieltsElement, ieltsApi, ieltsRenderQuestions (adlardaki "ielts" öneki tarihsel).
// localStorage (dile göre, langKey): "sinav:profile" { level, current, target, date, minutes, weak, madeAt },
//   "sinav:roadmap" { görev id'si: true }, "sinav:results" [ { kind, title, score, total, scale, at } ],
//   "sinav:grammar" { konu: { best, total, tries, at } }.

const EXAM = typeof EXAM_DATA === "object" ? EXAM_DATA[currentLang()] || null : null;
const EXAM_TABS = ["genel", "taktik", "yol", "gramer", "okuma", "dinleme", "yazma", "konusma"];
const EXAM_DAY = 24 * 60 * 60 * 1000;

function examRead(key, fallback) {
    try {
        let value = JSON.parse(localStorage.getItem(langKey(key)));
        return value === null || typeof value !== typeof fallback ? fallback : value;
    } catch (error) {
        return fallback;
    }
}

function examWrite(key, value) {
    try {
        localStorage.setItem(langKey(key), JSON.stringify(value));
        return true;
    } catch (error) {
        return false;  // depolama kapalı ya da dolu
    }
}

let examProfile = examRead("sinav:profile", {});
let examLevel = EXAM && EXAM.levels.some((item) => item.value === examProfile.level) ? examProfile.level : (EXAM ? EXAM.defaultLevel : "");

// Sınav dilindeki öğeyi işaretler (WCAG 3.1.2): ekran okuyucu Almanca/İspanyolca sesle okur, yazım denetimi doğru dilde çalışır
function examForeign(element) {
    element.lang = currentLang();
    return element;
}

// "Okuma · Lesen": Türkçe ad + sınav dilindeki terim (terim ayrı dil işaretli)
function examTermLine(element, turkish, term) {
    element.append(`${turkish} · `, examForeign(ieltsElement("span", "", term)));
    return element;
}

// Kontrol et'ten sonra düğme devre dışı kalınca odak kaybolmasın: sonuca taşınır ve okunur
function examFocusScore(id) {
    let score = document.getElementById(id);
    score.tabIndex = -1;
    score.focus();
}

function examLevelLabel(level) {
    let item = EXAM.levels.find((entry) => entry.value === (level || examLevel));
    return item ? item.label : String(level || "");
}

function examSkillName(skill) {
    let item = EXAM_SKILLS.find((entry) => entry.key === skill);
    return item ? item.name : skill;
}

// TestDaF ölçeği (testdaf.de): 0-4 TDN 3 altı, 5-9 TDN 3, 10-15 TDN 4, 16-20 TDN 5
function examTdn(points) {
    return points >= 16 ? "TDN 5" : points >= 10 ? "TDN 4" : points >= 5 ? "TDN 3" : "TDN 3 altı";
}

// Doğru oranından kaba puan tahmini: TestDaF 0-20, DELE 25 üzerinden (resmi çevirme tablosu değil)
function examScaled(score, total) {
    let scale = currentLang() === "de" ? 20 : 25;
    return { scale: scale, points: total ? Math.round(scale * score / total) : 0 };
}

function examScaledText(score, total) {
    let result = examScaled(score, total);
    let text = `≈ ${result.points} / ${result.scale}`;
    return currentLang() === "de" ? `${text} (${examTdn(result.points)})` : text;
}


// ----- Sekmeler ve seviye -----

// Sekme kalıbı (WAI-ARIA APG, helpers.js tabs*): seçili sekme Tab ile, diğerleri ok tuşlarıyla; paneller role="tabpanel"
function examShowTab(name) {
    if (!EXAM_TABS.includes(name)) {
        name = "genel";
    }
    let tabs = document.getElementById("examTabs");
    for (let button of tabs.querySelectorAll("button")) {
        button.setAttribute("aria-selected", button.dataset.tab === name ? "true" : "false");
    }
    tabsRove(tabs);
    tabsIntoView(tabs, document.getElementById(`examTab-${name}`));
    for (let panel of document.querySelectorAll(".exam-panel")) {
        panel.hidden = panel.dataset.panel !== name;
    }
    if (location.hash !== `#${name}`) {
        history.replaceState(null, "", `#${name}`);
    }
    if (name === "yol") {
        examRenderResults();
    }
    if (name === "gramer") {
        examGramLoad();
    }
    if (typeof examPracticeOpen === "function") {
        examPracticeOpen(name);
    }
}

function examRenderLevels() {
    let box = document.getElementById("examLevel");
    box.replaceChildren();
    for (let item of EXAM.levels) {
        let button = ieltsElement("button", "", item.label);
        button.type = "button";
        button.dataset.level = item.value;
        button.setAttribute("aria-pressed", item.value === examLevel ? "true" : "false");
        button.addEventListener("click", function () { examSetLevel(item.value); });
        box.appendChild(button);
    }
}

function examSetLevel(level) {
    examLevel = EXAM.levels.some((item) => item.value === level) ? level : EXAM.defaultLevel;
    for (let button of document.querySelectorAll("#examLevel button")) {
        button.setAttribute("aria-pressed", button.dataset.level === examLevel ? "true" : "false");
    }
    examProfile.level = examLevel;
    examWrite("sinav:profile", examProfile);
    examRenderSections();
    if (typeof examPracticeLevelChanged === "function") {
        examPracticeLevelChanged();
    }
}


// ----- Genel bakış -----

function examRenderOverview() {
    document.getElementById("examFull").textContent = EXAM.full;
    let facts = document.getElementById("examFacts");
    facts.replaceChildren(...EXAM.facts.map((line) => ieltsElement("li", "", line)));
    let scoring = document.getElementById("examScoring");
    scoring.replaceChildren(...EXAM.scoring.map((line) => ieltsElement("li", "", line)));
    document.getElementById("examSource").textContent = EXAM.source;
    document.getElementById("examCalcNote").textContent = EXAM.calcNote;
}

function examRenderSections() {
    let box = document.getElementById("examSections");
    box.replaceChildren();
    for (let section of EXAM.sections(examLevel)) {
        let card = ieltsElement("article", "panel ielts-section");
        let head = ieltsElement("div", "ielts-section-head");
        let title = ieltsElement("h3", "", examSkillName(section.skill));
        head.append(title, ieltsElement("span", "chip", section.time), ieltsElement("span", "chip", section.count));
        card.appendChild(head);
        card.appendChild(examForeign(ieltsElement("p", "exam-term", section.name || EXAM.terms[section.skill])));
        let list = ieltsElement("ul", "ielts-list");
        for (let line of section.lines) {
            list.appendChild(ieltsElement("li", "", line));
        }
        card.appendChild(list);
        let skill = EXAM_SKILLS.find((item) => item.key === section.skill);
        let link = ieltsElement("button", "mini", `${skill.name} çalış`);
        link.type = "button";
        link.addEventListener("click", function () { examShowTab(skill.tab); });
        card.appendChild(link);
        box.appendChild(card);
    }
}


// ----- Puan hesaplayıcı -----

function examRenderCalc() {
    let box = document.getElementById("examCalc");
    box.replaceChildren();
    let scale = currentLang() === "de" ? 20 : 25;
    for (let skill of EXAM_SKILLS) {
        let field = ieltsElement("label", "field");
        field.appendChild(examTermLine(ieltsElement("span"), skill.name, EXAM.terms[skill.key]));
        let select = ieltsElement("select");
        select.dataset.skill = skill.key;
        for (let points = scale; points >= 0; points--) {
            let option = ieltsElement("option", "", String(points));
            option.value = String(points);
            select.appendChild(option);
        }
        select.value = String(currentLang() === "de" ? 12 : 15);
        select.addEventListener("change", examCalcUpdate);
        field.appendChild(select);
        box.appendChild(field);
    }
    let tile = ieltsElement("div", "tile ielts-overall");
    tile.append(ieltsElement("span", "tile-label", currentLang() === "de" ? "Bölüm sonuçları" : "Sonuç (tahmin)"),
        ieltsElement("span", "tile-value", "–"), ieltsElement("span", "tile-sub", ""));
    tile.id = "examCalcResult";
    box.appendChild(tile);
    examCalcUpdate();
    tile.setAttribute("aria-live", "polite");  // ilk çizimden sonra: yalnızca seçim değişince duyurulur (WCAG 4.1.3)
}

function examCalcUpdate() {
    let points = {};
    for (let select of document.querySelectorAll("#examCalc select")) {
        points[select.dataset.skill] = Number(select.value);
    }
    let tile = document.getElementById("examCalcResult");
    let value = tile.querySelector(".tile-value");
    let sub = tile.querySelector(".tile-sub");
    if (currentLang() === "de") {
        let levels = EXAM_SKILLS.map((skill) => examTdn(points[skill.key]));
        let lowest = EXAM_SKILLS.reduce((low, skill) => Math.min(low, points[skill.key]), 20);
        value.textContent = levels.join(" · ");
        sub.textContent = `${EXAM_SKILLS.map((skill) => EXAM.terms[skill.key]).join(" · ")} — en düşük bölüm: ${examTdn(lowest)}`;
        return;
    }
    let first = points.reading + points.writing;
    let second = points.listening + points.speaking;
    let pass = first >= 30 && second >= 30;
    value.textContent = pass ? "APTO" : "NO APTO";
    value.classList.toggle("exam-pass", pass);
    value.classList.toggle("exam-fail", !pass);
    sub.textContent = `1. grup (okuma + yazma) ${first}/50 · 2. grup (dinleme + konuşma) ${second}/50 · her grupta en az 30`;
}


// ----- Taktikler -----

function examRenderTactics() {
    let box = document.getElementById("examTactics");
    box.replaceChildren();
    for (let group of EXAM.tactics) {
        let panel = ieltsElement("article", "panel");
        panel.appendChild(examTermLine(ieltsElement("h3"), examSkillName(group.skill), EXAM.terms[group.skill]));
        let grid = ieltsElement("div", "ielts-tactics");
        for (let item of group.items) {
            let card = ieltsElement("div", "ielts-tactic");
            card.appendChild(ieltsElement("h4", "", item.title));
            card.appendChild(ieltsElement("p", "", item.text));
            if (item.link) {
                let link = ieltsElement("a", "mini", `${item.linkText} →`);
                link.href = item.link;
                card.appendChild(link);
            }
            grid.appendChild(card);
        }
        panel.appendChild(grid);
        box.appendChild(panel);
    }
}


// ----- Yol haritası (Gemini'siz, sinav-data.js şablonlarından) -----

function examDateText(date) {
    return date.toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
}

function examRepeat(scale, minutes) {
    let level = minutes >= 120 ? 2 : minutes >= 60 ? 1 : 0;
    return { skill: [1, 2, 3], writing: [1, 1, 2], light: [1, 1, 2] }[scale][level];
}

// Haftalar: yaklaşık %30 Temel, %50 Beceri, %20 Deneme
function examPhasePlan(weeks) {
    if (weeks <= 1) return ["beceri"];
    if (weeks === 2) return ["beceri", "deneme"];
    let trial = Math.max(1, Math.round(weeks * 0.2));
    let base = Math.max(1, Math.round(weeks * 0.3));
    let plan = [];
    for (let week = 0; week < weeks; week++) {
        plan.push(week < base ? "temel" : week >= weeks - trial ? "deneme" : "beceri");
    }
    return plan;
}

function examBuildRoadmap(profile) {
    let today = new Date();
    today.setHours(0, 0, 0, 0);
    let exam = new Date(profile.date + "T00:00:00");
    let days = Math.round((exam - today) / EXAM_DAY);
    let weeks = Math.min(26, Math.max(1, Math.ceil(days / 7)));
    let seenOnce = new Set();
    let list = [];
    examPhasePlan(weeks).forEach(function (phaseKey, index) {
        let phase = EXAM.phases.find((item) => item.key === phaseKey);
        let tasks = [];
        for (let task of phase.tasks) {
            if (task.once) {
                if (seenOnce.has(`${phaseKey}:${task.key}`)) {
                    continue;
                }
                seenOnce.add(`${phaseKey}:${task.key}`);
            }
            let text = task.scale ? task.text.replace("{n}", examRepeat(task.scale, profile.minutes)) : task.text;
            tasks.push({ id: `w${index + 1}-${phaseKey}-${task.key}`, text: text, link: task.link });
        }
        if (profile.weak && EXAM.weakTasks[profile.weak]) {
            tasks.push({ id: `w${index + 1}-weak`, text: EXAM.weakTasks[profile.weak].text, link: EXAM.weakTasks[profile.weak].link });
        }
        let start = new Date(today.getTime() + index * 7 * EXAM_DAY);
        let end = new Date(Math.min(start.getTime() + 6 * EXAM_DAY, exam.getTime() - EXAM_DAY));
        list.push({ number: index + 1, phase: phase, start: start, end: end, tasks: tasks });
    });
    return { days: days, weeks: weeks, shown: list, hours: Math.round(days * profile.minutes / 60) };
}

function examLevelText(list, value) {
    let item = list.find((entry) => entry.value === value);
    return item ? item.label : "–";
}

// Hedef ile süre arasındaki denge hakkında dürüst bir not (kesin kural yok; süre vaadi verilmez)
function examRealityNote(profile, plan) {
    let gap = profile.target - profile.current;
    if (gap <= 0) {
        return "Hedefin şu anki seviyenle aynı ya da daha düşük: plan seviyeni korumaya ve sınav biçimine alışmaya yönelik.";
    }
    if (plan.weeks < gap * 8) {
        return `Dikkat: ${plan.weeks} haftada ${gap} seviye yükselmek iddialı bir hedef. Seviye atlamanın kesin bir süresi yoktur, ama çoğu aday için bir seviye bile aylarca düzenli çalışma ister. Sınav tarihini ertelemeyi ya da günlük süreyi artırmayı düşün; plan yine de en verimli sırayı izler.`;
    }
    return `${plan.weeks} haftada bu hedef için düzenli çalışırsan makul bir plan. Başarının garantisi yoktur; her iki haftada bir okuma ve yazma sonuçlarına bakıp planı güncelle.`;
}

function examRenderRoadmap() {
    let summary = document.getElementById("examRoadmapSummary");
    let weeksBox = document.getElementById("examRoadmapWeeks");
    summary.replaceChildren();
    weeksBox.replaceChildren();
    let profile = examProfile;
    if (!profile.date || typeof profile.target !== "number") {
        return;
    }
    let plan = examBuildRoadmap(profile);
    let checked = examRead("sinav:roadmap", {});

    let tiles = ieltsElement("div", "tiles");
    let done = plan.shown.reduce((sum, week) => sum + week.tasks.filter((task) => checked[task.id]).length, 0);
    let total = plan.shown.reduce((sum, week) => sum + week.tasks.length, 0);
    for (let [label, value, sub] of [
        ["Hedef", examLevelText(EXAM.targetLevels, profile.target), `şu an ${examLevelText(EXAM.currentLevels, profile.current)}`],
        ["Sınava kalan", plan.days > 0 ? `${plan.days} gün` : "geçti", plan.days > 0 ? `${plan.weeks} hafta` : "yeni tarih gir"],
        ["Toplam çalışma", `${plan.hours} saat`, `günde ${profile.minutes} dk`],
        ["Tamamlanan", `${done} / ${total}`, "görev"]
    ]) {
        let tile = ieltsElement("div", "tile");
        tile.append(ieltsElement("span", "tile-label", label), ieltsElement("span", "tile-value", value), ieltsElement("span", "tile-sub", sub));
        tiles.appendChild(tile);
    }
    summary.appendChild(tiles);
    if (plan.days <= 0) {
        summary.appendChild(ieltsElement("p", "error", "Sınav tarihi geçmiş ya da bugün. Yukarıdan yeni bir tarih gir."));
        return;
    }
    summary.appendChild(ieltsElement("p", "ielts-note", examRealityNote(profile, plan)));

    let today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let week of plan.shown) {
        let card = ieltsElement("details", "panel ielts-week");
        card.open = today >= week.start && today <= week.end;
        let head = ieltsElement("summary");
        let weekDone = week.tasks.filter((task) => checked[task.id]).length;
        head.append(
            ieltsElement("span", "ielts-week-title", `${week.number}. hafta`),
            ieltsElement("span", `chip ielts-phase-${week.phase.key}`, week.phase.name),
            ieltsElement("span", "saved-video-count", `${examDateText(week.start)} – ${examDateText(week.end)} · ${weekDone}/${week.tasks.length}`)
        );
        card.appendChild(head);
        card.appendChild(ieltsElement("p", "lab-note", week.phase.goal));
        let list = ieltsElement("ul", "ielts-list ielts-checks");
        for (let task of week.tasks) {
            let row = ieltsElement("li");
            let label = ieltsElement("label", "check");
            let box = ieltsElement("input");
            box.type = "checkbox";
            box.checked = Boolean(checked[task.id]);
            box.addEventListener("change", function () {
                let state = examRead("sinav:roadmap", {});
                if (box.checked) {
                    state[task.id] = true;
                } else {
                    delete state[task.id];
                }
                examWrite("sinav:roadmap", state);
                examRenderRoadmap();
            });
            label.append(box, ieltsElement("span", "", task.text));
            row.appendChild(label);
            if (task.link) {
                let link = ieltsElement("a", "mini", "Aç →");
                link.href = task.link;
                if (task.link.startsWith("sinav.html#")) {
                    link.addEventListener("click", function (event) {
                        event.preventDefault();
                        examShowTab(task.link.split("#")[1]);
                        window.scrollTo({ top: 0 });
                    });
                }
                row.appendChild(link);
            }
            list.appendChild(row);
        }
        card.appendChild(list);
        weeksBox.appendChild(card);
    }
}

function examFillSelect(select, items, chosen) {
    select.replaceChildren();
    for (let item of items) {
        let option = ieltsElement("option", "", item.label);
        option.value = String(item.value);
        option.selected = item.value === chosen;
        select.appendChild(option);
    }
}

function examFillRoadmapForm() {
    examFillSelect(document.getElementById("examRoadmapCurrent"), EXAM.currentLevels,
        typeof examProfile.current === "number" ? examProfile.current : 1);
    examFillSelect(document.getElementById("examRoadmapTarget"), EXAM.targetLevels,
        typeof examProfile.target === "number" ? examProfile.target : 2);
    if (examProfile.date) {
        document.getElementById("examRoadmapDate").value = examProfile.date;
    }
    if (examProfile.minutes) {
        document.getElementById("examRoadmapMinutes").value = String(examProfile.minutes);
    }
    document.getElementById("examRoadmapWeak").value = examProfile.weak || "";
    document.getElementById("examRoadmapDate").min = new Date(Date.now() + EXAM_DAY).toISOString().slice(0, 10);
}

function examRoadmapSubmit(event) {
    event.preventDefault();
    let message = document.getElementById("examRoadmapMessage");
    let dateInput = document.getElementById("examRoadmapDate");
    let date = dateInput.value;
    message.className = "error";
    let today = new Date();
    today.setHours(0, 0, 0, 0);
    let problem = !date ? "Sınav tarihini seç." : new Date(date + "T00:00:00") <= today ? "Sınav tarihi bugünden sonra olmalı." : "";
    if (problem) {
        message.textContent = problem;
        dateInput.setAttribute("aria-invalid", "true");  // hata alana bağlı: aria-describedby="examRoadmapMessage"
        dateInput.focus();
        return;
    }
    dateInput.removeAttribute("aria-invalid");
    let previous = examProfile.date;
    let ticked = Object.values(examRead("sinav:roadmap", {})).filter(Boolean).length;
    if (previous && previous !== date && ticked &&
        !window.confirm(`Sınav tarihi değişince haftalar kayar ve işaretlediğin ${ticked} görevin işareti silinir. Devam edilsin mi?`)) {
        message.className = "";
        message.textContent = "Yol haritası değişmedi; işaretlerin duruyor.";
        return;
    }
    let target = Number(document.getElementById("examRoadmapTarget").value);
    examProfile = {
        ...examProfile,
        current: Number(document.getElementById("examRoadmapCurrent").value),
        target: target,
        date: date,
        minutes: Number(document.getElementById("examRoadmapMinutes").value),
        weak: document.getElementById("examRoadmapWeak").value,
        madeAt: Date.now()
    };
    if (previous && previous !== date) {
        examWrite("sinav:roadmap", {});  // tarih değişince haftalar kayar
    }
    if (!examWrite("sinav:profile", examProfile)) {
        message.textContent = "Kaydedilemedi: tarayıcı depolaması kapalı ya da dolu.";
        return;
    }
    message.className = "ok";
    message.textContent = "Yol haritan hazır. Görevleri bitirdikçe işaretle.";
    // Hedef seviye alıştırma seviyesini de belirler (DELE'de B1/B2/C1, TestDaF'ta hedef TDN)
    examSetLevel(EXAM.levelForTarget[target] || EXAM.defaultLevel);
    examRenderRoadmap();
}


// ----- Çalışma geçmişi (sinav-practice.js yazar) -----

function examAddResult(result) {
    let list = examRead("sinav:results", []);
    list.unshift({ ...result, level: examLevel, at: Date.now() });
    examWrite("sinav:results", list.slice(0, 40));
}

function examRenderResults() {
    let box = document.getElementById("examResults");
    let list = examRead("sinav:results", []);
    box.replaceChildren();
    if (list.length === 0) {
        box.appendChild(ieltsElement("p", "saved-empty", "Henüz çalışma yok. Okuma, Dinleme ya da Yazma sekmesinde bir set bitirince burada görünür."));
        return;
    }
    let names = { reading: "Okuma", listening: "Dinleme", writing: "Yazma", grammar: "Gramer" };
    for (let item of list.slice(0, 12)) {
        let row = ieltsElement("div", "today-video");
        let level = item.level ? ` · ${examLevelLabel(item.level)}` : "";
        row.appendChild(ieltsElement("span", "today-video-title", `${names[item.kind] || item.kind}${level} · ${item.title || ""}`));
        let score = item.kind === "writing"
            ? `tahmini ${item.score} / ${item.total}${currentLang() === "de" ? ` (${examTdn(item.score)})` : ""}`
            : `${item.score} / ${item.total}`;
        row.appendChild(ieltsElement("span", "saved-video-count", `${score} · ${examDateText(new Date(item.at))}`));
        box.appendChild(row);
    }
}


// ----- Gramer tekrarı: müfredattaki konular (web/data/gramer-<dil>.json), alıştırma /api/lesson/quiz -----

let examGramTopics = null;   // anahtar → müfredat konusu
let examGramOpenKey = "";
let examGramQuiz = null;
let examGramLoading = null;

function examGramLoad() {
    if (examGramLoading) {
        return examGramLoading;
    }
    examGramLoading = fetch(EXAM.grammarFile).then((response) => response.json()).then(function (data) {
        examGramTopics = {};
        for (let category of data.categories || []) {
            for (let topic of category.topics || []) {
                examGramTopics[topic.key] = topic;
            }
        }
        examGramRenderTopics();
    }).catch(function () {
        examGramLoading = null;
        document.getElementById("examGramTopics").replaceChildren(ieltsElement("p", "error", "Konu listesi yüklenemedi. Sayfayı yenile."));
    });
    return examGramLoading;
}

function examGramRenderTopics() {
    let box = document.getElementById("examGramTopics");
    let progress = examRead("sinav:grammar", {});
    box.replaceChildren();
    for (let item of EXAM.grammar) {
        let topic = examGramTopics[item.key];
        if (!topic) {
            continue;
        }
        let card = ieltsElement("button", "ielts-gram-card");
        card.type = "button";
        card.setAttribute("aria-pressed", examGramOpenKey === item.key ? "true" : "false");
        card.append(ieltsElement("span", "ielts-gram-title", topic.tr), examForeign(ieltsElement("span", "ielts-gram-en", topic.name || topic.en || "")));
        let done = progress[item.key];
        if (done) {
            card.appendChild(ieltsElement("span", done.best === done.total ? "chip status-learned" : "chip status-learning", `en iyi ${done.best} / ${done.total}`));
        } else {
            card.appendChild(ieltsElement("span", `chip gr-level-${topic.level}`, topic.level));
        }
        card.addEventListener("click", function () { examGramOpen(item.key); });
        box.appendChild(card);
    }
}

function examGramOpen(key) {
    let topic = examGramTopics && examGramTopics[key];
    let item = EXAM.grammar.find((entry) => entry.key === key);
    if (!topic || !item) {
        return;
    }
    examGramOpenKey = key;
    examGramQuiz = null;
    examGramRenderTopics();
    let box = document.getElementById("examGramDetail");
    box.hidden = false;
    box.replaceChildren();
    let head = ieltsElement("div", "ielts-section-head");
    head.append(ieltsElement("h3", "", topic.tr), examForeign(ieltsElement("span", "chip", topic.name || "")),ieltsElement("span", `chip gr-level-${topic.level}`, topic.level));
    box.appendChild(head);
    box.appendChild(ieltsElement("p", "ielts-note", `${EXAM.name} için neden önemli: ${item.why}`));
    if (topic.pattern) {
        box.appendChild(ieltsElement("p", "grammar-pattern", topic.pattern));
    }
    box.appendChild(ieltsElement("p", "", topic.summary || topic.use || ""));
    if (Array.isArray(topic.examples) && topic.examples.length) {
        box.appendChild(ieltsElement("h4", "dict-subtitle", "Örnekler"));
        let list = ieltsElement("ul", "ielts-list");
        for (let example of topic.examples) {
            let row = ieltsElement("li");
            row.append(examForeign(ieltsElement("b", "", example.text || example.en || "")), ` — ${example.tr || ""}`);
            list.appendChild(row);
        }
        box.appendChild(list);
    }
    document.getElementById("examGramPractice").hidden = false;
    document.getElementById("examGramBody").hidden = true;
    document.getElementById("examGramLesson").href = `gramer.html#${encodeURIComponent(key)}`;
    document.getElementById("examGramNew").textContent = "Alıştırma üret";
    examStatus("examGramStatus", "");
    box.scrollIntoView({ behavior: "smooth", block: "start" });
}

function examGramNewQuiz() {
    let key = examGramOpenKey;
    if (!key) {
        return;
    }
    let button = document.getElementById("examGramNew");
    button.disabled = true;
    examStatus("examGramStatus", "Alıştırma üretiliyor… Genelde 3-10 saniye.");
    ieltsApi("/api/lesson/quiz", { topic: key })
        .then(function (set) {
            if (key !== examGramOpenKey) {
                return;
            }
            document.getElementById("examGramBody").hidden = false;
            document.getElementById("examGramScore").textContent = "";
            document.getElementById("examGramCheck").disabled = false;
            examGramQuiz = ieltsRenderQuestions(document.getElementById("examGramQuestions"), set.questions, null, { lang: currentLang() });
            button.textContent = "Yeni alıştırma üret";
            examStatus("examGramStatus", `${set.questions.length} soru · ${set.level} seviyesi. Yapay zekâ üretimidir, hata içerebilir.`);
        })
        .catch(function (error) { examStatus("examGramStatus", error.message, "error"); })
        .finally(function () { button.disabled = false; });
}

function examGramCheck() {
    if (!examGramQuiz || !examGramOpenKey) {
        return;
    }
    let result = examGramQuiz.check();
    document.getElementById("examGramCheck").disabled = true;
    document.getElementById("examGramScore").textContent = `${result.score} / ${result.total} doğru`;
    examFocusScore("examGramScore");
    let progress = examRead("sinav:grammar", {});
    let old = progress[examGramOpenKey] || {};
    let better = !old.total || result.score / result.total > old.best / old.total;
    progress[examGramOpenKey] = {
        best: better ? result.score : old.best, total: better ? result.total : old.total,
        tries: (old.tries || 0) + 1, at: Date.now()
    };
    examWrite("sinav:grammar", progress);
    examGramRenderTopics();
    let topic = examGramTopics[examGramOpenKey];
    examAddResult({ kind: "grammar", title: topic ? topic.tr : examGramOpenKey, score: result.score, total: result.total });
}

function examStatus(id, text, className) {
    let status = document.getElementById(id);
    status.textContent = text;
    status.className = className ? `transcript-hint ${className}` : "transcript-hint";
}


// ----- Başlangıç -----

function examInit() {
    document.title = `${EXAM.name} · Kelime Defteri`;
    document.getElementById("examTitle").textContent = EXAM.name;
    document.getElementById("examHint").textContent = EXAM.hint;
    document.getElementById("examLevelLabel").textContent = EXAM.levelLabel;
    for (let button of document.querySelectorAll("#examTabs button")) {
        button.addEventListener("click", function () { examShowTab(button.dataset.tab); });
    }
    let tabs = document.getElementById("examTabs");
    tabsKeyboard(tabs, function (tab) { examShowTab(tab.dataset.tab); });
    tabsWatchEdges(tabs);
    document.getElementById("examRoadmapForm").addEventListener("submit", examRoadmapSubmit);
    document.getElementById("examGramNew").addEventListener("click", examGramNewQuiz);
    document.getElementById("examGramCheck").addEventListener("click", examGramCheck);
    window.addEventListener("hashchange", function () {
        let name = location.hash.slice(1);
        if (EXAM_TABS.includes(name)) {
            examShowTab(name);
        }
    });
    examRenderLevels();
    examRenderOverview();
    examRenderSections();
    examRenderCalc();
    examRenderTactics();
    examFillRoadmapForm();
    examRenderRoadmap();
    // Sekme, sinav-practice.js yüklendikten sonra açılır (o dosyanın sonunda)
}

if (EXAM) {
    examInit();
}
