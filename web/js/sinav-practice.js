// ===== Sınav sayfası çalışma alanları: Okuma, Dinleme, Yazma, Konuşma (sinav.html) =====
// sinav.js'ten sonra yüklenir (EXAM, examLevel, examAddResult, examStatus, examScaledText, examTdn oradan).
// Sunucu: /api/exam/* (backend/exams.py). Sorular quiz.js ieltsRenderQuestions ile çizilir (yalnızca choice ve gap).
// localStorage (dile göre, langKey): "sinav:writing:draft" { task, data, text }.

const EXAM_READING_SECONDS = 20 * 60;
const EXAM_REVIEW_MIN_WORDS = 40;  // backend/exams.py review_writing ile aynı alt sınır
const EXAM_CHART_COLORS = ["--primary", "--accent", "--aspect-perfect", "--error"];

function examClock(seconds) {
    let total = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Geri sayım: { start(), stop(), reset(saniye), running, left }
function examTimer(element, seconds, onEnd) {
    let timer = { running: false, left: seconds, total: seconds, handle: 0, endAt: 0 };
    function paint() {
        element.textContent = examClock(timer.left);
        // role="timer" + data-label: ekran okuyucu "Okuma süresi: 19:45" der (canlı bölge değil, her saniye konuşmaz)
        if (element.dataset.label) {
            element.setAttribute("aria-label", `${element.dataset.label}: ${examClock(timer.left)}`);
        }
        // Son dakika (kısa sürelerde son çeyrek) turuncu; kırmızı yalnızca gerçekten dolmuş bir süre için
        element.classList.toggle("ending", timer.left <= Math.min(60, timer.total / 4) && timer.left > 0);
        element.classList.toggle("ended", timer.left <= 0 && timer.total > 0);
    }
    timer.stop = function () {
        clearInterval(timer.handle);
        timer.running = false;
    };
    timer.start = function () {
        if (timer.running || timer.left <= 0) {
            return;
        }
        timer.running = true;
        timer.endAt = Date.now() + timer.left * 1000;
        timer.handle = setInterval(function () {
            timer.left = (timer.endAt - Date.now()) / 1000;  // sekme arka plandayken de doğru kalsın
            paint();
            if (timer.left <= 0) {
                timer.stop();
                if (onEnd) {
                    onEnd();
                }
            }
        }, 250);
    };
    timer.reset = function (value) {
        timer.stop();
        timer.left = value;
        timer.total = value;
        paint();
    };
    paint();
    return timer;
}

function examFillSets(selectId, kind) {
    return ieltsApi(`/api/exam/sets?kind=${kind}`).then(function (data) {
        let select = document.getElementById(selectId);
        select.replaceChildren(ieltsElement("option", "", data.sets.length ? "Seç…" : "Henüz yok"));
        select.firstChild.value = "";
        for (let item of data.sets) {
            let date = new Date(item.created * 1000).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
            let level = item.level ? `${examLevelLabel(item.level)}, ` : "";
            let option = ieltsElement("option", "", `${item.title.slice(0, 50)} (${level}${item.count} soru, ${date})`);
            option.value = item.id;
            select.appendChild(option);
        }
    }).catch(function () { /* liste gelmezse seçim boş kalır */ });
}

// Her sorunun başına görev türü etiketi (Multiple-Choice, Lückentext, Selección múltiple…)
function examLabelTasks(container, questions) {
    container.querySelectorAll(".ielts-question").forEach(function (box, index) {
        let question = questions[index];
        if (question && question.task) {
            box.prepend(examForeign(ieltsElement("span", "chip exam-task", question.task)));
        }
    });
}


// ===== Okuma =====

let examReadingSet = null;
let examReadingQuiz = null;
let examReadingTimer = examTimer(document.getElementById("examReadingTimer"), EXAM_READING_SECONDS, function () {
    examStatus("examReadingStatus", "Süre doldu. İstersen bitirip kontrol et.", "error");
});

function examReadingShow(set) {
    examReadingSet = set;
    document.getElementById("examReadingBody").hidden = false;
    document.getElementById("examReadingScore").textContent = "";
    document.getElementById("examReadingCheck").disabled = false;
    let passage = examForeign(document.getElementById("examReadingPassage"));
    passage.replaceChildren(ieltsElement("h3", "", set.title));
    set.paragraphs.forEach(function (text, index) {
        let paragraph = ieltsElement("p", "ielts-paragraph");
        paragraph.id = `examParagraph${index + 1}`;
        paragraph.append(ieltsElement("b", "ielts-letter", IELTS_LETTERS[index] || String(index + 1)), text);
        passage.appendChild(paragraph);
    });
    examReadingQuiz = ieltsRenderQuestions(document.getElementById("examReadingQuestions"), set.questions, function (question) {
        let box = ieltsElement("div", "exam-extra");
        if (question.paragraph) {
            let button = ieltsElement("button", "mini", `Kanıt: ${IELTS_LETTERS[question.paragraph - 1]} paragrafı`);
            button.type = "button";
            button.addEventListener("click", function () {
                let target = document.getElementById(`examParagraph${question.paragraph}`);
                target.scrollIntoView({ behavior: "smooth", block: "center" });
                target.classList.add("flash");
                setTimeout(function () { target.classList.remove("flash"); }, 1800);
            });
            box.appendChild(button);
        }
        return box.childNodes.length ? box : null;
    }, { lang: currentLang() });
    examLabelTasks(document.getElementById("examReadingQuestions"), set.questions);
    document.getElementById("examReadingTimer").hidden = false;
    examReadingTimer.reset(EXAM_READING_SECONDS);
    examReadingTimer.start();
    let words = set.paragraphs.join(" ").split(/\s+/).length;
    examStatus("examReadingStatus", `${examLevelLabel(set.level)} · ${words} kelimelik metin, ${set.questions.length} soru. Süre başladı.`);
}

function examReadingNew() {
    let button = document.getElementById("examReadingNew");
    button.disabled = true;
    examStatus("examReadingStatus", "Metin ve sorular üretiliyor… Genelde 5-20 saniye.");
    ieltsApi("/api/exam/reading", { level: examLevel })
        .then(function (set) {
            examReadingShow(set);
            examFillSets("examReadingOld", "reading");
        })
        .catch(function (error) { examStatus("examReadingStatus", error.message, "error"); })
        .finally(function () { button.disabled = false; });
}

document.getElementById("examReadingNew").addEventListener("click", examReadingNew);
document.getElementById("examReadingOld").addEventListener("change", function (event) {
    if (!event.target.value) {
        return;
    }
    ieltsApi(`/api/exam/set?kind=reading&id=${encodeURIComponent(event.target.value)}`)
        .then(examReadingShow)
        .catch(function (error) { examStatus("examReadingStatus", error.message, "error"); });
});
document.getElementById("examReadingCheck").addEventListener("click", function () {
    if (!examReadingQuiz) {
        return;
    }
    examReadingTimer.stop();
    let result = examReadingQuiz.check();
    document.getElementById("examReadingCheck").disabled = true;
    document.getElementById("examReadingScore").textContent =
        `${result.score} / ${result.total} doğru · kaba tahmin ${examScaledText(result.score, result.total)}`;
    examFocusScore("examReadingScore");
    examAddResult({ kind: "reading", title: examReadingSet.title, score: result.score, total: result.total });
});


// ===== Dinleme =====

let examListeningSet = null;
let examListeningQuiz = null;
let examListeningPlayer = null;
let examYouTubeResolve;
let examYouTubeReady = new Promise(function (resolve) { examYouTubeResolve = resolve; });
function onYouTubeIframeAPIReady() {  // iframe_api yüklenince bu adı çağırır (bu sayfada ielts-practice.js yok)
    examYouTubeResolve();
}

function examListeningShow(set) {
    examListeningSet = set;
    document.getElementById("examListeningBody").hidden = false;
    document.getElementById("examListeningScore").textContent = "";
    document.getElementById("examListeningCheck").disabled = false;
    document.getElementById("examListeningCover").textContent = set.covered < set.total
        ? `Sorular videonun baştaki bölümünden (ilk ${set.covered} cümle): ${set.title}`
        : set.title;
    examYouTubeReady.then(function () {
        if (examListeningPlayer && typeof examListeningPlayer.cueVideoById === "function") {
            examListeningPlayer.cueVideoById(set.videoId);
        } else {
            examListeningPlayer = new YT.Player("examListeningPlayer", { videoId: set.videoId, playerVars: { rel: 0, playsinline: 1 } });
        }
    });
    examListeningQuiz = ieltsRenderQuestions(document.getElementById("examListeningQuestions"), set.questions, function (question) {
        let box = ieltsElement("div", "exam-extra");
        let heard = ieltsElement("p", "ielts-heard");
        let link = ieltsElement("a", "mini", "▶ Videoda dinle");
        link.href = `video.html?v=${encodeURIComponent(set.videoId)}&t=${Math.floor(question.start)}`;
        link.target = "_blank";
        link.rel = "noopener";
        heard.append("Duyulan: ", examForeign(ieltsElement("i", "", question.heard)), " ", link);
        box.appendChild(heard);
        return box;
    }, { lang: currentLang() });
    examLabelTasks(document.getElementById("examListeningQuestions"), set.questions);
    examStatus("examListeningStatus", `${examLevelLabel(set.level)} · ${set.questions.length} soru hazır. Videoyu başlat ve dinlerken cevapla.`);
}

function examListeningNew() {
    let video = document.getElementById("examListeningVideo").value;
    if (!video) {
        examStatus("examListeningStatus", "Önce bir video seç. Liste boşsa Video sayfasında bu dilde bir video aç.", "error");
        return;
    }
    let button = document.getElementById("examListeningNew");
    button.disabled = true;
    examStatus("examListeningStatus", "Sorular üretiliyor… Genelde 5-20 saniye.");
    ieltsApi("/api/exam/listening", { url: video, level: examLevel })
        .then(function (set) {
            examListeningShow(set);
            examFillSets("examListeningOld", "listening");
        })
        .catch(function (error) { examStatus("examListeningStatus", error.message, "error"); })
        .finally(function () { button.disabled = false; });
}

function examListeningFillVideos() {
    return ieltsApi("/api/exam/videos").then(function (data) {
        let select = document.getElementById("examListeningVideo");
        select.replaceChildren(ieltsElement("option", "", data.videos.length ? "Seç…" : "Henüz video yok"));
        select.firstChild.value = "";
        for (let video of data.videos) {
            let option = ieltsElement("option", "", `${(video.title || video.videoId).slice(0, 60)} (${video.lines} cümle)`);
            option.value = video.videoId;
            select.appendChild(option);
        }
    }).catch(function () { /* liste gelmezse seçim boş kalır */ });
}

document.getElementById("examListeningNew").addEventListener("click", examListeningNew);
document.getElementById("examListeningOld").addEventListener("change", function (event) {
    if (!event.target.value) {
        return;
    }
    ieltsApi(`/api/exam/set?kind=listening&id=${encodeURIComponent(event.target.value)}`)
        .then(examListeningShow)
        .catch(function (error) { examStatus("examListeningStatus", error.message, "error"); });
});
document.getElementById("examListeningCheck").addEventListener("click", function () {
    if (!examListeningQuiz) {
        return;
    }
    let result = examListeningQuiz.check();
    document.getElementById("examListeningCheck").disabled = true;
    document.getElementById("examListeningScore").textContent =
        `${result.score} / ${result.total} doğru · kaba tahmin ${examScaledText(result.score, result.total)}`;
    examFocusScore("examListeningScore");
    examAddResult({ kind: "listening", title: examListeningSet.title, score: result.score, total: result.total });
});


// ===== Yazma =====

let examWritingTaskNo = 1;
let examWritingData = null;  // sunucudan gelen görev
let examWritingTimer = examTimer(document.getElementById("examWritingTimer"), 30 * 60, function () {
    document.getElementById("examWritingTimerToggle").textContent = "Süreyi sıfırla";
    examStatus("examWritingStatus", "Süre doldu.", "error");
});

// Görev bilgisi gelmeden de sınırlar görünsün: sunucudaki writing_spec ile aynı sayılar
const EXAM_WRITING_LIMITS = {
    de: { 1:{ min: 200, max: 0, minutes: 35 }, 2: { min: 100, max: 150, minutes: 25 } },
    es: {
        B1: { 1: { min: 100, max: 120, minutes: 30 }, 2: { min: 130, max: 150, minutes: 30 } },
        B2: { 1: { min: 150, max: 180, minutes: 40 }, 2: { min: 150, max: 180, minutes: 40 } },
        C1: { 1: { min: 220, max: 250, minutes: 40 }, 2: { min: 220, max: 250, minutes: 40 } }
    }
};

function examWritingLimits() {
    if (examWritingData && examWritingData.task === examWritingTaskNo) {
        return examWritingData;
    }
    let table = EXAM_WRITING_LIMITS[currentLang()] || {};
    return (currentLang() === "es" ? (table[examLevel] || table.B2)[examWritingTaskNo] : table[examWritingTaskNo]) || { min: 0, max: 0, minutes: 30 };
}

function examSvg(tag, attributes, text) {
    let element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (let name in attributes) {
        element.setAttribute(name, attributes[name]);
    }
    if (text !== undefined) {
        element.textContent = text;
    }
    return element;
}

function examColor(index) {
    return `var(${EXAM_CHART_COLORS[index % EXAM_CHART_COLORS.length]})`;
}

// Görev grafiği: gruplu çubuk ya da çizgi (basit SVG) + altında veri tablosu
function examChart(chart) {
    let box = ieltsElement("figure", "ielts-chart");
    box.appendChild(ieltsElement("figcaption", "", chart.unit ? `${chart.title} (${chart.unit})` : chart.title));
    let width = 560, height = 260, left = 44, right = 12, top = 12, bottom = 34;
    let plotW = width - left - right, plotH = height - top - bottom;
    let max = Math.max(1, ...chart.series.flatMap((series) => series.values));
    let step = Math.pow(10, Math.floor(Math.log10(max)));
    let ticks = Math.ceil(max / step) <= 3 ? step / 2 : step;
    let ceiling = Math.ceil(max / ticks) * ticks;
    let svg = examSvg("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": chart.title });
    for (let value = 0; value <= ceiling + 1e-9; value += ticks) {
        let y = top + plotH - (value / ceiling) * plotH;
        let line = examSvg("line", { x1: left, x2: width - right, y1: y, y2: y, "stroke-width": 1 });
        line.style.stroke = "var(--rule)";
        svg.appendChild(line);
        let label = examSvg("text", { x: left - 6, y: y + 4, "text-anchor": "end", "font-size": 11 }, String(Math.round(value * 100) / 100));
        label.style.fill = "var(--ink-soft)";
        svg.appendChild(label);
    }
    let band = plotW / chart.labels.length;
    chart.labels.forEach(function (label, index) {
        let text = examSvg("text", { x: left + band * (index + 0.5), y: height - 12, "text-anchor": "middle", "font-size": 12 }, label);
        text.style.fill = "var(--ink)";
        svg.appendChild(text);
    });
    chart.series.forEach(function (series, seriesIndex) {
        let color = examColor(seriesIndex);
        if (chart.type === "line") {
            let points = series.values.map((value, index) => `${left + band * (index + 0.5)},${top + plotH - (value / ceiling) * plotH}`);
            let line = examSvg("polyline", { points: points.join(" "), fill: "none", "stroke-width": 3 });
            line.style.stroke = color;
            svg.appendChild(line);
            for (let point of points) {
                let [x, y] = point.split(",");
                let dot = examSvg("circle", { cx: x, cy: y, r: 4 });
                dot.style.fill = color;
                svg.appendChild(dot);
            }
        } else {
            let barW = (band * 0.76) / chart.series.length;
            series.values.forEach(function (value, index) {
                let barH = (value / ceiling) * plotH;
                let rect = examSvg("rect", {
                    x: left + band * index + band * 0.12 + barW * seriesIndex, y: top + plotH - barH,
                    width: Math.max(2, barW - 2), height: barH, rx: 3
                });
                rect.style.fill = color;
                svg.appendChild(rect);
            });
        }
    });
    box.appendChild(svg);

    let table = ieltsElement("table", "ielts-data");
    let headRow = ieltsElement("tr");
    headRow.appendChild(ieltsElement("th", "", ""));
    for (let label of chart.labels) {
        headRow.appendChild(ieltsElement("th", "", label));
    }
    table.appendChild(headRow);
    chart.series.forEach(function (series, seriesIndex) {
        let row = ieltsElement("tr");
        let name = ieltsElement("th", "", series.name);
        name.style.color = examColor(seriesIndex);
        row.appendChild(name);
        for (let value of series.values) {
            row.appendChild(ieltsElement("td", "", String(value)));
        }
        table.appendChild(row);
    });
    box.appendChild(table);
    return box;
}

