// ===== Sözlük sayfası =====
// - Tanım, okunuş, ses, örnek: Free Dictionary API (api.dictionaryapi.dev; açık, anahtarsız).
// - Cambridge Dictionary: sayfası başka sitelere gömülmeye ve otomatik çekilmeye kapalı,
//   bu yüzden içerik buraya alınmaz; aranan kelimenin Cambridge sayfası yeni sekmede açılır.
// - Türkçe anlam: sunucudaki /api/translate (Google sınırlarsa kutu boş kalır, elle yazılır).
// - Kaydetme: store.js (savedAdd, savedRemove, savedGet, savedKey).
// - Videolarda geçtiği yerler: (1) /api/occurrences → daha önce açılmış videoların transkriptleri,
//   (2) YouGlish'in resmi gömme aracı (düğmeye basınca yüklenir), (3) PlayPhrase / Yarn bağlantıları (yeni sekme).
// - Sondan başa heceleme (#wordBuildup): /api/syllables kelimeyi IPA hecelerine böler; uzun kelime sondan kurulur
//   ("bəl" → "tə·bəl" → "fər·tə·bəl" → "ˈkʌm·fər·tə·bəl"). Heceler tek tek seslendirilemez (tarayıcı IPA okuyamaz);
//   kelimenin tamamı normal ve yavaş dinlenir.
// Başka sayfalar "sozluk.html?q=kelime" ile doğrudan arama açabilir ("&hece=1" heceleme panelini de açar).
//
// İspanyolca (20 Kasım 2026): Free Dictionary API İspanyolca bilmiyor (404). Tanımlar Wiktionary'nin REST
// uç noktasından gelir (en.wiktionary.org, CORS açık, İngilizce açıklamalı; HTML'i DOMParser ile düz metne çevrilir).
// Okunuş /api/syllables'tan (İspanya aksanı), ses tarayıcının es-ES sesli okumasıyla. Bağlantılar: RAE ve
// Cambridge İspanyolca–İngilizce. PlayPhrase ve Yarn yalnızca İngilizce olduğu için gizlenir; YouGlish "spanish" ile arar.

const DICT_API = "https://api.dictionaryapi.dev/api/v2/entries/en/";
const DICT_WIKTIONARY = "https://en.wiktionary.org/api/rest_v1/page/definition/";
const DICT_CAMBRIDGE = "https://dictionary.cambridge.org/dictionary/";

// Dile göre sayfa metinleri ve dış bağlantılar (iki bağlantı kutusu: #dictCambridgeTr, #dictCambridgeEn)
const DICT_SOURCES = {
    en: {
        hint: "İngilizce bir kelime ara: tanımı, okunuşu ve örnekleri burada; tam kayıt için tek tıkla Cambridge Dictionary.",
        placeholder: "ör. garden, pick up",
        linksLabel: "Cambridge Dictionary'de aç",
        links: [
            { label: "İngilizce–Türkçe ↗", url: (word) => dictCambridgeUrl("english-turkish", word) },
            { label: "İngilizce tanım ↗", url: (word) => dictCambridgeUrl("english", word) },
        ],
        short: "Cambridge",
        source: "Tanımlar: Free Dictionary API (Wiktionary, CC BY-SA). Cambridge'in kendi içeriği yalnızca kendi sitesinde görüntülenir.",
        youglish: "english",
        scenes: true,
    },
    es: {
        hint: "İspanyolca bir kelime ara: Türkçe anlamı, okunuşu (İspanya), heceleri ve Wiktionary tanımları burada; RAE ve Cambridge tek tıkla.",
        placeholder: "ör. estación, hablar",
        linksLabel: "Sözlüklerde aç",
        links: [
            { label: "RAE (İspanyolca tanım) ↗", url: (word) => "https://dle.rae.es/" + encodeURIComponent(word) },
            { label: "İspanyolca–İngilizce ↗", url: (word) => dictCambridgeUrl("spanish-english", word) },
        ],
        short: "RAE",
        source: "Tanımlar: Wiktionary (CC BY-SA), İngilizce açıklamalı. Okunuş kurallarla üretilir (İspanya aksanı). RAE ve Cambridge'in içeriği yalnızca kendi sitelerinde görüntülenir.",
        youglish: "spanish",
        scenes: false,
    },
    // Almanca (21 Kasım 2026): tanımlar yine Wiktionary'den; bağlantılar DWDS ve Cambridge Almanca–İngilizce
    de: {
        hint: "Almanca bir kelime ara: Türkçe anlamı, okunuşu, heceleri ve Wiktionary tanımları burada; DWDS ve Cambridge tek tıkla. İsimleri büyük harfle yaz (Tisch).",
        placeholder: "ör. Bahnhof, sprechen",
        linksLabel: "Sözlüklerde aç",
        links: [
            { label: "DWDS (Almanca tanım) ↗", url: (word) => "https://www.dwds.de/wb/" + encodeURIComponent(word) },
            { label: "Almanca–İngilizce ↗", url: (word) => dictCambridgeUrl("german-english", word) },
        ],
        short: "DWDS",
        source: "Tanımlar: Wiktionary (CC BY-SA), İngilizce açıklamalı. Okunuş kurallarla üretilir (standart Almanca, yaklaşık). DWDS ve Cambridge'in içeriği yalnızca kendi sitelerinde görüntülenir.",
        youglish: "german",
        scenes: false,
    },
};
const DICT_SOURCE = DICT_SOURCES[currentLang()] || DICT_SOURCES.en;
const DICT_HISTORY_KEY = "dictHistory";
const DICT_HISTORY_MAX = 12;
const DICT_MAX_DEFINITIONS = 5;  // her tür için gösterilen en çok tanım
const DICT_LOG_MAX = 2000;
const DICT_LOG_PAGE = 50;
const DICT_BATCH_MAX = 20;

