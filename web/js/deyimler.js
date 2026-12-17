// Deyimler sayfası (deyimler.html; üç dilde, lang.js "idioms" özelliği).
// İçerik: data/deyimler.json, deyimler-es.json, deyimler-de.json (IDIOM_FILES; özgün yazıldı). Liste: arama + konu süzgeci; açık deyim adreste deyimler.html#<key>.
// Açık deyim: Türkçe anlam, açıklama, örnek (sesli okuma), "＋ Kart" (store.js; phrasal kaydı "p:<deyim>"),
// gerçek konuşmalarda dinleme: YouGlish gömme aracı (düğmeyle yüklenir), /api/occurrences (açılmış videolar),
// PlayPhrase / Yarn / YouGlish bağlantıları. Sunucuya yeni uç eklenmedi.

const IDIOM_FILES = { en: "deyimler.json", es: "deyimler-es.json", de: "deyimler-de.json" };
const IDIOM_YOUGLISH = { en: "english", es: "spanish", de: "german" };

let idioms = [];
let idiomTopics = [];
let idiomTopic = "";
let idiomOpen = null;
let idiomRequest = 0;

function idiomFold(text) {
    return text.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
}

// Videolarda ve YouGlish'te aranacak biçim: "someone's", "alguien", "jemandem" gibi yer tutucular aranamaz, veride "q" verilir
function idiomQuery(idiom) {
    return idiom.q || (currentLang() === "en" ? idiom.phrase.replace(/^(the|a|an) /, "") : idiom.phrase);
}

function idiomKey(idiom) {
    return savedKey("phrasal", idiom.phrase);
}

function idiomSpeak(text) {
    if (!("speechSynthesis" in window)) {
        return;
    }
    speechSynthesis.cancel();
    let speech = new SpeechSynthesisUtterance(text);
    speech.lang = langTts();
    speech.rate = 0.9;
    speechSynthesis.speak(speech);
}

// ----- Liste -----

function idiomRenderTopics() {
    let box = document.getElementById("idTopics");
    box.replaceChildren();
    for (let topic of [{ key: "", name: "Hepsi" }, ...idiomTopics]) {
        let button = ieltsElement("button", "", topic.name);
        button.type = "button";
        button.setAttribute("aria-pressed", String(topic.key === idiomTopic));
        button.addEventListener("click", function () {
            idiomTopic = topic.key;
            idiomRenderTopics();
            idiomRenderList();
        });
        box.appendChild(button);
    }
}

function idiomVisible() {
    let query = idiomFold(document.getElementById("idSearch").value.trim());
    return idioms.filter(function (idiom) {
        let text = idiomFold(`${idiom.phrase} ${idiom.tr} ${idiom.note} ${idiom.ex}`);
        return (!idiomTopic || idiom.topic === idiomTopic) && (!query || text.includes(query));
    });
}

function idiomRenderList() {
    let box = document.getElementById("idList");
    let shown = idiomVisible();
    box.replaceChildren();
    for (let topic of idiomTopics) {
        let items = shown.filter((idiom) => idiom.topic === topic.key);
        if (items.length === 0) {
            continue;
        }
        let panel = ieltsElement("article", "panel gr-category");
        panel.appendChild(ieltsElement("h3", "", topic.name));
        let grid = ieltsElement("div", "ielts-gram-grid");
        for (let idiom of items) {
            let card = ieltsElement("a", "ielts-gram-card gr-card");
            card.href = `#${idiom.key}`;
            let title = ieltsElement("span", "ielts-gram-title", idiom.phrase);
            title.lang = currentLang();
            card.append(title, ieltsElement("span", "ielts-gram-en", idiom.tr));
            let chips = ieltsElement("span", "gr-chips");
            chips.appendChild(ieltsElement("span", `chip gr-level gr-level-${idiom.level}`, idiom.level));
            let saved = savedGet(idiomKey(idiom));
            if (saved && saved.inCards) {
                chips.appendChild(ieltsElement("span", "chip status-learning", "kartlarda"));
            }
            card.appendChild(chips);
            grid.appendChild(card);
        }
        panel.appendChild(grid);
        box.appendChild(panel);
    }
    if (shown.length === 0) {
        box.appendChild(ieltsElement("p", "saved-empty", "Bu aramaya uyan deyim yok."));
    }
    let inCards = idioms.filter(function (idiom) {
        let saved = savedGet(idiomKey(idiom));
        return saved && saved.inCards;
    }).length;
    document.getElementById("idSummary").textContent = `${shown.length} / ${idioms.length} deyim gösteriliyor · ${inCards} deyim kartlarında`;
}

