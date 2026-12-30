
const SITE = "https://tundeveloped.github.io";

const CORS = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};

// Giới hạn đơn giản: 5 tin/phút cho mỗi IP (chỉ tính trên từng máy chủ Cloudflare)
const hits = new Map();
function tooMany(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 5;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin");

    if (origin !== SITE) {
      return new Response("Forbidden", {
        status: 403,
        headers: CORS
      });
    }

    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS
      });
    }

    if (req.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405,
        headers: CORS
      });
    }

    if (!env.BOT_TOKEN || !env.CHAT_ID) {
      return new Response("Missing Telegram secrets", {
        status: 500,
        headers: CORS
      });
    }

    if (tooMany(req.headers.get("CF-Connecting-IP") || "unknown")) {
      return new Response(
        JSON.stringify({ ok: false, description: "Too many requests" }),
        { status: 429, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    try {
      const api =
        `https://api.telegram.org/bot${env.BOT_TOKEN}/`;

      let res;

      if ((req.headers.get("Content-Type") || "").includes("multipart")) {
        const form = await req.formData();
        const photo = form.get("photo");

        if (!photo || typeof photo === "string" || photo.size > 5 * 1024 * 1024) {
          return new Response("Bad photo", { status: 400, headers: CORS });
        }

        // Chỉ chuyển tiếp ảnh và chú thích
        const clean = new FormData();
        clean.set("chat_id", env.CHAT_ID);
        clean.set("photo", photo);
        clean.set("caption", String(form.get("caption") || "").slice(0, 1000));

        res = await fetch(api + "sendPhoto", {
          method: "POST",
          body: clean
        });
      } else {
        const data = await req.json();

        res = await fetch(api + "sendMessage", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            chat_id: env.CHAT_ID,
            text: String(data.text || "").slice(0, 4000)
          })
        });
      }

      return new Response(res.body, {
        status: res.status,
        headers: {
          ...CORS,
          "Content-Type": "application/json"
        }
      });

    } catch (error) {
      return new Response(
        JSON.stringify({ ok: false, error: "Worker error" }),
        {
          status: 500,
          headers: {
            ...CORS,
            "Content-Type": "application/json"
          }
        }
      );
    }
  }
};