let dictRequest = 0;     // geç gelen eski cevap yeni aramanın üstüne yazmasın
let dictCurrent = null;  // { word, logWord, ipa, pos, example }

function dictElement(tag, className, text) {
    let element = document.createElement(tag);
    if (className) {
        element.className = className;
    }
    if (text !== undefined) {
        element.textContent = text;  // textContent: dışarıdan gelen yazı HTML olarak çalışmaz
    }
    return element;
}

// ----- Son aramalar -----

function dictHistory() {
    try {
        let list = JSON.parse(localStorage.getItem(langKey(DICT_HISTORY_KEY)));
        return Array.isArray(list) ? list.filter((item) => typeof item === "string") : [];
    } catch (error) {
        return [];
    }
}

function dictRememberRecent(word) {
    let list = [word, ...dictHistory().filter((item) => item !== word)].slice(0, DICT_HISTORY_MAX);
    try {
        localStorage.setItem(langKey(DICT_HISTORY_KEY), JSON.stringify(list));
    } catch (error) {
        // depolama kapalıysa geçmiş tutulmaz
    }
    dictRenderHistory();
}

function dictRenderHistory() {
    let box = document.getElementById("dictHistory");
    box.replaceChildren();
    for (let word of dictHistory()) {
        let button = dictElement("button", "mini", word);
        button.type = "button";
        button.addEventListener("click", function () { dictSearch(word); });
        box.appendChild(button);
    }
}

// ----- Bütün aramalar -----

function dictLogRead() {
    let log = Object.create(null);
    try {
        let stored = JSON.parse(localStorage.getItem(langKey("dictLog")));
        if (stored && typeof stored === "object" && !Array.isArray(stored)) {
            for (let [word, entry] of Object.entries(stored)) {
                if (entry && Number.isFinite(entry.n) && Number.isFinite(entry.first) &&
                    Number.isFinite(entry.last) && typeof entry.tr === "string") {
                    log[word] = entry;
                }
            }
        }
    } catch (error) {
        // Depolama okunamazsa liste boş açılır.
    }
    return log;
}

function dictLogWrite(log) {
    try {
        localStorage.setItem(langKey("dictLog"), JSON.stringify(log));
        return true;
    } catch (error) {
        return false;
    }
}

function dictLogUpdate(word, changes, onlyIfEmpty = false) {
    let log = dictLogRead();
    let entry = log[word];
    if (!entry || (onlyIfEmpty && entry.tr.trim()) || entry.tr === changes.tr) {
        return false;
    }
    Object.assign(entry, changes);
    return dictLogWrite(log);
}

function dictRemember(word, meaning = "") {
    let log = dictLogRead();
    let now = Date.now();
    let entry = log[word];
    log[word] = entry
        ? { n: entry.n + 1, first: entry.first, last: now, tr: entry.tr.trim() ? entry.tr : meaning }
        : { n: 1, first: now, last: now, tr: meaning };
    let words = Object.keys(log);
    if (words.length > DICT_LOG_MAX) {
        words.sort((a, b) => log[b].last - log[a].last || Number(b === word) - Number(a === word));
        for (let old of words.slice(DICT_LOG_MAX)) {
            delete log[old];
        }
    }
    dictLogWrite(log);
    dictRenderLog();
}

// ----- Arama -----

// Cambridge adreslerinde boşluk yerine tire kullanılır: "pick up" → pick-up
function dictCambridgeUrl(dictionary, word) {
    return DICT_CAMBRIDGE + dictionary + "/" + encodeURIComponent(word.replace(/\s+/g, "-"));
}

function dictSetStatus(text, className) {
    let status = document.getElementById("dictStatus");
    status.textContent = text;
    status.className = className ? `transcript-hint ${className}` : "transcript-hint";
}

function dictSearch(rawWord, logWord = "") {
    let word = langWordCase(rawWord.trim()).replace(/\s+/g, " ");  // Almancada büyük harf korunur (Tisch)
    if (word === "") {
        return;
    }
    let request = ++dictRequest;
    dictCurrent = { word: word, logWord: logWord || word, ipa: "", pos: "", example: "" };
    let saved = savedGet(dictKey());
    if (!logWord) {
        dictRemember(word, saved?.tr || "");
    }
    document.getElementById("dictText").value = word;
    document.getElementById("dictResult").hidden = false;
    document.getElementById("dictWord").textContent = word;
    document.getElementById("dictIpa").textContent = "";
    document.getElementById("dictAudio").replaceChildren();
    document.getElementById("dictMeanings").replaceChildren();
    document.getElementById("dictSource").hidden = true;
    document.getElementById("dictSaveResult").textContent = "";
    document.getElementById("dictSynonyms").replaceChildren();
    document.getElementById("dictSynLoad").hidden = false;
    document.getElementById("dictCambridgeTr").href = DICT_SOURCE.links[0].url(word);
    document.getElementById("dictCambridgeEn").href = DICT_SOURCE.links[1].url(word);
    dictSetStatus("Aranıyor…");

    dictFindVideos(word, request);
    wbLoad(word, request);

    // Defterde varsa oradaki anlam, yoksa çeviri
    let trInput = document.getElementById("dictTr");
    trInput.value = saved ? saved.tr : "";
    dictPaintSave();
    if (!saved) {
        dictTranslate(word, request);
    }

    if (currentLang() !== LANG_DEFAULT) {
        dictSearchWiktionary(word, request);
        return;
    }

    fetch(DICT_API + encodeURIComponent(word))
        .then(function (response) {
            if (response.status === 404) {
                return null;  // sözlükte yok
            }
            if (!response.ok) {
                throw new Error(`Sözlük servisi hata verdi (kod ${response.status}).`);
            }
            return response.json();
        })
        .then(function (entries) {
            if (request !== dictRequest) {
                return;
            }
            if (!Array.isArray(entries) || entries.length === 0) {
                dictSetStatus(`"${word}" bu sözlükte bulunamadı. Yazımı kontrol et ya da ${DICT_SOURCE.short}'de aç.`, "error");
                return;
            }
            dictRender(entries);
            dictRememberRecent(word);
        })
        .catch(function (error) {
            if (request !== dictRequest) {
                return;
            }
            let message = error.name === "TypeError" ? "Sözlük servisine ulaşılamadı. İnternet bağlantını kontrol et." : error.message;
            dictSetStatus(message + ` ${DICT_SOURCE.short} bağlantıları yine de çalışır.`, "error");
            console.error("Sözlük hatası:", error);
        });
}