// Değerlendirmeye gönderilecek görev metni (kaynak metin, grafik verisi ve maddeler dahil)
function examWritingPromptText() {
    if (!examWritingData) {
        return "";
    }
    let data = examWritingData;
    let parts = [data.title, data.situation, data.points.map((point) => `- ${point}`).join("\n")];
    if (data.source) {
        parts.push(`Text: ${data.source}`);
    }
    if (data.chart) {
        let chart = data.chart;
        parts.push(`Chart: ${chart.title} (${chart.unit}). Labels: ${chart.labels.join(", ")}. ` +
            chart.series.map((series) => `${series.name}: ${series.values.join(", ")}`).join(". "));
    }
    return parts.filter(Boolean).join("\n");
}

function examWritingLimitText(limits) {
    if (!limits.min) {
        return "";
    }
    return limits.max ? `${limits.min}–${limits.max} kelime` : `en az ${limits.min} kelime`;
}

function examWritingRenderPrompt() {
    let box = document.getElementById("examWritingPrompt");
    box.replaceChildren();
    box.hidden = !examWritingData;
    if (!examWritingData) {
        return;
    }
    let data = examWritingData;
    let label = ieltsElement("span", "preview-label", `${EXAM.terms.writing} · ${currentLang() === "de" ? "Aufgabe" : "Tarea"} ${data.task} · ${examLevelLabel(data.level)}`);
    label.lang = currentLang();  // büyük harfe çevirme Türkçe kuralla yapılmasın (SCHREİBEN değil SCHREIBEN)
    box.appendChild(label);
    if (data.title) {
        box.appendChild(examForeign(ieltsElement("h3", "", data.title)));
    }
    box.appendChild(examForeign(ieltsElement("p", "ielts-prompt-text", data.situation)));
    if (data.source) {
        box.appendChild(examForeign(ieltsElement("p", "exam-source", data.source)));
    }
    if (data.chart) {
        box.appendChild(examForeign(examChart(data.chart)));
    }
    let list = examForeign(ieltsElement("ul", "ielts-list"));
    for (let point of data.points) {
        list.appendChild(ieltsElement("li", "", point));
    }
    box.appendChild(list);
    if (data.tr) {
        box.appendChild(ieltsElement("p", "lab-note", `Türkçesi: ${data.tr}`));
    }
    box.appendChild(ieltsElement("p", "lab-note", `${examWritingLimitText(data)} · önerilen süre ${data.minutes} dakika.`));
}

