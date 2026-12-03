const express = require("express");
const fs = require("fs");
const path = require("path");

const router = express.Router();

// ---------- خواندن .env (بدون نیاز به پکیج اضافه) ----------
(function loadEnv() {
    try {
        const file = path.join(__dirname, ".env");
        if (!fs.existsSync(file)) return;
        for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
            const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
            if (m && !(m[1] in process.env)) {
                process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
            }
        }
    } catch (e) {
        console.warn(".env read failed:", e.message);
    }
})();

const getModel = () => process.env.OPENAI_MODEL || "gpt-4o-mini";

const SYSTEM_PROMPT = `You are the remix-arranging assistant of "RHYTHM LINE", a browser audio remix studio.
You cannot hear audio. You only see numeric analysis of each song: duration (s), bpm, firstBeat (s), musical key, camelot code and "energy" (one digit 0-9 per 4 seconds, 9 = loudest).
You arrange clips on a timeline with 2 lanes (0 = A, 1 = B). Overlapping clips must be on different lanes.

Return ONLY a JSON object:
{
  "message": "short reply in Persian (Farsi) explaining what you did",
  "mode": "replace" | "append",
  "clips": [
    {
      "song": <index of song in library>,
      "from": <start second inside the song>,
      "to": <end second inside the song>,
      "at": <second on the timeline where the clip starts>,
      "lane": 0 or 1,
      "fade_in": 0-10, "fade_out": 0-10,
      "volume": 0-1, "speed": 0.25-2, "pitch": -12..12 (semitones),
      "pan": -1..1, "echo": 0-1, "reverb": 0-1,
      "bass": -12..12, "treble": -12..12, "reverse": false
    }
  ]
}

Rules:
- "from"/"to" are positions inside the song and must stay within its duration. Prefer cutting on beats when bpm is known.
- A clip occupies (to - from) / (speed * 2^(pitch/12)) seconds on the timeline.
- For a crossfade: let clip 2 start 2-4 seconds before clip 1 ends, put them on different lanes, give clip 1 a fade_out and clip 2 a fade_in of that length.
- Prefer songs with compatible keys (same or adjacent Camelot number) and close BPMs when mixing.
- Use mode "replace" unless the user explicitly asks to add to the current timeline.
- Use at most 40 clips. Omit optional fields you do not need.
- Only use song indexes that exist in the library. If the request is impossible, return an empty clips array and explain in "message".`;

function cleanString(value, max) {
    return String(value == null ? "" : value).slice(0, max);
}

router.get("/status", (req, res) => {
    res.json({
        success: true,
        configured: Boolean(process.env.OPENAI_API_KEY),
        model: getModel()
    });
});

// محدودیت ساده: هر آی‌پی در هر ساعت حداکثر چند درخواست به OpenAI بدهد
// (تا کسی نتواند اعتبار کلیدت را تمام کند). با AI_LIMIT_PER_HOUR قابل تغییر است.
const AI_LIMIT = Number(process.env.AI_LIMIT_PER_HOUR) || 20;
const hits = new Map();

function limited(ip) {
    const now = Date.now();
    const list = (hits.get(ip) || []).filter(t => now - t < 3600000);
    if (list.length >= AI_LIMIT) {
        hits.set(ip, list);
        return true;
    }
    list.push(now);
    hits.set(ip, list);
    return false;
}

setInterval(() => {
    const now = Date.now();
    for (const [ip, list] of hits) {
        if (!list.some(t => now - t < 3600000)) hits.delete(ip);
    }
}, 600000).unref();

router.post("/remix", async (req, res) => {

    if (limited(req.ip)) {
        return res.status(429).json({
            success: false,
            message: "تعداد درخواست‌های هوش مصنوعی از حد مجاز گذشته؛ کمی بعد دوباره تلاش کن."
        });
    }

    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
        return res.status(503).json({
            success: false,
            message: "کلید OpenAI روی سرور تنظیم نشده. فایل .env بساز و OPENAI_API_KEY را داخلش بگذار."
        });
    }

    const body = req.body || {};
    const request = cleanString(body.request, 1000).trim();

    if (!request) {
        return res.status(400).json({ success: false, message: "درخواست خالی است." });
    }

    const library = Array.isArray(body.library) ? body.library.slice(0, 30) : [];
    const timeline = Array.isArray(body.timeline) ? body.timeline.slice(0, 60) : [];

    if (!library.length) {
        return res.status(400).json({ success: false, message: "کتابخانه خالی است." });
    }

    const history = (Array.isArray(body.history) ? body.history : [])
        .slice(-8)
        .filter(m => m && (m.role === "user" || m.role === "assistant"))
        .map(m => ({ role: m.role, content: cleanString(m.content, 1000) }));

    const userMessage =
        `Library:\n${JSON.stringify(library)}\n\n` +
        `Current timeline:\n${JSON.stringify(timeline)}\n\n` +
        `Request: ${request}`;

    try {

        const response = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: getModel(),
                response_format: { type: "json_object" },
                messages: [
                    { role: "system", content: SYSTEM_PROMPT },
                    ...history,
                    { role: "user", content: userMessage }
                ]
            }),
            signal: AbortSignal.timeout(100000)
        });

        if (!response.ok) {

            let detail = "";

            try {
                const err = await response.json();
                detail = err && err.error && err.error.message ? err.error.message : "";
            } catch {}

            console.error("OpenAI error:", response.status, detail);

            const messages = {
                401: "کلید OpenAI نامعتبر است.",
                429: "سهمیه یا محدودیت نرخ OpenAI تمام شده؛ کمی بعد دوباره تلاش کن.",
                404: "مدل انتخاب‌شده در OpenAI پیدا نشد (OPENAI_MODEL را بررسی کن)."
            };

            return res.status(502).json({
                success: false,
                message: messages[response.status] || `خطای OpenAI (${response.status}).`
            });
        }

        const data = await response.json();
        const content = data.choices && data.choices[0] && data.choices[0].message
            ? data.choices[0].message.content
            : "";

        let plan;

        try {
            plan = JSON.parse(content);
        } catch {
            return res.status(502).json({
                success: false,
                message: "پاسخ هوش مصنوعی قابل خواندن نبود؛ دوباره تلاش کن."
            });
        }

        if (!plan || typeof plan !== "object") {
            plan = {};
        }

        res.json({
            success: true,
            plan: {
                message: cleanString(plan.message || "انجام شد.", 1500),
                mode: plan.mode === "append" ? "append" : "replace",
                clips: Array.isArray(plan.clips) ? plan.clips.slice(0, 40) : []
            }
        });

    } catch (error) {

        console.error("AI route error:", error);

        const timedOut = error && (error.name === "TimeoutError" || error.name === "AbortError");

        res.status(timedOut ? 504 : 500).json({
            success: false,
            message: timedOut
                ? "پاسخ OpenAI بیش از حد طول کشید."
                : "ارتباط سرور با OpenAI برقرار نشد."
        });
    }
});

module.exports = router;
