// The night bars (plans/night-bars.md): the shared core the bars' jobs play on. A bar's job carries a `night`
// (core/world.ts NightDef: earning lines, patrons, drawn people, roster guests, event nights, requests, the ranking's
// names, rules and risks); this file keeps the save's record (`g.nightwork`), says when the bars play at all (the
// `nightwork` system and adult content on, a job with a night), plays a night when a bar shift ends (who came, the
// earning lines, a patron's moment, performance, the night's card), keeps the monthly ranking, answers the conditions
// (`ranking`, `loyalty`, `book`, `request`) and tells the AI about the night. The patrons themselves (who comes, the
// book, loyalty, people arriving and leaving) are sim/patrons.ts; event nights and requests sim/barnights.ts (session
// B), life outside the bars sim/nightlife.ts (R), the Tonight panel ui/tonight.ts (U). The engine owns every number:
// the AI only plays the scene. With the system or adult content off, nothing here does anything.
import { adultOn, nowAbs, type Save, type Resident } from '../core/store.js';
import { systemOn, type WorldDef, type Occupation, type NightDef } from '../core/world.js';
import { myJob, jobPlace, shiftOn, rankOf, addPerf, perfOf, colleaguesOf, shiftEnds } from './work.js';
import { trackOf, type TrackedJob } from './tracks.js';
import { nightLink, onDay } from './hooks.js';
import { monthOf, monthDays } from './industry.js';
import { money } from './needs.js';
import { book as ledger } from './ledger.js';
import { payOf } from './bills.js';
import { levelOf } from './hobbies.js';
import { openNow } from './daynight.js';
import { placeName } from './facts.js';
import { npcRank } from './longlife.js';
import { tonightGuests, guestName, guestsHere, patronLoyalty, findPatron, regularsKept, afterNight, PATRON_START, type Guest } from './patrons.js';

/** One patron in your book at a bar (by the patron's key: a drawn person's or a roster performer's id, a Tokyo
 *  regular's avatar, or `<type>:<n>` for a text-only one). Days are game days. `bad`: how it turned (obsessive, a
 *  complainer, banned); `beats`: story beats seen; `warm`: the day you last messaged them; `n`: visits. */
export interface BookEntry { loyalty: number; spend: number; last?: number; bad?: string; beats?: number; warm?: number; n?: number }
/** A request offered or booked (`day`: when offered or the day it's booked for). */
export interface NightOffer { id: string; bar: string; day: number }
/** The night's card, kept until the next night (the Tonight panel shows it): the day, who came (names), walk-ins, what
 *  each earning line made, the patron's moment, performance moved. */
export interface NightCard { day: number; came: string[]; walkins: number; lines: { name: string; n: number; pay: number }[]; moment?: string; perf: number }
/** A bar's record: the book, this month's ranking, nights worked and the last one; `pts`: your own points this month
 *  (the night's share of the ranking); `best`: the best place you ended a month on; `ended`: the last month's place;
 *  `tonight`: who comes on the night of `day` (rolled once, so the scene and the card agree); `card`: the last night's. */
export interface BarRecord {
    book: Record<string, BookEntry>;
    board?: { month: number; rows: { who: string; score: number }[] };
    nights: number; last?: number;
    pts?: { month: number; n: number };
    best?: number; ended?: { month: number; place: number };
    tonight?: { day: number; who: Guest[] };
    card?: NightCard;
}
/** The save's record (`g.nightwork`, read with defaults; a save without one has never worked a night). Per bar job:
 *  its record; requests offered, booked and done; Messages slots used today; `closed`: a bar shut by a raid until a
 *  day; `cards`: the drawn people's cards (their id → avatar; the roster's are the set's, sim/onset.ts). */
export interface NightSave {
    bars: Record<string, BarRecord>;
    requests: { offered: NightOffer[]; booked: NightOffer[]; done: Record<string, number> };
    slots?: { day: number; used: number };
    closed?: { bar: string; until: number };
    cards?: Record<string, string>;
}
/** The save's limits (the book keeps the most loyal; requests offered and booked at a time). */
export const NIGHT_KEEP = { book: 60, offered: 3, booked: 3 };