function examWritingCount() {
    let words = document.getElementById("examWritingEssay").value.trim().split(/\s+/).filter(Boolean).length;
    let limits = examWritingLimits();
    let label = document.getElementById("examWritingWords");
    let limitText = examWritingLimitText(limits);
    label.textContent = limitText ? `${words} kelime · ${limitText}` : `${words} kelime`;
    label.classList.toggle("enough", words >= limits.min && (!limits.max || words <= limits.max + 10));
    return words;
}

function examWritingSaveDraft() {
    examWrite("sinav:writing:draft", { task: examWritingTaskNo, data: examWritingData, text: document.getElementById("examWritingEssay").value });
}

function examWritingResetTimer() {
    examWritingTimer.reset(examWritingLimits().minutes * 60);
    document.getElementById("examWritingTimerToggle").textContent = "Süreyi başlat";
}

function examWritingSetTask(task, keepData) {
    examWritingTaskNo = task === 2 ? 2 : 1;
    for (let button of document.querySelectorAll("#examWritingTask button")) {
        button.setAttribute("aria-pressed", Number(button.dataset.task) === examWritingTaskNo ? "true" : "false");
    }
    if (!keepData) {
        examWritingData = null;
        document.getElementById("examWritingResult").hidden = true;
    }
    examWritingResetTimer();
    examWritingRenderPrompt();
    examWritingCount();
}

