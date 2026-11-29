// The night bars' patrons (plans/night-bars.md, requirement §3.3): who comes to a bar on a night, your book of them,
// and the people among them who exist only at the bar arriving and leaving. Four kinds, one book (keyed by who they
// are): text-only types (`NightDef.patrons`, the AI plays them from a line; `<type>:<n>`, a few of each), drawn people
// (`NightDef.people`, job-only with art: their id), the industry's roster performers as customers (`NightDef.roster`:
// their roster id, the same card as on set) and Tokyo's regulars (residents with `visits` for the bar: their avatar,
// so loyalty sits beside their friendship and never touches it). Drawn people and roster guests come into the cast
// while you're at the bar on one of its nights, marked `onset: { title: '', place, bar }` the way a photo call brings a
// performer (sim/photocall.ts), so they're never one of the world's people (core/store.ts residentsOf), and leave after;
// a roster performer never comes on a day she's on a set. Regulars come by their own day plan (sim/dayplan.ts asks
// `regularVisits`). Loyalty grows with good nights and fades with neglect; Messages keep patrons warm, a few a day; a
// patron of a type with `bad` odds can turn obsessive or a complainer. With the bars off nobody comes and anyone at a
// bar leaves.
import { nowAbs, game, residentsOf, type Save, type Resident } from '../core/store.js';
import { exampleTag, WEEKDAY_IDS, type WorldDef, type NightVisit, type NightPerson, type PatronType, type RosterPerson, type ExampleCharacter } from '../core/world.js';
import { nightPeopleOf } from '../core/nightwork.js';
import type { TitleRec } from '../core/industry.js';
import { onHour, onLook, onDay, sceneLines } from './hooks.js';
import { charOf, characters } from '../st/bridge.js';
import { rosterOf, rosterCard, onsetOf } from './onset.js';
import { relOf } from './rel.js';
import { cleanPerson, applyPerson } from './gender.js';
import { ensureProfile } from './profiles.js';
import { exampleOf, slotAt, placeOk, planVisits } from './dayplan.js';
import { shiftOn } from './work.js';
import { trackOf } from './tracks.js';
import { money } from './needs.js';
import { book as ledger } from './ledger.js';
import { payOf } from './bills.js';
import { peekNight, nightOf, barOf, peekBar, nightOn, myNight, nightDefOf, atBarNow, barName, busyness, onTrack, NIGHT_KEEP, type BookEntry } from './nightwork.js';

/** Someone who comes in on a night: their book key, what kind of patron, and when they're there (absolute minutes). */
export interface Guest { key: string; kind: 'drawn' | 'roster' | 'regular' | 'type'; from: number; to: number }
/** The loyalty a patron starts at (a type's own `loyalty` first). */
export const PATRON_START = 20;
/** Loyalty that makes a patron a regular (the `book` condition counts them). */
export const REGULAR = 40;
/** Messages to patrons a day (the LINE *eigyō*: a choice, not a chore). */
export const SLOTS_A_DAY = 3;
/** The most text-only patrons of one type in a book (`<type>:1`…), and a night's text-only patrons at most. */
const PER_TYPE = 3, TYPES_A_NIGHT = 6;

const H = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const wdOf = (day: number) => (((day - 1) % 7) + 7) % 7;   // 0 = Monday (day 1 is a Monday)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const barDef = (w: WorldDef, bar: string) => (w.occupations ?? []).find(o => o.id === bar);
/** The place a bar's patrons come to (the job's own place). */
export const barPlace = (w: WorldDef, bar: string) => barDef(w, bar)?.place ?? '';

/* ---------- when someone comes ---------- */

/** A visit on a day by a `NightVisit` rule (weekdays or how many days a week, the hours, the odds; `dflt` the hours
 *  without any), [from, to) in absolute minutes, or null when they don't come that day. A stay of two to four hours
 *  inside the hours. Worked out from the day alone (`seed`: who and where), so asking twice gives the same answer. */