// ----- İspanyolca (ve sonraki diller): Wiktionary -----

// Wiktionary tanımları HTML gelir; DOMParser betik çalıştırmaz, yalnızca düz metni alırız
function dictPlainText(html) {
    return new DOMParser().parseFromString(String(html || ""), "text/html").body.textContent.replace(/\s+/g, " ").trim();
}

function dictSearchWiktionary(word, request) {
    let code = currentLang();
    fetch(DICT_WIKTIONARY + encodeURIComponent(word))
        .then(function (response) {
            if (response.status === 404) {
                return null;
            }
            if (!response.ok) {
                throw new Error(`Sözlük servisi hata verdi (kod ${response.status}).`);
            }
            return response.json();
        })
        .then(function (data) {
            if (request !== dictRequest) {
                return;
            }
            let entries = data && Array.isArray(data[code]) ? data[code] : [];
            let meanings = entries.map(function (entry) {
                let definitions = (entry.definitions || []).map(function (item) {
                    let example = (item.parsedExamples || [])[0];
                    return {
                        definition: dictPlainText(item.definition),
                        example: example ? dictPlainText(example.example) : dictPlainText((item.examples || [])[0]),
                        translation: example ? dictPlainText(example.translation) : "",
                    };
                }).filter((item) => item.definition !== "");
                return { partOfSpeech: entry.partOfSpeech || "", definitions: definitions };
            }).filter((meaning) => meaning.definitions.length > 0);
            if (meanings.length === 0) {
                // Almanca isim küçük harfle yazıldıysa (tisch) arama büyük harfle baştan yapılır (Tisch):
                // başlık, çeviri, heceler ve kayıt anahtarı da doğru yazımı alır. Büyük harfle de yoksa hata gösterilir.
                let capital = word.charAt(0).toUpperCase() + word.slice(1);
                if (code === "de" && capital !== word) {
                    dictSearch(capital, dictCurrent.logWord);
                    return;
                }
                let letters = code === "de" ? "ä, ö, ü, ß" : "á, é, ñ";
                dictSetStatus(`"${word}" Wiktionary'de bulunamadı. Yazımı (${letters}) kontrol et ya da ${DICT_SOURCE.short}'de aç.`, "error");
                return;
            }
            dictRender([{ phonetics: [], meanings: meanings }]);
            dictRememberRecent(word);
        })
        .catch(function (error) {
            if (request !== dictRequest) {
                return;
            }
            let message = error.name === "TypeError" ? "Sözlük servisine ulaşılamadı. İnternet bağlantını kontrol et." : error.message;
            dictSetStatus(message + ` ${DICT_SOURCE.short} bağlantıları yine de çalışır.`, "error");
            console.error("Sözlük hatası:", error);
        });
}

async function dictFetchTranslation(word) {
    let response = await fetch(apiUrl(`/api/translate?text=${encodeURIComponent(word)}`));
    if (!response.ok) {
        throw new Error("Çeviri alınamadı.");
    }
    let data = await response.json();
    let tr = typeof data?.tr === "string" ? data.tr.trim() : "";
    if (tr.toLowerCase() === word.toLowerCase()) {
        return "";
    }
    // Almanca isimlerin çevirisi büyük harfle gelir (Masa); kısaltma ise korunur.
    if (currentLang() === "de" && /^\p{Lu}\p{Ll}/u.test(tr)) {
        tr = tr.charAt(0).toLocaleLowerCase("tr") + tr.slice(1);
    }
    return tr;
}

function dictTranslate(word, request) {
    let trInput = document.getElementById("dictTr");
    trInput.placeholder = "Çeviri getiriliyor…";
    dictFetchTranslation(word)
        .then(function (tr) {
            if (request !== dictRequest) {
                return;
            }
            trInput.placeholder = "Anlamı yaz";
            // Kullanıcı bu arada kendi yazdıysa üstüne yazma
            if (tr && trInput.value.trim() === "") {
                trInput.value = tr;
                if (dictLogUpdate(dictCurrent.logWord, { tr }, true)) {
                    dictRenderLog();
                }
            }
        })
        .catch(function () {
            if (request === dictRequest) {
                trInput.placeholder = "Çeviri alınamadı, anlamı kendin yaz";
            }
        });
}

// ----- Sonucu çizme -----

function dictAudioLabel(url) {
    if (url.includes("-uk")) return "UK";
    if (url.includes("-us")) return "US";
    if (url.includes("-au")) return "AU";
    return "Dinle";
}

