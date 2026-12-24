// Hitung mundur lomba lari berikutnya: hari tersisa, target waktu & pace, jalur 8 minggu terakhir, lalu lomba-lomba berikutnya.
// Daftar lomba dikirim dari aplikasi lari lewat menu Bagikan: satu baris "RAL1;t=…;r=nama|yyyy-mm-dd|km|target|daftar|jam~…".
const M = Modifier, P = ColorProvider, { Normal, SemiBold } = FontWeight, middle = Alignment.CenterVertically;
const K = { ground: P("#121214", "#121214"), ink: P("#FFFFFF", "#FFFFFF"), soft: P("#BDBDBE", "#BDBDBE"), muted: P("#9C9C9D", "#9C9C9D"), box: P("#232326", "#232326"), accent: P("#FEC394", "#FEC394"), onAccent: P("#121214", "#121214"), track: P("#464648", "#464648") };

// Sampai data pertama dikirim dari aplikasi: jadwal lama yang bertanggal pasti.
const FALLBACK = { races: [
  { name: "BTN 5K", date: "2027-01-17", km: 5, target: 1800, reg: null, start: null },
  { name: "Depok 5K", date: "2027-01-31", km: 5, target: 2700, reg: null, start: null },
  { name: "Tring 10K", date: "2027-04-04", km: 10, target: 4800, reg: null, start: null },
  { name: "JIM 10K", date: "2027-06-12", km: 10, target: 3600, reg: null, start: null },
] };
const WINDOW = 56; // jalur: 8 minggu terakhir sebelum lomba
const LOC = "id-ID";

// SYSTEM, from parts.js, as it is
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > '\u2E7F' ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const label = (K, text, icon, m = M) => Row(m, { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(6) }, icon ? Icon(icon, M.size(20), { tint: K.ink }) : null, say(text, 15, FontWeight.Normal, K.soft));
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const lane = (K, share, head, says) => Box(M.fillMaxWidth().height(36).semantics({ contentDescription: says }), { contentAlignment: Alignment.CenterStart }, Box(M.fillMaxWidth().height(12).background(K.track, CircleShape)), Row(M.fillMaxWidth(), { verticalAlignment: Alignment.CenterVertically }, Box(M.weight(Math.max(0.001, share || 0)).height(12).background(K.accent, RoundedCornerShape({ topStart: 6, bottomStart: 6 }))), Box(M.size(36).background(K.accent, CircleShape), { contentAlignment: Alignment.Center }, head), Spacer(M.weight(Math.max(0.001, 1 - (share || 0))))));
// DATES
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));

const clock = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60, p = n => String(n).padStart(2, "0"); return h ? `${h}:${p(m)}:${p(r)}` : `${m}:${p(r)}`; };
const pace = r => clock(Math.round(r.target / r.km)) + "/km";

// "RAL1;t=…;r=…" → { races }, null if it is not ours
function parse(text) {
  const t = String(text ?? "").trim();
  if (!t.startsWith("RAL1;") || t.length > 500) return null;
  const f = {};
  for (const p of t.split(";").slice(1)) { const i = p.indexOf("="); if (i > 0) f[p.slice(0, i)] = p.slice(i + 1); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.t ?? "") || f.r === undefined) return null;
  const races = [];
  for (const part of f.r.split("~").filter(Boolean)) {
    const [name, date, km, target, reg, start] = part.split("|");
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") || !(+km > 0)) return null;
    races.push({ name: name.trim(), date, km: +km, target: +target > 0 ? Math.round(+target) : null, reg: reg === "1" ? true : reg === "0" ? false : null, start: /^\d{2}:\d{2}$/.test(start ?? "") ? start : null });
  }
  return { races };
}
// Lomba yang belum lewat, hari tersisa dihitung dari tanggal di HP.
function upcoming(ctx, data) {
  const today = dayOf(ctx.now, ctx.timeZone);
  return data.races.map(r => { const d = dayOf(r.date); return { ...r, day: d, left: d - today }; }).filter(r => r.left >= 0);
}