export function visitWindow(seed: string, v: NightVisit | undefined, day: number, dflt: { from: number; to: number }, odds: number): { from: number; to: number } | null {
    const wd = wdOf(day);
    if (Array.isArray(v?.days) && !v!.days.includes(WEEKDAY_IDS[wd])) return null;
    if (typeof v?.days === 'number' && H(`${seed}|wd|${Math.floor((day - 1) / 7)}|${wd}`) >= v.days / 7) return null;
    if (H(`${seed}|go|${day}`) >= odds) return null;
    const from = v?.from ?? dflt.from;
    let to = v?.to ?? (v?.from !== undefined ? from + 3 : dflt.to);
    if (to <= from) to += 24;
    const span = to - from, stay = Math.min(span, 2 + Math.floor(H(`${seed}|stay|${day}`) * 5) / 2);   // 2–4 h by halves
    const start = from + Math.floor(H(`${seed}|at|${day}`) * ((span - stay) * 2 + 1)) / 2;
    return { from: day * 1440 + Math.round(start * 60), to: day * 1440 + Math.round((start + stay) * 60) };
}
// How loyalty moves the odds of coming in (50: as written; 100: 1.4 times; 0: 0.6).
const keen = (loyalty: number) => 0.6 + loyalty / 125;

/** (sim/dayplan.ts) Tokyo's regulars going to a bar that day by their `visits`, while the bars play: one visit each at
 *  most (the first of their bars that comes up), at a bar whose job has a night. */
export function regularVisits(g: Save, w: WorldDef, day: number, list: Resident[]): { avatar: string; from: number; to: number; place: string; why: string }[] {
    if (!nightOn(g, w)) return [];
    const out: { avatar: string; from: number; to: number; place: string; why: string }[] = [];
    for (const r of list) {
        const visits = exampleOf(w, r)?.visits; if (!visits) continue;
        for (const [bar, v] of Object.entries(visits)) {
            const o = barDef(w, bar);
            if (!o || !(o.night || Object.values(o.tracks ?? {}).some(t => t?.night)) || !o.place || !placeOk(g, w, o.place)) continue;
            const win = visitWindow(`${g.world}|night|${bar}|${r.avatar}`, v, day, { from: 20, to: 23 }, v.odds ?? 0.3);
            if (!win) continue;
            out.push({ avatar: r.avatar, ...win, place: o.place, why: `came in as a regular at ${barName(g, w, bar)}` });
            break;
        }
    }
    return out;
}

planVisits.push(regularVisits);

// A day she's booked on a title's set (a shoot not shot yet): a roster performer never comes to a bar that day.
const onSetThatDay = (g: Save, id: string, day: number) => (((g as any).industry?.titles ?? []) as TitleRec[])
    .some(t => !t.cancelled && t.shoot === day && t.q === undefined && t.cast.includes(`roster:${id}`));

/** Who comes in on the night of `day` at a bar (your job's): drawn people and roster guests by their `comes` and their
 *  loyalty, Tokyo's regulars by their day plan, and a few text-only patrons (the loyal ones back more often), more at
 *  the weekend. Rolled once a night and kept on the bar's record, so the scene and the night's card agree. */