function examWritingNew() {
    let button = document.getElementById("examWritingNew");
    button.disabled = true;
    examStatus("examWritingStatus", "Görev üretiliyor…");
    ieltsApi("/api/exam/writing-task", { level: examLevel, task: examWritingTaskNo })
        .then(function (data) {
            examWritingData = data;
            document.getElementById("examWritingEssay").value = "";
            document.getElementById("examWritingResult").hidden = true;
            examWritingRenderPrompt();
            examWritingCount();
            examWritingSaveDraft();
            examWritingResetTimer();
            examStatus("examWritingStatus", "Görev hazır. Hazır olunca süreyi başlat.");
        })
        .catch(function (error) { examStatus("examWritingStatus", error.message, "error"); })
        .finally(function () { button.disabled = false; });
}

function examWritingRenderResult(result) {
    let box = document.getElementById("examWritingResult");
    box.replaceChildren();
    box.hidden = false;
    box.appendChild(ieltsElement("h3", "", "Değerlendirme (tahmini)"));

    let tiles = ieltsElement("div", "tiles");
    let overall = ieltsElement("div", "tile ielts-overall");
    overall.append(ieltsElement("span", "tile-label", "Tahmini puan"),
        ieltsElement("span", "tile-value", `${result.estimate} / ${result.scale}`),
        ieltsElement("span", "tile-sub", result.tdn ? `${result.tdn} · ölçüt ortalaması ${result.average}` : `ölçüt ortalaması ${result.average}`));
    tiles.appendChild(overall);
    for (let item of EXAM.criteria) {
        let criterion = result.criteria[item.key];
        if (!criterion) {
            continue;
        }
        let tile = ieltsElement("div", "tile");
        tile.append(ieltsElement("span", "tile-label", item.name), ieltsElement("span", "tile-value", `${criterion.points} / ${result.scale}`));
        tiles.appendChild(tile);
    }
    box.appendChild(tiles);
    if (result.min && result.words < result.min) {
        box.appendChild(ieltsElement("p", "error", `Metnin ${result.words} kelime; görevin alt sınırı ${result.min}. Kısa metin puan kaybettirir.`));
    } else if (result.max && result.words > result.max + 10) {
        box.appendChild(ieltsElement("p", "error", `Metnin ${result.words} kelime; görevin istediği ${result.min}–${result.max}. Sınıra uymak da görevin bir parçasıdır.`));
    }
    for (let item of EXAM.criteria) {
        let criterion = result.criteria[item.key];
        if (!criterion || !criterion.comment) {
            continue;
        }
        let row = ieltsElement("p", "ielts-criterion");
        row.append(ieltsElement("b", "", `${item.name}: `), criterion.comment);
        box.appendChild(row);
    }
    for (let [title, items] of [["Güçlü yanların", result.strengths], ["Geliştirmen gerekenler", result.improvements]]) {
        if (items.length) {
            box.appendChild(ieltsElement("h4", "dict-subtitle", title));
            let list = ieltsElement("ul", "ielts-list");
            for (let text of items) {
                list.appendChild(ieltsElement("li", "", text));
            }
            box.appendChild(list);
        }
    }
    if (result.corrections.length) {
        box.appendChild(ieltsElement("h4", "dict-subtitle", "Düzeltmeler"));
        for (let item of result.corrections) {
            let card = ieltsElement("div", "ielts-correction");
            card.append(examForeign(ieltsElement("p", "ielts-original", item.original)), examForeign(ieltsElement("p", "ielts-better", item.better)));
            if (item.why) {
                card.appendChild(ieltsElement("p", "ielts-explanation", item.why));
            }
            box.appendChild(card);
        }
    }
    let scaleNote = currentLang() === "de"
        ? "Puan, TestDaF'ın 0–20 ölçeğine göre bir tahmindir (ölçütlerin ortalaması, aşağı yuvarlanır)."
        : "Puan, DELE'de bir bölümün 25 üzerinden değerine göre bir tahmindir (ölçütlerin ortalaması, aşağı yuvarlanır).";
    box.appendChild(ieltsElement("p", "lab-note", `Yapay zekâ (${result.model}) tahmini; resmi puan değildir ve ölçütler uygulamanındır. ${scaleNote}`));
    box.scrollIntoView({ behavior: "smooth", block: "start" });
}