function idiomShowBrowse() {
    idiomOpen = null;
    idiomRequest++;
    idiomYouglishReset();
    document.getElementById("idDetail").hidden = true;
    document.getElementById("idBrowse").hidden = false;
    idiomRenderList();
}

// ----- Açık deyim -----

function idiomShow(idiom) {
    idiomOpen = idiom;
    let request = ++idiomRequest;
    document.getElementById("idBrowse").hidden = true;
    document.getElementById("idDetail").hidden = false;
    document.title = `${idiom.phrase} · Deyimler · Kelime Defteri`;

    document.getElementById("idTitle").textContent = idiom.phrase;
    let chips = document.getElementById("idChips");
    let topic = idiomTopics.find((item) => item.key === idiom.topic);
    chips.replaceChildren(
        ieltsElement("span", `chip gr-level gr-level-${idiom.level}`, idiom.level),
        ieltsElement("span", "chip", topic ? topic.name : "")
    );
    document.getElementById("idTr").textContent = idiom.tr;
    document.getElementById("idNote").textContent = idiom.note;
    let example = document.getElementById("idEx");
    example.replaceChildren(...idiomMark(idiom.ex, idiomQuery(idiom)));
    document.getElementById("idExTr").textContent = idiom.exTr;
    document.getElementById("idDict").href = `sozluk.html?q=${encodeURIComponent(idiomQuery(idiom))}`;
    document.getElementById("idSaveResult").textContent = "";
    idiomPaintSave();

    let index = idioms.indexOf(idiom);
    document.getElementById("idPrev").disabled = index <= 0;
    document.getElementById("idNext").disabled = index >= idioms.length - 1;

    let query = encodeURIComponent(idiomQuery(idiom));
    document.getElementById("idPlayPhrase").href = `https://www.playphrase.me/#/search?q=${query}`;
    document.getElementById("idYarn").href = `https://getyarn.io/yarn-find?text=${query}`;
    document.getElementById("idYouglishSite").href = `https://youglish.com/pronounce/${query}/${IDIOM_YOUGLISH[currentLang()]}`;
    idiomYouglishReset();
    idiomFindVideos(idiom, request);
    window.scrollTo(0, 0);
}

// Örnek cümlede deyimi vurgular; çekimli geçiyorsa (beating, pegué) ilk kelimenin kökünden başlayarak bulur.
// Aynı kural tests/test_deyimler.py içinde de var: her örnekte vurgunun bulunduğunu denetler.
function idiomMark(sentence, query) {
    let escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let words = query.split(/[\s-]+/).filter(Boolean);
    let first = words[0];
    let stem = first.length > 4 ? first.slice(0, -2) : first.replace(/(e|y)$/, "");
    let rest = words.slice(1).map(escape).join("[\\s-]+");
    let pattern = new RegExp(`(?<!\\p{L})${escape(stem)}\\p{L}*${rest ? "[\\s-]+" + rest : ""}`, "iu");
    let match = sentence.match(pattern);
    if (!match) {
        return [sentence];
    }
    return [sentence.slice(0, match.index), ieltsElement("mark", "", match[0]), sentence.slice(match.index + match[0].length)];
}

function idiomPaintSave() {
    let saved = idiomOpen ? savedGet(idiomKey(idiomOpen)) : null;
    let button = document.getElementById("idCard");
    let inCards = Boolean(saved && saved.inCards);
    button.setAttribute("aria-pressed", String(inCards));
    button.textContent = inCards ? "✓ Kartlarda" : "＋ Kart";
}

function idiomToggleCard() {
    if (!idiomOpen) {
        return;
    }
    let key = idiomKey(idiomOpen);
    let saved = savedGet(key);
    let result = document.getElementById("idSaveResult");
    let ok;
    if (saved && saved.inCards) {
        ok = savedRemove(key, "inCards");
        result.textContent = ok ? "Kartlardan çıkarıldı (defterde duruyor)." : "";
    } else {
        ok = savedAdd({
            key, kind: "phrasal", word: idiomOpen.phrase, tr: idiomOpen.tr, ipa: "", pos: "deyim", level: idiomOpen.level,
            example: idiomOpen.ex, videoId: "", videoTitle: "", start: 0
        }, "inCards");
        result.textContent = ok ? "Kartlara eklendi. Kartlar sayfasında aralıklı tekrarla çalışabilirsin." : "";
    }
    result.className = ok ? "ok" : "error";
    if (!ok) {
        result.textContent = "Kaydedilemedi: tarayıcı depolaması kapalı ya da dolu.";
    }
    idiomPaintSave();
}