/** The night bars' record in a save, if it has one (never writes). */
export const peekNight = (g: Save): NightSave | undefined => (g as any).nightwork;
/** The night bars' record, made on first write. */
export function nightOf(g: Save): NightSave {
    const n: NightSave = ((g as any).nightwork ??= { bars: {}, requests: { offered: [], booked: [], done: {} } });
    n.bars ??= {}; n.requests ??= { offered: [], booked: [], done: {} };
    n.requests.offered ??= []; n.requests.booked ??= []; n.requests.done ??= {};
    return n;
}
/** A bar's record (made on first write). */
export function barOf(g: Save, bar: string): BarRecord { const b = (nightOf(g).bars[bar] ??= { book: {}, nights: 0 }); b.book ??= {}; b.nights ??= 0; return b; }
/** A bar's record if there is one (never writes). */
export const peekBar = (g: Save, bar: string): BarRecord | undefined => peekNight(g)?.bars?.[bar];

/** Do the night bars play in this save: the `nightwork` system and adult content on? */
export const nightOn = (g: Save | null | undefined, w: WorldDef | null | undefined): w is WorldDef => !!g && !!w && systemOn(w, 'nightwork') && adultOn(g);
/** A job's night on the track you'd work it on (a track's night replaces the job's), or null for a job without one. */
export function nightDefOf(g: Save, o: Occupation | null | undefined): NightDef | null {
    if (!o) return null;
    return trackOf(g, o).night ?? null;
}
/** Your job's night while the bars play, or null (no job, a job without one, the system or adult content off). */
export function myNight(g: Save, w: WorldDef): { job: string; night: NightDef } | null {
    if (!nightOn(g, w)) return null;
    const o = myJob(g, w), night = o?.night;
    return o && night ? { job: o.id, night } : null;
}
/** The bar jobs a world has (any job with a night on itself or a track). */
export const barJobs = (w: WorldDef): Occupation[] => (w.occupations ?? []).filter(o => !!o.night || Object.values(o.tracks ?? {}).some(t => !!t?.night));
/** A bar's name for people (its place's, else the job's). */
export function barName(g: Save, w: WorldDef, bar: string): string {
    const o = (w.occupations ?? []).find(x => x.id === bar);
    if (!o) return bar;
    const p = o.place ?? '', name = p ? placeName(g, w, p) : '';   // (the job's own place: the same whatever your rank)
    return name && name !== p ? name : o.name;
}

/* ---------- the night you're working ---------- */

/** Is a bar shut now (a raid or a suspended licence: sim/nightlife.ts, session R, writes `closed`; `until` its last
 *  shut day)? No night is played there and nobody comes in. */
export const barShut = (g: Save, bar: string): boolean => { const c = peekNight(g)?.closed; return !!c && c.bar === bar && g.day <= c.until; };
/** What else moves a night's roll, in a d20's points (`(g, w, bar)`: minus for worse): session R adds burnout
 *  (nightBurnout) at the merge. */
export const nightRolls: ((g: Save, w: WorldDef, bar: string) => number)[] = [];

/** The night of a bar shift covering this moment (its day and window, absolute minutes), if you hold that bar's job
 *  and one is on: today's, or last night's still going. Counted from an hour before it starts (you're in early). */
export function nightNow(g: Save, w: WorldDef, at = nowAbs(g)): { job: string; day: number; start: number; end: number } | null {
    const m = myNight(g, w); if (!m) return null;
    const o = myJob(g, w)!;
    for (const d of [Math.floor(at / 1440), Math.floor(at / 1440) - 1]) {
        const s = shiftOn(g, w, o, d);
        if (s && at >= s.start - 60 && at < s.end) return { job: m.job, day: d, start: s.start, end: s.end };
    }
    return null;
}
/** Are you at your bar on one of its nights now (where the patrons come in and the AI hears about it)? */
export function atBarNow(g: Save, w: WorldDef): { job: string; day: number; start: number; end: number; place: string } | null {
    const n = nightNow(g, w); if (!n || barShut(g, n.job)) return null;
    const place = jobPlace(g, myJob(g, w)!);
    return g.player.loc === place ? { ...n, place } : null;
}
/** Your track's id on a job ('' for none): an earning line or a patron type with a `track` counts only on it. */
const trackId = (o: Occupation | null | undefined) => (o as TrackedJob | null)?.track ?? '';
/** Does something with a `track` count on yours? */
export const onTrack = (x: { track?: string }, o: Occupation | null | undefined) => !x.track || x.track === trackId(o);

