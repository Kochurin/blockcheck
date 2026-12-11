// Карта блокировок: принимает анонимные результаты проверки blockcheck и отдаёт сводку
// Храним только время, страну, регион и оператора (их определяет Cloudflare) и результаты. IP не сохраняется
// 09.12.2026: убраны LinkedIn и SoundCloud, добавлены TikTok, Viber, Steam, Pinterest, Zoom и российские Wildberries,
// Сбер, Авито. Старые клиенты из кэша шлют прежний набор — принимаем любой, где хватает сервисов
const SERVICES = ["YouTube", "Twitch", "Netflix", "Spotify", "TikTok", "Instagram", "Facebook", "X (Twitter)",
  "Reddit", "Pinterest", "WhatsApp", "Telegram Web", "Discord", "Signal", "Viber", "Zoom", "Steam", "ChatGPT", "Gemini",
  "Google", "Википедия"];
const LOCAL = ["Яндекс", "ВКонтакте", "Госуслуги", "Wildberries", "Сбер", "Авито"];
const MIN_FOREIGN = 12, MIN_LOCAL = 3;
const STATES = new Set(["ok", "slow", "bad"]);
const MIN_GROUP = 3;          // группы меньше этого не показываем: шум и приватность
const KEEP_DAYS = 30;

const OPERATORS = [
  [/mts pjsc|^mts |mobile telesystems/i, "МТС"], [/vimpelcom|beeline/i, "Билайн"], [/megafon/i, "МегаФон"],
  [/tele2|t2 mobile/i, "Т2"], [/rostelecom/i, "Ростелеком"], [/er-telecom|dom\.ru/i, "Дом.ру"],
  [/yota|scartel/i, "Yota"], [/mgts|moscow city telephone/i, "МГТС"], [/akado/i, "Акадо"],
];
const opName = org => { if (!org) return "Другой"; for (const [rx, n] of OPERATORS) if (rx.test(org)) return n; return org.slice(0, 40); };

const cors = origin => ({
  "Access-Control-Allow-Origin": origin && /^https:\/\/kochurin\.github\.io$|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) ? origin : "https://kochurin.github.io",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin",
});
const json = (data, origin, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors(origin), ...extra } });

async function sha(text) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

async function report(req, env, origin) {
  let body;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, origin, 400); }
  const res = {};
  for (const name of SERVICES.concat(LOCAL)) {
    const v = body?.r?.[name];
    if (v === undefined) continue;
    if (!STATES.has(v)) return json({ error: "bad result" }, origin, 400);
    res[name] = v;
  }
  if (SERVICES.filter(s => res[s]).length < MIN_FOREIGN || LOCAL.filter(s => res[s]).length < MIN_LOCAL)
    return json({ error: "bad result" }, origin, 400);
  const cf = req.cf || {};
  // не чаще раза в час с одного адреса: один человек не может раскрасить карту. Храним только хеш с секретной солью (wrangler secret put SALT),
  // записи живут не дольше двух суток. Без секретной соли хеш подбирается перебором, поэтому без неё не работаем
  if (!env.SALT) return json({ error: "not configured" }, origin, 503);
  const ip = req.headers.get("CF-Connecting-IP") || "";
  const slot = Math.floor(Date.now() / 3600000);
  const h = await sha(`${env.SALT}|${slot}|${ip}`);
  const dup = await env.DB.prepare("INSERT OR IGNORE INTO seen (h, ts) VALUES (?, ?)").bind(h, Date.now()).run();
  if (!dup.meta.changes) return json({ ok: true, counted: false, op: opName(cf.asOrganization),
    rc: cf.country === "RU" ? cf.regionCode || null : null }, origin);

  // Крым, Севастополь, ДНР, ЛНР, Запорожская и Херсонская области приходят от геобаз с кодами Украины
  // Переводим их в свои коды; сети украинских операторов не трогаем
  let country = cf.country || null, rc = cf.regionCode || null;
  const NEW = { "43": "CR", "40": "SEV", "14": "DPR", "09": "LPR", "23": "ZAP", "65": "KHE" };
  if (country === "UA" && NEW[rc] && !/kyivstar|vodafone ukr|lifecell|ukrtelecom|volia|datagroup|triolan/i.test(cf.asOrganization || "")) {
    country = "RU"; rc = NEW[rc];
  }
  const foreign = SERVICES.filter(s => res[s]);
  const foreignBad = foreign.filter(s => res[s] === "bad").length;
  const localOk = LOCAL.some(s => res[s] && res[s] !== "bad");
  const wl = localOk && foreignBad >= foreign.length * 0.7 ? 1 : 0;
  await env.DB.prepare("INSERT INTO reports (ts, country, region, rc, op, res, wl) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(Date.now(), country, cf.region || null, rc, opName(cf.asOrganization), JSON.stringify(res), wl).run();
  return json({ ok: true, counted: true, op: opName(cf.asOrganization), region: cf.region || null, rc: country === "RU" ? rc : null }, origin);
}