// Açılmış videoların transkriptlerinde arama (Sözlük sayfasındaki "Senin açtığın videolarda" ile aynı uç)
function idiomFindVideos(idiom, request) {
    let status = document.getElementById("idOwnStatus");
    let box = document.getElementById("idOwn");
    box.replaceChildren();
    status.className = "transcript-hint";
    status.textContent = "Aranıyor…";
    fetch(apiUrl(`/api/occurrences?word=${encodeURIComponent(idiomQuery(idiom))}`))
        .then(function (response) {
            return response.json().then(function (data) {
                if (!response.ok) {
                    throw new Error(data.error || `Sunucu hatası (kod ${response.status}).`);
                }
                return data;
            });
        })
        .then(function (data) {
            if (request !== idiomRequest) {
                return;
            }
            if (data.searched === 0) {
                status.textContent = "Henüz kayıtlı video yok. Video sayfasında açtığın her video burada aranır.";
            } else if (data.total === 0) {
                status.textContent = `Açtığın ${data.searched} videoda bu deyim geçmiyor.`;
            } else {
                status.textContent = `${data.videos.length} videoda ${data.total} kez geçiyor. Cümleye dokun, video oradan açılsın; Transkript modunda cümleyi tekrar tekrar çalabilirsin.`;
                for (let video of data.videos) {
                    box.appendChild(idiomVideoHtml(video));
                }
            }
        })
        .catch(function (error) {
            if (request !== idiomRequest) {
                return;
            }
            status.className = "transcript-hint error";
            status.textContent = error.name === "TypeError" || error.name === "SyntaxError"
                ? "Sunucuya ulaşılamadı."
                : error.message;
        });
}

function idiomVideoHtml(video) {
    let group = ieltsElement("div", "dict-video");
    let head = ieltsElement("div", "dict-video-head");
    let isSong = /^sp:/.test(video.videoId);
    head.append(
        ieltsElement("span", "dict-video-title", isSong ? "♪ " + (video.title || "Şarkı") : (video.title || `Video ${video.videoId}`)),
        ieltsElement("span", "saved-video-count", `${video.count} kez`)
    );
    group.appendChild(head);
    for (let hit of video.hits) {
        let row = ieltsElement("a", "dict-hit");
        row.href = `video.html?v=${encodeURIComponent(video.videoId)}&t=${Math.floor(hit.start)}`;
        let total = Math.floor(hit.start);
        row.appendChild(ieltsElement("span", "line-time", `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`));
        let text = ieltsElement("span", "dict-hit-text");
        text.lang = currentLang();
        text.append(hit.text.slice(0, hit.span[0]), ieltsElement("mark", "", hit.text.slice(hit.span[0], hit.span[1])), hit.text.slice(hit.span[1]));
        row.appendChild(text);
        group.appendChild(row);
    }
    return group;
}

// ----- YouGlish (yalnızca düğmeyle yüklenir: dış siteye istek kullanıcı isteyince gitsin) -----

let idiomYouglishWidget = null;
let idiomYouglishLoading = false;

function idiomYouglishStatus(text, className) {
    let status = document.getElementById("idYouglishStatus");
    status.textContent = text;
    status.className = className ? `transcript-hint ${className}` : "transcript-hint";
}

function idiomYouglishReset() {
    if (idiomYouglishWidget) {
        try { idiomYouglishWidget.pause(); } catch (error) { /* araç henüz video yüklememiş olabilir */ }
    }
    document.getElementById("idYouglishBox").hidden = true;
    document.getElementById("idYouglishLoad").hidden = false;
    idiomYouglishStatus("");
}

function idiomYouglishFetch() {
    document.getElementById("idYouglishBox").hidden = false;
    document.getElementById("idYouglishLoad").hidden = true;
    idiomYouglishStatus("Örnekler aranıyor…");
    idiomYouglishWidget.fetch(idiomQuery(idiomOpen), IDIOM_YOUGLISH[currentLang()]);
}