/* ---------- the night (a bar shift ended) ---------- */

// The skill a night leans on when a line names none: the job's first trained skill, else Charisma.
const mainSkill = (o: Occupation) => o.trains?.[0] ?? 'charisma';
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A bar shift ended (`hours` worked): who came, what the earning lines made (paid now: the hourly pay was paid by the
 *  shift), at most one patron's moment, performance moved, the book and the ranking kept up. Returns the night's card
 *  as lines (and keeps it on the bar's record). Nothing without the bars on or a job with a night. */
export function nightDone(g: Save, w: WorldDef, job: string, hours: number): string[] {
    const m = myNight(g, w); if (!m || m.job !== job || barShut(g, job)) return [];
    const o = myJob(g, w)!, night = m.night, end = nowAbs(g), start = end - Math.max(1, hours) * 60;
    const day = ((g.player.job as { worked?: number[] } | null)?.worked ?? []).at(-1) ?? g.day;   // (set before the hours passed: a night goes past midnight)
    const bar = barOf(g, job);
    // who came: tonight's patrons whose visit overlaps the hours you worked; walk-ins as a number, more at the weekend
    const all = tonightGuests(g, w, job, day), came = all.filter(x => x.from < end && start < x.to);
    const full = Math.max(1, trackOf(g, o).shift ?? 6), part = clamp(hours / full, 0.2, 1.5);
    const walkins = Math.round((3 + 5 * Math.random()) * busyness(g, day) * part);
    // how the night went (0–1): your craft, your performance, how the patrons feel about you
    const lvl = levelOf(g, mainSkill(o)), loyal = came.length ? came.reduce((a, x) => a + patronLoyalty(g, job, x.key), 0) / came.length : PATRON_START;
    const score = clamp(0.42 + 0.04 * lvl + (perfOf(g) - 50) / 250 + (loyal - 30) / 300 + nightRolls.reduce((a, f) => a + (f(g, w, job) || 0), 0) / 20 + (Math.random() - 0.5) * 0.3, 0, 1);
    // the earning lines (your track's): how many of each, by who came, the line's skill and the night
    const busy = came.length + walkins / 2, earned: NightCard['lines'] = [];
    let pay = 0;
    for (const l of night.lines ?? []) {
        if (!onTrack(l, o)) continue;
        const sk = levelOf(g, l.skill ?? mainSkill(o));
        const n = Math.round(busy * 0.45 * (0.6 + 0.08 * sk) * (0.5 + score) * (0.7 + 0.6 * Math.random()));
        if (n <= 0) continue;
        const yen = payOf(g, n * l.per);
        earned.push({ name: l.name, n, pay: yen }); pay += yen;
    }
    if (pay > 0) { g.player.money += pay; ledger(g, `${barName(g, w, job)}: ${earned.map(l => `${l.name} ×${l.n}`).join(', ')}`, pay); }
    // the patrons: loyalty, spend, a moment (sim/patrons.ts), then performance by the night's result
    const after = afterNight(g, w, job, came, score);
    const perf = clamp(Math.round((score - 0.45) * 6) + after.perf, -3, 3);
    const out: string[] = [];
    const names = came.map(x => guestName(g, w, job, x));
    out.push(`Tonight at ${barName(g, w, job)}: ${names.length ? `${list(names)} came in` : 'none of your patrons came in'}${walkins ? `, and ${walkins} walk-in${walkins === 1 ? '' : 's'}` : ''}.`);
    if (earned.length) out.push(`${earned.map(l => `${l.name}: ${l.n}`).join(', ')} (${money(w, pay)}).`);
    out.push(...after.lines);
    bar.nights++; bar.last = day;
    const mo = monthOf(g, day);
    ranking(g, w, job, mo);
    bar.pts = bar.pts?.month === mo ? bar.pts : { month: mo, n: 0 };
    bar.pts.n += Math.round(came.length * 2 + walkins + earned.reduce((a, l) => a + l.n, 0) * 2 + score * 10);
    bar.board = boardFor(g, w, job, mo);
    bar.card = { day, came: names, walkins, lines: earned, ...(after.moment ? { moment: after.moment } : {}), perf };
    if (perf) out.push(...addPerf(g, w, perf));
    return out;
}
// (sim/work.ts) the one call at a shift's end: only a job with a night, with the bars on
shiftEnds.push((g, w, o, hours) => (myNight(g, w)?.job === o.id ? nightApi.nightDone(g, w, o.id, hours) : []));
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');
/** How busy a night is (1 a weekday): Fridays and Saturdays more, Sundays less; winter's year-end parties more, the
 *  summer's heat less. */
export function busyness(g: Save, day: number): number {
    const wd = (((day - 1) % 7) + 7) % 7;
    const season = Math.floor((Math.max(1, day) - 1) / Math.max(1, monthDays(g) * 3)) % 4;
    return (wd === 4 || wd === 5 ? 1.4 : wd === 6 ? 0.8 : 1) * (season === 3 ? 1.15 : season === 1 ? 0.9 : 1);
}

/* ---------- the monthly ranking ---------- */

/** What counts toward your place on a bar's monthly ranking, summed (each `(g, w, bar, month) => points`): your
 *  nights' share first; session B adds event nights'. */
export const nightScores: ((g: Save, w: WorldDef, bar: string, month: number) => number)[] = [
    (g, _w, bar, month) => { const p = peekBar(g, bar)?.pts; return p?.month === month ? p.n : 0; },
];
// (FNV-1a, then a final mix: keys that differ only at the end, a colleague's name, would otherwise come out nearly equal)
const H = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
};
// A typical night's points for someone on the board: about what your own plain night comes to (patrons, walk-ins, the
// earning lines), so plain shifts put you mid-table and event nights, requests and loyal regulars lift you to the top.
const NIGHT_PTS = 45;
// The nights a colleague works in a month: as many as the bar's job asks of you (its days a week; a list of weekdays
// counts its days), over the month's own length (a third of a season, sim/industry.ts), not a four-week month.
function monthNights(g: Save, o: Occupation | undefined): number {
    const d = o ? trackOf(g, o).schedule?.days : undefined;
    const perWeek = Array.isArray(d) ? d.length : typeof d === 'number' ? d : 4;
    return (Math.max(1, Math.min(7, perWeek)) / 7) * monthDays(g);
}
/** The bar's mentor and its other staff of the world's people: whoever holds the bar's job (by rank, highest first). */
const staffOf = (g: Save, w: WorldDef, bar: string): Resident[] => {
    const o = (w.occupations ?? []).find(x => x.id === bar);
    return o ? colleaguesOf(g, w, o).filter(r => r.occupation === bar) : [];
};
/** The ranking for a month as it stands: you, the made-up colleagues (`board.names`) and the world's people holding
 *  the job (the mentor at the top), by score. Theirs grow through the month at a pace of their own. */