export function tonightGuests(g: Save, w: WorldDef, bar: string, day: number): Guest[] {
    const kept = peekBar(g, bar)?.tonight;
    if (kept?.day === day) return kept.who;
    const o = barDef(w, bar), night = nightDefOf(g, o) ?? o?.night;
    if (!o || !night || !nightOn(g, w)) return [];
    const s = shiftOn(g, w, o, day);
    const hours = s ? { from: (s.start - day * 1440) / 60, to: (s.end - day * 1440) / 60 } : { from: 20, to: 26 };
    const book = peekBar(g, bar)?.book ?? {}, loyal = (k: string, start = PATRON_START) => book[k]?.loyalty ?? start;
    const banned = (k: string) => book[k]?.bad === 'banned';
    const busy = busyness(g, day), out: Guest[] = [];
    for (const p of night.people ?? []) {
        if (banned(p.id)) continue;
        const win = visitWindow(`${g.world}|night|${bar}|${p.id}`, p.comes, day, hours, clamp((p.comes?.odds ?? 0.35) * keen(loyal(p.id, startOf(night.patrons, p.type))) * busy, 0, 0.95));
        if (win) out.push({ key: p.id, kind: 'drawn', ...win });
    }
    for (const x of night.roster ?? []) {
        const p = rosterOf(w, x.id);
        if (!p || banned(p.id) || (p.debut ?? 0) > day || onSetThatDay(g, p.id, day)) continue;
        const win = visitWindow(`${g.world}|night|${bar}|${p.id}`, x.comes, day, hours, clamp((x.comes?.odds ?? 0.25) * keen(loyal(p.id)) * busy, 0, 0.95));
        if (win) out.push({ key: p.id, kind: 'roster', ...win });
    }
    // Tokyo's regulars: their visit as their day plan placed it (not if something else took their evening)
    const place = o.place;
    for (const r of residentsOf(g)) {
        const v = exampleOf(w, r)?.visits?.[bar]; if (!v || banned(r.avatar)) continue;
        const win = visitWindow(`${g.world}|night|${bar}|${r.avatar}`, v, day, { from: 20, to: 23 }, v.odds ?? 0.3);
        const sl = win && slotAt(g, w, r, win.from);
        if (win && sl?.place === place) out.push({ key: r.avatar, kind: 'regular', from: sl.from, to: sl.to });
    }
    // a few text-only patrons: the known ones by how loyal they are, one new face of a type now and then
    const types = (night.patrons ?? []).filter(t => onTrack(t, trackOf(g, o)));
    const n = Math.min(TYPES_A_NIGHT, Math.round((1 + 3 * H(`${g.world}|night|${bar}|types|${day}`)) * busy));
    const cands: { key: string; r: number }[] = [];
    for (const t of types) {
        let fresh = false;
        for (let i = 1; i <= PER_TYPE; i++) {
            const k = `${t.id}:${i}`, e = book[k];
            if (e?.bad === 'banned') continue;
            const wt = e ? 0.3 + e.loyalty / 100 : fresh ? 0 : 0.35;
            if (!e) fresh = true;
            if (wt > 0) cands.push({ key: k, r: Math.pow(H(`${g.world}|night|${bar}|${k}|${day}`), 1 / wt) });
        }
    }
    cands.sort((a, b) => b.r - a.r);
    for (const c of cands.slice(0, n)) {
        const stay = 1.5 + Math.floor(H(`${g.world}|night|${bar}|${c.key}|stay|${day}`) * 4) / 2, span = Math.max(stay, hours.to - hours.from);
        const at = hours.from + Math.floor(H(`${g.world}|night|${bar}|${c.key}|at|${day}`) * ((span - stay) * 2 + 1)) / 2;
        out.push({ key: c.key, kind: 'type', from: day * 1440 + Math.round(at * 60), to: day * 1440 + Math.round((at + stay) * 60) });
    }
    out.sort((a, b) => a.from - b.from || (a.key < b.key ? -1 : 1));
    barOf(g, bar).tonight = { day, who: out };
    return out;
}
/** Forget tonight's roll at a bar (the next ask rolls it again: after the night's data changed, tests). */
export function forgetTonight(g: Save, bar: string) { const b = peekBar(g, bar); if (b) delete b.tonight; }
// A patron type's starting loyalty, by its id.
const startOf = (types: PatronType[] | undefined, id?: string) => (id ? types?.find(t => t.id === id)?.loyalty : undefined) ?? PATRON_START;
// The patron type a book key is (a text-only patron's, or a drawn person's `type`).
function typeOf(w: WorldDef, g: Save, bar: string, key: string): PatronType | undefined {
    const o = barDef(w, bar), night = nightDefOf(g, o) ?? o?.night, types = night?.patrons ?? [];
    const t = /^([^:]+):\d+$/.exec(key)?.[1];
    if (t) return types.find(x => x.id === t);
    const p = nightPeopleOf(w, bar).find(x => x.id === key);
    return p?.type ? types.find(x => x.id === p.type) : undefined;
}
const kindOf = (g: Save, w: WorldDef, bar: string, key: string): Guest['kind'] =>
    /^[^:]+:\d+$/.test(key) ? 'type' : nightPeopleOf(w, bar).some(p => p.id === key) ? 'drawn' : rosterOf(w, key) ? 'roster' : 'regular';