function examWritingReview() {
    let essay = document.getElementById("examWritingEssay").value;
    let words = examWritingCount();
    if (words < EXAM_REVIEW_MIN_WORDS) {  // sunucu da reddeder; boşuna istek atılmasın, nedeni hemen söylensin
        examStatus("examWritingStatus", `Değerlendirme için en az ${EXAM_REVIEW_MIN_WORDS} kelime yaz (şu an ${words}).`, "error");
        document.getElementById("examWritingEssay").focus();
        return;
    }
    let button = document.getElementById("examWritingReview");
    button.disabled = true;
    examStatus("examWritingStatus", "Metnin değerlendiriliyor… Genelde 5-20 saniye.");
    ieltsApi("/api/exam/writing-review", { level: examLevel, task: examWritingTaskNo, prompt: examWritingPromptText(), essay: essay })
        .then(function (result) {
            examWritingTimer.stop();
            examWritingRenderResult(result);
            examStatus("examWritingStatus", "");
            examAddResult({ kind: "writing", title: `Görev ${examWritingTaskNo}`, score: result.estimate, total: result.scale });
        })
        .catch(function (error) { examStatus("examWritingStatus", error.message, "error"); })
        .finally(function () { button.disabled = false; });
}

for (let button of document.querySelectorAll("#examWritingTask button")) {
    button.addEventListener("click", function () {
        if (Number(button.dataset.task) !== examWritingTaskNo) {
            examWritingSetTask(Number(button.dataset.task));
            document.getElementById("examWritingEssay").value = "";
            examWritingCount();
            examWritingSaveDraft();
        }
    });
}
document.getElementById("examWritingNew").addEventListener("click", examWritingNew);
document.getElementById("examWritingReview").addEventListener("click", examWritingReview);
document.getElementById("examWritingEssay").addEventListener("input", function () {
    examWritingCount();
    examWritingSaveDraft();
});
document.getElementById("examWritingTimerToggle").addEventListener("click", function (event) {
    if (examWritingTimer.left <= 0) {
        examWritingResetTimer();
    } else if (examWritingTimer.running) {
        examWritingTimer.stop();
        event.target.textContent = "Devam et";
    } else {
        examWritingTimer.start();
        event.target.textContent = "Duraklat";
    }
});


