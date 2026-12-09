// Мини-приложение «Что сломалось». Без сборки: один файл логики, разметка и стили в index.html

// ---------- настройки ----------
const API = "https://blockmap.kochurin9315.workers.dev";
const SELF_BOT = "chto_slomalos_bot";
const VPN_BOT = "https://t.me/SkyrimVPN_bot?start=";
const PROXY_JSON = "https://raw.githubusercontent.com/Kochurin/telegram-mtproto-proxy/main/proxies.json";
const MAP_URL = "https://kochurin.github.io/blockcheck/map.html";
const TIMEOUT = 8000, SLOW = 3000;
// превью ролика YouTube: картинки идут с отдельного сервера, по их скорости видно замедление
const YT_THUMB = "https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg";
// настоящие картинки (30–90 КБ) с серверов сервисов: по времени загрузки видно замедление, а сам факт загрузки
// картинки доказывает, что отдалось содержимое, а не заглушка оператора. Адреса проверены 09.12.2026, все отдают 200
const SPEED = [
  ["YouTube", YT_THUMB],
  ["Telegram Web", "https://telegram.org/img/tl_card_wecandoit.png"],
  ["Instagram", "https://www.instagram.com/static/images/ico/favicon-192.png/68d99ba29cc8.png"],
];
const SLOW_IMG = 2500;

// Состав и названия совпадают с blockcheck и сервером карты (worker/src/index.js)
// [имя для сервера, адрес, монограмма, подпись]
const MAIN = [
  ["YouTube", "https://www.youtube.com/favicon.ico", "YT"],
  ["Telegram Web", "https://web.telegram.org/favicon.ico", "TG", "Telegram"],
  ["WhatsApp", "https://web.whatsapp.com/favicon.ico", "WA"],
  ["Instagram", "https://www.instagram.com/favicon.ico", "IG"],
  ["ChatGPT", "https://chatgpt.com/favicon.ico", "GPT"],
  ["Gemini", "https://gemini.google.com/favicon.ico", "GEM"],
  ["Discord", "https://discord.com/favicon.ico", "DS"],
];
const EXTRA = [
  ["TikTok", "https://www.tiktok.com/favicon.ico", "TT"], ["Google", "https://www.google.com/favicon.ico", "G"],
  ["Viber", "https://www.viber.com/favicon.ico", "VB"], ["Steam", "https://store.steampowered.com/favicon.ico", "ST"],
  ["Twitch", "https://www.twitch.tv/favicon.ico", "TW"], ["Netflix", "https://www.netflix.com/favicon.ico", "NF"],
  ["Spotify", "https://open.spotify.com/favicon.ico", "SP"], ["Facebook", "https://www.facebook.com/favicon.ico", "FB"],
  ["X (Twitter)", "https://x.com/favicon.ico", "X"], ["Reddit", "https://www.reddit.com/favicon.ico", "RD"],
  ["Pinterest", "https://www.pinterest.com/favicon.ico", "PN"], ["Zoom", "https://zoom.us/favicon.ico", "ZM"],
  ["Signal", "https://signal.org/favicon.ico", "SG"], ["Википедия", "https://ru.wikipedia.org/favicon.ico", "W"],
];
const LOCAL = [
  ["Яндекс", "https://ya.ru/favicon.ico", "Я"], ["ВКонтакте", "https://vk.com/favicon.ico", "VK"],
  ["Госуслуги", "https://www.gosuslugi.ru/favicon.ico", "ГУ"], ["Wildberries", "https://www.wildberries.ru/favicon.ico", "WB"],
  ["Сбер", "https://sber.ru/favicon.ico", "СБ"], ["Авито", "https://www.avito.ru/favicon.ico", "АВ"],
];
const NET = { mob: "мобильный", wifi: "Wi-Fi", vpn: "с VPN", "": "проверка" };
// оператор с сервера → код для ссылки в бота (в start-параметре можно только латиницу)
const LOW_N = 10;   // меньше проверок у оператора — цифры могут быть случайными
const OP_CODE = { "МТС": "mts", "Билайн": "beeline", "МегаФон": "megafon", "Т2": "t2", "Yota": "yota",
  "Ростелеком": "rt", "Дом.ру": "domru", "МГТС": "mgts" };

// ---------- Telegram ----------
const tg = window.Telegram && Telegram.WebApp;
const inTg = !!(tg && tg.initData);
const $ = id => document.getElementById(id);
const haptic = (kind, v) => { try { inTg && tg.HapticFeedback[kind](v); } catch (e) {} };
const openTg = url => inTg ? tg.openTelegramLink(url) : window.open(url, "_blank");
const ver = v => { try { return inTg && tg.isVersionAtLeast(v); } catch (e) { return false; } };

if (inTg) {
  document.documentElement.classList.add("tg");
  tg.ready(); tg.expand();
  try { tg.setHeaderColor("secondary_bg_color"); tg.setBackgroundColor("secondary_bg_color"); } catch (e) {}
  // на телефоне — во весь экран, отступы сверху даёт --tg-content-safe-area-inset-top
  if (ver("8.0") && /android|ios/.test(tg.platform)) { try { tg.requestFullscreen(); } catch (e) {} }
}