function dictRender(entries) {
    // Okunuş ve sesler: bütün kayıtlardan, tekrarsız
    let ipa = "";
    let audios = [];
    for (let entry of entries) {
        for (let phonetic of entry.phonetics || []) {
            if (!ipa && phonetic.text && phonetic.text.length > 4) {
                ipa = phonetic.text;
            }
            if (phonetic.audio && !audios.includes(phonetic.audio)) {
                audios.push(phonetic.audio);
            }
        }
        if (!ipa && entry.phonetic) {
            ipa = entry.phonetic;
        }
    }
    if (ipa) {  // İspanyolcada okunuş Wiktionary'den değil, /api/syllables'tan gelir (wbLoad)
        dictCurrent.ipa = ipa;
        document.getElementById("dictIpa").textContent = ipa;
    }

    let audioBox = document.getElementById("dictAudio");
    for (let url of audios) {
        let button = dictElement("button", "mini ico-speaker", dictAudioLabel(url));
        button.type = "button";
        button.addEventListener("click", function () {
            new Audio(url).play().catch(function () {
                dictSetStatus("Ses çalınamadı.", "error");
            });
        });
        audioBox.appendChild(button);
    }

    // Anlamlar: türe göre gruplar
    let container = document.getElementById("dictMeanings");
    for (let entry of entries) {
        for (let meaning of entry.meanings || []) {
            if (!dictCurrent.pos) {
                dictCurrent.pos = meaning.partOfSpeech || "";
            }
            let group = dictElement("div", "dict-meaning");
            group.appendChild(dictElement("span", "chip", meaning.partOfSpeech || ""));

            let list = dictElement("ol", "dict-definitions");
            let definitions = meaning.definitions || [];
            for (let item of definitions.slice(0, DICT_MAX_DEFINITIONS)) {
                let row = dictElement("li", "", item.definition);
                if (item.example) {
                    row.appendChild(dictElement("span", "dict-example", item.translation ? `${item.example} (${item.translation})` : item.example));
                    if (!dictCurrent.example) {
                        dictCurrent.example = item.example;
                    }
                }
                list.appendChild(row);
            }
            group.appendChild(list);
            if (definitions.length > DICT_MAX_DEFINITIONS) {
                group.appendChild(dictElement("p", "lab-note", `+${definitions.length - DICT_MAX_DEFINITIONS} tanım daha var.`));
            }

            let synonyms = (meaning.synonyms || []).slice(0, 8);
            if (synonyms.length > 0) {
                let line = dictElement("div", "dict-synonyms");
                line.appendChild(dictElement("span", "dict-label", "Eş anlamlılar"));
                for (let synonym of synonyms) {
                    let button = dictElement("button", "mini", synonym);
                    button.type = "button";
                    button.addEventListener("click", function () { dictSearch(synonym); });
                    line.appendChild(button);
                }
                group.appendChild(line);
            }
            container.appendChild(group);
        }
    }
    dictSetStatus("");
    document.getElementById("dictSource").textContent = DICT_SOURCE.source;
    document.getElementById("dictSource").hidden = false;
}

// ----- Videolarda geçtiği yerler -----

