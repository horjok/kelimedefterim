// Muafiyet anahtarı sayfası (anahtar.html): site sahibi RATE_LIMIT_PASS değerini girer, sunucu httponly çerez yazar.
// Çerez JavaScript'ten okunamaz; durum her zaman GET /api/pass ile sorulur.

function passShow(state) {
    const form = document.getElementById("passForm");
    const leave = document.getElementById("passLeave");
    if (!state.configured) {
        show("passStatus", "Sunucuda muafiyet anahtarı tanımlı değil. Vercel'de RATE_LIMIT_PASS ortam değişkenini ekleyip yeniden dağıt.");
        form.hidden = true;
        leave.hidden = true;
        return;
    }
    show("passStatus", state.exempt
        ? "Bu tarayıcı muaf: istek sınırı ve günlük yapay zekâ sınırı uygulanmıyor."
        : "Bu tarayıcı muaf değil: istek sınırı uygulanıyor.");
    form.hidden = state.exempt;
    leave.hidden = !state.exempt;
}

async function passRequest(method, body) {
    const options = { method, headers: { "Content-Type": "application/json" }, credentials: "same-origin" };
    if (body) options.body = JSON.stringify(body);
    const response = await fetch(apiUrl("/api/pass"), options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Sunucu hata verdi (${response.status}).`);
    return data;
}

async function passRefresh() {
    try {
        passShow(await passRequest("GET"));
    } catch (error) {
        show("passStatus", `Durum okunamadı: ${error.message}`);
    }
}

document.getElementById("passForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = document.getElementById("passKey");
    show("passMessage", "");
    try {
        await passRequest("POST", { key: input.value });
        input.value = "";
        show("passMessage", "Tamam, bu tarayıcı artık muaf.");
    } catch (error) {
        show("passMessage", error.message);
        input.focus();
    }
    passRefresh();
});

document.getElementById("passLeave").addEventListener("click", async () => {
    try {
        await passRequest("DELETE");
        show("passMessage", "Muafiyet kaldırıldı.");
    } catch (error) {
        show("passMessage", error.message);
    }
    passRefresh();
});

passRefresh();
