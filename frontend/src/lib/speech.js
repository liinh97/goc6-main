// frontend/src/lib/speech.js

let cachedVoice = null;

function pickBestViVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  if (!voices.length) return null;

  // Lọc voice tiếng Việt
  const vi = voices.filter((v) => {
    const lang = (v.lang || "").toLowerCase();
    const name = (v.name || "").toLowerCase();
    return lang.startsWith("vi") || name.includes("vietnam");
  });

  if (!vi.length) return null;

  // Ưu tiên theo chất lượng phổ biến (Google / Microsoft)
  const prefer = [
    /google.*(tiếng việt|vietnam)/i,
    /microsoft.*(vi|vietnam)/i,
    /google/i,
    /microsoft/i,
  ];

  for (const re of prefer) {
    const found = vi.find((v) => re.test(v.name));
    if (found) return found;
  }

  // fallback: lấy voice vi đầu tiên
  return vi[0];
}

function ensureVoiceReady() {
  if (cachedVoice) return cachedVoice;

  cachedVoice = pickBestViVoice();
  return cachedVoice;
}

// Một số trình duyệt load voice async => cần hook onvoiceschanged
if (typeof window !== "undefined" && window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => {
    cachedVoice = pickBestViVoice();
  };
}

export function speak(text, opts = {}) {
  try {
    const msg = String(text || "").trim();
    if (!msg) return;

    const u = new SpeechSynthesisUtterance(msg);

    // voice: ưu tiên tiếng Việt
    const v = ensureVoiceReady();
    if (v) u.voice = v;
    u.lang = (v?.lang || "vi-VN");

    // tuning cho “giống chị Google” (thường: rõ, hơi nhanh nhẹ)
    u.rate = typeof opts.rate === "number" ? opts.rate : 1.02;  // 0.1 - 10
    u.pitch = typeof opts.pitch === "number" ? opts.pitch : 1.0; // 0 - 2
    u.volume = typeof opts.volume === "number" ? opts.volume : 1.0; // 0 - 1

    // tránh chồng giọng
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {
    // ignore
  }
}

// Debug: gọi hàm này để xem máy bạn có voice nào
export function listVoices() {
  try {
    return (window.speechSynthesis?.getVoices?.() || []).map((v) => ({
      name: v.name,
      lang: v.lang,
      localService: v.localService,
      default: v.default,
    }));
  } catch {
    return [];
  }
}

if (typeof window !== "undefined") {
  window.__speech = {
    listVoices: () =>
      (window.speechSynthesis?.getVoices?.() || []).map((v) => ({
        name: v.name,
        lang: v.lang,
        localService: v.localService,
        default: v.default,
      })),
    speak,
  };
}