/* ---------- names and the book ---------- */

/** A patron's name: a drawn person's or a roster performer's, a regular's, or a text-only type's (with a number for
 *  the second and third of a type). */
export function guestName(g: Save, w: WorldDef, bar: string, x: { key: string; kind?: Guest['kind'] }): string {
    const kind = x.kind ?? kindOf(g, w, bar, x.key);
    if (kind === 'drawn') return nightPeopleOf(w, bar).find(p => p.id === x.key)?.name ?? x.key;
    if (kind === 'roster') return rosterOf(w, x.key)?.name ?? x.key;
    if (kind === 'type') { const t = typeOf(w, g, bar, x.key), n = Number(x.key.split(':')[1]); return t ? `${t.name}${n > 1 ? ` ${n}` : ''}` : x.key; }
    return g.cast[x.key]?.name ?? String(charOf(x.key)?.name ?? x.key);
}
/** A patron's loyalty at a bar (where they'd start if not in your book yet). */
export function patronLoyalty(g: Save, bar: string, key: string): number { return peekBar(g, bar)?.book?.[key]?.loyalty ?? PATRON_START; }
/** A patron in any bar's book (yours first) by key or name, with their loyalty; null when they're not in one. */
export function findPatron(g: Save, w: WorldDef, who: string): { bar: string; key: string; name: string; loyalty: number } | null {
    const bars = Object.keys(peekNight(g)?.bars ?? {}), mine = myNight(g, w)?.job;
    if (mine) bars.sort((a, b) => (a === mine ? -1 : b === mine ? 1 : 0));
    const s = who.trim().toLowerCase();
    for (const bar of bars) for (const [key, e] of Object.entries(peekBar(g, bar)!.book ?? {}))
        if (key.toLowerCase() === s || guestName(g, w, bar, { key }).toLowerCase() === s) return { bar, key, name: guestName(g, w, bar, { key }), loyalty: Math.round(e.loyalty) };
    return null;
}
/** Regulars kept at a bar: patrons at a regular's loyalty, not banned. */
export const regularsKept = (g: Save, bar: string) => Object.values(peekBar(g, bar)?.book ?? {}).filter(e => e.loyalty >= REGULAR && e.bad !== 'banned').length;
// The book kept to its size: the least loyal dropped.
function keepBook(g: Save, bar: string) {
    const b = peekBar(g, bar); if (!b) return;
    const keys = Object.keys(b.book);
    if (keys.length <= NIGHT_KEEP.book) return;
    for (const k of keys.sort((x, y) => b.book[x].loyalty - b.book[y].loyalty || (b.book[x].last ?? 0) - (b.book[y].last ?? 0)).slice(0, keys.length - NIGHT_KEEP.book)) delete b.book[k];
}
/** A patron's entry in your book at a bar, made the first time they come (at their type's starting loyalty). */
function entryOf(g: Save, w: WorldDef, bar: string, key: string): BookEntry {
    const b = barOf(g, bar);
    return (b.book[key] ??= { loyalty: typeOf(w, g, bar, key)?.loyalty ?? PATRON_START, spend: 0 });
}

/** What a patron's loyalty crossing a step brings (`(g, w, bar, key, beat)`: a type's beat, a story id, by the step:
 *  the first at 40, the second at 70, the third at 90): lines for the night's card. Stories and requests that play a
 *  beat (sessions B and later) push onto this; until then a beat is only counted. */
export const patronBeats: ((g: Save, w: WorldDef, bar: string, key: string, beat: string) => string[])[] = [];
const STEPS = [40, 70, 90];

/** (sim/nightwork.ts) The patrons after a night: each who came is in your book, their loyalty up by how the night went
 *  (0–1) and what they spent added; at most one patron's moment (a gift, a nomination, a talk; a complaint or a
 *  patron too attached when one has turned); the beats their loyalty reached. `perf`: what the moment does to your
 *  performance. */