function dictTime(seconds) {
    let total = Math.floor(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function dictFindVideos(word, request) {
    let query = encodeURIComponent(word);
    document.getElementById("dictVideos").hidden = false;
    document.getElementById("dictPlayPhrase").href = `https://www.playphrase.me/#/search?q=${query}`;
    document.getElementById("dictYarn").href = `https://getyarn.io/yarn-find?text=${query}`;
    document.getElementById("dictYouglishSite").href = `https://youglish.com/pronounce/${query}/${DICT_SOURCE.youglish}`;
    dictYouglishReset();

    let status = document.getElementById("dictOwnStatus");
    let box = document.getElementById("dictOwn");
    box.replaceChildren();
    status.className = "transcript-hint";
    status.textContent = "Aranıyor…";

    fetch(apiUrl(`/api/occurrences?word=${query}`))
        .then(function (response) {
            return response.json().then(function (data) {
                if (!response.ok) {
                    throw new Error(data.error || `Sunucu hatası (kod ${response.status}).`);
                }
                return data;
            });
        })
        .then(function (data) {
            if (request !== dictRequest) {
                return;
            }
            if (data.searched === 0) {
                status.textContent = "Henüz kayıtlı video yok. Video sayfasında açtığın her video buraya eklenir.";
                return;
            }
            if (data.total === 0) {
                status.textContent = `Açtığın ${data.searched} videoda "${data.word}" geçmiyor.`;
                return;
            }
            status.textContent = `${data.videos.length} videoda ${data.total} kez geçiyor (${data.searched} video arandı). Cümleye dokun, video oradan açılsın.`;
            for (let video of data.videos) {
                box.appendChild(dictVideoHtml(video));
            }
        })
        .catch(function (error) {
            if (request !== dictRequest) {
                return;
            }
            status.className = "transcript-hint error";
            status.textContent = error.name === "TypeError" || error.name === "SyntaxError"
                ? "Sunucuya ulaşılamadı. Sunucu yeniden başlatıldı mı?"
                : error.message;
        });
}

function dictVideoHtml(video) {
    let group = dictElement("div", "dict-video");
    let head = dictElement("div", "dict-video-head");
    let isSong = /^sp:/.test(video.videoId);  // şarkı sonucu: videoId "sp:<id>", başlık "Sanatçı – Şarkı"
    head.appendChild(dictElement("span", "dict-video-title", isSong ? "♪ " + (video.title || "Şarkı") : (video.title || `Video ${video.videoId}`)));
    head.appendChild(dictElement("span", "saved-video-count", `${video.count} kez`));
    group.appendChild(head);

    for (let hit of video.hits) {
        let row = dictElement("a", "dict-hit");
        row.href = `video.html?v=${encodeURIComponent(video.videoId)}&t=${Math.floor(hit.start)}`;
        row.appendChild(dictElement("span", "line-time", dictTime(hit.start)));
        let text = dictElement("span", "dict-hit-text");
        text.append(
            hit.text.slice(0, hit.span[0]),
            dictElement("mark", "", hit.text.slice(hit.span[0], hit.span[1])),
            hit.text.slice(hit.span[1])
        );
        row.appendChild(text);
        group.appendChild(row);
    }
    if (video.count > video.hits.length) {
        group.appendChild(dictElement("p", "lab-note", `Bu videoda ${video.count - video.hits.length} kullanım daha var.`));
    }
    return group;
}

// YouGlish gömme aracı: yalnızca düğmeye basılınca yüklenir (dış siteye istek ve ses kullanıcı isteyince başlasın)
let dictYouglishWidget = null;
let dictYouglishLoading = false;

function dictYouglishStatus(text, className) {
    let status = document.getElementById("dictYouglishStatus");
    status.textContent = text;
    status.className = className ? `transcript-hint ${className}` : "transcript-hint";
}

// Yeni arama: çalan örnek dursun, düğme yeniden görünsün
function dictYouglishReset() {
    if (dictYouglishWidget) {
        try { dictYouglishWidget.pause(); } catch (error) { /* araç henüz video yüklememiş olabilir */ }
    }
    document.getElementById("dictYouglishBox").hidden = true;
    document.getElementById("dictYouglishLoad").hidden = false;
    dictYouglishStatus("");
}

function dictYouglishFetch() {
    document.getElementById("dictYouglishBox").hidden = false;
    document.getElementById("dictYouglishLoad").hidden = true;
    dictYouglishStatus("Örnekler aranıyor…");
    dictYouglishWidget.fetch(dictCurrent.word, DICT_SOURCE.youglish);
}

// widget.js yüklenince bu adı çağırır (YouGlish API'sinin kuralı)
function onYouglishAPIReady() {
    dictYouglishLoading = false;
    let themeColors = getComputedStyle(document.documentElement);
    let themeColor = (name) => themeColors.getPropertyValue(name).trim();
    dictYouglishWidget = new YG.Widget("dictYouglish", {
        components: 4 + 8 + 16 + 64,  // başlık + altyazı + hız + kontrol düğmeleri
        captionSize: 22,
        backgroundColor: themeColor("--paper"), titleColor: themeColor("--ink"), textColor: themeColor("--ink-soft"),
        captionColor: themeColor("--ink"), linkColor: themeColor("--primary"), markerColor: themeColor("--marker"), queryColor: themeColor("--primary"),
        events: {
            onFetchDone: function (event) {
                if (event.totalResult === 0) {
                    document.getElementById("dictYouglishBox").hidden = true;
                    dictYouglishStatus(`YouGlish'te "${dictCurrent.word}" için örnek bulunamadı.`);
                } else {
                    dictYouglishStatus(`${event.totalResult} örnek bulundu.`);
                }
            },
            onError: function () {
                dictYouglishStatus("YouGlish örnekleri yüklenemedi (günlük sınır dolmuş olabilir). Aşağıdaki YouGlish bağlantısını dene.", "error");
            }
        }
    });
    if (dictCurrent) {
        dictYouglishFetch();
    }
}

function dictYouglishStart() {
    if (!dictCurrent) {
        return;
    }
    if (dictYouglishWidget) {
        dictYouglishFetch();
        return;
    }
    if (dictYouglishLoading) {
        return;
    }
    dictYouglishLoading = true;
    dictYouglishStatus("YouGlish yükleniyor…");
    let script = document.createElement("script");
    script.src = "https://youglish.com/public/emb/widget.js";
    script.async = true;
    script.onerror = function () {
        dictYouglishLoading = false;
        dictYouglishStatus("YouGlish'e ulaşılamadı. İnternet bağlantını kontrol et ya da aşağıdaki bağlantıyı dene.", "error");
    };
    document.head.appendChild(script);
}

// ----- Kelimeyi sondan başa heceleme -----

let wbSyllables = [];   // [{ ipa, stress }]
let wbStepCount = 0;    // kaç hece açık (sondan); 0 = panel kapalı
let wbAutoOpen = new URLSearchParams(location.search).get("hece") === "1";

function wbLoad(word, request) {
    wbClose();
    wbSyllables = [];
    document.getElementById("dictSyllOpen").hidden = true;
    if (word.includes(" ")) {
        return;  // yalnızca tek kelime hecelenir
    }
    fetch(apiUrl(`/api/syllables?word=${encodeURIComponent(word)}`))
        .then(function (response) { return response.ok ? response.json() : null; })
        .then(function (data) {
            if (request !== dictRequest || !data) {
                return;
            }
            // İngilizce dışında okunuş sözlükten gelmez: hecelerden kurulur, sesli okuma düğmesi eklenir
            if (currentLang() !== LANG_DEFAULT && data.syllables.length > 0) {
                dictCurrent.ipa = data.syllables.map(wbSyllableText).join("");
                document.getElementById("dictIpa").textContent = `/${dictCurrent.ipa}/`;
                if ("speechSynthesis" in window) {
                    let button = dictElement("button", "mini ico-speaker", "Dinle");
                    button.type = "button";
                    button.addEventListener("click", function () { wbSpeak(0.9); });
                    document.getElementById("dictAudio").replaceChildren(button);
                }
            }
            if (data.syllables.length < 2) {
                return;  // tek heceli: heceleme düğmesi görünmez
            }
            wbSyllables = data.syllables;
            document.getElementById("dictSyllOpen").hidden = false;
            if (wbAutoOpen) {
                wbAutoOpen = false;
                wbGo(1);
            }
        })
        .catch(function () { /* sunucu yoksa düğme görünmez */ });
}

function wbSyllableText(syllable) {
    let mark = syllable.stress === 1 ? "ˈ" : syllable.stress === 2 ? "ˌ" : "";
    return mark + syllable.ipa;
}

function wbRender() {
    let total = wbSyllables.length;
    let firstOpen = total - wbStepCount;
    let box = document.getElementById("wbText");
    box.replaceChildren();
    wbSyllables.forEach(function (syllable, index) {
        if (index > 0) {
            box.append(dictElement("span", "wb-dot", "·"));
        }
        let span = dictElement(index === firstOpen ? "mark" : "span", index < firstOpen ? "buildup-wait" : "buildup-say", wbSyllableText(syllable));
        if (syllable.stress === 1) {
            span.classList.add("wb-stress");
        }
        box.append(span);
    });
    document.getElementById("wbStep").textContent = `Adım ${wbStepCount} / ${total}`;
    document.getElementById("wbPrev").disabled = wbStepCount <= 1;
    document.getElementById("wbNext").disabled = wbStepCount >= total;
    document.getElementById("wbHint").textContent = wbStepCount >= total
        ? "Kelimenin tamamı. Dinle ve vurgulu heceyi (ˈ) en güçlü söyleyerek tekrar et."
        : "Koyu yazılan heceleri yüksek sesle söyle, sonra öndeki heceyi ekle. Altı çizili hece vurguludur.";
}

function wbGo(step) {
    if (wbSyllables.length < 2) {
        return;
    }
    wbStepCount = Math.min(wbSyllables.length, Math.max(1, step));
    document.getElementById("wordBuildup").hidden = false;
    document.getElementById("dictSyllOpen").setAttribute("aria-pressed", "true");
    wbRender();
}

function wbClose() {
    wbStepCount = 0;
    if ("speechSynthesis" in window) {
        speechSynthesis.cancel();
    }
    document.getElementById("wordBuildup").hidden = true;
    document.getElementById("dictSyllOpen").setAttribute("aria-pressed", "false");
}

function wbSpeak(rate) {
    if (!dictCurrent) {
        return;
    }
    if (!("speechSynthesis" in window)) {
        document.getElementById("wbHint").textContent = "Tarayıcın sesli okumayı desteklemiyor; yukarıdaki UK / US ses düğmelerini dene.";
        return;
    }
    speechSynthesis.cancel();
    let speech = new SpeechSynthesisUtterance(dictCurrent.word);
    speech.lang = langTts();
    speech.rate = rate;
    speechSynthesis.speak(speech);
}

// ----- Kaydetme -----

function dictKind(word) {
    // İki kelimeli aramalar (pick up) defterde phrasal verb olarak durur
    return word.includes(" ") ? "phrasal" : "word";
}

function dictKey(word = dictCurrent.word) {
    return savedKey(dictKind(word), word);
}

function dictSavedEntry(details, meaning) {
    let word = details.word;
    return {
        key: dictKey(word), kind: dictKind(word), word, tr: meaning,
        ipa: details.ipa || "", pos: details.pos || "", level: "",
        example: details.example || "", videoId: "", videoTitle: "", start: 0
    };
}

function dictPaintSave() {
    let saved = dictCurrent ? savedGet(dictKey()) : null;
    let listButton = document.getElementById("dictSaveList");
    let cardButton = document.getElementById("dictSaveCard");
    listButton.setAttribute("aria-pressed", saved ? "true" : "false");
    listButton.textContent = saved ? "✓ Defterde" : "＋ Defter";
    cardButton.setAttribute("aria-pressed", saved && saved.inCards ? "true" : "false");
    cardButton.textContent = saved && saved.inCards ? "✓ Kart" : "＋ Kart";
}

// target: "inList" ya da "inCards". Basılıysa çıkarır, değilse ekler.
function dictToggleSave(target) {
    if (!dictCurrent) {
        return;
    }
    let result = document.getElementById("dictSaveResult");
    let key = dictKey();
    let saved = savedGet(key);
    let ok = true;
    result.className = "error";

    if (saved && (target === "inList" || saved.inCards)) {
        ok = savedRemove(key, target);
        result.textContent = ok ? (target === "inList" ? "Defterden silindi." : "Kartlardan çıkarıldı.") : "";
    } else {
        let meaning = document.getElementById("dictTr").value.trim();
        if (meaning === "") {
            result.textContent = "Önce Türkçe anlamını yaz.";
            document.getElementById("dictTr").focus();
            return;
        }
        ok = savedAdd(dictSavedEntry(dictCurrent, meaning), target);
        if (ok) {
            dictLogUpdate(dictCurrent.logWord, { tr: meaning });
            dictLogErrors.delete(dictCurrent.logWord);
        }
        result.textContent = ok ? (target === "inCards" ? "Kartlara eklendi." : "Deftere eklendi.") : "";
    }
    if (!ok) {
        result.textContent = "Kaydedilemedi: tarayıcı depolaması kapalı ya da dolu.";
    } else {
        result.className = "ok";
    }
    dictPaintSave();
    dictRenderLog();
}

// ----- Arama geçmişini süzme, seçme ve kartlara ekleme -----

let dictLogLimit = DICT_LOG_PAGE;
let dictLogVisible = [];
let dictLogSelected = new Set();
let dictLogErrors = new Map();
let dictLogBusy = false;

function dictLogFold(text) {
    return text.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
}

function dictLogRow(word, entry, inCards, index) {
    let row = dictElement("li", "dict-all-row");
    row.dataset.word = word;

    let checkLabel = dictElement("label", "dict-all-check");
    let check = dictElement("input");
    check.type = "checkbox";
    check.dataset.control = "select";
    check.setAttribute("aria-label", `${word} seç`);
    check.checked = dictLogSelected.has(word);
    check.disabled = inCards;
    check.addEventListener("change", function () {
        if (check.checked) dictLogSelected.add(word);
        else dictLogSelected.delete(word);
        dictPaintLogSelection();
    });
    checkLabel.appendChild(check);

    let wordButton = dictElement("button", "dict-all-word", word);
    wordButton.type = "button";
    wordButton.dataset.control = "word";
    wordButton.addEventListener("click", function () {
        dictSearch(word);
        document.getElementById("dictText").focus({ preventScroll: true });
        window.scrollTo({ top: 0 });
    });

    let meta = dictElement("span", "dict-all-meta", `${entry.n} kez · ${new Date(entry.last).toLocaleDateString("tr-TR")}`);
    let meaning = dictElement("span", entry.tr.trim() ? "dict-all-meaning" : "dict-all-meaning dict-all-muted",
        entry.tr.trim() || "anlam yok");
    let card = dictElement("button", "mini dict-all-card", inCards ? "✓ Kart" : "＋ Kart");
    card.type = "button";
    card.dataset.control = "card";
    card.setAttribute("aria-pressed", String(inCards));
    if (dictLogBusy) card.setAttribute("aria-disabled", "true");
    card.addEventListener("click", function () {
        if (!inCards) dictAddLogCards([word], false);
    });
    let detail = dictElement("div", "dict-all-detail");
    detail.append(meta, meaning);
    row.append(checkLabel, wordButton, detail, card);

    let error = dictLogErrors.get(word);
    if (error && !inCards) {
        let message = dictElement("span", "dict-all-error", error);
        message.id = `dictAllError${index}`;
        card.setAttribute("aria-describedby", message.id);
        row.appendChild(message);
    }
    return row;
}

function dictPaintLogSelection() {
    let all = document.getElementById("dictLogSelectAll");
    let visibleCount = dictLogVisible.filter((word) => dictLogSelected.has(word)).length;
    all.disabled = dictLogVisible.length === 0;
    all.checked = visibleCount > 0 && visibleCount === dictLogVisible.length;
    all.indeterminate = visibleCount > 0 && !all.checked;

    let add = document.getElementById("dictLogAdd");
    add.disabled = dictLogBusy || dictLogSelected.size === 0;
    add.textContent = `Seçilenleri kartlara ekle (${dictLogSelected.size})`;
}

function dictRenderLog() {
    let log = dictLogRead();
    let cards = new Set(savedAll().filter((entry) => entry.inCards).map((entry) => entry.key));
    for (let word of dictLogSelected) {
        if (!log[word] || cards.has(dictKey(word))) dictLogSelected.delete(word);
    }
    let words = Object.keys(log);
    document.getElementById("dictLogCount").textContent = `${words.length} kelime`;
    document.getElementById("dictLogTools").hidden = words.length === 0;

    let query = dictLogFold(document.getElementById("dictLogQuery").value.trim());
    let filtered = query ? words.filter((word) => dictLogFold(word).includes(query) || dictLogFold(log[word].tr).includes(query)) : words;
    let sort = document.getElementById("dictLogSort").value;
    let locale = currentLang();
    let recent = (a, b) => log[b].last - log[a].last;
    if (sort === "frequent") filtered.sort((a, b) => log[b].n - log[a].n || recent(a, b));
    else if (sort === "alphabetical") filtered.sort((a, b) => a.localeCompare(b, locale));
    else filtered.sort(recent);

    let empty = document.getElementById("dictLogEmpty");
    empty.hidden = filtered.length > 0;
    empty.textContent = words.length ? "Süzgece uyan kelime bulunamadı." : "Henüz bir kelime aramadın.";

    let active = document.activeElement;
    let focusedWord = active?.closest(".dict-all-row")?.dataset.word;
    let focusedControl = active?.dataset.control;
    let focus;
    let rows = document.createDocumentFragment();
    dictLogVisible = [];
    for (let [index, word] of filtered.slice(0, dictLogLimit).entries()) {
        let inCards = cards.has(dictKey(word));
        if (!inCards) dictLogVisible.push(word);
        let row = dictLogRow(word, log[word], inCards, index);
        if (word === focusedWord && focusedControl) {
            focus = row.querySelector(`[data-control="${focusedControl}"]`);
        }
        rows.appendChild(row);
    }
    document.getElementById("dictLogList").replaceChildren(rows);
    focus?.focus({ preventScroll: true });

    let more = document.getElementById("dictLogMore");
    let remaining = filtered.length - dictLogLimit;
    more.hidden = remaining <= 0;
    more.textContent = remaining > 0 ? `Daha fazla göster (kalan ${remaining})` : "Daha fazla göster";
    dictPaintLogSelection();
}

async function dictAddToCards(word) {
    let key = dictKey(word);
    let entry = dictLogRead()[word];
    let saved = savedGet(key);
    if (!entry || saved?.inCards) return "skipped";

    let meaning = entry.tr.trim();
    if (!meaning) {
        let translated;
        try {
            translated = await dictFetchTranslation(word);
        } catch (error) {
            translated = "";
        }
        // Çeviri beklerken eşitleme ya da kullanıcının kaydı anlamı değiştirmiş olabilir.
        entry = dictLogRead()[word];
        saved = savedGet(key);
        if (!entry || saved?.inCards) return "skipped";
        meaning = entry.tr.trim() || translated;
        if (!meaning) {
            dictLogErrors.set(word, "Anlamı alınamadı; kelimeyi aç ve anlamı yaz");
            return "missing";
        }
        dictLogUpdate(word, { tr: meaning }, true);
    }

    let details = saved || (dictCurrent?.word === word ? dictCurrent : {});
    if (!savedAdd(dictSavedEntry({ ...details, word }, meaning), "inCards")) {
        dictLogErrors.set(word, "Kaydedilemedi. Tarayıcı depolamasını kontrol et.");
        return "failed";
    }
    dictLogErrors.delete(word);
    return "added";
}

async function dictAddLogCards(words, bulk) {
    if (dictLogBusy || words.length === 0) return;
    dictLogBusy = true;
    dictRenderLog();
    let queue = words.slice(0, DICT_BATCH_MAX);
    let total = queue.length;
    let limitNote = words.length > DICT_BATCH_MAX ? "En çok 20 kelime; kalanlar için yeniden bas. " : "";
    let status = document.getElementById("dictLogStatus");
    let counts = { added: 0, missing: 0, failed: 0, skipped: 0 };
    let done = 0;
    status.textContent = bulk ? `${limitNote}0/${total}…` : "";

    async function dictProcessQueue() {
        while (queue.length) {
            let word = queue.shift();
            let outcome = await dictAddToCards(word);
            counts[outcome]++;
            if (bulk) {
                dictLogSelected.delete(word);
                done++;
                status.textContent = `${limitNote}${done}/${total}…`;
            }
        }
    }

    try {
        await Promise.all([dictProcessQueue(), dictProcessQueue()]);
        if (bulk) {
            let failed = counts.failed ? ` ${counts.failed} kelime tarayıcıya kaydedilemedi.` : "";
            status.textContent = `${limitNote}${counts.added} kelime kartlara eklendi, ${counts.missing} kelimenin anlamı alınamadı.${failed}`;
        }
    } finally {
        dictLogBusy = false;
        dictPaintSave();
        dictRenderLog();
    }
}

// Eşitleme sayfayı yenilerse görünümü aynı sekmede yeniden aç.
function dictSaveLogView() {
    try {
        sessionStorage.setItem(langKey("dictLogView"), JSON.stringify({
            query: document.getElementById("dictLogQuery").value,
            sort: document.getElementById("dictLogSort").value,
            selected: [...dictLogSelected],
            limit: dictLogLimit
        }));
    } catch (error) {
        // Oturum depolaması kullanılamıyorsa görünüm varsayılana döner.
    }
}

function dictRestoreLogView() {
    try {
        let key = langKey("dictLogView");
        let raw = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        if (!raw || performance.getEntriesByType("navigation")[0]?.type !== "reload") return;
        let view = JSON.parse(raw);
        document.getElementById("dictLogQuery").value = view.query;
        document.getElementById("dictLogSort").value = view.sort;
        dictLogSelected = new Set(view.selected);
        dictLogLimit = view.limit;
    } catch (error) {
        // Oturum depolaması kullanılamıyorsa görünüm varsayılana döner.
    }
}

// ----- Başlangıç -----

document.getElementById("dictForm").addEventListener("submit", function (event) {
    event.preventDefault();
    dictSearch(document.getElementById("dictText").value);
});
document.getElementById("dictSaveList").addEventListener("click", function () { dictToggleSave("inList"); });
document.getElementById("dictSaveCard").addEventListener("click", function () { dictToggleSave("inCards"); });
document.getElementById("dictYouglishLoad").addEventListener("click", dictYouglishStart);
// Eş anlamlılar (synonyms.js): her arama bir Gemini isteği olmasın diye yalnızca düğmeyle yüklenir
document.getElementById("dictSynLoad").addEventListener("click", function () {
    if (!dictCurrent || typeof synPanel !== "function") {
        return;
    }
    document.getElementById("dictSynLoad").hidden = true;
    document.getElementById("dictSynonyms").replaceChildren(synPanel(dictCurrent.word, document.getElementById("dictTr").value));
});
document.getElementById("dictSyllOpen").addEventListener("click", function () {
    if (wbStepCount > 0) {
        wbClose();
    } else {
        wbGo(1);
    }
});
document.getElementById("wbPrev").addEventListener("click", function () { wbGo(wbStepCount - 1); });
document.getElementById("wbNext").addEventListener("click", function () { wbGo(wbStepCount + 1); });
document.getElementById("wbListen").addEventListener("click", function () { wbSpeak(0.9); });
document.getElementById("wbSlow").addEventListener("click", function () { wbSpeak(0.5); });
document.getElementById("wbEnd").addEventListener("click", wbClose);

// Sayfa metinleri seçili dile göre
document.querySelector("#dictionary .section-hint").textContent = DICT_SOURCE.hint;
document.getElementById("dictText").placeholder = DICT_SOURCE.placeholder;
document.querySelector(".dict-cambridge .dict-label").textContent = DICT_SOURCE.linksLabel;
document.getElementById("dictCambridgeTr").textContent = DICT_SOURCE.links[0].label;
document.getElementById("dictCambridgeEn").textContent = DICT_SOURCE.links[1].label;
document.getElementById("dictPlayPhrase").hidden = !DICT_SOURCE.scenes;
document.getElementById("dictYarn").hidden = !DICT_SOURCE.scenes;

dictRenderHistory();
document.getElementById("dictLogQuery").addEventListener("input", dictRenderLog);
document.getElementById("dictLogSort").addEventListener("change", dictRenderLog);
document.getElementById("dictLogMore").addEventListener("click", function () {
    let nextIndex = dictLogLimit;
    dictLogLimit += DICT_LOG_PAGE;
    dictRenderLog();
    document.getElementById("dictLogList").children[nextIndex]?.querySelector(".dict-all-word").focus();
});
document.getElementById("dictLogSelectAll").addEventListener("change", function (event) {
    for (let word of dictLogVisible) {
        if (event.target.checked) dictLogSelected.add(word);
        else dictLogSelected.delete(word);
    }
    dictRenderLog();
});
document.getElementById("dictLogAdd").addEventListener("click", function () {
    dictAddLogCards([...dictLogSelected], true);
});
document.addEventListener("sync-applied", function () {
    dictPaintSave();
    dictRenderLog();
});
window.addEventListener("storage", function (event) {
    if (event.key === langKey("dictLog") || event.key === langKey("savedWords") || event.key === null) {
        dictPaintSave();
        dictRenderLog();
    }
});
window.addEventListener("pagehide", dictSaveLogView);
dictRestoreLogView();
dictRenderLog();
{
    let query = new URLSearchParams(location.search).get("q");
    if (query) {
        dictSearch(query);
    }
}