export function boardFor(g: Save, w: WorldDef, bar: string, month: number): { month: number; rows: { who: string; score: number }[] } {
    const o = (w.occupations ?? []).find(x => x.id === bar);
    const night = o ? (nightDefOf(g, o) ?? o.night) : null;
    const md = monthDays(g), into = clamp(month === monthOf(g) ? ((g.day - 1) % md) + 1 : md, 1, md) / md;
    const nights = monthNights(g, o) * into;
    const rows: { who: string; score: number }[] = [{ who: 'you', score: nightScores.reduce((a, f) => a + (f(g, w, bar, month) || 0), 0) }];
    for (const name of night?.board?.names ?? []) rows.push({ who: name, score: Math.round(NIGHT_PTS * nights * (0.45 + 0.8 * H(`${g.world}|board|${bar}|${month}|${name}`))) });
    for (const r of staffOf(g, w, bar)) rows.push({ who: r.name, score: Math.round(NIGHT_PTS * nights * (0.9 + 0.12 * npcRank(g, r.avatar) + 0.3 * H(`${g.world}|board|${bar}|${month}|${r.avatar}`))) });
    rows.sort((a, b) => b.score - a.score || (a.who === 'you' ? -1 : b.who === 'you' ? 1 : 0));
    return { month, rows };
}
/** Your place (1 = the top) on a ranking. */
const placeOn = (b: { rows: { who: string }[] }) => b.rows.findIndex(r => r.who === 'you') + 1;
/** Keeps a bar's ranking up: a month that ended is closed (your place kept: the best ever and the last one), the new
 *  one begun. */