export function afterNight(g: Save, w: WorldDef, bar: string, came: Guest[], score: number): { lines: string[]; moment?: string; perf: number } {
    const out: string[] = [];
    for (const x of came) {
        const e = entryOf(g, w, bar, x.key), t = typeOf(w, g, bar, x.key), was = e.loyalty;
        e.loyalty = clamp(Math.round(e.loyalty + 1 + 5 * score - (e.bad === 'complainer' ? 2 : 0)), 0, 100);
        e.spend += t?.spend ?? 0; e.last = g.day; e.n = (e.n ?? 0) + 1;
        STEPS.forEach((s, i) => {
            const beat = t?.beats?.[i];
            if (was < s && e.loyalty >= s && beat) { e.beats = (e.beats ?? 0) + 1; for (const f of patronBeats) out.push(...f(g, w, bar, x.key, beat)); }
        });
    }
    let moment: string | undefined, perf = 0;
    const named = came.filter(x => x.kind !== 'type'), pool = named.length && Math.random() < 0.7 ? named : came;
    if (pool.length && Math.random() < 0.35) {
        const x = pool[Math.floor(Math.random() * pool.length)], e = barOf(g, bar).book[x.key], name = guestName(g, w, bar, x);
        if (e.bad === 'obsessive') moment = `${name} waited outside after closing to walk you to the station. It's getting to be too much.`;
        else if (e.bad === 'complainer') { moment = `${name} complained about you to the manager.`; perf -= 2; }
        else if (e.loyalty >= 70) {
            const tip = payOf(g, 1000 + Math.round(Math.random() * 40) * 100);
            g.player.money += tip; ledger(g, `A gift from ${name}`, tip);
            moment = `${name} left you a gift (${money(w, tip)}).`;
        } else if (e.loyalty >= REGULAR) { e.loyalty = Math.min(100, e.loyalty + 3); moment = `${name} asked for you by name tonight.`; perf += 1; }
        else { e.loyalty = Math.min(100, e.loyalty + 2); moment = `${name} stayed late and told you about their week. They'll be back.`; }
    }
    if (moment) out.unshift(moment);
    keepBook(g, bar);
    return { lines: out, moment, perf };
}

/* ---------- keeping patrons warm, and turning bad ---------- */

/** Messages to patrons left today. */
export const slotsLeft = (g: Save) => { const s = peekNight(g)?.slots; return SLOTS_A_DAY - (s?.day === g.day ? s.used : 0); };
/** A message to a patron in your book (a short line, a promise, a photo): a slot of today's, loyalty up a little (once
 *  a day each; an obsessive one only encouraged). Returns what happened ('' when the bars are off). */
export function warmPatron(g: Save, w: WorldDef, bar: string, key: string): string {
    if (!nightOn(g, w)) return '';
    const e = peekBar(g, bar)?.book?.[key], name = guestName(g, w, bar, { key });
    if (!e || e.bad === 'banned') return `${name} isn't in your book.`;
    if (e.warm === g.day) return `You've already messaged ${name} today.`;
    if (slotsLeft(g) <= 0) return 'No more messages to patrons today.';
    const n = nightOf(g);
    n.slots = n.slots?.day === g.day ? { day: g.day, used: n.slots.used + 1 } : { day: g.day, used: 1 };
    e.warm = g.day;
    e.loyalty = Math.min(100, e.loyalty + (e.bad === 'obsessive' ? 1 : 3));
    return e.bad === 'obsessive' ? `You messaged ${name}. The reply came in seconds, and then three more.` : `You messaged ${name}. They'll come in again soon.`;
}
/** A patron banned from the bar (they never come again; kept in the book so they stay banned). */
export function banPatron(g: Save, bar: string, key: string) { const e = peekBar(g, bar)?.book?.[key]; if (e) e.bad = 'banned'; }

