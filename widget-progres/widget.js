// Progres Lari: ringkasan lari dari aplikasi Running Analysis, dikirim lewat menu Bagikan sebagai satu baris "RAS1;...".
const M = Modifier, P = ColorProvider, { Normal, SemiBold } = FontWeight, middle = Alignment.CenterVertically, center = Alignment.CenterHorizontally, gap = Arrangement.spacedBy;
const K = { ground: P("#1C1C1E", "#121214"), ink: P("#FFFFFF", "#FFFFFF"), soft: P("#BDBDC2", "#B4B4BA"), box: P("#2E2E31", "#26262A"), line: P("#76767C", "#6A6A70"), track: P("#4A4A4F", "#3E3E43"), accent: P("#FDBA8C", "#FDBA8C"), onAccent: P("#3B1A06", "#3B1A06"), up: P("#4ADE80", "#4ADE80"), down: P("#FB923C", "#FB923C"), blue: P("#B4BEFE", "#B4BEFE"), fire: P("#F97316", "#F97316") };
const HEX = { accent: "#FDBA8C", track: "#55555A", gold: "#8C6D1F", goldNow: "#FACC15" };
const ZONES = [null, ["Z1 Pulih", "#38BDF8"], ["Z2 Easy", "#34D399"], ["Z3 Tempo", "#FACC15"], ["Z4 Ambang", "#FB923C"], ["Z5 VO2max", "#F87171"]];
const VO2 = { vp: "Sangat kurang", p: "Kurang", f: "Cukup", g: "Baik", e: "Sangat baik", s: "Unggul" };
const AG = { r: "Rekreasi", l: "Lokal", rg: "Regional", n: "Nasional", w: "Kelas dunia" };
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"], HARI = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

// DATES, from start.js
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
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };

// SYSTEM, from start.js
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const label = (K, text, icon, m = M) => Row(m, { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(6) }, icon ? Icon(icon, M.size(20), { tint: K.ink }) : null, say(text, 15, FontWeight.Normal, K.soft));
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > '\u2E7F' ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const hero = (K, value, room, m = M, most = 34) => say(value, heroSize(value, room, most), FontWeight.Bold, K.ink, m, { maxLines: 2 });
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const FLAME = "M10.4 2.6C11 6 15.6 8 15.6 12.2C15.6 15.2 13.1 17.4 10 17.4C6.9 17.4 4.4 15.2 4.4 12.2C4.4 10.2 5.4 8.6 6.6 7.4C6.9 8.6 7.5 9.3 8.3 9.6C8.1 6.8 8.9 4.4 10.4 2.6Z";
const STAR = (() => { let p = ""; for (let i = 0; i < 24; i++) { const r = i % 2 ? 16 : 20, a = Math.PI * i / 12; p += (i ? "L" : "M") + (20 + r * Math.sin(a)).toFixed(2) + " " + (20 - r * Math.cos(a)).toFixed(2); } return p + "Z"; })();

// DATA: the line that the app sends
const num = v => (v === undefined || v === "" || v === "-" || !Number.isFinite(+v) ? null : +v);
const pad = (a, n) => Array.from({ length: n }, (_, i) => a[i]);
function parse(text) {
  const at = String(text).indexOf("RAS1;");
  if (at < 0) throw new Error("Bukan data dari aplikasi lari: tidak ada RAS1");
  const f = {};
  for (const p of String(text).slice(at).trim().split(/\s/)[0].split(";").slice(1)) { const i = p.indexOf("="); if (i > 0) f[p.slice(0, i)] = p.slice(i + 1); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.t ?? "")) throw new Error("Tanggal data tidak terbaca");
  const list = k => (f[k] ?? "").split(",");
  const [vo, vd] = [list("vo"), list("vd")];
  return { t: f.t, km: pad(list("km").map(num), 6), hr: pad(list("hr").map(num), 6), z: num(f.z), vo: [num(vo[0]), num(vo[1]), VO2[vo[2]] ? vo[2] : null], vd: [num(vd[0]), num(vd[1]), AG[vd[2]] ? vd[2] : null, num(vd[3])],
    lt: pad(list("lt").map(num), 3), cd: pad(list("cd").map(num), 2), he: pad(list("he").map(num), 3), p5: pad(list("p5").map(num), 3),
    w: pad(list("w"), 7).map(x => (x === undefined || x === "" ? null : { km: parseFloat(x) || 0, hard: x.endsWith("h") })), st: num(f.st) ?? 0, tg: Math.min(7, Math.max(1, num(f.tg) ?? 5)) };
}