// ===== Konuşma =====

let examSpeakingTimer = examTimer(document.getElementById("examSpeakingTimer"), 0, function () {
    examStatus("examSpeakingStatus", "Süre doldu.");
});
let examSpeakingRecorder = null;
let examSpeakingAudioUrl = "";

function examSpeakingStart(seconds, text) {
    examSpeakingTimer.reset(seconds);
    examSpeakingTimer.start();
    examStatus("examSpeakingStatus", text);
    document.getElementById("examSpeakingTimer").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function examSpeakingTimeText(task, prep) {
    if (currentLang() === "de") {
        return `Konuşma süresi ${examClock(task.talk)} · hazırlık önerisi ${examClock(task.prep)} (dakika:saniye)`;
    }
    return task.number === 1 && prep
        ? `Konuşma ${task.talkMin}–${task.talkMax} dk · sınavdan önce ${prep} dk hazırlık`
        : `Konuşma ${task.talkMin}–${task.talkMax} dk`;
}

function examSpeakingShow(data) {
    document.getElementById("examSpeakingBody").hidden = false;
    let box = document.getElementById("examSpeakingTasks");
    box.replaceChildren();
    for (let task of data.tasks) {
        let card = ieltsElement("article", "panel exam-speaking-task");
        let head = ieltsElement("div", "ielts-section-head");
        head.append(examForeign(ieltsElement("h3", "", `${currentLang() === "de" ? "Aufgabe" : "Tarea"} ${task.number} · ${task.title}`)));
        if (task.context) {
            head.appendChild(examForeign(ieltsElement("span", "chip", task.context)));
        }
        card.appendChild(head);
        card.appendChild(ieltsElement("p", "lab-note", examSpeakingTimeText(task, data.prep)));
        if (task.situation) {
            card.appendChild(examForeign(ieltsElement("p", "", task.situation)));
        }
        card.appendChild(examForeign(ieltsElement("p", "ielts-prompt-text", task.task)));
        if (task.material) {
            card.appendChild(examForeign(ieltsElement("p", "exam-source", task.material)));
        }
        if (Array.isArray(task.questions) && task.questions.length) {
            let list = examForeign(ieltsElement("ul", "ielts-list"));
            for (let question of task.questions) {
                list.appendChild(ieltsElement("li", "", question));
            }
            card.appendChild(list);
        }
        if (task.tr) {
            card.appendChild(ieltsElement("p", "lab-note", `Türkçesi: ${task.tr}`));
        }
        let actions = ieltsElement("div", "ielts-toolbar");
        let prepSeconds = currentLang() === "de" ? task.prep : (task.number === 1 ? (data.prep || 0) * 60 : 0);
        if (prepSeconds) {
            let prep = ieltsElement("button", "mini", `Hazırlık ${examClock(prepSeconds)}`);
            prep.type = "button";
            prep.addEventListener("click", function () {
                examSpeakingStart(prepSeconds, `${task.number}. görev için hazırlık: not al, henüz konuşma.`);
            });
            actions.appendChild(prep);
        }
        let talkSeconds = currentLang() === "de" ? task.talk : task.talkMax * 60;
        let talk = ieltsElement("button", "mini", `Konuş ${examClock(talkSeconds)}`);
        talk.type = "button";
        talk.addEventListener("click", function () {
            examSpeakingStart(talkSeconds, `${task.number}. görev: konuş. İstersen aynı anda kendini kaydet.`);
        });
        actions.appendChild(talk);
        card.appendChild(actions);
        box.appendChild(card);
    }
    examSpeakingTimer.reset(0);
    for (let input of document.querySelectorAll("#examSpeakingChecks input")) {
        input.checked = false;
    }
}

function examSpeakingNew() {
    let button = document.getElementById("examSpeakingNew");
    button.disabled = true;
    examStatus("examSpeakingStatus", "Görevler üretiliyor… Genelde 5-20 saniye.");
    ieltsApi("/api/exam/speaking", { level: examLevel })
        .then(function (data) {
            examSpeakingShow(data);
            let note = currentLang() === "de"
                ? "Konuşma süreleri sınavınkiyle aynı; hazırlık süreleri uygulamanın önerisidir."
                : "Konuşma süreleri Instituto Cervantes merkez sayfalarındaki aralıklardır.";
            examStatus("examSpeakingStatus", `${examLevelLabel(data.level)} · ${data.tasks.length} görev hazır. ${note}`);
        })
        .catch(function (error) { examStatus("examSpeakingStatus", error.message, "error"); })
        .finally(function () { button.disabled = false; });
}

async function examSpeakingToggleRecord() {
    let button = document.getElementById("examSpeakingRecord");
    if (examSpeakingRecorder && examSpeakingRecorder.state === "recording") {
        examSpeakingRecorder.stop();
        return;
    }
    if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") {
        examStatus("examSpeakingStatus", "Bu tarayıcı ses kaydını desteklemiyor.", "error");
        return;
    }
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
        examStatus("examSpeakingStatus", "Mikrofona erişilemedi. Tarayıcının mikrofon iznini kontrol et.", "error");
        return;
    }
    let chunks = [];
    examSpeakingRecorder = new MediaRecorder(stream);
    examSpeakingRecorder.addEventListener("dataavailable", function (event) { chunks.push(event.data); });
    examSpeakingRecorder.addEventListener("stop", function () {
        for (let track of stream.getTracks()) {
            track.stop();
        }
        if (examSpeakingAudioUrl) {
            URL.revokeObjectURL(examSpeakingAudioUrl);
        }
        examSpeakingAudioUrl = URL.createObjectURL(new Blob(chunks, { type: examSpeakingRecorder.mimeType }));
        button.textContent = "● Kendini kaydet";
        button.setAttribute("aria-pressed", "false");
        document.getElementById("examSpeakingPlayback").disabled = false;
        examStatus("examSpeakingStatus", "Kayıt bitti. Dinleyip aşağıdaki listeye göre kendini değerlendir.");
    });
    examSpeakingRecorder.start();
    button.textContent = "■ Kaydı bitir";
    button.setAttribute("aria-pressed", "true");
    examStatus("examSpeakingStatus", "Kaydediliyor…");
}