function ranking(g: Save, w: WorldDef, bar: string, month = monthOf(g)) {
    const b = peekBar(g, bar); if (!b?.board || b.board.month === month) return;
    const closed = boardFor(g, w, bar, b.board.month), place = placeOn(closed);
    if (b.pts?.month === b.board.month && place) { b.ended = { month: b.board.month, place }; b.best = Math.min(b.best ?? 99, place); }
    b.board = boardFor(g, w, bar, month);
}
// (each morning: a month that ended is closed even if you didn't work that day)
onDay.push((g, w) => { if (!nightOn(g, w)) return []; for (const bar of Object.keys(peekNight(g)?.bars ?? {})) ranking(g, w, bar); return []; });

/* ---------- the conditions ---------- */

// `[<bar job>] N`: the bar named, else your bar (or any bar you've worked, for `ranking`/`book` with none).
function barAnd(g: Save, w: WorldDef, v: string): { bars: string[]; n: number } | null {
    const m = /^\s*(?:([^\s,;]+)\s+)?(\d+)\s*$/.exec(v); if (!m) return null;
    const mine = myNight(g, w)?.job;
    const bars = m[1] ? [m[1]] : mine ? [mine] : Object.keys(peekNight(g)?.bars ?? {});
    return { bars, n: Number(m[2]) };
}
{
    nightLink.holds = (g, w, key, v) => {
        if (!nightOn(g, w)) return false;
        if (key === 'request') return !!peekNight(g)?.requests?.done?.[v.trim()];
        if (key === 'loyalty') { const m = /^(.*\S)\s+(\d+)\s*$/.exec(v); const p = m && findPatron(g, w, m[1]); return !!p && p.loyalty >= Number(m![2]); }
        const x = barAnd(g, w, v); if (!x) return false;
        if (key === 'ranking') return x.bars.some(b => (peekBar(g, b)?.best ?? 99) <= x.n);
        if (key === 'book') return x.bars.some(b => regularsKept(g, b) >= x.n);
        return false;
    };
    nightLink.words = (g, w, key, v) => {
        if (key === 'request') return `"${v.trim()}" done`;
        if (key === 'loyalty') { const m = /^(.*\S)\s+(\d+)\s*$/.exec(v); if (!m) return ''; const p = findPatron(g, w, m[1]); return `${p?.name ?? m[1]}'s loyalty at ${m[2]}`; }
        const x = barAnd(g, w, v); if (!x) return '';
        const where = x.bars.length === 1 ? `${barName(g, w, x.bars[0])}'s` : 'a bar\'s';
        if (key === 'ranking') return x.n === 1 ? `the top of ${where} monthly ranking for a month` : `a month in the top ${x.n} of ${where} monthly ranking`;
        if (key === 'book') return `${x.n} regular${x.n === 1 ? '' : 's'} kept at ${x.bars.length === 1 ? barName(g, w, x.bars[0]) : 'a bar'}`;
        return '';
    };
    nightLink.count = (g, w, key, v) => {
        if (key === 'loyalty') { const m = /^(.*\S)\s+(\d+)\s*$/.exec(v); return m ? findPatron(g, w, m[1])?.loyalty ?? 0 : null; }
        if (key === 'book') { const x = barAnd(g, w, v); return x ? Math.max(0, ...x.bars.map(b => regularsKept(g, b))) : null; }
        return null;
    };
}

/* ---------- the Tonight panel ---------- */

/** The Tonight panel's view (ui/tonight.ts draws it; sim/patrons.ts and sim/barnights.ts fill it in, session A/B). */
export interface TonightView {
    bar: string; name: string; open: boolean;
    patrons: { who: string; name: string; loyalty: number; here: boolean }[];
    board: { who: string; score: number; you?: boolean }[];
    requests: { id: string; name: string; text: string; booked: boolean }[];
}
/** The panel for your bar: its name, whether it's open now, your book (the most loyal first; `here`: in tonight),
 *  this month's ranking and the requests offered and booked. Null without a bar job or with the bars off. */