// тема: auto — цвета Telegram, light/dark — свои. Выбор хранится на устройстве
const THEME_BG = { light: "#efeff3", dark: "#0e1013" };
function setTheme(t, save) {
  if (!THEME_BG[t]) t = "auto";
  const root = document.documentElement;
  root.classList.remove("theme-light", "theme-dark");
  if (t !== "auto") root.classList.add("theme-" + t);
  try {
    if (inTg) {
      tg.setHeaderColor(t === "auto" ? "secondary_bg_color" : THEME_BG[t]);
      tg.setBackgroundColor(t === "auto" ? "secondary_bg_color" : THEME_BG[t]);
    }
  } catch (e) {}
  document.querySelectorAll("#theme button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
  if (save) try { localStorage.setItem("theme", t); } catch (e) {}
}
let savedTheme = "auto";
try { savedTheme = localStorage.getItem("theme") || "auto"; } catch (e) {}
setTheme(savedTheme, false);
document.querySelectorAll("#theme button").forEach(b => b.onclick = () => { haptic("selectionChanged"); setTheme(b.dataset.t, true); });

// счётчики воронки: только название события, без пользователя
function ev(name) {
  try { fetch(API + "/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ev: name }), keepalive: true }).catch(() => {}); } catch (e) {}
}
ev("open");

// ---------- хранилище истории: облако Telegram, иначе браузер ----------
const store = {
  get(k) {
    return new Promise(res => {
      if (inTg && ver("6.9")) { try { tg.CloudStorage.getItem(k, (e, v) => res(e ? null : v)); return; } catch (e) {} }
      try { res(localStorage.getItem(k)); } catch (e) { res(null); }
    });
  },
  set(k, v) {
    if (inTg && ver("6.9")) { try { tg.CloudStorage.setItem(k, v); return; } catch (e) {} }
    try { localStorage.setItem(k, v); } catch (e) {}
  },
};
let history = [];
store.get("hist").then(v => { try { history = JSON.parse(v || "[]"); } catch (e) { history = []; } });

// ---------- выбор сети ----------
let net = "";
const guessNet = () => { try { const t = navigator.connection && navigator.connection.type; return t === "cellular" ? "mob" : t === "wifi" ? "wifi" : ""; } catch (e) { return ""; } };
function setNet(v) {
  net = v;
  document.querySelectorAll("#net button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
}
setNet(guessNet());
document.querySelectorAll("#net button").forEach(b => b.onclick = () => { haptic("selectionChanged"); setNet(net === b.dataset.v ? "" : b.dataset.v); });

// ---------- шкала ----------
const ALL = () => [...MAIN.map(x => mk(x, "main")), ...EXTRA.map(x => mk(x, "extra")), ...LOCAL.map(x => mk(x, "local"))];
function mk([name, url, mono, title], group) {
  return { name, url, mono, title: title || name, group, host: new URL(url).host.replace(/^www\./, ""), state: null, ms: null };
}
function dial(el, list, center) {
  const n = list.length, R = 108, r = 88, c = 124;
  let lines = "";
  list.forEach((it, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 + Math.PI / n;
    const x1 = c + Math.cos(a) * r, y1 = c + Math.sin(a) * r, x2 = c + Math.cos(a) * R, y2 = c + Math.sin(a) * R;
    lines += `<line class="tick ${it.group === "local" ? "local" : ""}" id="t-${i}-${el}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  });
  $(el).innerHTML = `<svg viewBox="0 0 248 248">${lines}</svg><div class="core">${center}</div>`;
}
dial("dial0", ALL(), `<svg class="glyph"><use href="#i-signal"/></svg>`);

function show(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("on", s.id === id));
  window.scrollTo({ top: 0 });
}

// ---------- проверка ----------
async function probe(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  const t0 = performance.now();
  try {
    await fetch(url + "?_=" + Date.now(), { mode: "no-cors", cache: "no-store", signal: ctrl.signal });
    return performance.now() - t0;
  } catch (e) { return null; } finally { clearTimeout(timer); }
}
function probeImg(url) {
  return new Promise(res => {
    const im = new Image(), t0 = performance.now();
    const timer = setTimeout(() => { im.src = ""; res(null); }, TIMEOUT);
    im.onload = () => { clearTimeout(timer); res(Math.round(performance.now() - t0)); };
    im.onerror = () => { clearTimeout(timer); res(null); };
    im.src = url + (url.includes("?") ? "&" : "?") + "_=" + Date.now();
  });
}
async function check(it) {
  let best = await probe(it.url);
  if (best === null || best > SLOW) {
    const again = await probe(it.url);
    if (again !== null && (best === null || again < best)) best = again;
  }
  it.ms = best === null ? null : Math.round(best);
  it.state = best === null ? "bad" : best > SLOW ? "slow" : "ok";
  return it;
}
const WORD = { ok: "открылся", slow: "медленно", bad: "нет ответа" };

let items = [], result = null, running = false, prev = null, speed = {};

async function run() {
  if (running) return;
  running = true;
  // прошлая проверка: из этой сессии, а при первом запуске — из сохранённой истории (она живёт в облаке Telegram)
  if (result) prev = result;
  else if (history.length) prev = { ...history[0], states: history[0].st };
  result = null;
  haptic("impactOccurred", "medium");
  ev("check");
  if (inTg) tg.MainButton.hide();
  items = ALL();
  dial("dial1", items, `<div class="num" id="ck-num">0</div><div class="of">из ${items.length}</div>`);
  $("log").innerHTML = "";
  $("ck-label").textContent = net ? `замеряю · ${NET[net]}` : "замеряю";
  show("s-check");
  let done = 0;
  speed = {};
  const thumb = Promise.all(SPEED.map(([n, u]) => probeImg(u).then(ms => { speed[n] = ms; })));
  await Promise.all(items.map((it, i) => check(it).then(() => {
    done++;
    $("ck-num").textContent = done;
    $("t-" + i + "-dial1").classList.add(it.state);
    const l = document.createElement("div");
    l.className = "l";
    l.innerHTML = `<span class="d">${it.host}</span><span class="lead-dots"></span><span class="ms">${it.ms === null ? "—" : it.ms + " мс"}</span><span class="st ${it.state}">${WORD[it.state]}</span>`;
    $("log").appendChild(l);
    while ($("log").children.length > 11) $("log").firstChild.remove();
    haptic(it.state === "ok" ? "selectionChanged" : "impactOccurred", "light");
  })));
  await thumb;
  $("ck-label").textContent = "считаю итог";
  await new Promise(r => setTimeout(r, 450));
  result = verdict();
  result.net = net;
  result.ts = Date.now();
  result.states = items.filter(i => i.group !== "local").map(i => i.state[0]).join("");
  const rep = net === "vpn" ? null : await report();   // замер через VPN в карту не отправляем: он не про оператора
  renderResult(rep);
  saveHistory();
  running = false;
}

// ---------- разбор ----------
const foreignOf = list => list.filter(i => i.group !== "local");
function verdict() {
  const foreign = foreignOf(items);
  const localOk = items.filter(i => i.group === "local").some(i => i.state !== "bad");
  const bad = foreign.filter(i => i.state === "bad"), slow = foreign.filter(i => i.state === "slow");
  const ok = foreign.length - bad.length - slow.length;
  const base = { ok, total: foreign.length, bad: bad.map(i => i.name), slow: slow.map(i => i.name) };
  if (!localOk) return { ...base, cause: "outage", title: "Нет<br>интернета",
    text: "Не открываются даже Яндекс и Госуслуги. Это не блокировка, а сбой связи или отключение мобильного интернета. VPN тут не поможет: ему тоже нужен интернет" };
  if (net === "vpn" && !bad.length) return { ...base, cause: "vpn_ok", title: "С VPN<br>всё работает",
    text: "Все сервисы открылись. Если что-то всё равно тормозит, попробуйте другой сервер в той же группе" };
  if (net === "vpn" && bad.length >= foreign.length * 0.7) return { ...base, cause: "vpn_bad", title: "VPN не<br>пробивает",
    text: "С включённым VPN не открылось почти ничего, хотя российские сайты работают. Похоже, VPN не подключается: на мобильном с белыми списками обычные серверы не пробиваются, нужны серверы под белые списки" };
  if (net === "vpn" && bad.length) {
    const ai = bad.filter(i => AI.includes(i.name)), other = bad.filter(i => !AI.includes(i.name));
    const gem = ai.some(i => i.name === "Gemini");
    if (!other.length && ai.length) return { ...base, cause: "vpn_ai", title: gem ? "Gemini<br>узнал VPN" : "ChatGPT<br>узнал VPN",
      text: (gem ? "Остальное открылось, а Gemini нет. Google узнаёт большинство VPN-серверов и не пускает с них, поэтому для Gemini нужны определённые выделенные серверы. Переключитесь на такой и перезапустите Gemini"
        : "Остальное открылось, а ChatGPT нет. OpenAI не пускает с части VPN-серверов: смените сервер или страну и перезапустите ChatGPT") };
    return { ...base, cause: "vpn_part", title: `${bad.length} из ${foreign.length}<br>${pl(bad.length, "не открылся", "не открылись")}`,
      text: `С VPN ${pl(bad.length, "не открылся", "не открылись")} ${list(bad.map(i => i.title))}. Смените сервер в той же группе. Если не помогло, напишите в поддержку SkyrimVPN` + (gem && net !== "mob" ? ". Для Gemini используйте выделенные серверы, обычные Google узнаёт" : "") };
  }
  if (bad.length >= foreign.length * 0.7) return { ...base, cause: "whitelist", title: "Белые<br>списки",
    text: "Российские сайты открываются, а почти всё остальное нет. Оператор пропускает трафик только к разрешённым сайтам, и обычный VPN тоже часто не подключается" };
  if (!bad.length && !slow.length) {
    const sl = slowImgs();
    return { ...base, cause: "ok", title: sl.length ? "Открывается,<br>но медленно" : "Всё<br>открывается",
      text: sl.length
        ? `Сайты открываются, но картинки ${list(sl.map(n => n === "Telegram Web" ? "Telegram" : n))} грузятся медленно (больше ${SLOW_IMG / 1000} с). Похоже на замедление: фото, видео и ролики будут тормозить`
        : "Если VPN был включён, выключите его и проверьте снова. Если YouTube всё равно тормозит, это замедление видеопотока" };
  }
  const all = bad.concat(slow);
  const ai = all.filter(i => COMPANY.includes(i.name)), other = all.filter(i => !COMPANY.includes(i.name));
  const gem = ai.some(i => i.name === "Gemini"), gpt = ai.some(i => i.name === "ChatGPT");
  const gone = ai.filter(i => GONE.includes(i.name)).map(i => i.title);
  const aiParts = [];
  // на мобильном с белыми списками серверы под Gemini не советуем — там работает только «Мобильный | АВТО»
  if (gem && net === "mob") aiParts.push(`${gpt ? "ChatGPT и Gemini" : "Gemini"} Россия не блокирует: ${gpt ? "OpenAI и Google сами закрыли" : "Google сам закрыл"} доступ из России. Нужен VPN с зарубежным сервером`);
  else if (gem && gpt) aiParts.push("ChatGPT и Gemini Россия не блокирует: OpenAI и Google сами закрыли доступ из России. Нужен VPN с зарубежным сервером, а для Gemini — определённые выделенные серверы: обычные VPN-серверы Google узнаёт и не пускает");
  else if (gem) aiParts.push("Gemini Россия не блокирует: Google сам не пускает из России. Нужен VPN, причём не любой — обычные VPN-серверы Google узнаёт, поэтому для Gemini нужны определённые выделенные серверы");
  else if (gpt) aiParts.push("ChatGPT Россия не блокирует: OpenAI сама закрыла доступ из России. Поможет VPN с зарубежным сервером");
  if (gone.length) aiParts.push(`${gone.join(" и ")} ${pl(gone.length, "ушёл", "ушли")} из России сами в 2022 году, нужен VPN с зарубежным сервером`);
  const aiText = aiParts.join(". ");
  if (!other.length && !gem && !gpt) return { ...base, cause: "ai", title: `${gone.join(", ")}<br>${pl(gone.length, "ушёл", "ушли")} сам${gone.length > 1 ? "и" : ""}`,
    text: `Всё остальное открылось. ${aiText}` };
  if (!other.length) return { ...base, cause: "ai", title: gem && gpt ? "Нейросети<br>не пускают" : gem ? "Gemini<br>не пускает" : "ChatGPT<br>не пускает",
    text: `Всё остальное открылось. ${aiText}` };
  const names = other.map(i => i.title);
  return { ...base, cause: "partial", title: `${all.length} из ${foreign.length}<br>${pl(all.length, "не работает", "не работают")}`,
    text: `${pl(names.length, "Не открывается", "Не открываются")} ${list(names)}. Это блокировки и ограничения в России, перезагрузка телефона тут не поможет` + (ai.length ? `. ${aiText}` : "") };
}

// сервисы, где открылся сайт, но картинка с их сервера грузится слишком долго
const slowImgs = () => SPEED.map(s => s[0]).filter(n => speed[n] != null && speed[n] > SLOW_IMG);

// нейросети не блокирует Россия — их закрыли сами компании, и проверка сайта не видит «недоступно в вашей стране»
const AI = ["ChatGPT", "Gemini"];
// закрыли доступ сами компании, а не Роскомнадзор
const GONE = ["Netflix", "Spotify"];
const COMPANY = AI.concat(GONE);
// 1 открылся / 2 открылись; 11 — «открылись»
const pl = (n, one, many) => (n % 10 === 1 && n % 100 !== 11 ? one : many);
const list = names => names.slice(0, 5).join(", ") + (names.length > 5 ? " и ещё " + (names.length - 5) : "");

// метка для главного бота: по ней видно, какой диагноз лучше доходит до оплаты
function diagTag(v) {
  if (v.cause === "whitelist") return "diag_wl";
  const bad = v.bad.concat(v.slow);
  if (bad.includes("YouTube")) return "diag_yt";
  if (bad.includes("ChatGPT") || bad.includes("Gemini")) return "diag_ai";
  if (v.cause === "vpn_bad") return "diag_wl";
  if (v.cause === "partial" || v.cause === "vpn_part" || v.cause === "vpn_bad") return "diag_part";
  return "diag_ok";
}

// какая группа серверов SkyrimVPN подойдёт (названия групп — из досье)
function offerFor(v) {
  const bad = v.bad.concat(v.slow);
  const gem = bad.includes("Gemini");
  if (v.cause === "vpn_ai" && gem)
    return { text: "Для Gemini в SkyrimVPN есть выделенные серверы. Если у вас другой VPN, попробуйте 3 дня бесплатно",
      fit: "Для Gemini: «Gemini | АВТО»" };
  if (v.cause === "vpn_bad" || v.cause === "vpn_part")
    return { text: "Если это не SkyrimVPN: у нас есть серверы под белые списки на мобильном. 3 дня бесплатно",
      fit: "На мобильном: «Мобильный | АВТО»" };
  if (v.cause === "whitelist" || net === "mob")
    return { text: "Работает и на белых списках: для мобильного интернета есть отдельная группа серверов. Бот сам предложит пробный период при первом запуске",
      fit: "Вам подойдёт: «Мобильный | АВТО»" };
  if (gem)
    return { text: "Для Gemini в SkyrimVPN есть выделенные серверы, которые Google пускает. Бот сам предложит пробный период при первом запуске",
      fit: "Для Gemini: «Gemini | АВТО»" };
  if (bad.includes("ChatGPT") && v.cause === "ai")
    return { text: "ChatGPT откроется через любой зарубежный сервер. Бот сам предложит пробный период при первом запуске", fit: "Дома подойдёт: «Быстрый | АВТО»" };
  if (bad.includes("YouTube"))
    return { text: "Откроет всё, что сейчас не открылось. Для YouTube есть сервер в Москве, через который ролики идут без рекламы",
      fit: "Для YouTube: «Москва [YouTube Без рекламы]»" };
  return { text: "Откроет всё, что сейчас не открылось. Бот сам предложит пробный период при первом запуске", fit: "Дома подойдёт: «Быстрый | АВТО»" };
}

async function report() {
  const r = Object.fromEntries(items.map(i => [i.name, i.state]));
  try {
    const res = await fetch(API + "/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ r }) });
    return await res.json();
  } catch (e) { return null; }
}

function cellHtml(it) {
  const sp = speed[it.name];
  const yt = sp != null && it.state === "ok" && sp > SLOW_IMG
    ? `<span class="yt-note">картинка грузится ${(sp / 1000).toFixed(1)} с, похоже на замедление</span>`
    : AI.includes(it.name) && it.state === "ok" && net !== "vpn"
    ? `<span class="yt-note">сайт открылся, но без VPN ${it.name} всё равно пишет «недоступно в вашей стране»</span>` : "";
  return `<div class="cell ${it.state}"><div class="mono-badge">${it.mono}</div>
    <div class="nm">${it.title}<small>${it.host}${it.ms !== null ? " · " + it.ms + " мс" : ""}</small>${yt}</div>
    <div class="state ${it.state}">${WORD[it.state]}</div></div>`;
}
const printHtml = (states, local) =>
  states.split("").map((c, i) => `<b class="${{ o: "ok", s: "slow", b: "bad" }[c]}" style="animation-delay:${i * 18}ms"></b>`).join("") + (local || "");

function renderResult(rep) {
  const v = result;
  $("v-title").innerHTML = v.title; $("v-text").textContent = v.text;
  const op = rep && rep.op && rep.op !== "Другой" ? rep.op : (prev && prev.op) || null;
  v.op = op; v.rc = (rep && rep.rc) || (prev && prev.rc) || null;
  $("v-place").classList.toggle("hidden", !op);
  if (op) $("v-place").querySelector("span").textContent = op + (REGIONS[v.rc] ? " · " + REGIONS[v.rc] : "") + (net ? " · " + NET[net] : "");

  const locals = items.filter(i => i.group === "local").map(i => `<b class="${i.state} local"></b>`).join("");
  $("print").innerHTML = printHtml(v.states, locals);
  $("lg-ok").textContent = `${v.ok} ${pl(v.ok, "открылся", "открылись")}`; $("lg-slow").textContent = `${v.slow.length} медленно`; $("lg-bad").textContent = `${v.bad.length} нет`;

  const showOffer = ["whitelist", "partial", "ai", "vpn_ai", "vpn_bad", "vpn_part"].includes(v.cause) || (v.cause === "ok" && slowImgs().length > 0);
  $("offer").classList.toggle("hidden", !showOffer);
  const o = offerFor(v);
  $("offer-text").textContent = o.text; $("offer-fit").textContent = o.fit;

  renderCompare();
  renderProxies(v);

  const order = { bad: 0, slow: 1, ok: 2 };
  const main = items.filter(i => i.group === "main").sort((a, b) => order[a.state] - order[b.state]);
  const rest = items.filter(i => i.group !== "main").sort((a, b) => order[a.state] - order[b.state]);
  $("cnt").textContent = `${v.ok} из ${v.total} ${pl(v.ok, "работает", "работают")}`;
  $("res-list").innerHTML = main.map(cellHtml).join("")
    + `<div id="rest" class="hidden">${rest.map(cellHtml).join("")}</div>`
    + `<button class="expand" id="more">Ещё ${rest.length}, включая российские сайты</button>`;
  $("more").onclick = () => { $("rest").classList.remove("hidden"); $("more").remove(); };

  show("s-result");
  haptic("notificationOccurred", v.cause === "ok" || v.cause === "vpn_ok" ? "success" : v.cause === "outage" ? "error" : "warning");
  if (inTg) {
    if (showOffer) tg.MainButton.setParams({ text: "SkyrimVPN: 3 дня бесплатно", is_visible: true });
    else tg.MainButton.hide();
  }
  loadOperator(op);
}

// ---------- сравнение с прошлой проверкой ----------
function renderCompare() {
  const box = $("compare"), a = prev, b = result;
  // историю нельзя сравнивать, если набор сервисов с тех пор изменился
  if (!a || !b || !a.states || a.states.length !== b.states.length) { box.classList.add("hidden"); return; }
  ev("compare");
  const when = a.ts ? new Date(a.ts).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const la = NET[a.net] || "до", lb = NET[b.net] || "сейчас";
  const diff = b.ok - a.ok;
  let note;
  if (b.net === "vpn" && diff > 0) note = `С VPN открылось на ${diff} больше. Это и есть разница, которую даёт VPN на вашей сети`;
  else if (a.net === "wifi" && b.net === "mob" && diff < 0) note = "На мобильном открывается меньше, чем по Wi-Fi. Значит, ограничения у мобильного оператора, а не в телефоне";
  else if (a.net === "mob" && b.net === "wifi" && diff > 0) note = "По Wi-Fi открывается больше, чем на мобильном. Ограничения у мобильного оператора, телефон в порядке";
  else if (diff === 0) note = "Картина та же. Если сеть меняли, ограничения одинаковые на обеих";
  else note = diff > 0 ? `Открылось на ${diff} больше, чем в прошлый раз` : `Открылось на ${-diff} меньше, чем в прошлый раз`;
  box.innerHTML = `<div class="head"><b>${a.ok} → ${b.ok}</b><span>из ${b.total} сервисов<br>${la} → ${lb}${when ? `<br>прошлая: ${when}` : ""}</span></div>
    <div class="row"><small>${la}</small><div class="print">${printHtml(a.states)}</div><em>${a.ok}</em></div>
    <div class="row"><small>${lb}</small><div class="print">${printHtml(b.states)}</div><em>${b.ok}</em></div>
    <p>${note}</p>`;
  box.style.setProperty("--n", b.total);
  box.querySelectorAll(".print").forEach(p => p.style.gridTemplateColumns = `repeat(${b.total}, 1fr)`);
  box.classList.remove("hidden");
}

// ---------- прокси для Telegram ----------
let proxies = null;
async function renderProxies(v) {
  const tgBad = items.find(i => i.name === "Telegram Web").state !== "ok";
  const need = (tgBad || v.cause === "whitelist") && net !== "vpn";
  $("proxy-box").classList.toggle("hidden", !need);
  if (!need) return;
  $("proxy-list").innerHTML = `<div class="op-note" style="padding-top:12px">Загружаю свежие прокси…</div>`;
  try { proxies = proxies || await (await fetch(PROXY_JSON, { cache: "no-store" })).json(); } catch (e) { proxies = null; }
  const list = proxies && proxies.proxies ? proxies.proxies.slice(0, 3) : [];
  if (!list.length) {
    $("proxy-list").innerHTML = `<div class="op-note" style="padding-top:12px">Список прокси не загрузился, попробуйте позже</div>`;
    return;
  }
  $("proxy-upd").textContent = proxies.updated ? "обновлён " + proxies.updated.split(" ")[1] : "";
  $("proxy-list").innerHTML = list.map((p, i) => `<div class="cell"><div class="mono-badge">${String(i + 1).padStart(2, "0")}</div>
    <div class="nm">Прокси ${i + 1}<small>${p.server}:${p.port}</small></div>
    <button class="proxy-btn" data-link="${p.link}"><svg><use href="#i-plug"/></svg>Подключить</button></div>`).join("");
  $("proxy-list").querySelectorAll(".proxy-btn").forEach(b => b.onclick = () => { haptic("impactOccurred", "light"); ev("proxy"); openTg(b.dataset.link); });
}

// ---------- оператор и лента по России ----------
async function loadOperator(op) {
  const box = $("op-card");
  let s = null;
  try { s = await (await fetch(API + "/stats?hours=24")).json(); } catch (e) {}
  renderFeed(s);
  if (!op) {
    $("op-title").textContent = "оператор";
    box.innerHTML = `<div class="op-note" style="padding-top:12px">Оператора определить не удалось. Сводка по всем есть на <a href="${MAP_URL}" target="_blank" style="color:var(--accent)">карте блокировок</a></div>`;
    return;
  }
  $("op-title").textContent = op;
  const g = s && (s.operators || []).find(o => o.name === op);
  const oo = s && s.ooni && (s.ooni.operators || []).find(o => o.name === op);
  let html = "";
  if (g && g.bad) {
    if (g.n < LOW_N) html += `<div class="op-note">Мало данных: всего ${g.n} ${pl(g.n, "проверка", "проверок")} за сутки, цифры ниже могут быть случайными</div>`;
    const top = Object.entries(g.bad).sort((a, b) => b[1] - a[1])[0];
    html += `<div class="stat-row"><span>Проверок за сутки</span><b>${g.n}</b></div>
      <div class="stat-row"><span>Похоже на белые списки</span><b>${g.wl}%</b></div>
      <div class="stat-row"><span>Чаще всего не открывается</span><b style="font-size:15px">${top[0]} · ${top[1]}%</b></div>`;
  } else {
    html += `<div class="stat-row"><span>Проверок за сутки</span><b>${g ? g.n : "<3"}</b></div>
      <div class="op-note">Пока мало проверок у ${op}, чтобы показать разбивку${net === "vpn" ? "" : ". Ваша уже в сводке"}</div>`;
  }
  if (oo && oo.bad && oo.bad.YouTube != null) {
    html += `<div class="stat-row"><span>YouTube с ошибками, OONI за ${s.ooni.days} дн.</span><b>${oo.bad.YouTube}%</b></div>
      <div class="op-note">Замеры добровольцев, в основном с домашнего интернета</div>`;
  }
  box.innerHTML = html;
}

function renderFeed(s) {
  // только операторы, у которых за сутки хотя бы 3 проверки: меньше — это шум
  const ops = s && (s.operators || []).filter(o => o.bad && o.n >= 3 && o.name !== "Другой" && o.name !== "Не определено")
    .sort((a, b) => b.wl - a.wl).slice(0, 5);
  $("feed-box").classList.toggle("hidden", !ops || !ops.length);
  if (!ops || !ops.length) return;
  $("feed").innerHTML = ops.map(o => {
    const top = Object.entries(o.bad).sort((a, b) => b[1] - a[1])[0];
    return `<div class="feed-row"><span>${o.name}</span><b class="${o.wl >= 50 && o.n >= LOW_N ? "hot" : ""}">${o.wl}%</b>
      <small>${o.n} проверок${o.n < LOW_N ? " · мало данных" : ""} · хуже всего ${top[0]}</small></div>`;
  }).join("") + `<button class="expand" onclick="openLink('${MAP_URL}')">Карта блокировок по регионам</button>`;
}
window.openLink = url => { try { inTg ? tg.openLink(url) : window.open(url, "_blank"); } catch (e) {} };

// ---------- история ----------
function saveHistory() {
  const r = result;
  history.unshift({ ts: r.ts, net: r.net, ok: r.ok, total: r.total, st: r.states, op: r.op || "", c: r.cause });
  history = history.slice(0, 8);
  store.set("hist", JSON.stringify(history));   // ~8 записей по 100 символов: в лимит CloudStorage (4096) входит
  renderHistory();
}
function renderHistory() {
  const list = history.slice(1);   // первая — текущая проверка
  $("hist-box").classList.toggle("hidden", !list.length);
  if (!list.length) return;
  const fmt = ts => new Date(ts).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  $("hist").innerHTML = list.slice(0, 5).map(h => `<div class="hist-row">
    <div class="t">${h.ok} из ${h.total}${h.op ? " · " + h.op : ""}<small>${fmt(h.ts)}${h.net ? " · " + NET[h.net] : ""}</small></div>
    <div class="mini-print" style="grid-template-columns:repeat(${h.st.length},4px)">${h.st.split("").map(c => `<b class="${{ o: "ok", s: "slow", b: "bad" }[c]}"></b>`).join("")}</div></div>`).join("");
}
$("hist-clear").onclick = () => { history = history.slice(0, 1); store.set("hist", JSON.stringify(history)); renderHistory(); };

// ---------- картинка для сторис ----------
async function storyCanvas() {
  const v = result, W = 1080, H = 1920;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  try { await document.fonts.ready; } catch (e) {}
  const DISP = '"Unbounded", sans-serif', MONO = '"JetBrains Mono", monospace';
  x.fillStyle = "#0e1013"; x.fillRect(0, 0, W, H);
  const COL = { o: "#2fb35a", s: "#e09a12", b: "#e5484d" };
  // шкала
  const cx = W / 2, cy = 640, n = v.states.length;
  x.lineCap = "round"; x.lineWidth = 26;
  v.states.split("").forEach((s, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 + Math.PI / n;
    x.strokeStyle = COL[s];
    x.beginPath(); x.moveTo(cx + Math.cos(a) * 300, cy + Math.sin(a) * 300); x.lineTo(cx + Math.cos(a) * 372, cy + Math.sin(a) * 372); x.stroke();
  });
  x.fillStyle = "#eef0f3"; x.textAlign = "center";
  x.font = `700 200px ${DISP}`; x.fillText(String(v.ok), cx, cy + 66);
  x.fillStyle = "#7d838d"; x.font = `400 40px ${MONO}`; x.fillText(`из ${v.total} ${pl(v.ok, "открылся", "открылись")}`, cx, cy + 140);
  // заголовок
  x.textAlign = "left";
  x.fillStyle = "#7d838d"; x.font = `500 38px ${MONO}`; x.fillText("мой интернет сейчас", 90, 170);
  x.fillStyle = "#eef0f3"; x.font = `800 112px ${DISP}`;
  v.title.split("<br>").forEach((line, i) => x.fillText(line, 90, 1180 + i * 124));
  if (v.op) { x.fillStyle = "#7d838d"; x.font = `500 40px ${MONO}`; x.fillText(v.op + (REGIONS[v.rc] ? " · " + REGIONS[v.rc] : ""), 90, 1470); }
  // полоса
  const bw = (W - 180 - (n - 1) * 8) / n;
  v.states.split("").forEach((s, i) => { x.fillStyle = COL[s]; roundRect(x, 90 + i * (bw + 8), 1530, bw, 90, 8); });
  x.fillStyle = "#eef0f3"; x.font = `700 50px ${DISP}`; x.fillText("Проверь свой →", 90, 1760);
  x.fillStyle = "#6aa9ff"; x.font = `500 44px ${MONO}`; x.fillText("@" + SELF_BOT, 90, 1830);
  return c;
}
function roundRect(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.fill(); }

let storyBlob = null;
$("story").onclick = async () => {
  if (!result) return;
  haptic("impactOccurred", "light"); ev("story");
  const c = await storyCanvas();
  $("story-img").src = c.toDataURL("image/png");
  storyBlob = await new Promise(r => c.toBlob(r, "image/png"));
  const canFile = !!(navigator.canShare && storyBlob && navigator.canShare({ files: [new File([storyBlob], "check.png", { type: "image/png" })] }));
  $("sheet-share").classList.toggle("hidden", !canFile);
  $("sheet-hint").textContent = canFile ? "Отправьте в сторис или сохраните. Можно и удержать картинку" : "Нажмите и удерживайте картинку, чтобы сохранить, потом добавьте её в сторис";
  $("sheet").classList.remove("hidden");
};
$("sheet-share").onclick = async () => {
  try { await navigator.share({ files: [new File([storyBlob], "check.png", { type: "image/png" })], text: `Проверь свой интернет: t.me/${SELF_BOT}` }); } catch (e) {}
};
$("sheet-close").onclick = () => $("sheet").classList.add("hidden");
$("sheet").onclick = e => { if (e.target.id === "sheet") $("sheet").classList.add("hidden"); };

// ---------- кнопки ----------
function subLink() {
  const code = OP_CODE[result && result.op] || "other";
  const cause = { whitelist: "wl", outage: "out", partial: "bad", ok: "ok", vpn_ok: "ok" }[result && result.cause] || "bad";
  const rc = (result && result.rc || "").replace(/[^A-Z]/g, "").slice(0, 4);
  return `https://t.me/${SELF_BOT}?start=sub_${code}_${rc || "x"}_${cause}`;
}
const toVpn = () => { haptic("impactOccurred", "light"); ev("vpn"); openTg(VPN_BOT + diagTag(result)); };
$("go").onclick = run;
document.querySelectorAll("[data-again]").forEach(b => b.onclick = () => { setNet(b.dataset.again); run(); });
$("to-vpn").onclick = toVpn;
$("to-sub").onclick = () => { haptic("impactOccurred", "light"); ev("sub"); openTg(subLink()); };
$("to-text").onclick = e => { e.preventDefault(); openTg(`https://t.me/${SELF_BOT}?start=text`); };
$("share").onclick = () => {
  ev("share");
  const text = result && result.cause !== "ok" ? `Проверил интернет: ${result.ok} из ${result.total} сервисов открываются. Проверь у себя` : "Проверь, что не грузится у тебя";
  openTg(`https://t.me/share/url?url=${encodeURIComponent("https://t.me/" + SELF_BOT)}&text=${encodeURIComponent(text)}`);
};
// «На главный экран» — с Bot API 8.0, и только если ярлыка ещё нет
if (ver("8.0") && tg.addToHomeScreen) {
  try {
    tg.checkHomeScreenStatus(st => { if (st !== "added" && st !== "unsupported") $("home").classList.remove("hidden"); });
  } catch (e) {}
  $("home").onclick = () => { ev("home"); try { tg.addToHomeScreen(); } catch (e) {} };
}
if (inTg) {
  tg.MainButton.setParams({ text: "Проверить", is_visible: true });
  tg.MainButton.onClick(() => (result && !running ? toVpn() : run()));
  $("go").classList.add("hidden");
}


// ---------- поддержать проект: кошельки владельца, адреса менять только по его слову ----------
const WALLETS = [
  ["BTC", "Bitcoin", "1DBaYqerTuZBmzaHjLKvmo8FY9uwJWHuAW"],
  ["ERC20", "Ethereum, USDT/USDC", "0x6abc6b08e5ca1170c9af2dc2238582c8a50027ce"],
  ["BEP20", "BNB Smart Chain", "0x6abc6b08e5ca1170c9af2dc2238582c8a50027ce"],
  ["TRC20", "Tron, USDT", "TDy8ToDuZ7np2oGWWhLTTDbH6MhVGAsiuS"],
  ["TON", "Toncoin", "UQC5F8cLIvNOGDJkeA8eZDHtmuVm2U2Vcd7322xCuM0bI7Mr"],
];
$("wallets").innerHTML = WALLETS.map(([n, d, a]) =>
  `<button class="wallet" data-a="${a}"><b>${n}<small>${d}</small></b><span class="cp">копировать</span><code>${a}</code></button>`).join("");
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
  const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
  ta.remove(); return ok;
}
document.querySelectorAll(".wallet").forEach(b => b.onclick = async () => {
  const ok = await copyText(b.dataset.a);
  haptic("notificationOccurred", ok ? "success" : "error");
  document.querySelectorAll(".wallet").forEach(x => { x.classList.remove("copied"); x.querySelector(".cp").textContent = "копировать"; });
  b.classList.toggle("copied", ok); b.querySelector(".cp").textContent = ok ? "скопировано" : "выделите адрес";
});
document.querySelectorAll(".donate-open").forEach(el => el.onclick = e => {
  e.preventDefault(); haptic("impactOccurred", "light"); ev("donate");
  $("donate").classList.remove("hidden");
});
$("donate-close").onclick = () => $("donate").classList.add("hidden");
$("donate").onclick = e => { if (e.target.id === "donate") $("donate").classList.add("hidden"); };
