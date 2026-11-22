// ===== Sınav bölümü (sinav.html): sabit içerik =====
// Almanca → dijital TestDaF, İspanyolca → DELE (B1, B2, C1). Sayfayı sinav.js ve sinav-practice.js çizer.
//
// Sayılar resmi kaynaklardan 22 Kasım 2026'da doğrulandı; doğrulanamayan sayı yazılmadı:
// - TestDaF: testdaf.de "Aufbau des digitalen TestDaF", "Auswertung des digitalen TestDaF", "FAQ".
// - DELE: examenes.cervantes.es artık yönlendirdiği için Instituto Cervantes merkez sayfaları (Viena, París, Hamburgo,
//   Berlín, Londres, Dakar). Tarea sayısı ve kelime sınırları yalnızca Berlín sayfasında, puan kuralı yalnızca Dakar
//   sayfasında yazıyor; merkezlerin farklı süre yazdığı yerlerde çoğunluğun değeri notla verildi.
// Taktikler, yol haritası ve açıklamalar özgün yazıldı; hiçbir hazırlık kitabından ya da sınav kılavuzundan alınmadı.
//
// Sekme anahtarları: genel, taktik, yol, gramer, okuma, dinleme, yazma, konusma.
// Beceri anahtarları (sunucuyla aynı mantık): reading, listening, writing, speaking.

const EXAM_SKILLS = [
    { key: "reading", tab: "okuma", name: "Okuma" },
    { key: "listening", tab: "dinleme", name: "Dinleme" },
    { key: "writing", tab: "yazma", name: "Yazma" },
    { key: "speaking", tab: "konusma", name: "Konuşma" }
];