// Each morning, while the bars play: patrons left alone too long cool off (a week without a visit or a message, faster
// after three); on Mondays a patron of a type with `bad` odds may turn (too attached when loyal, a complainer when
// not), and one who turned settles again once that's past.
onDay.push((g, w) => {
    const bars = peekNight(g)?.bars;
    if (!bars || !nightOn(g, w)) return [];
    for (const [bar, b] of Object.entries(bars)) {
        for (const [key, e] of Object.entries(b.book ?? {})) {
            if (e.bad === 'banned') continue;
            const idle = g.day - Math.max(e.last ?? 0, e.warm ?? 0);
            if (idle > 7) e.loyalty = Math.max(0, e.loyalty - (idle > 21 ? 2 : 1));
            if (e.bad === 'obsessive' && e.loyalty < REGULAR) delete e.bad;
            if (e.bad === 'complainer' && e.loyalty >= 50) delete e.bad;
            if (wdOf(g.day) !== 0 || e.bad) continue;
            const odds = typeOf(w, g, bar, key)?.bad ?? 0;
            if (odds > 0 && (e.loyalty >= 60 || e.loyalty < 30) && Math.random() < odds) e.bad = e.loyalty >= 60 ? 'obsessive' : 'complainer';
        }
        keepBook(g, bar);
    }
    return [];
});

/* ---------- people who exist only at the bar, coming in and leaving ---------- */

const NOWHERE = { zone: '__guest', x: 0, y: 0 };
/** Is this someone at a bar (a drawn person or a roster guest, not one of the world's people)? */
export const atBar = (r: Resident | undefined): boolean => !!r?.onset?.bar;
/** Everyone in the cast at a bar now (avatars). */
export const atBarAvatars = (g: Save): string[] => Object.keys(g.cast ?? {}).filter(a => atBar(g.cast[a]));
// A drawn person's or a roster guest's entry (the same shape: an ExampleCharacter's).
const personOf = (w: WorldDef, bar: string, x: Guest): (NightPerson | RosterPerson) | undefined =>
    x.kind === 'drawn' ? nightPeopleOf(w, bar).find(p => p.id === x.key) : x.kind === 'roster' ? rosterOf(w, x.key) : undefined;
/** A drawn person's card (avatar), once made: the one remembered, else one carrying their tag. */
export function drawnCard(g: Save, w: WorldDef, p: ExampleCharacter & { id: string }): string | null {
    const known = peekNight(g)?.cards?.[p.id];
    if (known && charOf(known)) return known;
    const tag = exampleTag(w, p);
    return characters().find(c => c.data?.extensions?.mundi?.example === tag)?.avatar ?? null;
}
const cardOf = (g: Save, w: WorldDef, x: Guest, p: ExampleCharacter & { id: string }) => (x.kind === 'roster' ? rosterCard(g, w, p.id) : drawnCard(g, w, p));
const remember = (g: Save, x: Guest, id: string, avatar: string) => { if (x.kind === 'roster') onsetOf(g).cards[id] = avatar; else (nightOf(g).cards ??= {})[id] = avatar; };
/** The book keys of the people at a bar now (by their cards). */
export function guestsHere(g: Save, w: WorldDef, bar: string): string[] {
    const drawn = peekNight(g)?.cards ?? {}, roster = (g as any).onset?.cards ?? {};
    const keyOf = (a: string) => Object.keys(drawn).find(k => drawn[k] === a) ?? Object.keys(roster).find(k => roster[k] === a);
    return atBarAvatars(g).filter(a => g.cast[a].onset!.bar === bar).map(keyOf).filter((k): k is string => !!k);
}