widget = {
  initialState: { raw: null, got: 0 }, refreshMinutes: 720,
  timeline(ctx) { return midnights(ctx.now); },
  actions: {
    add(ctx, a) {
      if (!parse(a?.text)) throw new Error("Teks ini bukan data lomba dari aplikasi lari");
      ctx.state.raw = String(a.text).trim();
      ctx.state.got = ctx.now;
    },
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.size, E = edge(ctx), data = parse(ctx.state.raw) ?? (ctx.state.raw ? null : FALLBACK), list = data ? upcoming(ctx, data) : [], next = list[0];
    const fs = Math.min(Math.max(ctx.fontScale || 1, 1), 1.3), lh = s => Math.ceil(s * 1.3 * fs);
    const root = (...c) => Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize(), c));
    const add = () => disc("add", "Tempel data lomba", action("add"), K.accent, K.onAccent, M.requiredSize(40));
    const flat = H < 140;
    // the same top row in each state: the label and + at the top end
    const topRow = text => Row(M.fillMaxWidth().padding({ start: E, end: 8, top: E - 4 }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(8) }, label(K, text, W >= 170 ? "flag" : null, M.weight(1)), add());
    if (!next) {
      const title = !data || !data.races.length ? "Belum ada lomba" : "Musim selesai", meta = !data ? "Kirim dari aplikasi lari" : !data.races.length ? "Tambah lomba di aplikasi" : "Semua lomba selesai";
      if (flat) return root(Row(M.fillMaxSize().padding({ start: E, end: 8 }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) },
        Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(2) }, say(title, 20, FontWeight.Bold, K.ink), W >= 300 ? say(meta, 13, Normal, K.soft) : null), add()));
      const tSize = heroSize(title, W - 2 * E, 28);
      return root(topRow(W - 2 * E >= 180 ? "Lomba berikutnya" : "Lomba"), Column(M.weight(1).fillMaxWidth().padding({ start: E, end: E, top: 4, bottom: E }), { verticalArrangement: Arrangement.spacedBy(6) },
        say(title, tSize, FontWeight.Bold, K.ink, M, { maxLines: 2 }), W >= 170 ? say(meta, 13, Normal, K.soft, M, { maxLines: 2 }) : null, Spacer(M.weight(1)),
        H >= 260 ? lane(K, data && data.races.length ? 1 : 0, Icon("flag", M.size(20), { tint: K.onAccent }), title) : null));
    }
    const days = r => (r.left === 0 ? "Hari ini" : r.left + " hari");
    const short = r => sayDay(r.day, LOC, { day: "numeric", month: "short" }) + (r.start ? " " + r.start : "");
    const share = Math.min(1, Math.max(0, (WINDOW - next.left) / WINDOW));
    const rest = list.slice(1);
    const split = f === "wide" || (f === "large" && H < 420);
    const colW = split && !flat ? (W - 2 * E - 16) / 2 : W - 2 * E, narrow = colW < 170;

    // Hero: angka hari besar + "hari" kecil.
    const unit = next.left > 0, heroText = unit ? String(next.left) : days(next);
    const big = heroSize(heroText, colW - (unit ? 44 : 0), f === "small" || f === "tall" ? 34 : 48);
    const says = days(next) + " lagi ke " + next.name;
    const hero = m => Row(m.semantics({ contentDescription: says }), { verticalAlignment: Alignment.Bottom, horizontalArrangement: Arrangement.spacedBy(6) },
      say(heroText, big, FontWeight.Bold, K.ink), unit ? say("hari", 15, Normal, K.soft, M.padding({ bottom: Math.round(big * 0.18) })) : null);
    const metaOf = cw => {
      const reg = next.reg === false ? "belum daftar" : null;
      if (cw < 170) return next.target ? "Target " + clock(next.target) : reg ?? short(next);
      return [short(next), next.target ? "target " + clock(next.target) + (cw >= 260 ? " · " + pace(next) : "") : null, reg].filter(Boolean).join(" · ");
    };
    const info = (m, cw, meta = true, lines = 2) => Column(m, { verticalArrangement: Arrangement.spacedBy(6) },
      say(next.name, 15, SemiBold, K.ink, M, { maxLines: lines }), meta ? say(metaOf(cw), 13, Normal, K.soft, M, { maxLines: 2 }) : null);
    const headH = (cw, meta = true, lines = 2) => Math.ceil(big * 1.2) + 4 + lh(15) * (cw < 120 ? lines : 1) + (meta ? 6 + lh(13) * (cw < 170 ? 1 : 2) : 0);
    // what the room holds: meta line and 2 lines of name only where they fit
    const fit = (cw, avail) => headH(cw, true) <= avail ? { meta: true, lines: 2 } : headH(cw, false) <= avail ? { meta: false, lines: 2 } : { meta: false, lines: 1 };
    const head = (m, cw, avail) => { const ft = fit(cw, avail); return Column(m, { verticalArrangement: Arrangement.spacedBy(4) }, hero(M), info(M, cw, ft.meta, ft.lines)); };
    const usedH = (cw, avail) => { const ft = fit(cw, avail); return headH(cw, ft.meta, ft.lines); };
    const track = m => lane(K, share, Icon("flag", M.size(20), { tint: K.onAccent }), next.left + " hari lagi, dihitung dari 8 minggu");

    // Lomba berikutnya lagi: nama, lalu tanggal dan sisa hari.
    const s = narrow ? 13 : 15, pitch = lh(s) * 2 + 4 + 14;
    const sub = r => short(r) + (r.reg === false && !narrow ? " · belum daftar" : "");
    const row = k => r => colW >= 130
      ? Row(M.fillMaxWidth().fillParentMaxHeight(1 / k), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(8) },
          Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, say(r.name, s, SemiBold, K.ink, M, { maxLines: 2 }), say(sub(r), s, Normal, K.soft)),
          say(days(r), s, SemiBold, K.accent))
      : Column(M.fillMaxWidth().fillParentMaxHeight(1 / k), { verticalArrangement: Arrangement.spacedBy(4, Alignment.CenterVertically) },
          say(r.name, s, SemiBold, K.ink, M, { maxLines: 2 }), say(days(r), s, Normal, K.soft));
    const rows = (m, room) => { const k = Math.max(1, Math.floor(room / pitch));
      return rest.length ? LazyColumn(m, items(rest, { key: r => r.date + r.name }, row(k))) : Box(m, { contentAlignment: Alignment.CenterStart }, say("Lomba terakhir di daftar", s, Normal, K.soft, M, { maxLines: 2 })); };

    if (flat) {
      const sideW = W - 2 * E - 64 - (heroText.length * big * 0.6 + (unit ? 44 : 0));
      return root(Row(M.fillMaxSize().padding({ start: E, end: 8 }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) }, W >= 260
        ? Row(M.weight(1), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(16) }, hero(M), info(M.weight(1), sideW, false, 1))
        : Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, hero(M), say(next.name, 15, SemiBold, K.ink)), add()));
    }
    const top = topRow(colW >= 180 ? "Lomba berikutnya" : "Lomba"), topH = E - 4 + 48;
    if (split) {
      const inner = H - topH - 4 - E, withTrack = inner - usedH(colW, inner) >= 36 + 16;
      return root(top, Row(M.weight(1).fillMaxWidth().padding({ start: E, end: E, top: 4, bottom: E }), { horizontalArrangement: Arrangement.spacedBy(16) },
        Column(M.weight(1).fillMaxHeight(), head(M, colW, inner), withTrack ? Spacer(M.weight(1)) : null, withTrack ? track(M) : null),
        rows(M.weight(1).fillMaxHeight(), inner)));
    }
    const avail = H - topH - 4 - 8, room = avail - usedH(colW, avail), withTrack = room >= 36 + 16, left = room - 16 - (withTrack ? 36 + 16 : 0);
    return root(top, Column(M.weight(1).fillMaxWidth().padding({ start: E, end: E, top: 4, bottom: 8 }), head(M, colW, avail),
      withTrack ? Spacer(M.height(16)) : null, withTrack ? track(M) : null,
      left >= pitch ? Spacer(M.height(16)) : null, left >= pitch ? rows(M.weight(1).fillMaxWidth(), left) : null));
  },
};