const EXAM_DATA = {
    // ===================== TestDaF (dijital) =====================
    de: {
        name: "TestDaF",
        full: "Test Deutsch als Fremdsprache · dijital sürüm",
        hint: "Alman üniversitelerine başvuru için Almanca sınavı. Yapıyı öğren, taktikleri gör, hedef seviyene göre yol haritanı çıkar ve dört bölümü sınav biçiminde çalış.",
        levelLabel: "Hedef seviye",
        levels: [
            { value: "TDN3", label: "TDN 3" },
            { value: "TDN4", label: "TDN 4" },
            { value: "TDN5", label: "TDN 5" }
        ],
        defaultLevel: "TDN4",
        terms: { reading: "Lesen", listening: "Hören", writing: "Schreiben", speaking: "Sprechen" },
        source: "Kaynak: testdaf.de (Aufbau ve Auswertung des digitalen TestDaF, sık sorulan sorular), 22 Kasım 2026'da kontrol edildi. Süreler \"yaklaşık\"tır; sınavda değerlendirilmeyen deneme görevleri de bulunduğu için görev sayısı ve süre kişiden kişiye biraz değişebilir, ama herkes aynı uzunlukta sınava girer.",
        // Yapı: seviyeden bağımsız
        sections: function () {
            return [
                {
                    skill: "reading", time: "Yaklaşık 55 dakika", count: "7 görev · 34 madde",
                    lines: [
                        "Lückentext ergänzen (boşluklu metni tamamlama): 5 madde.",
                        "Textabschnitte ordnen (metin parçalarını sıraya koyma): 4 madde.",
                        "Multiple-Choice (çoktan seçmeli): 7 madde.",
                        "Sprachhandlungen zuordnen (cümlelerin ne iş yaptığını eşleştirme): 4 madde.",
                        "Aussagen Kategorien zuordnen (ifadeleri kategorilere ayırma): 7 madde.",
                        "Aussagen einem Begriffspaar zuordnen (ifadeleri iki kavramdan birine bağlama): 4 madde.",
                        "Fehler in Zusammenfassung erkennen (özetteki hatayı bulma): 3 madde."
                    ]
                },
                {
                    skill: "listening", time: "Yaklaşık 40 dakika", count: "7 görev · 30 madde",
                    lines: [
                        "Kurzantwort: Übersicht ergänzen (ses; kısa cevapla tabloyu tamamlama): 5 madde.",
                        "Kurzantwort: Textstellen zu Begriffspaar notieren (ses): 4 madde.",
                        "Fehler in Zusammenfassung erkennen (ses): 2 madde.",
                        "Aussagen Personen zuordnen (video; ifadeleri kişilere eşleştirme): 6 madde.",
                        "Kurzantwort: Gliederungspunkte zu Vortrag ergänzen (video; sunumun ana başlıklarını tamamlama): 4 madde.",
                        "Multiple-Choice (ses): 5 madde.",
                        "Laut- und Schriftbild abgleichen (ses; duyulanla yazılanı karşılaştırma): 4 madde.",
                        "Kısa cevaplar bilgisayara yazılır."
                    ]
                },
                {
                    skill: "writing", time: "Yaklaşık 60 dakika", count: "2 görev",
                    lines: [
                        "Görev 1 · Argumentativen Text schreiben: bir konuda görüşünü gerekçelendiren metin, en az 200 kelime.",
                        "Görev 2 · Informationen aus Lesetext und Grafik zusammenfassen: bir okuma metni ve bir grafikteki bilgileri özetleme, yaklaşık 100–150 kelime.",
                        "Metinler bilgisayarda bir yazı alanına yazılır."
                    ]
                },
                {
                    skill: "speaking", time: "Yaklaşık 35 dakika", count: "7 görev",
                    lines: [
                        "Bilgisayarda yapılır: görevi kulaklıktan dinlersin, belirli bir süre hazırlanırsın, cevabın kendiliğinden kaydedilir.",
                        "Rat geben (kafeterya gibi özel bir ortamda tavsiye verme): 0:45 dk konuşma.",
                        "Optionen abwägen (seçenekleri tartma): 1:30 dk.",
                        "Text zusammenfassen (öğrenci çalışma grubunda bir metni özetleme): 2:00 dk.",
                        "Informationen abgleichen, Stellung nehmen (seminerde bilgileri karşılaştırıp görüş bildirme): 1:30 dk.",
                        "Thema präsentieren (bir konuyu sunma): 2:30 dk.",
                        "Argumente wiedergeben, Stellung nehmen (tartışmadaki argümanları aktarıp görüş bildirme): 2:00 dk.",
                        "Maßnahmen kritisieren (planlanan önlemleri eleştirme): 1:30 dk.",
                        "Aynı odada başka adaylar da konuşur; arkada sesler duyulabilir."
                    ]
                }
            ];
        },
        facts: [
            "Dört bölüm bu sırayla yapılır: Lesen, Hören, Schreiben, Sprechen. Sınav, g.a.s.t. test merkezlerinde bilgisayarda yapılır.",
            "Saf sınav süresi 3 saat 15 dakikadır; dijital sınavda deneme görevleri yaklaşık 30 dakika ekler.",
            "Her bölümden sonra bir ara verilir; Hören ile Schreiben arasındaki ara daha uzundur (20–60 dakika).",
            "Bölümler tek tek alınamaz: belge için dördüne de girilir.",
            "Kâğıt sürüm de hâlâ sunuluyor (Leseverstehen 3 metin · 30 madde · 60 dk; Hörverstehen 3 metin · 25 madde · 40 dk; Schriftlicher Ausdruck 1 görev: grafik betimleme + tartışma · 60 dk; Mündlicher Ausdruck 7 görev · 35 dk). Bu sayfa dijital sürüme göre çalışır."
        ],
        scoring: [
            "Dört bölüm ayrı ayrı değerlendirilir ve her biri 0–20 puanlık bir ölçeğe çevrilir. Genel bir sonuç (toplam not) yoktur.",
            "Ölçek her bölümde aynıdır: 0–4 puan TDN 3'ün altı, 5–9 puan TDN 3, 10–15 puan TDN 4, 16–20 puan TDN 5.",
            "Okuma ve dinleme kendiliğinden puanlanır; dinlemedeki kısa cevapları değerlendiriciler okur.",
            "Yazma ve konuşmayı özel eğitim almış değerlendiriciler ölçütlere göre puanlar (konuya uygunluk, görevin bütün noktalarının karşılanması, dil bilgisi ve kelime çeşitliliği; konuşmada ayrıca akıcılık ve telaffuz)."
        ],
        calcNote: "Her bölümün 0–20 puanını seç: o bölümün TDN'si görünür. Toplam not hesaplanmaz, çünkü TestDaF'ta genel sonuç yoktur; üniversiteler bölüm bölüm TDN ister (hangi seviyeyi istediklerine başvurduğun üniversitenin sayfasından bak).",
        // Yazma değerlendirmesi: uygulamanın kendi ölçütleri (resmi ölçek değil); anahtarlar backend/exams.py CRITERIA ile aynı
        criteria: [
            { key: "task", name: "Görevi karşılama", hint: "Görevin bütün noktaları var mı, içerik konuya uygun ve gerekçeli mi?" },
            { key: "structure", name: "Yapı ve okura etkisi", hint: "Paragraflar, bağlaçlar, mantıklı sıra, akademik üslup." },
            { key: "language", name: "Dil araçları", hint: "Kelime ve dil bilgisinin çeşitliliği ve doğruluğu." }
        ],
        speakingChecks: [
            { name: "Göreve uygunluk", hint: "Görevde istenen her şeyi söyledin mi (tavsiye, karşılaştırma, görüş, gerekçe)?" },
            { name: "Süreyi kullanma", hint: "Konuşma süresini doldurdun mu, erken bitirip susmadın mı?" },
            { name: "Yapı", hint: "Giriş, sıralama (zuerst, außerdem, schließlich) ve kısa bir sonuç var mı?" },
            { name: "Dil", hint: "Yan cümlede fiil sonda mı, hâller ve artikeller doğru mu, kelimeler çeşitli mi?" },
            { name: "Akıcılık ve telaffuz", hint: "Uzun duraksamalar, ü/ö/ch sesleri ve vurgu anlaşılır mı?" }
        ],
        tactics: [
            {
                skill: "reading", items: [
                    { title: "Süreyi görev başına böl", text: "Yedi görev ve 34 madde için yaklaşık 55 dakikan var: madde başına bir buçuk dakikadan biraz fazla. Bir maddeye takılırsan işaretle, sonra dön." },
                    { title: "Lückentext'te dil bilgisine bak", text: "Boşluktan önceki ve sonraki kelimeler çoğu zaman cevabı daraltır: artikel ve hâl, fiilin kişisi, çoğul eki. Anlam kadar biçim de doğru olmalı." },
                    { title: "Sıralamada bağlantı kelimelerini izle", text: "Textabschnitte ordnen görevinde parçaları bağlayan kelimeler (dagegen, deshalb, dies, erstens) ve zamirler hangi parçanın önce geldiğini gösterir." },
                    { title: "Özette hatayı ayrıntıda ara", text: "Fehler in Zusammenfassung görevinde özet genelde doğrudur; yanlış olan çoğu zaman bir sayı, bir neden-sonuç ilişkisi ya da \"immer / nie\" gibi kesin bir ifadedir." },
                    { title: "Eş anlamlıları düşün", text: "Sorudaki ifade metinde aynen geçmez: \"zunehmen\" metinde \"steigen\" ya da \"ein Anstieg\" olabilir. Fiilin isim hâlini (Nominalisierung) tanımak çok işe yarar." }
                ]
            },
            {
                skill: "listening", items: [
                    { title: "Dinlemeden önce soruları oku", text: "Verilen sürede tablo başlıklarını ve soruları oku: hangi bilgi isteniyor (sayı, ad, neden, öneri)? Kulağın neyi arayacağını bilsin." },
                    { title: "Kısa cevap gerçekten kısa olsun", text: "Kurzantwort sorularında anahtar kelimeyi yaz, cümle kurma. Yazım hatası anlamı bozmasın diye bilinen kelimeleri doğru yazmaya özen göster." },
                    { title: "Video görevlerinde konuşmacıyı tanı", text: "Aussagen Personen zuordnen görevinde her konuşmacının ilk cümlesinden tutumunu not et (dafür, dagegen, unentschieden)." },
                    { title: "Sunum iskeletini yakala", text: "Bir sunumda \"zunächst\", \"im zweiten Teil\", \"abschließend\" gibi kelimeler bir sonraki ana başlığı haber verir: Gliederungspunkte görevinin cevapları burada gelir." },
                    { title: "Bu uygulamada", text: "Video sayfasındaki Dikte modu duyduğunu harfi harfine yazmayı çalıştırır; ü/ö/ä ve ß'yi ayrı harf sayar.", link: "video.html", linkText: "Video · Dikte" }
                ]
            },
            {
                skill: "writing", items: [
                    { title: "Önce planla", text: "Argümantatif metinde birkaç dakika ayırıp görüşünü, iki üç gerekçeni ve birer örneğini not et. Plansız metin çoğu zaman tekrar eder ya da konudan kayar." },
                    { title: "Metin iskeleti", text: "Giriş (konu ve neden önemli) → artılar ve eksiler ya da gerekçeler → kendi görüşün → kısa sonuç. Her paragraf tek bir ana fikir taşısın." },
                    { title: "Grafik özetinde yorumu karıştırma", text: "Görev 2'de metin ve grafikteki bilgileri bir araya getir: en önemli eğilimi ve karşılaştırmayı yaz, her sayıyı tek tek sayma. Kendi görüşünü istenmedikçe ekleme." },
                    { title: "Akademik kalıplar", text: "\"Einerseits … andererseits\", \"Im Gegensatz dazu\", \"Aus der Grafik geht hervor, dass …\" gibi kalıpları doğru ve yerinde kullan; ezber cümle yığma." },
                    { title: "Son dakikaları kontrole ayır", text: "Yan cümlede fiil sonda mı, isimler büyük harfle mi, artikel ve hâl doğru mu, sıfat ekleri tutuyor mu? En sık yaptığın üç hatayı bil ve onları ara." }
                ]
            },
            {
                skill: "speaking", items: [
                    { title: "Hazırlıkta yalnızca anahtar kelime", text: "Hazırlık süresinde tam cümle yazma; her nokta için bir iki anahtar kelime not et ve sırayı belirle." },
                    { title: "Süreyi doldur", text: "Her görevin sabit bir konuşma süresi var. Erken biterse bir örnek, bir karşılaştırma ya da kısa bir özet ekle; susmak puan kaybettirir." },
                    { title: "Göreve göre kalıp seç", text: "Tavsiye: \"Ich würde dir raten, …\". Seçenekleri tartma: \"Der Vorteil von … ist, dass …\". Görüş: \"Meiner Meinung nach …\". Eleştiri: \"Ich halte diese Maßnahme für problematisch, weil …\"." },
                    { title: "Hitap biçimine dikkat", text: "Bir arkadaşa \"du\", seminerdeki öğretim elemanına ya da bir toplantıdaki dinleyicilere \"Sie\" ile hitap et. Durum metni kime konuştuğunu söyler." },
                    { title: "Bu uygulamada", text: "Video sayfasında gölgeleme (shadowing) ile tonlamayı, \"Sondan başa\" alıştırmasıyla uzun cümleleri çalış; burada kendini kaydedip dinle.", link: "video.html", linkText: "Video · Transkript" }
                ]
            }
        ],
        // Yol haritası
        currentLevels: [
            { value: 0, label: "TDN 3'ün altı" }, { value: 1, label: "TDN 3" }, { value: 2, label: "TDN 4" }, { value: 3, label: "TDN 5" }
        ],
        targetLevels: [
            { value: 1, label: "TDN 3" }, { value: 2, label: "TDN 4" }, { value: 3, label: "TDN 5" }
        ],
        levelForTarget: ["TDN3", "TDN3", "TDN4", "TDN5"],
        phases: [
            {
                key: "temel", name: "Temel", goal: "Sınavı tanı, seviyeni ölç, kelime ve dil bilgisi temelini kur.",
                tasks: [
                    { key: "format", text: "Genel bakış ve Taktikler sekmelerini oku; dört bölümün görev türlerini ve sürelerini öğren.", link: "sinav.html#genel", once: true },
                    { key: "olcum", text: "Seviye ölçümü: bir okuma seti çöz ve bir argümantatif metin yazıp değerlendir; sonuçları not et.", link: "sinav.html#okuma", once: true },
                    { key: "video", text: "{n} kez: Almanca bir üniversite ya da bilim videosunu Transkript modunda cümle cümle dinle ve gölgele.", link: "video.html", scale: "skill" },
                    { key: "kelime", text: "Her gün: videolardan ve metinlerden en az 8 kelimeyi artikeliyle karta ekle, bekleyen kartları tekrar et.", link: "kartlar.html" },
                    { key: "tekrar", text: "{n} gramer konusunu tekrar et ve alıştırmasını çöz (Gramer sekmesi).", link: "sinav.html#gramer", scale: "skill" }
                ]
            },
            {
                key: "beceri", name: "Beceri", goal: "Her bölümü sınav biçiminde, süre tutarak çalış; hatalarından öğren.",
                tasks: [
                    { key: "okuma", text: "{n} okuma seti çöz (süreli); yanlışlarında kanıt paragrafını bul.", link: "sinav.html#okuma", scale: "skill" },
                    { key: "dinleme", text: "{n} dinleme seti çöz; kaçırdığın cümleleri videoda yeniden dinle.", link: "sinav.html#dinleme", scale: "skill" },
                    { key: "yazma1", text: "{n} argümantatif metin yaz ve değerlendir; düzeltmelere göre yeniden yaz.", link: "sinav.html#yazma", scale: "writing" },
                    { key: "yazma2", text: "1 grafik + metin özeti yaz ve değerlendir.", link: "sinav.html#yazma" },
                    { key: "konusma", text: "{n} konuşma seti: görevleri süre tutarak kaydet, dinle, kontrol listesine göre değerlendir.", link: "sinav.html#konusma", scale: "skill" },
                    { key: "kelime", text: "Her gün: bekleyen kartları tekrar et; yazılarında geçen yeni kelimeleri deftere ekle.", link: "kartlar.html" }
                ]
            },
            {
                key: "deneme", name: "Deneme", goal: "Tam sınav temposu: bölümleri arka arkaya, süreyle çöz; yeni konu açma.",
                tasks: [
                    { key: "tam", text: "{n} kez tam çalışma: okuma + dinleme + iki yazma görevini aynı oturumda, sınav sırasıyla yap.", link: "sinav.html#okuma", scale: "light" },
                    { key: "konusma", text: "{n} konuşma seti: yedi görevi arka arkaya, durmadan.", link: "sinav.html#konusma", scale: "skill" },
                    { key: "hata", text: "Hata defteri: bu haftaki yanlışlarını türüne göre say; en sık üç hatana yoğunlaş.", link: "sinav.html#yol" },
                    { key: "taktik", text: "Taktikler sekmesini bir kez daha oku; sınav günü süre planını yaz.", link: "sinav.html#taktik", once: true }
                ]
            }
        ],
        weakTasks: {
            reading: { text: "Zayıf bölüm (okuma): 1 ek okuma seti; her yanlış için \"neden yanıldım\" notu yaz.", link: "sinav.html#okuma" },
            listening: { text: "Zayıf bölüm (dinleme): 2 ek Dikte çalışması; yanlış yazdığın kelimeleri karta ekle.", link: "video.html" },
            writing: { text: "Zayıf bölüm (yazma): bu haftaki bir metnini düzeltmelere göre baştan yaz ve yeniden değerlendir.", link: "sinav.html#yazma" },
            speaking: { text: "Zayıf bölüm (konuşma): her gün 5 dakika bir görevi sesli çöz ve kaydını dinle.", link: "sinav.html#konusma" }
        },
        // Gramer tekrarı: web/data/gramer-de.json konu anahtarları; alıştırma /api/lesson/quiz ile
        grammarFile: "data/gramer-de.json",
        grammar: [
            { key: "satzstellung", why: "Fiilin yeri (ikinci sıra, yan cümlede sonda) bütün yazma ve konuşma görevlerinde karşına çıkar." },
            { key: "weil-dass", why: "Gerekçe ve görüş bildirirken (weil, dass) yan cümle kurmak argümantatif metnin temelidir." },
            { key: "zweiteilige-konnektoren", why: "einerseits … andererseits, sowohl … als auch: seçenekleri tartma ve karşılaştırma görevlerinde puan getirir." },
            { key: "obwohl-trotzdem", why: "Karşı görüşü kabul edip kendi görüşünü savunmak için (zwar … aber, obwohl, trotzdem)." },
            { key: "relativsaetze", why: "Akademik metinlerde bilgi yoğun cümleler ilgi cümleleriyle kurulur; okumada da sık geçer." },
            { key: "passiv-praesens", why: "Grafik ve süreç anlatırken edilgen (wird … durchgeführt) çok kullanılır." },
            { key: "passiv-modalverben", why: "Öneri ve önlem anlatırken (muss … werden, sollte … werden) eleştiri görevlerinde işe yarar." },
            { key: "konjunktiv-ii", why: "Tavsiye verirken ve kibar öneri yaparken (Ich würde …, Du solltest …)." },
            { key: "verben-praepositionen", why: "sich beschäftigen mit, abhängen von: edatlı fiiller akademik dilde her yerde, Türk öğrencilerin sık karıştırdığı bir konu." },
            { key: "nominalisierung", why: "Okuma metinlerindeki isimleşmiş yapıları (die Erhöhung der Gebühren) çözmek ve yazıda akademik üslup için." },
            { key: "konjunktiv-i", why: "Dolaylı anlatım: başkalarının argümanlarını aktarırken (Der Autor sagt, die Zahl sei gestiegen)." },
            { key: "adjektiv-bestimmt", why: "Sıfat ekleri en sık yapılan dil hatalarındandır; yazma puanının \"dil araçları\" kısmını doğrudan etkiler." }
        ]
    },

    // ===================== DELE (B1, B2, C1) =====================
    es: {
        name: "DELE",
        full: "Diplomas de Español como Lengua Extranjera · Instituto Cervantes",
        hint: "Instituto Cervantes'in İspanyolca diploması. Seviyeni seç (B1, B2, C1); sınavın yapısını öğren, taktikleri gör, yol haritanı çıkar ve dört beceriyi sınav biçiminde çalış.",
        levelLabel: "Sınav seviyesi",
        levels: [
            { value: "B1", label: "B1" },
            { value: "B2", label: "B2" },
            { value: "C1", label: "C1" }
        ],
        defaultLevel: "B2",
        terms: { reading: "Comprensión de lectura", listening: "Comprensión auditiva", writing: "Expresión e interacción escritas", speaking: "Expresión e interacción orales" },
        source: "Kaynak: Instituto Cervantes merkez sayfaları (Viena, París, Hamburgo, Berlín, Londres, Dakar), 22 Kasım 2026'da kontrol edildi; examenes.cervantes.es şu an yeni siteye yönlendiriyor. Tarea sayıları ve kelime sınırları Berlín sayfasından, puan kuralı Dakar sayfasından. Sınava kaydolmadan önce o dönemin resmi sınav kılavuzuna (guía del examen) bak.",
        sections: function (level) {
            let note = "Bazı merkez sayfaları bu bölüm için farklı süre yazıyor; güncel kılavuza bak.";
            if (level === "B1") {
                return [
                    { skill: "reading", time: "70 dakika", count: "5 tarea", lines: ["Eşleştirme, çoktan seçmeli ve boşluk doldurma (seçenekli) soruları."] },
                    { skill: "listening", time: "40 dakika", count: "5 tarea", lines: ["Kısa monologlar ve diyaloglar; eşleştirme ve çoktan seçmeli sorular."] },
                    { skill: "writing", time: "60 dakika", count: "2 tarea", lines: ["Tarea 1: 100–120 kelime.", "Tarea 2: 130–150 kelime.", note] },
                    { skill: "speaking", time: "15 dakika + 15 dakika hazırlık", count: "4 tarea", lines: ["Konuşma süreleri: tarea 1 2–3 dk, tarea 2 3–4 dk, tarea 3 2–3 dk, tarea 4 2–3 dk."] }
                ];
            }
            if (level === "C1") {
                return [
                    { skill: "reading", name: "Comprensión de lectura y uso de la lengua", time: "90 dakika", count: "5 tarea", lines: ["Okuma ile dil kullanımı (boşluk doldurma) aynı bölümde.", note] },
                    { skill: "listening", name: "Comprensión auditiva y uso de la lengua", time: "50 dakika", count: "5 tarea", lines: ["Dinleme ile dil kullanımı aynı bölümde.", note] },
                    { skill: "writing", name: "Destrezas integradas: comprensión auditiva y expresión e interacción escritas", time: "80 dakika", count: "2 tarea", lines: ["Tarea 1: bir dinleme metninden not alıp (yaklaşık 4 dakikalık kayıt) 220–250 kelimelik metin yazma.", "Tarea 2: 220–250 kelime.", "Bu uygulamada tarea 1'de dinleme yerine okunacak kısa bir kaynak metin verilir."] },
                    { skill: "speaking", name: "Destrezas integradas: comprensión de lectura y expresión e interacción orales", time: "20 dakika + 20 dakika hazırlık", count: "3 tarea", lines: ["Konuşma süreleri: tarea 1 3–5 dk, tarea 2 4–6 dk, tarea 3 4–6 dk."] }
                ];
            }
            return [
                { skill: "reading", time: "70 dakika", count: "4 tarea", lines: ["Metinler 400–450 kelimelik uzun metinler ve 130–150 kelimelik dört kısa metin; çoktan seçmeli, eşleştirme ve boşluk doldurma."] },
                { skill: "listening", time: "40 dakika", count: "5 tarea", lines: ["Kayıtlar dinlenir, her tareanın soruları cevaplanır."] },
                { skill: "writing", time: "80 dakika", count: "2 tarea", lines: ["Tarea 1: 150–180 kelime.", "Tarea 2: 150–180 kelime."] },
                { skill: "speaking", time: "20 dakika + 20 dakika hazırlık", count: "3 tarea", lines: ["Konuşma süreleri: tarea 1 4–5 dk, tarea 2 3–4 dk, tarea 3 3–4 dk."] }
            ];
        },
        facts: [
            "Sonuç tektir: APTO (geçti) ya da NO APTO (geçmedi). Seviye seçerek sınava girersin; her seviye ayrı bir diplomadır.",
            "Dört bölüm iki gruba ayrılır: 1. grup okuma + yazma, 2. grup dinleme + konuşma (C1'de birleşik bölümlerle aynı mantık).",
            "Konuşma bölümünde hazırlık süresi verilir ve sınav görevlisiyle yüz yüze yapılır."
        ],
        scoring: [
            "Instituto Cervantes Dakar sayfasına göre: toplam 100 puan; her grup 50 puan.",
            "APTO için her iki grupta da en az 30 puan gerekir. Bir grupta 30'un altında kalırsan öteki grup ne kadar iyi olursa olsun sonuç NO APTO olur.",
            "Bu sayfadaki bölüm puanları (25 üzerinden) uygulamanın tahminidir; gerçek sınav puanı değildir."
        ],
        calcNote: "Her bölümün tahmini puanını (25 üzerinden) seç: iki grubun toplamı ve APTO tahmini görünür.",
        criteria: [
            { key: "task", name: "Görev ve uygunluk", hint: "Görevin bütün noktaları, okura ve metin türüne uygun üslup (tú / usted)." },
            { key: "coherence", name: "Tutarlılık", hint: "Düzen, paragraflar, bağlaçlar (sin embargo, por lo tanto, además)." },
            { key: "accuracy", name: "Doğruluk", hint: "Dil bilgisi, kelime seçimi, yazım ve vurgu işaretleri." },
            { key: "range", name: "Dil çeşitliliği", hint: "Seviyeye uygun kelime ve yapı zenginliği." }
        ],
        speakingChecks: [
            { name: "Göreve uygunluk", hint: "Görevde istenen her şeyi anlattın mı; sorulara doğrudan cevap verdin mi?" },
            { name: "Süreyi kullanma", hint: "Monologda süreyi doldurdun mu, erken bitirip susmadın mı?" },
            { name: "Tutarlılık", hint: "Fikirlerini bağlaçlarla bağladın mı (primero, además, por eso, en conclusión)?" },
            { name: "Doğruluk", hint: "ser/estar, geçmiş zamanlar, subjuntivo ve cinsiyet uyumu doğru mu?" },
            { name: "Telaffuz ve akıcılık", hint: "Uzun duraksamalar, r/rr, vurgulu heceler anlaşılır mı?" }
        ],
        tactics: [
            {
                skill: "reading", items: [
                    { title: "Süreyi tarealara böl", text: "Bütün okuma bölümünün süresi belli; tarea başına kabaca eşit süre ayır ve uzun metinlere biraz fazla bırak." },
                    { title: "Önce sorular, sonra metin", text: "Soruların anahtar kelimelerini işaretle, metinde o bilginin geçtiği yeri bul. Metni baştan sona iki kez okumaya vaktin olmaz." },
                    { title: "Çeldirici seçenekler", text: "Yanlış seçenekler çoğu zaman metinde geçen kelimeleri kullanır ama anlamı değiştirir. Kelimeye değil, cümlenin söylediğine bak." },
                    { title: "Boşluk doldurmada dil bilgisi", text: "Boşluğun etrafına bak: edat (por / para), zaman ve kip (indicativo / subjuntivo), cinsiyet ve sayı uyumu çoğu zaman cevabı belirler." },
                    { title: "Boş bırakma", text: "Yanlış cevaptan puan düşmez; süre biterken boş kalan sorulara tahminini işaretle." }
                ]
            },
            {
                skill: "listening", items: [
                    { title: "Dinlemeden önce soruları oku", text: "Verilen sürede seçenekleri oku ve aralarındaki farkı düşün: kulağın o farkı yakalasın." },
                    { title: "Fikir değiştirmelere dikkat", text: "Konuşmacı önce bir şey söyleyip sonra düzeltebilir (\"bueno, en realidad…\"). İlk duyduğuna hemen karar verme." },
                    { title: "Bölgesel aksanlar", text: "Kayıtlarda farklı ülkelerden konuşmacılar olabilir: seseo (z/c → s) ve yumuşak s gibi farklara alış." },
                    { title: "Bu uygulamada", text: "Video sayfasındaki Dikte modu duyduğunu harfi harfine yazmayı çalıştırır; vurgu işaretlerini sorun etmez.", link: "video.html", linkText: "Video · Dikte" }
                ]
            },
            {
                skill: "writing", items: [
                    { title: "Kelime sınırına uy", text: "Her tareanın kelime aralığı var. Çok kısa metin görevi karşılamaz; çok uzun metin zaman yer ve hata riskini artırır." },
                    { title: "Metin türünü ve okuru belirle", text: "E-posta mı, makale mi, şikâyet mektubu mu? Hitap (Querido… / Estimado/a…), kapanış ve tú / usted seçimi metin türüne uymalı." },
                    { title: "Görevdeki her maddeyi karşıla", text: "Görevde sayılan her noktaya en az bir iki cümle ayır; atlanan madde görev puanını düşürür." },
                    { title: "Bağlaçlarla yapı kur", text: "Fikirlerini sıraya koy (en primer lugar, por otro lado, por último) ve görüş bildir (en mi opinión, considero que…). C1'de kaynak metindeki fikirleri kendi sözlerinle aktar." },
                    { title: "Son dakikaları kontrole ayır", text: "Vurgu işaretleri, cinsiyet ve sayı uyumu, ser/estar, subjuntivo gerektiren yapılar (es importante que…, cuando + gelecek)." }
                ]
            },
            {
                skill: "speaking", items: [
                    { title: "Hazırlıkta yalnızca anahtar kelime", text: "Hazırlık süresinde tam metin yazma; okuyarak konuşmak puan kaybettirir. Her nokta için birkaç anahtar kelime yeter." },
                    { title: "Monologu yapılandır", text: "Konuyu tanıt, iki üç fikri örnekle anlat, kısa bir sonuçla bitir. Süreyi doldurmaya çalış." },
                    { title: "Sohbeti sürdür", text: "Görevlinin sorularına kısa \"sí / no\" ile cevap verme: cevap + neden + örnek. Anlamadıysan \"¿Puede repetir, por favor?\" de." },
                    { title: "Fotoğraf ve durum anlatımı", text: "Gördüğünü anlat (en la foto se ve…), tahmin yürüt (parece que…, seguramente…) ve kendi deneyiminle bağlantı kur." },
                    { title: "Bu uygulamada", text: "Video sayfasında gölgeleme ile tonlamayı, \"Sondan başa\" alıştırmasıyla uzun cümleleri çalış; burada kendini kaydedip dinle.", link: "video.html", linkText: "Video · Transkript" }
                ]
            }
        ],
        currentLevels: [
            { value: 0, label: "A2" }, { value: 1, label: "B1" }, { value: 2, label: "B2" }, { value: 3, label: "C1" }
        ],
        targetLevels: [
            { value: 1, label: "DELE B1" }, { value: 2, label: "DELE B2" }, { value: 3, label: "DELE C1" }
        ],
        levelForTarget: ["B1", "B1", "B2", "C1"],
        phases: [
            {
                key: "temel", name: "Temel", goal: "Sınavı tanı, seviyeni ölç, kelime ve dil bilgisi temelini kur.",
                tasks: [
                    { key: "format", text: "Genel bakış ve Taktikler sekmelerini oku; seviyendeki tarea sayılarını ve süreleri öğren.", link: "sinav.html#genel", once: true },
                    { key: "olcum", text: "Seviye ölçümü: bir okuma seti çöz ve bir tarea 1 yazıp değerlendir; sonuçları not et.", link: "sinav.html#okuma", once: true },
                    { key: "video", text: "{n} kez: İspanyolca bir videoyu Transkript modunda cümle cümle dinle ve gölgele.", link: "video.html", scale: "skill" },
                    { key: "kelime", text: "Her gün: videolardan ve metinlerden en az 8 kelimeyi karta ekle, bekleyen kartları tekrar et.", link: "kartlar.html" },
                    { key: "tekrar", text: "{n} gramer konusunu tekrar et ve alıştırmasını çöz (Gramer sekmesi).", link: "sinav.html#gramer", scale: "skill" }
                ]
            },
            {
                key: "beceri", name: "Beceri", goal: "Her bölümü sınav biçiminde, süre tutarak çalış; hatalarından öğren.",
                tasks: [
                    { key: "okuma", text: "{n} okuma seti çöz (süreli); yanlışlarında kanıt paragrafını bul.", link: "sinav.html#okuma", scale: "skill" },
                    { key: "dinleme", text: "{n} dinleme seti çöz; kaçırdığın cümleleri videoda yeniden dinle.", link: "sinav.html#dinleme", scale: "skill" },
                    { key: "yazma1", text: "{n} tarea 1 yaz ve değerlendir; düzeltmelere göre yeniden yaz.", link: "sinav.html#yazma", scale: "writing" },
                    { key: "yazma2", text: "1 tarea 2 yaz ve değerlendir.", link: "sinav.html#yazma" },
                    { key: "konusma", text: "{n} konuşma seti: tareaları süre tutarak kaydet, dinle, kontrol listesine göre değerlendir.", link: "sinav.html#konusma", scale: "skill" },
                    { key: "kelime", text: "Her gün: bekleyen kartları tekrar et; yazılarında geçen yeni kelimeleri deftere ekle.", link: "kartlar.html" }
                ]
            },
            {
                key: "deneme", name: "Deneme", goal: "Tam sınav temposu: bölümleri arka arkaya, süreyle çöz; yeni konu açma.",
                tasks: [
                    { key: "tam", text: "{n} kez tam çalışma: okuma + dinleme + iki yazma tareasını aynı oturumda yap.", link: "sinav.html#okuma", scale: "light" },
                    { key: "konusma", text: "{n} konuşma seti: hazırlık ve bütün tareaları arka arkaya.", link: "sinav.html#konusma", scale: "skill" },
                    { key: "hata", text: "Hata defteri: bu haftaki yanlışlarını türüne göre say; en sık üç hatana yoğunlaş.", link: "sinav.html#yol" },
                    { key: "taktik", text: "Taktikler sekmesini bir kez daha oku; sınav günü süre planını yaz.", link: "sinav.html#taktik", once: true }
                ]
            }
        ],
        weakTasks: {
            reading: { text: "Zayıf bölüm (okuma): 1 ek okuma seti; her yanlış için \"neden yanıldım\" notu yaz.", link: "sinav.html#okuma" },
            listening: { text: "Zayıf bölüm (dinleme): 2 ek Dikte çalışması; yanlış yazdığın kelimeleri karta ekle.", link: "video.html" },
            writing: { text: "Zayıf bölüm (yazma): bu haftaki bir metnini düzeltmelere göre baştan yaz ve yeniden değerlendir.", link: "sinav.html#yazma" },
            speaking: { text: "Zayıf bölüm (konuşma): her gün 5 dakika bir tareayı sesli çöz ve kaydını dinle.", link: "sinav.html#konusma" }
        },
        grammarFile: "data/gramer-es.json",
        grammar: [
            { key: "ser-estar", why: "Her seviyede, her bölümde karşına çıkar; boşluk doldurma sorularının klasiği." },
            { key: "indefinido-imperfecto", why: "Anlatı ve deneyim yazarken (B1 tarea 2, konuşmada anılar) en sık puan kaybettiren konu." },
            { key: "por-para", why: "Okumadaki boşluk doldurma ve yazmada doğruluk puanı için." },
            { key: "subjuntivo-opinion", why: "Görüş bildirirken (no creo que…, es importante que…) B2 ve C1 yazma ile konuşmanın temeli." },
            { key: "subjuntivo-tiempo", why: "cuando, en cuanto, hasta que + subjuntivo: gelecekten söz ederken sık yapılan hata." },
            { key: "subjuntivo-deseos", why: "Dilek, öneri ve rica (espero que…, te recomiendo que…): mektup ve e-posta görevlerinde." },
            { key: "pronombres-dobles", why: "Zamirlerin yeri ve se lo / se la: konuşmada akıcılık ve yazıda doğruluk için." },
            { key: "conectores", why: "Tutarlılık ölçütü doğrudan bağlaçlara bakar: sin embargo, por lo tanto, no obstante." },
            { key: "relativos", why: "que, quien, donde, lo que: uzun ve bağlantılı cümleler kurmak için." },
            { key: "si-irreal", why: "Varsayım ve öneri (si yo fuera…, si tuviéramos…): B2 ve C1 konuşmada sık sorulur." },
            { key: "estilo-indirecto", why: "Başkasının sözünü aktarma: C1'de kaynak metne dayalı yazmada ve dinleme özetinde." },
            { key: "voz-pasiva", why: "Haber ve rapor dilinde edilgen ve se pasivo: okuma metinlerinde sık geçer." }
        ]
    }
};