export function tonight(g: Save, w: WorldDef): TonightView | null {
    const m = myNight(g, w); if (!m) return null;
    const o = myJob(g, w)!, bar = m.job, rec = peekBar(g, bar);
    const n = nightNow(g, w), here = new Set(n ? tonightGuests(g, w, bar, n.day).filter(x => x.from <= nowAbs(g) && nowAbs(g) < x.to).map(x => x.key) : []);
    for (const k of guestsHere(g, w, bar)) here.add(k);
    const patrons = Object.entries(rec?.book ?? {}).filter(([, e]) => e.bad !== 'banned').sort((a, b) => b[1].loyalty - a[1].loyalty)
        .map(([who, e]) => ({ who, name: guestName(g, w, bar, { key: who }), loyalty: Math.round(e.loyalty), here: here.has(who) }));
    const board = boardFor(g, w, bar, monthOf(g)).rows.map(r => (r.who === 'you' ? { who: 'you', score: r.score, you: true } : r));
    const reqs = peekNight(g)?.requests, defs = m.night.requests ?? [];
    const req = (x: NightOffer, booked: boolean) => { const d = defs.find(r => r.id === x.id); return d && x.bar === bar ? { id: d.id, name: d.name, text: d.text ?? '', booked } : null; };
    const requests = [...(reqs?.booked ?? []).map(x => req(x, true)), ...(reqs?.offered ?? []).map(x => req(x, false))].filter(Boolean) as TonightView['requests'];
    return { bar, name: barName(g, w, bar), open: openNow(g, w, jobPlace(g, o)), patrons, board, requests };
}

/* ---------- what the AI is told ---------- */

/** During a night at your bar: the bar's rules, who's here (your patrons by name, how loyal; the text-only ones by
 *  their look) and the night so far. The AI plays the scene; the game keeps every number (pay, the ranking). '' when
 *  you're not at your bar on one of its nights. */
export function nightLine(g: Save, w: WorldDef): string {
    const at = atBarNow(g, w); if (!at) return '';
    const m = myNight(g, w)!, o = myJob(g, w)!, now = nowAbs(g);
    const all = tonightGuests(g, w, at.job, at.day), here = all.filter(x => x.from <= now && now < x.to), gone = all.filter(x => x.to <= now);
    const word = (l: number) => (l >= 70 ? 'a devoted regular' : l >= 40 ? 'a regular' : l >= 20 ? 'getting to know {{user}}' : 'new');
    const who = here.map(x => {
        const name = guestName(g, w, at.job, x), l = patronLoyalty(g, at.job, x.key);
        const t = x.kind === 'type' ? (m.night.patrons ?? []).find(p => p.id === x.key.split(':')[0]) : null;
        const bad = peekBar(g, at.job)?.book[x.key]?.bad;
        return `${name}${t?.look ? ` (${t.look})` : ''}: ${word(l)}${bad === 'obsessive' ? ', too attached to {{user}}' : bad === 'complainer' ? ', quick to complain' : ''}${t?.wants?.length ? `; wants ${t.wants.slice(0, 3).join(', ')}` : ''}`;
    });
    const parts = [`{{user}} is working tonight at ${barName(g, w, at.job)} as ${rankOf(g, o).name}.`];
    if (m.night.rules?.length) parts.push(`The bar's rules: ${m.night.rules.join('; ')}.`);
    parts.push(who.length ? `Patrons here now: ${who.join(' · ')}.` : 'None of the regulars is in yet; a few walk-ins come and go.');
    if (gone.length) parts.push(`Already been and gone tonight: ${list(gone.map(x => guestName(g, w, at.job, x)))}.`);
    parts.push('Play the patrons and the bar as a scene; the game keeps the pay, the tallies and the ranking, so never state amounts or places on the ranking.');
    return parts.join(' ');
}

/* ---------- the calls between the sessions ---------- */

/** The calls between the sessions (each fills its own in; until then nothing happens). `tonight`: the panel's view, or
 *  null; `nightDone`: a shift at a bar ended (the night's card lines); `seat`: you hold the night bars' seat now
 *  (worked a bar shift lately: sim/nightlife.ts, session R). */
export const nightApi: {
    tonight: (g: Save, w: WorldDef) => TonightView | null;
    nightDone: (g: Save, w: WorldDef, job: string, hours: number) => string[];
    seat: (g: Save, w: WorldDef) => boolean;
} = { tonight, nightDone, seat: () => false };