function group(rows, key, keepSmall = false) {
  const m = new Map();
  for (const r of rows) {
    const k = r[key] || "Не определено";
    let g = m.get(k);
    if (!g) m.set(k, g = { name: k, n: 0, wl: 0, bad: Object.fromEntries(SERVICES.map(s => [s, 0])),
      cnt: Object.fromEntries(SERVICES.map(s => [s, 0])) });
    g.n++; g.wl += r.wl;
    for (const s of SERVICES) {   // в старых проверках новых сервисов нет: считаем долю только среди тех, где он был
      if (!r.res[s]) continue;
      g.cnt[s]++;
      if (r.res[s] !== "ok") g.bad[s]++;
    }
  }
  // в маленьких группах отдаём только число проверок, без разбивки: шум и приватность
  return [...m.values()].filter(g => keepSmall || g.n >= MIN_GROUP).map(g => g.n < MIN_GROUP ? { name: g.name, n: g.n } : ({
    name: g.name, n: g.n, wl: Math.round(100 * g.wl / g.n),
    bad: Object.fromEntries(SERVICES.map(s => [s, g.cnt[s] ? Math.round(100 * g.bad[s] / g.cnt[s]) : null])),
  })).sort((a, b) => b.n - a.n);
}

async function stats(url, env, origin) {
  const hours = Math.min(Math.max(parseInt(url.searchParams.get("hours") || "24", 10) || 24, 1), 24 * 7);
  const since = Date.now() - hours * 3600e3;
  const { results } = await env.DB.prepare("SELECT region, rc, op, res, wl FROM reports WHERE ts > ? AND country = 'RU'").bind(since).all();
  const rows = results.map(r => ({ ...r, res: JSON.parse(r.res) }));
  const all = group(rows.map(r => ({ ...r, all: "Россия" })), "all")[0] || null;
  let ooni = null;
  try { ooni = await ooniStats(env); } catch {}
  return json({ hours, total: rows.length, services: SERVICES, all, operators: group(rows, "op"), regions: group(rows, "rc", true), ooni, updated: new Date().toISOString() },
    origin, 200, { "Cache-Control": "public, max-age=120" });
}

// ---------- OONI: открытые измерения добровольцев (ooni.org), подтягиваем раз в 6 часов ----------
const OONI_DOMAINS = {
  "YouTube": ["www.youtube.com"], "Instagram": ["www.instagram.com"], "WhatsApp": ["www.whatsapp.com"],
  "Telegram Web": ["telegram.org"], "Discord": ["discord.com"], "ChatGPT": ["chatgpt.com", "chat.openai.com"],
  "X (Twitter)": ["twitter.com", "x.com"], "Facebook": ["www.facebook.com"], "Google": ["www.google.com"],
};
const OONI_DAYS = 7;          // OONI публикует с задержкой, берём неделю
const OONI_MIN = 30;          // оператора показываем, если у него хотя бы 30 измерений