// They come in: in the cast with no title, no home of their own; their profile from their entry, never over what the
// save learned since. Never over one of the world's people, someone on a set or a photo call, or at another bar.
function seat(g: Save, w: WorldDef, p: ExampleCharacter & { id: string }, avatar: string, bar: string, place: string, x: Guest): Resident | null {
    const had = g.cast[avatar];
    if (had && had.onset?.bar !== bar) return null;
    remember(g, x, p.id, avatar);
    if (had) { had.onset = { title: '', place, bar }; return had; }
    const routine = structuredClone(Object.values(w.cast.routineTemplates)[0]);
    const r: Resident = { avatar, name: p.name, occupation: null, home: { ...NOWHERE }, routine, leisure: [], met: true, onset: { title: '', place, bar } };
    g.cast[avatar] = r;
    const people = relOf(g).people;
    if (!people[avatar]) applyPerson(g, avatar, cleanPerson(p));
    if (Number.isFinite(p.age)) (people[avatar] ??= {}).age = p.age;
    ensureProfile(g, w, avatar);
    return r;
}
// They leave: out of the cast (what you learned of them stays in `rel`), out of what you're doing together.
function unseat(g: Save, avatar: string) {
    if (!atBar(g.cast[avatar])) return;
    const soc: any = (g as any).social;
    if (soc) { soc.with = (soc.with ?? []).filter((c: any) => c.avatar !== avatar); if (soc.solo === avatar) soc.solo = ''; }
    delete g.cast[avatar];
}

// Cards still being made (one job per person) and the promise the tests wait on.
const bringing = new Map<string, Promise<void>>();
let settled: Promise<unknown> = Promise.resolve();
/** Resolves once everyone coming to a bar has their card and pictures (tests). */
export const patronsSettled = () => settled;
// Their card made (the first time) or found, their pictures and outfits uploaded; then seated if they're due.
function bringIn(g: Save, w: WorldDef, x: Guest, p: ExampleCharacter & { id: string }) {
    const k = `${g.world}|${x.kind}|${p.id}`;
    if (bringing.has(k)) return;
    const job = (async () => {
        const G = await import('./game.js');
        const found = G.foundCard(w, p);
        const avatar = found ?? (await G.exampleCards(w, [p]))[0];
        if (!avatar) return;
        if (found) await G.examplePictures(w, p, avatar);
        for (const [o, f] of Object.entries(p.outfits ?? {})) if (typeof f === 'string') await G.uploadOutfit(w, p, avatar, o).catch(() => false);
        remember(g, x, p.id, avatar);
        tick(g, w);
        if (game() === g) await G.syncScene();
    })().catch(e => console.warn('[Mundi] night bars:', p.name, e)).finally(() => bringing.delete(k));
    bringing.set(k, job);
    settled = Promise.all([...bringing.values()]);
}

/** The people at the bar kept up with: while you're at your bar on one of its nights, each drawn person and roster
 *  guest due now is seated (their card made if it isn't yet), and sent away once their visit is over or you've left;
 *  a roster performer on a set now never comes. Nobody with the bars off. */
export function tick(g: Save, w: WorldDef) {
    const seated = atBarAvatars(g);
    if (!seated.length && !myNight(g, w)) return;   // (every look and hour: nothing to do without a bar job)
    const live = new Set<string>(), at = nightOn(g, w) ? atBarNow(g, w) : null, now = nowAbs(g);
    if (at) for (const x of tonightGuests(g, w, at.job, at.day)) {
        if ((x.kind !== 'drawn' && x.kind !== 'roster') || now < x.from || now >= x.to) continue;
        const p = personOf(w, at.job, x); if (!p) continue;
        const card = cardOf(g, w, x, p);
        if (!card) { bringIn(g, w, x, p); continue; }
        if (seat(g, w, p, card, at.job, at.place, x)) live.add(card);
    }
    for (const a of seated) if (!live.has(a)) unseat(g, a);
}
onLook.push(tick);
onHour.push((g, w) => { tick(g, w); return []; });
onDay.push((g, w) => { tick(g, w); return []; });

// What the AI is told: they're here as the bar's patrons, met only at the bar.
sceneLines.push((g, w, present) => {
    if (!nightOn(g, w)) return [];
    const here = present.filter(atBar).filter(r => r.onset!.place === g.player.loc);
    if (!here.length) return [];
    const names = here.length > 1 ? `${here.slice(0, -1).map(r => r.name).join(', ')} and ${here.at(-1)!.name}` : here[0].name;
    return [`${names} ${here.length > 1 ? 'are patrons' : 'is a patron'} of ${barName(g, w, here[0].onset!.bar!)}, here for the night (met only at the bar, not one of the city's people).`];
});