// widget.js yüklenince bu adı çağırır (YouGlish API'sinin kuralı)
function onYouglishAPIReady() {
    idiomYouglishLoading = false;
    let colors = getComputedStyle(document.documentElement);
    let color = (name) => colors.getPropertyValue(name).trim();
    idiomYouglishWidget = new YG.Widget("idYouglish", {
        components: 4 + 8 + 16 + 64,  // başlık + altyazı + hız + kontrol düğmeleri
        captionSize: 22,
        backgroundColor: color("--paper"), titleColor: color("--ink"), textColor: color("--ink-soft"),
        captionColor: color("--ink"), linkColor: color("--primary"), markerColor: color("--marker"), queryColor: color("--primary"),
        events: {
            onFetchDone: function (event) {
                if (event.totalResult === 0) {
                    document.getElementById("idYouglishBox").hidden = true;
                    idiomYouglishStatus("YouGlish'te bu deyim için örnek bulunamadı. Aşağıdaki bağlantıları dene.");
                } else {
                    idiomYouglishStatus(`${event.totalResult} örnek bulundu. Sonraki örnek için aracın ▶| düğmesini kullan.`);
                }
            },
            onError: function () {
                idiomYouglishStatus("YouGlish örnekleri yüklenemedi (günlük sınır dolmuş olabilir). Aşağıdaki YouGlish bağlantısını dene.", "error");
            }
        }
    });
    if (idiomOpen) {
        idiomYouglishFetch();
    }
}

function idiomYouglishStart() {
    if (!idiomOpen || idiomYouglishLoading) {
        return;
    }
    if (idiomYouglishWidget) {
        idiomYouglishFetch();
        return;
    }
    idiomYouglishLoading = true;
    idiomYouglishStatus("YouGlish yükleniyor…");
    let script = document.createElement("script");
    script.src = "https://youglish.com/public/emb/widget.js";
    script.async = true;
    script.onerror = function () {
        idiomYouglishLoading = false;
        idiomYouglishStatus("YouGlish'e ulaşılamadı. İnternet bağlantını kontrol et ya da aşağıdaki bağlantıyı dene.", "error");
    };
    document.head.appendChild(script);
}

// ----- Adres ve açılış -----

function idiomRoute() {
    let key = decodeURIComponent(location.hash.slice(1));
    let idiom = idioms.find((item) => item.key === key);
    if (idiom) {
        idiomShow(idiom);
    } else {
        document.title = "Deyimler · Kelime Defteri";
        idiomShowBrowse();
    }
}

function idiomStep(delta) {
    let next = idioms[idioms.indexOf(idiomOpen) + delta];
    if (next) {
        location.hash = next.key;
    }
}

if (langHas("idioms")) {
    document.getElementById("idSearch").addEventListener("input", idiomRenderList);
    document.getElementById("idBack").addEventListener("click", function () {
        history.pushState(null, "", location.pathname);
        idiomRoute();
    });
    document.getElementById("idPrev").addEventListener("click", () => idiomStep(-1));
    document.getElementById("idNext").addEventListener("click", () => idiomStep(1));
    document.getElementById("idSpeak").addEventListener("click", () => idiomOpen && idiomSpeak(idiomOpen.phrase));
    document.getElementById("idSpeakEx").addEventListener("click", () => idiomOpen && idiomSpeak(idiomOpen.ex));
    document.getElementById("idCard").addEventListener("click", idiomToggleCard);
    document.getElementById("idYouglishLoad").addEventListener("click", idiomYouglishStart);
    window.addEventListener("hashchange", idiomRoute);
    window.addEventListener("popstate", idiomRoute);

    for (let id of ["idTitle", "idEx"]) {
        document.getElementById(id).lang = currentLang();
    }
    // PlayPhrase ve Yarn yalnızca İngilizce sahne arar
    document.getElementById("idPlayPhrase").hidden = currentLang() !== "en";
    document.getElementById("idYarn").hidden = currentLang() !== "en";

    fetch(`data/${IDIOM_FILES[currentLang()]}`)
        .then((response) => response.json())
        .then(function (data) {
            idioms = data.idioms;
            idiomTopics = data.topics;
            idiomRenderTopics();
            idiomRoute();
        })
        .catch(function () {
            document.getElementById("idSummary").textContent = "Deyim listesi yüklenemedi. Sayfayı yenile.";
        });
}