async function ooniImport(env) {
  const until = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const since = new Date(Date.now() - OONI_DAYS * 864e5).toISOString().slice(0, 10);
  const rows = [];
  for (const [svc, domains] of Object.entries(OONI_DOMAINS)) {
    for (const d of domains) {
      const u = `https://api.ooni.io/api/v1/aggregation?probe_cc=RU&test_name=web_connectivity&domain=${d}&since=${since}&until=${until}&axis_x=probe_asn`;
      const r = await fetch(u, { headers: { "User-Agent": "blockmap (github.com/Kochurin/blockcheck)" } });
      if (!r.ok) continue;
      for (const x of (await r.json()).result || []) rows.push([svc, x.probe_asn, x.measurement_count, x.anomaly_count + x.confirmed_count]);
    }
  }
  if (!rows.length) return;
  // Пишем только разницу: лимит бесплатного D1 — 100 000 записанных строк в сутки, а полная перезаливка
  // таблицы (~3000 строк удалить + вставить) раз в час съедала его почти целиком. Чтения дешёвые
  const fresh = new Map();      // svc|asn -> [svc, asn, n, bad]; у ChatGPT и X два домена, складываем
  for (const [svc, asn, n, bad] of rows) {
    const k = `${svc}|${asn}`, f = fresh.get(k);
    if (f) { f[2] += n; f[3] += bad; } else fresh.set(k, [svc, asn, n, bad]);
  }
  const old = new Map();        // svc|asn -> { ids, n, bad }; в старых данных бывают дубли ключа
  for (const r of (await env.DB.prepare("SELECT rowid AS id, svc, asn, n, bad FROM ooni").all()).results) {
    const k = `${r.svc}|${r.asn}`, o = old.get(k);
    if (o) { o.ids.push(r.id); o.n += r.n; o.bad += r.bad; } else old.set(k, { ids: [r.id], n: r.n, bad: r.bad });
  }
  const stmts = [];
  for (const [k, o] of old) {
    const f = fresh.get(k);
    if (!f) { for (const id of o.ids) stmts.push(env.DB.prepare("DELETE FROM ooni WHERE rowid = ?").bind(id)); continue; }
    if (o.ids.length === 1 && o.n === f[2] && o.bad === f[3]) continue;
    stmts.push(env.DB.prepare("UPDATE ooni SET n = ?, bad = ? WHERE rowid = ?").bind(f[2], f[3], o.ids[0]));
    for (const id of o.ids.slice(1)) stmts.push(env.DB.prepare("DELETE FROM ooni WHERE rowid = ?").bind(id));
  }
  for (const [k, f] of fresh) if (!old.has(k)) stmts.push(env.DB.prepare("INSERT INTO ooni (svc, asn, n, bad) VALUES (?, ?, ?, ?)").bind(...f));
  stmts.push(env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('ooni_updated', ?)").bind(new Date().toISOString()));
  for (let i = 0; i < stmts.length; i += 500) await env.DB.batch(stmts.slice(i, i + 500));
  console.log(`ooni: ${fresh.size} keys, ${stmts.length - 1} writes`);
  // названия сетей (кому принадлежит AS) берём из RIPE, кешируем навсегда
  const { results } = await env.DB.prepare(
    "SELECT o.asn, SUM(o.n) AS t FROM ooni o LEFT JOIN asn a ON a.asn = o.asn WHERE a.asn IS NULL GROUP BY o.asn ORDER BY t DESC LIMIT 25").all();
  for (const { asn } of results) {
    try {
      const j = await (await fetch(`https://stat.ripe.net/data/as-overview/data.json?resource=AS${asn}`)).json();
      await env.DB.prepare("INSERT OR REPLACE INTO asn (asn, holder) VALUES (?, ?)").bind(asn, j?.data?.holder || "").run();
    } catch {}
  }
}

async function ooniStats(env) {
  const { results } = await env.DB.prepare("SELECT o.svc, o.asn, o.n, o.bad, a.holder FROM ooni o LEFT JOIN asn a ON a.asn = o.asn").all();
  if (!results.length) return null;
  const upd = await env.DB.prepare("SELECT v FROM meta WHERE k = 'ooni_updated'").first();
  const svcs = Object.keys(OONI_DOMAINS);
  const ops = new Map(), all = Object.fromEntries(svcs.map(s => [s, [0, 0]]));
  for (const r of results) {
    const name = r.holder ? opName(r.holder) : `AS${r.asn}`;
    let g = ops.get(name);
    if (!g) ops.set(name, g = { name, n: 0, s: Object.fromEntries(svcs.map(s => [s, [0, 0]])) });
    g.n += r.n; g.s[r.svc][0] += r.n; g.s[r.svc][1] += r.bad;
    all[r.svc][0] += r.n; all[r.svc][1] += r.bad;
  }
  const pct = ([n, b]) => n ? Math.round(100 * b / n) : null;
  return {
    days: OONI_DAYS, updated: upd?.v || null, services: svcs,
    all: Object.fromEntries(svcs.map(s => [s, pct(all[s])])),
    total: Object.values(all).reduce((t, [n]) => t + n, 0),
    operators: [...ops.values()].filter(g => g.n >= OONI_MIN).sort((a, b) => b.n - a.n).slice(0, 15)
      .map(g => ({ name: g.name, n: g.n, bad: Object.fromEntries(svcs.map(s => [s, pct(g.s[s])])) })),
  };
}

// ---------- воронка мини-приложения «Что сломалось»: только счётчики по дням, без пользователей ----------
const EVENTS = new Set(["open", "check", "vpn", "sub", "share", "story", "proxy", "compare", "home", "donate"]);

async function event(req, env, origin) {
  let body;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, origin, 400); }
  const ev = String(body?.ev || "");
  if (!EVENTS.has(ev)) return json({ error: "bad event" }, origin, 400);
  const day = new Date().toISOString().slice(0, 10);
  await env.DB.prepare("INSERT INTO events (day, ev, n) VALUES (?, ?, 1) ON CONFLICT(day, ev) DO UPDATE SET n = n + 1")
    .bind(day, ev).run();
  return json({ ok: true }, origin);
}

async function events(url, env, origin) {
  const days = Math.min(Math.max(parseInt(url.searchParams.get("days") || "7", 10) || 7, 1), 90);
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const { results } = await env.DB.prepare("SELECT day, ev, n FROM events WHERE day >= ? ORDER BY day").bind(since).all();
  return json({ days, rows: results }, origin, 200, { "Cache-Control": "no-store" });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get("Origin");
    if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
    if (url.pathname === "/report" && req.method === "POST") return report(req, env, origin);
    if (url.pathname === "/stats" && req.method === "GET") return stats(url, env, origin);
    if (url.pathname === "/event" && req.method === "POST") return event(req, env, origin);
    if (url.pathname === "/events" && req.method === "GET") return events(url, env, origin);
    return json({ name: "blockmap", endpoints: ["POST /report", "GET /stats?hours=24", "POST /event", "GET /events?days=7"] }, origin);
  },
  async scheduled(event, env) {
    if (event.cron !== "17 3 * * *") { await ooniImport(env); return; }
    await env.DB.prepare("DELETE FROM reports WHERE ts < ?").bind(Date.now() - KEEP_DAYS * 864e5).run();
    await env.DB.prepare("DELETE FROM seen WHERE ts < ?").bind(Date.now() - 864e5).run();
  },
};