function examSpeakingFillChecks() {
    let list = document.getElementById("examSpeakingChecks");
    list.replaceChildren();
    for (let item of EXAM.speakingChecks) {
        let row = ieltsElement("li");
        let label = ieltsElement("label", "check");
        let input = ieltsElement("input");
        input.type = "checkbox";
        let text = ieltsElement("span");
        text.append(ieltsElement("b", "", `${item.name}: `), item.hint);
        label.append(input, text);
        row.appendChild(label);
        list.appendChild(row);
    }
}

document.getElementById("examSpeakingNew").addEventListener("click", examSpeakingNew);
document.getElementById("examSpeakingRecord").addEventListener("click", examSpeakingToggleRecord);
document.getElementById("examSpeakingPlayback").addEventListener("click", function () {
    if (examSpeakingAudioUrl) {
        new Audio(examSpeakingAudioUrl).play();
    }
});


// ----- sinav.js'in çağırdığı kancalar -----

let examPracticeLoaded = {};

// Sekme açılınca gerekli listeyi bir kez yükler
function examPracticeOpen(tab) {
    if (examPracticeLoaded[tab]) {
        return;
    }
    examPracticeLoaded[tab] = true;
    if (tab === "okuma") {
        examFillSets("examReadingOld", "reading");
    } else if (tab === "dinleme") {
        examListeningFillVideos();
        examFillSets("examListeningOld", "listening");
    }
}

// Seviye değişince yazma sınırları ve süre yenilenir (üretilmiş görev kendi seviyesinde kalır)
function examPracticeLevelChanged() {
    if (examWritingData && examWritingData.level !== examLevel) {
        examWritingData = null;
        document.getElementById("examWritingResult").hidden = true;
        examWritingRenderPrompt();
        examWritingSaveDraft();
    }
    if (!examWritingTimer.running) {
        examWritingResetTimer();
    }
    examWritingCount();
}

function examPracticeInit() {
    examForeign(document.getElementById("examWritingEssay"));  // yazım denetimi ve ekran okuyucu sınav dilinde
    examSpeakingFillChecks();
    let draft = examRead("sinav:writing:draft", {});
    if (draft.task === 1 || draft.task === 2) {
        examWritingData = draft.data && typeof draft.data === "object" && Array.isArray(draft.data.points) ? draft.data : null;
        examWritingSetTask(draft.task, true);
        document.getElementById("examWritingEssay").value = typeof draft.text === "string" ? draft.text : "";
    } else {
        examWritingSetTask(1);
    }
    examWritingCount();
    examShowTab(location.hash.slice(1));
}

if (EXAM) {
    examPracticeInit();
}