// WORDS AND NUMBERS
const dec = (v, dp = 1) => v.toFixed(dp).replace(".", ",");
const mmss = s => { s = Math.round(Math.abs(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, "0"); return h ? h + ":" + String(m).padStart(2, "0") + ":" + x : m + ":" + x; };
const kmText = v => (v == null ? "–" : v >= 10 ? String(Math.round(v)) : dec(v));
const delta = (now, prev, better, dp, long, short = long) => {
  if (now == null || prev == null) return null;
  const x = Math.round((now - prev) * 10 ** dp) / 10 ** dp, a = Math.abs(x), sign = x > 0 ? "▲ " : x < 0 ? "▼ " : "= ";
  return { text: sign + long(a), short: sign + short(a), tone: x === 0 ? K.soft : (x > 0) === (better > 0) ? K.up : K.down };
};
const stats = d => {
  const [lt0, lt1, lth] = d.lt, [cd0, cd1] = d.cd, [he0, he1, hep] = d.he, [p0, p1, pt] = d.p5, hr0 = d.hr[5], hr1 = d.hr[4], zone = ZONES[d.z] ?? null;
  return [
    { id: "vo", name: "VO2max", short: "VO2max", value: d.vo[0] == null ? null : dec(d.vo[0]) + " ml/kg/mnt", sv: d.vo[0] == null ? null : dec(d.vo[0]), none: "Data HR stabil kurang",
      chip: d.vo[2] && d.vo[0] != null ? [VO2[d.vo[2]], VO2[d.vo[2]], null, "#4ADE80"] : null, dl: delta(d.vo[0], d.vo[1], 1, 1, v => dec(v)) },
    { id: "vd", name: "VDOT", short: "VDOT", value: d.vd[0] == null ? null : dec(d.vd[0]), sv: d.vd[0] == null ? null : dec(d.vd[0]),
      chip: d.vd[2] && d.vd[0] != null ? [AG[d.vd[2]] + (d.vd[3] != null ? " · " + d.vd[3] + "%" : ""), AG[d.vd[2]], null, "#B4BEFE"] : null, dl: delta(d.vd[0], d.vd[1], 1, 1, v => dec(v)) },
    { id: "lt", name: "LT pace", short: "LT pace", value: lt0 == null ? null : mmss(lt0) + "/km", sv: lt0 == null ? null : mmss(lt0),
      dl: delta(lt0, lt1, -1, 0, v => v + " dtk", v => v + "s") },
    { id: "lh", name: "LT HR", short: "LT HR", value: lth == null ? null : lth + " bpm", sv: lth == null ? null : String(lth), dl: null },
    { id: "hr", name: "HR rata-rata per sesi", short: "HR/sesi", value: hr0 == null ? null : hr0 + " bpm", sv: hr0 == null ? null : String(hr0),
      chip: zone && hr0 != null ? [zone[0], zone[0].slice(0, 2), null, zone[1]] : null, dl: delta(hr0, hr1, -1, 0, v => v + " bpm", String) },
    { id: "cd", name: "Cadence rata-rata", short: "Cadence", value: cd0 == null ? null : cd0 + " spm", sv: cd0 == null ? null : String(cd0), dl: delta(cd0, cd1, 1, 0, v => v + " spm", String) },
    { id: "he", name: "HR di pace easy" + (hep ? " " + mmss(hep) : ""), short: "HR easy", value: he0 == null ? null : he0 + " bpm", sv: he0 == null ? null : String(he0), dl: delta(he0, he1, -1, 0, v => v + " bpm", String) },
    { id: "p5", name: "Prediksi 5K", short: "5K", value: p0 == null ? null : mmss(p0) + (pt ? " · target " + mmss(pt) : ""), sv: p0 == null ? null : mmss(p0), dl: delta(p0, p1, -1, 0, mmss) },
  ];
};

widget = {
  initialState: { d: null },
  refreshMinutes: 720,
  timeline(ctx) { return midnights(ctx.now); },   // "Minggu ini" and the age of the data follow the date
  actions: {
    kirim(ctx, a) { ctx.state.d = parse(a?.text ?? ""); },
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, E = edge(ctx), f = ctx.size, d = ctx.state.d, inner = W - 2 * E;
    const send = (s = 32) => disc("download", "Tempel data dari aplikasi lari", action("kirim"), d ? K.box : K.accent, d ? K.ink : K.onAccent, M, s);
    const root = (...c) => Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize(), c));
    const wid = (t, s) => [...String(t)].reduce((w, c) => w + (/[0-9]/.test(c) ? 0.6 : /[A-Z]/.test(c) ? 0.7 : 0.57), 0) * s;
    const top = (text, short = text) => { const icon = W >= 200, room = W - E - 12 - 40 - (icon ? 26 : 0);
      return Row(M.fillMaxWidth().padding({ start: E, end: 12, top: 12 }), { verticalAlignment: middle, horizontalArrangement: gap(8) }, label(K, wid(text, 15) <= room * 0.94 ? text : short, icon ? "flag" : null, M.weight(1)), send()); };
    const today = dayOf(ctx.now, ctx.timeZone);

    // the week: 7 places, Mon to Sun, a run is a peach disc with its km, a hard day has a ring of fire
    const weekDots = (w, mon, s) => Row(M.fillMaxWidth(), { horizontalArrangement: gap(2) }, w.map((e, i) => {
      const isToday = today === mon + i, txt = e && e.km > 0 ? (s >= 34 || e.km >= 10 ? kmText(e.km) : String(Math.round(e.km))) : e ? "–" : "";
      const says = HARI[i] + ", " + (e == null ? "belum" : e.km > 0 ? dec(e.km) + " km" + (e.hard ? ", intensitas tinggi" : "") : "libur");
      const disk = e && e.km > 0 ? Box(M.size(e.hard ? s * 0.8 : s).background(K.accent, CircleShape), { contentAlignment: Alignment.Center }, say(txt, 13, SemiBold, K.onAccent))
        : e ? Box(M.size(s).border(1.5, K.line, CircleShape), { contentAlignment: Alignment.Center }, say(txt, 13, Normal, K.soft))
        : Canvas(M.size(s), { viewport: [40, 40] }, c => c.drawCircle({ color: K.line, radius: 18, center: Offset(20, 20), style: Stroke({ width: 2, pathEffect: PathEffect.dashPathEffect([4, 4]) }) }));
      return Column(M.weight(1).semantics({ contentDescription: says }), { horizontalAlignment: center, verticalArrangement: gap(4) },
        Box(M.size(s), { contentAlignment: Alignment.Center }, e?.hard && e.km > 0 ? Canvas(M.size(s), { viewport: [40, 40] }, c => c.drawPath({ path: Path(STAR), color: K.fire })) : null, disk),
        say(HARI[i], 13, isToday ? SemiBold : Normal, isToday ? K.ink : K.soft));
    }));
    const dotSize = Math.min(40, Math.floor((inner - 12) / 7));

    if (!d) {   // day 1: nothing sent yet
      const mon = today - (partsOf(today).weekday + 6) % 7, narrow = W < 200;
      if (f === "wide" && H < 160) return root(Row(M.fillMaxSize().padding({ start: E, end: 12 }), { verticalAlignment: middle, horizontalArrangement: gap(12) },
        Column(M.weight(1), { verticalArrangement: gap(4) }, label(K, "Progres lari"), say("Belum ada data", 20, SemiBold, K.ink), say("Kirim dari aplikasi lari", 13, Normal, K.soft)), send(40)));
      if (f === "small") return root(top("Progres lari", "Progres"), Column(M.weight(1).padding({ start: E, end: 12, top: 4, bottom: 12 }), { verticalArrangement: gap(4) },
        say("Belum ada data", 17, SemiBold, K.ink, M, { maxLines: 2 }), say("Kirim dari aplikasi lari", 13, Normal, K.soft, M, { maxLines: 3 }), Spacer(M.weight(1)),
        H < 190 ? null : say("Target 5 lari", 13, SemiBold, K.ink), H < 190 ? null : Row(M.fillMaxWidth().height(10), { horizontalArrangement: gap(4) }, Array.from({ length: 5 }, (_, i) => Box(M.weight(1).fillMaxHeight().background(i ? K.track : K.accent, CircleShape))))));
      const steps = narrow ? ["Buka app lari", "Lari › Progres", "Kirim ke widget", "Pilih widget"] : ["Buka aplikasi lari", "Lari › Progres", "Kirim ke widget", "Pilih widget ini"];
      const howTo = Column(M.weight(1).fillMaxWidth().background(K.box, RoundedCornerShape(16)).padding({ horizontal: narrow ? 10 : 14, vertical: 12 }), { verticalArrangement: Arrangement.SpaceEvenly },
        steps.map((s, i) => Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: gap(10) },
          narrow ? null : Box(M.size(24).background(K.accent, CircleShape), { contentAlignment: Alignment.Center }, say(i + 1, 13, SemiBold, K.onAccent)),
          say(s, narrow ? 13 : 15, Normal, K.ink, M.weight(1), { maxLines: 3 }))));
      return root(top("Progres lari", "Progres"), Column(M.weight(1).padding({ horizontal: E, bottom: E, top: 4 }), { verticalArrangement: gap(12) },
        say("Belum ada data", narrow ? 20 : 28, SemiBold, K.ink, M, { maxLines: 2 }), f === "wide" ? say("Kirim dari aplikasi lari: Lari › Progres › Kirim ke widget", 15, Normal, K.soft, M, { maxLines: 2 }) : howTo,
        f === "large" && H >= 330 ? Column({ verticalArrangement: gap(8) }, say("Target 5 lari per minggu", 15, SemiBold, K.ink), weekDots(Array(7).fill(null), mon, dotSize)) : null));
    }

    const tDay = dayOf(d.t), mon = tDay - (partsOf(tDay).weekday + 6) % 7, m = partsOf(tDay).month - 1, mNow = BULAN[m], mPrev = BULAN[(m + 11) % 12], age = today - tDay;
    const kmNow = d.km[5], kmPrev = d.km[4], pct = kmNow != null && kmPrev > 0 ? Math.round((kmNow - kmPrev) / kmPrev * 100) : null;
    const kmDl = pct == null ? null : say((pct > 0 ? "▲ " : pct < 0 ? "▼ " : "= ") + Math.abs(pct) + "%", 15, SemiBold, pct > 0 ? K.up : pct < 0 ? K.down : K.soft);
    const kmHero = kmText(kmNow) + " km", old = age >= 2 ? "Data " + formatOf("id-ID", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(tDay * DAY)) : null;
    const runs = d.w.filter(e => e && e.km > 0).length, hit = runs >= d.tg, thisWeek = today >= mon && today < mon + 7;
    const weekName = (thisWeek ? "Minggu ini" : "Minggu lalu") + " " + runs + "/" + d.tg;
    const segs = (m2 = M.weight(1)) => Row(m2.height(10), { horizontalArrangement: gap(4) }, Array.from({ length: d.tg }, (_, i) => Box(M.weight(1).fillMaxHeight().background(i < runs ? K.accent : K.track, CircleShape))));
    const streakBadge = Row(M.background(K.fire, CircleShape).padding({ horizontal: 10, vertical: 2 }), { verticalAlignment: middle, horizontalArrangement: gap(4) },
      Canvas(M.size(14), { viewport: [20, 20] }, c => c.drawPath({ path: Path(FLAME), color: K.onAccent })), say("Streak " + d.st + " minggu", 13, SemiBold, K.onAccent));
    const bars = (vals, lit, dim, m2, axis) => Chart(m2, { type: "bar", data: vals.map((v, i) => ({ x: BULAN[(m + 7 + i) % 12], y: v ?? 0, color: i === 5 ? lit : dim })), yAxis: false, xAxis: axis, barRadius: 4, barWidth: 0.7 });
    // km per month as bars: month number under each bar (12 = Desember), the km written up along the bar
    const kmBars = (vals, m2, h) => {
      const max = Math.max(1, ...vals.map(v => v ?? 0)), lab = 15, room = h - lab - 2;
      return Row(m2.height(h), { horizontalArrangement: gap(4) }, vals.map((v, i) => {
        const now = i === 5, mo = (m + 7 + i) % 12 + 1, bh = Math.max(3, Math.round(room * (v ?? 0) / max)), t = v ? kmText(v) : "", tw = Math.ceil(wid(t, 11)) + 6;
        const up = c => Box(M.requiredSize(tw, 14).rotate(-90), { contentAlignment: Alignment.Center }, say(t, 11, SemiBold, c));
        const inside = t && tw <= bh, above = t && !inside && tw <= room - bh;
        return Column(M.weight(1).fillMaxHeight().semantics({ contentDescription: BULAN[mo - 1] + ", " + (v ? dec(v) + " km" : "tanpa lari") }), { horizontalAlignment: center },
          Column(M.fillMaxWidth().weight(1), { verticalArrangement: Arrangement.Bottom, horizontalAlignment: center },
            above ? Box(M.width(14).height(tw), { contentAlignment: Alignment.Center }, up(K.soft)) : null,
            Box(M.fillMaxWidth().height(bh).background(now ? K.accent : K.track, RoundedCornerShape(4)), { contentAlignment: Alignment.Center }, inside ? up(now ? K.onAccent : K.ink) : null)),
          Box(M.height(lab).padding({ top: 2 }), { contentAlignment: Alignment.BottomCenter }, say(mo, 11, now ? SemiBold : Normal, now ? K.ink : K.soft)));
      }));
    };
    const chip = (c, long) => say(long ? c[0] : c[1], 13, SemiBold, c[3]);   // class or zone: its own color, on the dark ground
    // all 7 metrics at once, no scrolling: a grid of keys whose columns and lines follow the room (Paket G+)
    const fs = Math.min(ctx.fontScale, 1.2), all = stats(d);
    const shape = (cols, two) => { const rows = Math.ceil(all.length / cols); return { cols, two, rows, h: rows * (two ? 29 : 16) * fs + (rows - 1) * (two ? 6 : 5) }; };
    const pick = (room, B, opts = [[2, true], [3, true], [2, false], [3, false], [1, true], [1, false]], one = 120) => {
      for (const [c, two] of opts) { const cw = (room - (c - 1) * 12) / c; if (cw >= (two ? 100 : one) && shape(c, two).h <= B) return shape(c, two); }
      return null;
    };
    const cell = (s, two, cw) => {
      const meta = s.value == null ? "–" : two && wid(s.value, 12) <= cw * 0.92 ? s.value : s.sv, chipOk = two && s.chip && s.value != null && wid(meta, 12) + 8 + wid(s.chip[0], 12) <= cw * 0.92;
      const dl = s.dl ? say(s.dl.short, 12, SemiBold, s.dl.tone) : null;
      return two ? Column(M.weight(1), { verticalArrangement: gap(2) },
          Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: gap(6) }, say(s.short, 12, SemiBold, K.ink, M.weight(1)), dl),
          Row({ verticalAlignment: middle, horizontalArrangement: gap(6) }, say(meta, 12, Normal, K.soft), chipOk ? say(s.chip[0], 12, SemiBold, s.chip[3]) : null))
        : Row(M.weight(1), { verticalAlignment: middle, horizontalArrangement: gap(6) }, say(s.short, 12, Normal, K.soft), say(meta, 12, SemiBold, K.ink, M.weight(1)), dl);
    };
    const grid = (g, room) => { const cw = (room - (g.cols - 1) * 12) / g.cols;
      return Column(M.fillMaxWidth(), { verticalArrangement: gap(g.two ? 6 : 5) }, Array.from({ length: g.rows }, (_, r) => Row(M.fillMaxWidth(), { horizontalArrangement: gap(12), verticalAlignment: Alignment.Top },
        Array.from({ length: g.cols }, (_, c) => all[r * g.cols + c] ? cell(all[r * g.cols + c], g.two, cw) : Spacer(M.weight(1)))))); };

    const statRow = (s, long, room, m2) => {
      const meta = s.value == null ? (long && s.none ? s.none : "Data kurang") : long ? s.value : s.sv, showChip = s.chip && s.value != null && wid(meta, 13) + 8 + wid(long ? s.chip[0] : s.chip[1], 13) <= room * 0.9;
      return long ? Row(m2, { verticalAlignment: middle, horizontalArrangement: gap(8) },
        Column(M.weight(1), { verticalArrangement: gap(4) }, say(s.name, 15, SemiBold, K.ink), Row({ verticalAlignment: middle, horizontalArrangement: gap(8) }, say(meta, 13, Normal, K.soft), showChip ? chip(s.chip, true) : null)),
        s.dl ? say(s.dl.text, 15, SemiBold, s.dl.tone) : null)
        : Column(m2, { verticalArrangement: Arrangement.spacedBy(4, Alignment.CenterVertically) },
          Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: gap(8) }, say(s.short, 13, SemiBold, K.ink, M.weight(1)), s.dl ? say(s.dl.short, 13, SemiBold, s.dl.tone) : null),
          Row({ verticalAlignment: middle, horizontalArrangement: gap(8) }, say(meta, 13, Normal, K.soft), showChip ? chip(s.chip, false) : null));
    };
    const list = (k, long, room) => LazyColumn(M.weight(1).fillMaxWidth(), items(stats(d), { key: s => s.id }, s => statRow(s, long, room, M.fillMaxWidth().fillParentMaxHeight(1 / k))));
    // tiny cells: the rows scroll as before
    const listOr = (g, room, H2, long = false) => g ? grid(g, room) : list(fits(H2, long ? 52 : 50, ctx), long, room);

    if (f === "small") {
      const vo = d.vo[0], cls = vo != null && d.vo[2] ? VO2[d.vo[2]] : null;
      return root(top(mNow + " vs " + mPrev, "Km " + mNow), Column(M.weight(1).padding({ start: E, end: 12, top: 4, bottom: 12 }), { verticalArrangement: gap(4) },
        hero(K, kmHero, inner), kmDl ?? say("Belum ada pembanding", 13, Normal, K.soft, M, { maxLines: 2 }),
        H >= 190 ? bars(d.km, HEX.accent, HEX.track, M.fillMaxWidth().weight(1).padding({ vertical: 4 }), false) : Spacer(M.weight(1)),
        say(vo == null ? "VO2max kurang data" : "VO2max " + dec(vo), 13, Normal, K.soft, M, { maxLines: 2 }), cls ? say(cls, 13, SemiBold, "#4ADE80") : null));
    }
    if (f === "wide" && H < 160) return root(Row(M.fillMaxSize().padding({ start: E, end: 12 }), { verticalAlignment: middle, horizontalArrangement: gap(12) },
      Column(M.weight(1), { verticalArrangement: gap(2) }, label(K, "Mileage " + mNow), hero(K, kmHero, inner / 2, M, 28), kmDl),
      bars(d.km, HEX.accent, HEX.track, M.width(Math.min(120, W / 4)).height(40), false), send(40)));
    if (f === "wide") {
      const B = H - 12 - 40 - 20, L0 = Math.min(170, Math.floor(inner * 0.4));
      const L = L0, g = pick(inner - L - 16, B);
      return root(top("Mileage " + mNow), Row(M.weight(1).padding({ start: E, end: 16, bottom: 16, top: 4 }), { horizontalArrangement: gap(16) },
        Column(M.width(L).fillMaxHeight(), { verticalArrangement: gap(4) }, hero(K, kmHero, L), kmDl, H >= 190 && L < 110 ? bars(d.km, HEX.accent, HEX.track, M.fillMaxWidth().weight(1).padding({ top: 4 }), false) : H >= 190 ? Box(M.fillMaxWidth().weight(1), { contentAlignment: Alignment.BottomCenter }, kmBars(d.km, M.fillMaxWidth(), Math.max(40, Math.floor(H - 12 - 40 - 20 - 8 - heroSize(kmHero, L) * 1.2 - 22 - 8)))) : null),
        g ? Column(M.weight(1).fillMaxHeight(), { verticalArrangement: Arrangement.Center }, grid(g, inner - L - 16)) : list(fits(B, 44, ctx), false, inner - L - 16)));
    }
    const long = W >= 340;
    if (f === "tall") {
      const base = H - 12 - 40 - 4 - 16 - 8 * 2 - 40 - (old ? 19 : 0), wk = 44 * fs + 8, dlH = 20, opt = [[1, true], [1, false]];
      let chart = false, wkOn = true, dlOn = true, g = null;
      if ((g = pick(inner, base - 18 - wk - 60 - 8, opt))) chart = true;
      else g = pick(inner, base - dlH - wk, opt);
      return root(top(mNow + " vs " + mPrev, "Km " + mNow), Column(M.weight(1).padding({ start: E, end: E, bottom: 16, top: 4 }), { verticalArrangement: gap(8) },
        Column({ verticalArrangement: gap(4) }, hero(K, kmHero, inner), dlOn ? (kmDl ?? say("Belum ada pembanding", 13, Normal, K.soft)) : null, old ? say(old, 13, Normal, K.soft) : null),
        chart ? kmBars(d.km, M.fillMaxWidth(), 56) : null,
        g ? grid(g, inner) : list(fits(H - 12 - 40 - 4 - 62 - (old ? 19 : 0) - 46 - 28, 50, ctx), false, inner), g ? Spacer(M.weight(1)) : null,
        wkOn ? Column({ verticalArrangement: gap(6) }, Row(M.fillMaxWidth(), { verticalAlignment: middle }, say(weekName, 15, SemiBold, K.ink, M.weight(1), { maxLines: 2 }), hit ? Canvas(M.size(16), { viewport: [20, 20] }, c => c.drawPath({ path: Path(FLAME), color: K.fire })) : null), segs(M.fillMaxWidth())) : null));
    }
    // large
    const B0 = H - 12 - 40 - 4 - 66 - (old && inner < 300 ? 19 : 0) - 16 - 12, wkH = 50 + dotSize, chH = 104 + 12;
    let charts = H >= 480 && !!pick(inner, B0 - wkH - 12 - chH, [[2, true]]), week = H >= 330, g = pick(inner, B0 - (charts ? chH : 0) - (week ? wkH + 12 : 0), undefined, 106);
    const k = fits(B0 + 4 - (week ? wkH + 12 : 0), 52, ctx);
    const chartCol = (title, vals, lit, dim) => Column(M.weight(1), { verticalArrangement: gap(4) }, say(title, 13, Normal, K.soft), vals === d.km ? kmBars(vals, M.fillMaxWidth(), 76) : bars(vals, lit, dim, M.fillMaxWidth().height(76), true));
    return root(top((long ? "Progres " : "") + mNow + " vs " + mPrev), Column(M.weight(1).padding({ start: E, end: E, bottom: 16, top: 4 }), { verticalArrangement: gap(12) },
      Row(M.fillMaxWidth(), { verticalAlignment: Alignment.Bottom, horizontalArrangement: gap(16) },
        Column(M.weight(1), { verticalArrangement: gap(4) }, hero(K, kmHero, inner / 2), inner >= 300 ? Row({ horizontalArrangement: gap(8), verticalAlignment: middle }, kmDl, old ? say(old, 13, Normal, K.soft) : null) : kmDl, inner < 300 && old ? say(old, 13, Normal, K.soft) : null),
        charts ? null : kmBars(d.km, M.weight(1), 62)),
      charts ? Row(M.fillMaxWidth(), { horizontalArrangement: gap(16) }, chartCol("Km per bulan", d.km, HEX.accent, HEX.track), chartCol("HR per bulan", d.hr, HEX.goldNow, HEX.gold)) : null,
      g ? grid(g, inner) : list(k, long, inner), g ? Spacer(M.weight(1)) : null,
      week ? Column({ verticalArrangement: gap(8) },
        Row(M.fillMaxWidth(), { verticalAlignment: middle, horizontalArrangement: gap(8) }, say(weekName + (long ? " lari" : ""), 15, SemiBold, K.ink), segs(),
          hit ? (long ? streakBadge : say("Tembus", 13, SemiBold, K.up)) : say((d.tg - runs) + " lagi", 13, SemiBold, K.accent)),
        weekDots(d.w, mon, dotSize)) : null));
  },
};
