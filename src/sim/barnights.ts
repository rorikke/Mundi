// The night bars' event nights and requests (plans/night-bars.md, session B; requirement §3.4, §3.7, §3.8, §5.3).
// Event nights: a bar job's `night.events` (a cosplay night, a darts tournament, a show night) fall on days you work
// that bar, by weekday and every-so-many weeks as city events do, and show on the Calendar. Once the shift begins and
// you're at the bar, the night is live: two to four of its scenes, played one by one like a shoot day's (sim/onset.ts):
// each rolled (d20, the scene's skill, and parts by name: your role and theirs, a like you know, the mentor's notes),
// played with the AI or skipped to the result, moving performance and giving the bar's monthly ranking points
// (`eventScore`). The people at the bar wear the night's outfit kind (`wear`, a `dressRules` entry; one person per
// picture: no drawn scenes). Requests: the bar's small jobs with a story, offered two or three at a time by track,
// rank and condition, weighted by the asker's loyalty, kept a week; taking one books it on a night, an event night's
// scene, the hour after closing or a day off; it's rolled and paid (money, the asker's loyalty in your book,
// performance, ranking points), and a good one may bring its follow-up (`again`). Every word of a request or scene is
// checked against your limits and every person's in it with the private moments' word test: over yours, it's never
// offered; over someone else's, they're left out (or, when it's theirs to ask, it isn't offered). The engine rolls
// everything; the AI plays what it rolled and never sets a result. With the `nightwork` system or adult content off,
// nothing here happens and nothing is written to the save.
import { nowAbs, adultOn, type Save, type Resident } from '../core/store.js';
import { WEEKDAY_IDS, exampleTag, type WorldDef, type NightPerson, type RosterPerson, type ActionDef, type BarEventDef, type BarSceneDef, type RequestDef, type NightDef, type Occupation } from '../core/world.js';
import { nightOn, myNight, nightOf, peekNight, barOf, NIGHT_KEEP, nightScores, nightRolls, type NightOffer } from './nightwork.js';
import { nightLink, engineActions, sceneLines, onLook, onHour, onDay, onRoll } from './hooks.js';
import { dressRules, kindOf, keptOutfit } from './dress.js';
import { myJob, shiftOn, jobPlace, addPerf, hourlyPay, rankOf, shiftCredit, shiftStarts, offTaken, type ShiftTime } from './work.js';
import { trackOf } from './tracks.js';
import { presentAt } from './people.js';
import { rollBonus, rollD20 } from './dice.js';
import { skillDef, skillName, trainSkill } from './hobbies.js';
import { matchIn, likesOf, limitsOf, roleFit, yourRole, yourNotInto } from './private.js';
import { knownOf, roleOf } from './intimacy.js';
import { whenHolds, personNamed } from './when.js';
import { npcRank } from './longlife.js';
import { peekIndustry, monthOf, monthDays } from './industry.js';
import { nightPeopleOf } from '../core/nightwork.js';
// (a roster performer by id, as sim/onset.ts reads it; not imported from there, so the Calendar can load this file
// before the set)
const rosterOf = (w: WorldDef, id: string): RosterPerson | undefined => w.industry?.roster?.find(p => p.id === id);
import { payOf } from './bills.js';
import { book } from './ledger.js';
import { money } from './needs.js';
import { charOf } from '../st/bridge.js';

/** The numbers (first guesses; session L tunes them against the long run). */
export const BARNIGHTS = {
    /** a scene's minutes; skipping to the result (the night plays out while you work) */
    scene: 45, skip: 5,
    /** a scene's difficulty when it sets none (one more for each scene after the first); great: beat it by this */
    dc: 12, great: 5,
    /** performance per scene (an event night counts more than a shift: a shift is about +4 in all) */
    perf: { great: 3, good: 1, poor: -2 } as Record<Grade, number>,
    /** ranking points per scene (sim/patrons.ts sums `eventScore` into the month's board) */
    score: { great: 30, good: 15, poor: 0 } as Record<Grade, number>,
    knownLike: 2, mentor: 1, left: -3,
    /** what a scene costs */
    energy: 6,
    /** the people in a scene at most; months of ranking points kept */
    with: 3, months: 3,
};
/** Requests' numbers: kept a week; the days ahead one can be booked; loyalty lost refusing one or missing one booked;
 *  what each kind takes (minutes); money by grade; a request done rests this many months before it's offered again. */
export const REQUESTS = {
    week: 7, ahead: 14, refused: 2, missed: 4,
    minutes: { night: 60, after: 60, day: 240, event: 45 } as Record<Takes, number>,
    money: { great: 1.25, good: 1, poor: 0.5 } as Record<Grade, number>,
    rest: 6, dc: 12, start: 20,
};
type Takes = NonNullable<RequestDef['takes']>;
export type Grade = 'great' | 'good' | 'poor';
export interface Part { name: string; add: number }

/* ---------- the save's part ---------- */

/** A scene of the live event night: the scene as the night has it (or a booked request played as one, `req`), who is
 *  in it (avatars), and once rolled its grade, quality and parts. */
export interface LiveScene { kind: string; words?: string[]; skill?: string; dc?: number; req?: string; with: string[]; grade?: Grade; q?: number; parts?: Part[]; left?: string[] }
/** The event night being played: the bar job, the event, the shift's day, the bar's place, its scenes, the next to
 *  play, whether you've been there, the scene just played (its people in the night's outfit while the AI plays it). */
export interface LiveNight { bar: string; ev: string; day: number; place: string; scenes: LiveScene[]; next: number; here?: boolean; last?: { n: number; grade: Grade; at: number } }
/** What this file keeps (`g.barnights`, read with defaults; made only once a bar's night plays): the live event night,
 *  event nights done (`<event>@<day>` → points), each bar's ranking points by month, the minutes of a shift spent on
 *  scenes and requests (by the shift's day), the last day offers were filled, and a request being played (its asker
 *  and outfit, while the AI plays it). */
export interface BarNightsSave {
    live?: LiveNight;
    done: Record<string, number>;
    scores: Record<string, Record<string, number>>;
    played: Record<string, number>;
    filled?: number;
    take?: { who: string[]; wear?: string; until: number };
}
export const peekBarNights = (g: Save): BarNightsSave | undefined => (g as any).barnights;
export function barNightsOf(g: Save): BarNightsSave {
    const s = ((g as any).barnights ??= {}) as BarNightsSave;
    s.done ??= {}; s.scores ??= {}; s.played ??= {};
    return s;
}

/* ---------- small helpers ---------- */

const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');
const part = (name: string, add: number): Part => ({ name, add });
const wdOf = (day: number) => (((day - 1) % 7) + 7) % 7;
const has = (w: WorldDef, id: string | undefined): id is string => !!id && !!skillDef(w, id);
const barSkill = (w: WorldDef, s?: string) => (has(w, s) ? s : 'charisma');
const gradeOf = (total: number, dc: number, d20: number): Grade => (d20 === 20 || (d20 !== 1 && total >= dc + BARNIGHTS.great) ? 'great' : d20 !== 1 && total >= dc ? 'good' : 'poor');
const qOf = (total: number, dc: number) => Math.max(0, Math.min(100, Math.round(55 + 5 * (total - dc))));
const tellParts = (parts: Part[]) => parts.filter(p => p.add).map(p => `${p.name} ${p.add > 0 ? '+' : '−'}${Math.abs(p.add)}`).join(', ');
const nameOf = (g: Save, a: string) => g.cast[a]?.name ?? '';
const jobById = (w: WorldDef, id: string) => (w.occupations ?? []).find(o => o.id === id) ?? null;

/** Your bar job right now (the bars on, a job with a night, on your track) with its place. */
function myBar(g: Save, w: WorldDef): { job: string; night: NightDef; o: Occupation; place: string } | null {
    const m = myNight(g, w); if (!m) return null;
    const o = myJob(g, w); if (!o) return null;
    return { ...m, o, place: jobPlace(g, o) };
}

/* ---------- limits (the private moments' word test) ---------- */

/** Your own limits as the bars read them: the ones you set in Take (your list for contracts) and the things you're not
 *  into in your intimate profile. A request or scene that touches one is never offered to you. */
export function yourLimits(g: Save): string[] {
    const set = (peekIndustry(g)?.limits ?? []) as string[];
    return [...new Set([...set, ...yourNotInto(g)])];
}
/** Someone's hard limits: a drawn person's or a roster performer's from their entry (and their card's profile once
 *  they're in the cast), one of the world's people's from their profile. */
function limitsFor(g: Save, w: WorldDef, x: { avatar?: string; def?: { intimate?: { limits?: string[] } } }): string[] {
    const own = (x.def?.intimate?.limits ?? []).filter(s => typeof s === 'string' && s.trim());
    return [...new Set([...own, ...(x.avatar ? limitsOf(g, x.avatar) : [])])];
}
/** The limit of yours these words touch, or ''. */
export const overYours = (g: Save, words: string[] | undefined) => matchIn(g, words, yourLimits(g));

/* ---------- who's who at a bar ---------- */

/** Who a request names (`who`): a drawn person of the bar, a roster performer, one of the world's people (by name), the
 *  bar's mentor (`mentor`: the world's people who hold the bar job), the manager or a patron type (text-only). The key
 *  their loyalty sits under in your book (a drawn person's or performer's id, a resident's avatar; a patron type: its
 *  most loyal entry). */
export interface Asker { kind: 'drawn' | 'roster' | 'resident' | 'mentor' | 'manager' | 'type' | 'none'; name: string; key?: string; avatar?: string; def?: any }
export function askerOf(g: Save, w: WorldDef, bar: string, night: NightDef, who: string | undefined): Asker {
    if (!who) return { kind: 'none', name: '' };
    const drawn = nightPeopleOf(w, bar).find(p => p.id === who) ?? night.people?.find(p => p.id === who);
    if (drawn) return { kind: 'drawn', name: drawn.name, key: drawn.id, def: drawn, avatar: avatarOfBarPerson(g, w, drawn) };
    if (night.roster?.some(x => x.id === who) || rosterOf(w, who)) {
        const p = rosterOf(w, who);
        if (p) return { kind: 'roster', name: p.name, key: p.id, def: p, avatar: avatarOfBarPerson(g, w, p) };
    }
    if (who === 'mentor') { const m = mentorsOf(g, bar)[0]; return m ? { kind: 'mentor', name: m.name, key: m.avatar, avatar: m.avatar } : { kind: 'none', name: '' }; }
    if (who === 'manager') return { kind: 'manager', name: 'the manager' };
    const type = night.patrons?.find(p => p.id === who);
    if (type) {
        const book = peekNight(g)?.bars?.[bar]?.book ?? {};
        const keys = Object.keys(book).filter(k => k.startsWith(`${type.id}:`) && !book[k].bad).sort((a, b) => book[b].loyalty - book[a].loyalty);
        return { kind: 'type', name: type.name, key: keys[0], def: type };
    }
    const r = personNamed(g, who);
    return r ? { kind: 'resident', name: r.name, key: r.avatar, avatar: r.avatar } : { kind: 'none', name: '' };
}
// A drawn person's or roster performer's card in the cast while they're at a bar (sim/patrons.ts brings them in, its
// card carrying the entry's example tag as the roster's do).
function avatarOfBarPerson(g: Save, w: WorldDef, p: NightPerson | RosterPerson): string | undefined {
    const tag = exampleTag(w, p);
    return Object.keys(g.cast).find(a => !!g.cast[a].onset?.bar && charOf(a)?.data?.extensions?.mundi?.example === tag);
}
// The bar entry (a drawn person's) or roster entry a card in the cast is, for their limits.
function entryOfCard(w: WorldDef, avatar: string): NightPerson | RosterPerson | undefined {
    const tag = charOf(avatar)?.data?.extensions?.mundi?.example; if (!tag) return undefined;
    return [...barPeople(w), ...(w.industry?.roster ?? [])].find(p => exampleTag(w, p) === tag);
}
const barPeople = (w: WorldDef) => (w.occupations ?? []).flatMap(o => nightPeopleOf(w, o.id));
/** The world's people who hold a bar job (the bar's mentor first: the highest rank). */
export const mentorsOf = (g: Save, bar: string): Resident[] => Object.values(g.cast).filter(r => !r.onset && r.occupation === bar).sort((a, b) => npcRank(g, b.avatar) - npcRank(g, a.avatar));
/** Everyone at the bar with you now: the staff on shift, the regulars and the people who come only to the bar. */
const atBar = (g: Save, w: WorldDef, place: string): Resident[] => presentAt(g, w, place);

/* ---------- event nights: when ---------- */

const dayOn = (e: BarEventDef, day: number) => {
    const wd = wdOf(day), week = Math.floor((day - 1) / 7), every = Math.max(1, e.every ?? 1);
    return (!e.days?.length || e.days.includes(WEEKDAY_IDS[wd])) && week % every === (e.week ?? 0) % every;
};
/** The event night at a bar on a day you work it (the first whose rule and condition hold), with that shift; null on
 *  any other day. */
export function eventOn(g: Save, w: WorldDef, day: number): { ev: BarEventDef; shift: ShiftTime; bar: string; place: string } | null {
    const b = myBar(g, w); if (!b) return null;
    const events = b.night.events ?? []; if (!events.length) return null;
    const s = shiftOn(g, w, b.o, day); if (!s) return null;
    const j = g.player.job as any;
    if (j?.off?.[day]) return null;   // (a day off or called in sick: no event night for you)
    const ev = events.find(e => (!e.adult || adultOn(g)) && dayOn(e, day) && whenHolds(g, w, e.when, { place: b.place, at: s.start, key: `barnight|${e.id}|${day}` }));
    return ev ? { ev, shift: s, bar: b.job, place: b.place } : null;
}
/** Event nights coming on your shifts, from today for `days` days (for the Calendar and the Tonight panel). */
export interface NightAhead { key: string; day: number; name: string; from: number; to: number; done: boolean; bar: string }
export function eventsAhead(g: Save, w: WorldDef, days = 7): NightAhead[] {
    if (!myBar(g, w)) return [];
    const out: NightAhead[] = [], done = peekBarNights(g)?.done ?? {};
    for (let d = g.day - 1; d < g.day + days; d++) {
        const x = eventOn(g, w, d); if (!x || x.shift.end <= nowAbs(g) && d < g.day) continue;
        const key = `${x.ev.id}@${d}`;
        out.push({ key, day: d, name: x.ev.name, from: x.shift.start, to: x.shift.end, done: key in done, bar: x.bar });
    }
    return out;
}

/* ---------- event nights: the scenes ---------- */

/** The event night being played now (the bars still on), or null. */
export function liveNight(g: Save, w: WorldDef): LiveNight | null {
    const l = peekBarNights(g)?.live;
    return l && nightOn(g, w) ? l : null;
}
// Who of the people here is in a scene: everyone at the bar whose limits its words don't touch (at most a few, the
// closest to you first); the others are left out by name.
function castScene(g: Save, w: WorldDef, place: string, words: string[]): { with: string[]; left: string[] } {
    const here = atBar(g, w, place), withs: string[] = [], left: string[] = [];
    for (const r of here) {
        const def = r.onset?.bar ? entryOfCard(w, r.avatar) : undefined;
        if (matchIn(g, words, limitsFor(g, w, { avatar: r.avatar, def }))) left.push(r.avatar); else withs.push(r.avatar);
    }
    return { with: withs.slice(0, BARNIGHTS.with), left };
}
const sceneWords = (sc: BarSceneDef | RequestDef, kind: string) => [...new Set([kind, ...(sc.words ?? [])].filter(Boolean))];
// The night's scenes: two to four of the event's (in its order), any over your limits never among them; a request
// booked for this night's scene takes the last place.
function pickScenes(g: Save, w: WorldDef, ev: BarEventDef, reqs: RequestDef[], rnd: () => number): LiveScene[] {
    const ok = (ev.scenes ?? []).filter(s => !overYours(g, sceneWords(s, s.kind)));
    const n = ok.length <= 2 ? ok.length : 2 + Math.floor(rnd() * (Math.min(4, ok.length) - 1));
    const idx = ok.map((_, i) => i), keep = new Set<number>();
    for (let k = 0; k < n; k++) keep.add(idx.splice(Math.min(idx.length - 1, Math.floor(rnd() * idx.length)), 1)[0]);
    const out: LiveScene[] = ok.filter((_, i) => keep.has(i)).map(s => ({ kind: s.kind, ...(s.words ? { words: s.words } : {}), ...(s.skill ? { skill: s.skill } : {}), ...(s.dc ? { dc: s.dc } : {}), with: [] }));
    for (const r of reqs) {
        if (out.length >= 4) out.pop();
        out.push({ kind: r.name, ...(r.words ? { words: r.words } : {}), ...(r.skill ? { skill: r.skill } : {}), ...(r.dc ? { dc: r.dc } : {}), req: r.id, with: [] });
    }
    return out;
}
/** The event night begins (the shift has, and you're at the bar); the live night, or null. */
export function startNight(g: Save, w: WorldDef, rnd: () => number = Math.random): LiveNight | null {
    const now = nowAbs(g);
    for (const d of [g.day, g.day - 1]) {
        const x = eventOn(g, w, d);
        if (!x || now < x.shift.start || now > x.shift.end - 60 || g.player.loc !== x.place) continue;
        const s = barNightsOf(g), key = `${x.ev.id}@${d}`;
        if (key in s.done) return null;
        const reqs = bookedFor(g, w, d).filter(o => reqDef(w, o)?.takes === 'event').map(o => reqDef(w, o)!).filter(Boolean);
        const scenes = pickScenes(g, w, x.ev, reqs, rnd);
        if (!scenes.length) { s.done[key] = 0; return null; }
        s.live = { bar: x.bar, ev: x.ev.id, day: d, place: x.place, scenes, next: 0, here: true };
        return s.live;
    }
    return null;
}
const evDef = (g: Save, w: WorldDef, l: LiveNight) => (jobById(w, l.bar) ? trackOf(g, jobById(w, l.bar)!).night?.events?.find(e => e.id === l.ev) : undefined);

/** A scene's difficulty: its own (12 when it sets none), one more for each scene after the first. */
export const nightDc = (sc: LiveScene, i: number) => (sc.dc ?? BARNIGHTS.dc) + Math.max(0, i);
/** Rolls one scene of the live night: d20 + the scene's skill (`rollBonus`) + parts by name (your role and theirs, a
 *  like you know, the mentor's notes, a scene you left). Null when there's none. */
export function rollNightScene(g: Save, w: WorldDef, l: LiveNight, i: number, rnd: () => number = Math.random, extra?: Part): { d20: number; total: number; dc: number; grade: Grade; q: number; parts: Part[]; with: string[]; left: string[] } | null {
    const sc = l.scenes[i]; if (!sc) return null;
    const words = sceneWords(sc as any, sc.kind), cast = castScene(g, w, l.place, words);
    const skill = barSkill(w, sc.skill), parts: Part[] = [];
    const add = (name: string, n: number) => { if (n) parts.push(part(name, n)); };
    if (cast.with.length) {
        const fit = cast.with.reduce((n, a) => n + roleFit(yourRole(g, w), roleOf(g, a)), 0) / cast.with.length;
        add('Your role and theirs', Math.trunc(fit));
        if (cast.with.some(a => { const known = knownOf(g, a).likes; return likesOf(g, a).some(x => known.includes(x) && matchIn(g, words, [x])); })) add('A like you know', BARNIGHTS.knownLike);
    }
    const mentor = mentorsOf(g, l.bar).find(r => atBar(g, w, l.place).some(x => x.avatar === r.avatar));
    if (mentor) add(`${mentor.name}'s notes`, BARNIGHTS.mentor);
    // (the night's own rolls: burnout from too many nights in a row, sim/nightlife.ts)
    add('Worn out', Math.min(0, nightRolls.reduce((n, f) => n + (f(g, w, l.bar) || 0), 0)));
    if (extra) parts.push(extra);
    const bonus = rollBonus(g, w, { skill, tags: ['night', l.ev, sc.kind].filter(Boolean) });
    const sum = parts.reduce((n, p) => n + p.add, 0), dc = nightDc(sc, i);
    const d20 = rollD20(g, w, bonus + sum, dc, rnd), total = d20 + bonus + sum, grade = gradeOf(total, dc, d20);
    for (const f of onRoll) f({ skill: skillName(w, skill), d20, total, dc, grade: grade === 'great' ? 'critical-success' : grade === 'good' ? 'success' : 'fail' });
    return { d20, total, dc, grade, q: qOf(total, dc), parts: [part('The die', d20), part(skillName(w, skill), bonus), ...parts], with: cast.with, left: cast.left };
}
const HOW: Record<Grade, string> = { great: 'It goes brilliantly: the room is with {{user}} all the way.', good: 'It goes well: a fun, solid stretch of the night.', poor: 'It goes poorly: flat and awkward, and the room notices.' };
// Plays scene i: its roll written into the night, performance, points, the skill trained; `played`: you were there
// for it (its minutes are paid as shift time, below).
function playOne(g: Save, w: WorldDef, l: LiveNight, rnd: () => number, extra?: Part): { lines: string[]; ai: string } {
    const i = l.next, sc = l.scenes[i], r = rollNightScene(g, w, l, i, rnd, extra);
    if (!sc || !r) return { lines: [], ai: '' };
    Object.assign(sc, { grade: r.grade, q: r.q, parts: r.parts.slice(2), with: r.with, ...(r.left.length ? { left: r.left } : {}) });
    l.next = i + 1; l.last = { n: i + 1, grade: r.grade, at: nowAbs(g) };
    const name = evDef(g, w, l)?.name ?? l.ev, n = l.scenes.length;
    const lines = [`${name}, scene ${i + 1} of ${n} (${sc.kind})${r.with.length ? ` with ${listed(r.with.map(a => nameOf(g, a)))}` : ''}: ${r.grade}.${tellParts(sc.parts!) ? ` (${tellParts(sc.parts!)})` : ''}`];
    if (r.left.length) lines.push(`${listed(r.left.map(a => nameOf(g, a)))} sat this one out: it isn't for them.`);
    lines.push(...addPerf(g, w, BARNIGHTS.perf[r.grade]));
    lines.push(...trainSkill(g, w, barSkill(w, sc.skill), r.grade === 'great' ? 5 : r.grade === 'good' ? 3 : 1));
    addScore(g, l.bar, BARNIGHTS.score[r.grade]);
    if (sc.req) {
        // (a request played as the night's part: its people in its own outfit kind while the AI plays it)
        const req = reqDef(w, { id: sc.req, bar: l.bar, day: l.day });
        if (req?.wear) barNightsOf(g).take = { who: r.with, wear: req.wear, until: nowAbs(g) + 60 };
        lines.push(...settleRequest(g, w, sc.req, r.grade));
    }
    const ai = `Tonight is ${name} at the bar; they play scene ${i + 1} of ${n}: ${sc.kind}${r.with.length ? `, with ${listed(r.with.map(a => nameOf(g, a)))}` : ''}.${r.left.length ? ` (${listed(r.left.map(a => nameOf(g, a)))} stays out of it: it crosses one of their limits; respect that.)` : ''} ${HOW[r.grade]}`;
    return { lines, ai };
}
function addScore(g: Save, bar: string, n: number) {
    if (!n) return;
    const s = barNightsOf(g), m = String(monthOf(g)), b = (s.scores[bar] ??= {});
    b[m] = (b[m] ?? 0) + n;
    for (const k of Object.keys(b)) if (Number(k) < monthOf(g) - BARNIGHTS.months) delete b[k];
}
// Time spent on scenes and requests inside the shift: paid at your hourly rate and counted as part of the shift, so
// the hours you then work are the ones left (the night's pay stays whole).
function inShift(g: Save, w: WorldDef, day: number, minutes: number): string[] {
    const b = myBar(g, w); if (!b) return [];
    const s = shiftOn(g, w, b.o, day); if (!s) return [];
    // (called once the action's time has passed, sim/actions.ts: the minutes just spent, only those inside the shift)
    const now = nowAbs(g), from = Math.max(now - minutes, s.start), to = Math.min(now, s.end), m = Math.max(0, to - from);
    if (!m) return [];
    const st = barNightsOf(g); st.played[day] = (st.played[day] ?? 0) + m;
    for (const k of Object.keys(st.played)) if (Number(k) < g.day - 7) delete st.played[k];
    const pay = payOf(g, hourlyPay(g, w, b.o) * m / 60);
    const j = g.player.job as any;
    if (j) j.shifts = Math.round(((j.shifts ?? 0) + m / 60 / Math.max(1, s.hours)) * 100) / 100;
    if (!pay) return [];
    g.player.money += pay;
    book(g, `${rankOf(g, b.o).name}: ${Math.round(m / 6) / 10} h of the night`, pay);
    return [];
}
/** Minutes of a shift (by its day) spent on event-night scenes and requests, already paid and counted as shift time.
 *  (For sim/work.ts at the merge: lateness should not count them.) */
export const nightPlayed = (g: Save, day: number) => peekBarNights(g)?.played?.[day] ?? 0;
// (merge) the minutes played inside a shift count toward it: the rest of the shift isn't late for them (sim/work.ts)
shiftCredit.push(nightPlayed);

/** Plays the next scene here (the last one ends the night). */
export function playNightScene(g: Save, w: WorldDef, rnd: () => number = Math.random): { lines: string[]; ai: string } {
    const l = liveNight(g, w);
    if (!l || g.player.loc !== l.place) return { lines: [], ai: '' };
    if (!l.scenes[l.next]) return { lines: endNight(g, w, 'done', rnd), ai: '' };
    inShift(g, w, l.day, BARNIGHTS.scene);
    const out = playOne(g, w, l, rnd);
    if (l.next >= l.scenes.length) { out.lines.push(...endNight(g, w, 'done', rnd)); out.ai += ' That was the last of the event: the night goes on as a normal shift.'; }
    return out;
}
// Rolls every scene left (`extra`: a part by name for all of them).
function playRest(g: Save, w: WorldDef, l: LiveNight, rnd: () => number, extra?: Part): { lines: string[]; ai: string[] } {
    const lines: string[] = [], ai: string[] = [];
    for (let guard = 0; guard < 6 && l.next < l.scenes.length; guard++) { const r = playOne(g, w, l, rnd, extra); lines.push(...r.lines); if (r.ai) ai.push(r.ai); }
    return { lines, ai };
}
/** Skip to the result: every scene left is rolled (no penalty: the night plays out as you work), and the night ends. */
export function skipNight(g: Save, w: WorldDef, rnd: () => number = Math.random): { lines: string[]; ai: string } {
    const l = liveNight(g, w); if (!l) return { lines: [], ai: '' };
    const n = l.scenes.length - l.next, name = evDef(g, w, l)?.name ?? l.ev;
    const r = playRest(g, w, l, rnd);
    const grades = l.scenes.filter(s => s.grade).map(s => s.grade!);
    return { lines: [...r.lines, ...endNight(g, w, 'done', rnd)], ai: `{{user}} works through the rest of ${name} (${n} part${n === 1 ? '' : 's'}): ${grades.length ? `it went ${grades.join(', ')}` : 'nothing more came of it'}. Tell it briefly, as the night going on.` };
}
/** The event night ends: scenes left are rolled (`left`: you left the bar before it was over, a part against you;
 *  `late`: the shift ended or the day turned; `done`: all played or skipped). The night's points are kept. */
export function endNight(g: Save, w: WorldDef, how: 'done' | 'left' | 'late' = 'late', rnd: () => number = Math.random): string[] {
    const s = peekBarNights(g), l = s?.live; if (!s || !l) return [];
    const lines: string[] = [];
    if (l.next < l.scenes.length && nightOn(g, w)) {
        const worked = ((g.player.job as any)?.worked ?? []).includes(l.day);
        if (how === 'left' && !worked) { lines.push('You left the bar before the event night was over: the rest of it goes on without you at your best.'); lines.push(...playRest(g, w, l, rnd, part('You left early', BARNIGHTS.left)).lines); }
        else lines.push(...playRest(g, w, l, rnd).lines);
    }
    const name = evDef(g, w, l)?.name ?? l.ev, played = l.scenes.filter(x => x.grade);
    const pts = played.reduce((n, x) => n + BARNIGHTS.score[x.grade!], 0);
    s.done[`${l.ev}@${l.day}`] = pts;
    for (const k of Object.keys(s.done)) if (Number(k.split('@')[1]) < g.day - 60) delete s.done[k];
    delete s.live;
    if (played.length) lines.push(`${name} is over: ${played.map(x => x.grade).join(', ')} (${pts} ranking point${pts === 1 ? '' : 's'}).`);
    return lines;
}
/** The bar's event-night and request points in a month (ranking points: sim/patrons.ts adds them to the board through
 *  the `nightScores` hook list at the merge). `month`: sim/industry.ts's `monthOf` (a third of a season). */
// (merge) the ranking sums these points with the nights' own (sim/nightwork.ts)
nightScores.push((g, w, bar, month) => eventScore(g, w, bar, month));
export function eventScore(g: Save, w: WorldDef, bar: string, month: number = monthOf(g)): number {
    if (!nightOn(g, w)) return 0;
    return peekBarNights(g)?.scores?.[bar]?.[String(month)] ?? 0;
}

/* ---------- requests ---------- */

const reqDef = (w: WorldDef, o: NightOffer): RequestDef | undefined => {
    const job = jobById(w, o.bar); if (!job) return undefined;
    return [...(job.night?.requests ?? []), ...Object.values(job.tracks ?? {}).flatMap(t => t?.night?.requests ?? [])].find(r => r.id === o.id);
};
const bookedFor = (g: Save, w: WorldDef, day: number) => (peekNight(g)?.requests?.booked ?? []).filter(o => o.day === day && o.bar === myBar(g, w)?.job);
const takesOf = (r: RequestDef): Takes => r.takes ?? 'night';
// The track you work your bar on (a job's request with `track` is offered only on that track).
const myTrack = (o: Occupation) => (o as any).track as string | undefined;

/** Why a request can't be offered to you now ('' when it can): its track, its condition, its rest after being done, a
 *  follow-up whose first part isn't done, an asker who doesn't exist or is banned, and the limits: yours, and the
 *  asker's (a request is theirs: it's never offered over their limits). */
export function requestBlocked(g: Save, w: WorldDef, r: RequestDef, bar = myBar(g, w)): string {
    if (!bar) return 'no bar';
    if (r.adult && !adultOn(g)) return 'adult';
    if (r.track && r.track !== myTrack(bar.o)) return 'track';
    const n = peekNight(g), done = n?.requests?.done ?? {};
    if (n?.requests?.offered?.some(o => o.id === r.id) || n?.requests?.booked?.some(o => o.id === r.id)) return 'already';
    if (done[r.id] !== undefined && g.day - done[r.id] < REQUESTS.rest * monthDays(g)) return 'rest';
    const first = (bar.night.requests ?? []).find(x => x.again === r.id);
    if (first && (done[first.id] === undefined || (done[r.id] !== undefined && done[r.id] >= done[first.id]))) return 'follow-up';
    const ask = askerOf(g, w, bar.job, bar.night, r.who);
    if (r.who && ask.kind === 'none') return 'nobody';
    const entry = ask.key ? n?.bars?.[bar.job]?.book?.[ask.key] : undefined;
    if (entry?.bad === 'banned') return 'banned';
    const words = sceneWords(r, r.name);
    if (overYours(g, words)) return 'your limits';
    if ((ask.avatar || ask.def) && matchIn(g, words, limitsFor(g, w, ask))) return 'their limits';
    if (!whenHolds(g, w, r.when, { day: true, place: bar.place, key: `request|${r.id}` })) return 'when';
    return '';
}
/** The requests you could be offered now (all the checks above passed). */
export const requestsOpen = (g: Save, w: WorldDef): RequestDef[] => { const b = myBar(g, w); return b ? (b.night.requests ?? []).filter(r => !requestBlocked(g, w, r, b)) : []; };
// The asker's loyalty (0–100) in your book, for the odds a request is offered (a patron who likes you asks more).
function loyaltyOf(g: Save, w: WorldDef, bar: string, night: NightDef, r: RequestDef): number {
    const ask = askerOf(g, w, bar, night, r.who);
    return ask.key ? peekNight(g)?.bars?.[bar]?.book?.[ask.key]?.loyalty ?? 0 : 0;
}
/** Tops the offers up to two or three (a week after the last fill, or when none are left), weighted by the asker's
 *  loyalty. Lines for the news. */
export function fillOffers(g: Save, w: WorldDef, rnd: () => number = Math.random): string[] {
    const b = myBar(g, w); if (!b || !(b.night.requests ?? []).length) return [];
    const n = nightOf(g), s = barNightsOf(g), offered = n.requests.offered;
    if (s.filled !== undefined && g.day - s.filled < REQUESTS.week && offered.length) return [];
    const want = Math.min(NIGHT_KEEP.offered, 2 + (rnd() < 0.5 ? 1 : 0)) - offered.length;
    s.filled = g.day;
    const pool = requestsOpen(g, w).map(r => ({ r, wt: 1 + loyaltyOf(g, w, b.job, b.night, r) / 50 }));
    const got: RequestDef[] = [];
    for (let k = 0; k < want && pool.length; k++) {
        let x = rnd() * pool.reduce((t, p) => t + p.wt, 0), i = 0;
        for (; i < pool.length - 1 && x >= pool[i].wt; i++) x -= pool[i].wt;
        got.push(pool.splice(i, 1)[0].r);
    }
    for (const r of got) offered.push({ id: r.id, bar: b.job, day: g.day });
    return got.length ? [`New request${got.length === 1 ? '' : 's'} at ${b.o.name}: ${listed(got.map(r => r.name))}.`] : [];
}

/** A request as the Tonight panel shows it. `days`: the days it can be booked on (offered) or its day (booked). */
/** `until`: an offer's last day; `days`: the days it can be booked or moved on (a booked one's own day too while it
 *  still fits); `fits`: a booked one's day still has a slot for it (false after a day off or a sick call took the shift);
 *  `now`: it can be played here now; `fixed`: it's a part of tonight's live event night, so it can
 *  be neither moved nor given up. */
export interface RequestView { id: string; name: string; text: string; who: string; takes: Takes; booked: boolean; day: number; until?: number; days: number[]; fits: boolean; now: boolean; fixed: boolean; pays: { money?: number; loyalty?: number; perf?: number; board?: number } }
/** Your bar's requests (the Tonight panel): offered (until when) and booked (for which day). */
export function requestsView(g: Save, w: WorldDef): RequestView[] {
    const b = myBar(g, w), n = peekNight(g); if (!b || !n) return [];
    const ready = requestNow(g, w)?.r.id;
    const view = (o: NightOffer, booked: boolean): RequestView | null => {
        const r = reqDef(w, o); if (!r) return null;
        const days = requestDays(g, w, r.id), live = booked && inLiveNight(g, w, r.id), fit = booked ? days.includes(o.day) || ready === r.id || live : days.length > 0;
        return { id: r.id, name: r.name, text: r.text ?? '', who: askerOf(g, w, b.job, b.night, r.who).name, takes: takesOf(r), booked, day: o.day, ...(booked ? {} : { until: o.day + REQUESTS.week - 1 }), days, fits: fit, now: booked && ready === r.id, fixed: live, pays: { ...(r.pays ?? {}) } };
    };
    return [...n.requests.offered.filter(o => o.bar === b.job).map(o => view(o, false)), ...n.requests.booked.filter(o => o.bar === b.job).map(o => view(o, true))].filter((x): x is RequestView => !!x);
}
// Does a request of this kind fit a day: a shift at the bar (a night, after closing), an event night (a scene of it),
// a day without a shift (a day off); today only while there's still time for it.
function fits(g: Save, w: WorldDef, r: RequestDef, day: number): boolean {
    const b = myBar(g, w); if (!b || day < g.day) return false;
    // one booked request of each kind a day: a shift holds one request (Work plays it), one after closing, one day off
    const k0 = takesOf(r);
    if ((peekNight(g)?.requests.booked ?? []).some(o => o.bar === b.job && o.day === day && o.id !== r.id && (x => !!x && takesOf(x) === k0)(reqDef(w, o)))) return false;
    const now = nowAbs(g), s = shiftOn(g, w, b.o, day), off = (g.player.job as any)?.off?.[day], worked = ((g.player.job as any)?.worked ?? []).includes(day);
    switch (takesOf(r)) {
        case 'night': return !!s && !off && !worked && now < s.end - REQUESTS.minutes.night;
        case 'after': return !!s && !off && now < s.end + 60;
        case 'event': { const e = eventOn(g, w, day); return !!e && !worked && !(`${e.ev.id}@${day}` in (peekBarNights(g)?.done ?? {})) && now < e.shift.end - 60; }
        case 'day': return (!s || !!off) && now < day * 1440 + 20 * 60;
    }
}
/** The days a request can be booked on, from today for two weeks (empty: it can't be fitted in). */
export function requestDays(g: Save, w: WorldDef, id: string): number[] {
    const b = myBar(g, w), r = b?.night.requests?.find(x => x.id === id); if (!r) return [];
    const out: number[] = [];
    for (let d = g.day; d < g.day + REQUESTS.ahead; d++) if (fits(g, w, r, d)) out.push(d);
    return out;
}
/** (For session U) Take an offered request: it's booked on its first fitting day, or on `day` when that fits.
 *  `{ ok, text }`. At most three booked. */
export function takeRequest(g: Save, w: WorldDef, id: string, day?: number): { ok: boolean; text: string } {
    const b = myBar(g, w); if (!b) return { ok: false, text: 'You don\'t work at a bar now.' };
    const n = nightOf(g), i = n.requests.offered.findIndex(o => o.id === id && o.bar === b.job);
    const r = b.night.requests?.find(x => x.id === id);
    if (i < 0 || !r) return { ok: false, text: 'That request isn\'t open any more.' };
    if (n.requests.booked.filter(o => o.bar === b.job).length >= NIGHT_KEEP.booked) return { ok: false, text: `You already have ${NIGHT_KEEP.booked} requests booked.` };
    const days = requestDays(g, w, id), d = day !== undefined ? (days.includes(day) ? day : -1) : days[0] ?? -1;
    if (d < 0) return { ok: false, text: day !== undefined ? 'It can\'t be fitted in on that day.' : 'There\'s no night to fit it in over the next two weeks.' };
    n.requests.offered.splice(i, 1);
    n.requests.booked.push({ id, bar: b.job, day: d });
    if (takesOf(r) === 'event') { const l = liveNight(g, w); if (l && l.day === d && l.next < l.scenes.length) l.scenes.push({ kind: r.name, ...(r.words ? { words: r.words } : {}), ...(r.skill ? { skill: r.skill } : {}), ...(r.dc ? { dc: r.dc } : {}), req: r.id, with: [] }); }
    return { ok: true, text: `Booked: ${r.name}, ${dayWord(g, d)}.` };
}
/** (For session U) Move a booked request to another day that fits. */
export function bookRequest(g: Save, w: WorldDef, id: string, day: number): { ok: boolean; text: string } {
    const b = myBar(g, w), n = peekNight(g), o = n?.requests?.booked?.find(x => x.id === id && x.bar === b?.job);
    const r = b?.night.requests?.find(x => x.id === id);
    if (!b || !o || !r) return { ok: false, text: 'That request isn\'t booked.' };
    if (!fits(g, w, r, day) || (liveNight(g, w)?.scenes.some(s => s.req === id))) return { ok: false, text: 'It can\'t be fitted in on that day.' };
    o.day = day;
    return { ok: true, text: `Moved: ${r.name}, ${dayWord(g, day)}.` };
}
/** (For session U) Turn an offered request down: it costs nothing but the asker's loyalty a little. */
export function refuseRequest(g: Save, w: WorldDef, id: string): { ok: boolean; text: string } {
    const b = myBar(g, w); if (!b) return { ok: false, text: 'You don\'t work at a bar now.' };
    const n = nightOf(g), i = n.requests.offered.findIndex(o => o.id === id && o.bar === b.job);
    const r = b.night.requests?.find(x => x.id === id);
    if (i < 0 || !r) return { ok: false, text: 'That request isn\'t open any more.' };
    n.requests.offered.splice(i, 1);
    const ask = askerOf(g, w, b.job, b.night, r.who);
    loyalty(g, w, b.job, b.night, ask, -REQUESTS.refused);
    return { ok: true, text: `You turned down ${r.name}.${ask.key && ask.kind !== 'manager' ? ` ${ask.name} is a little disappointed.` : ''}` };
}
/** Give up a booked request before its day: it goes, and costs the asker's loyalty as turning it down would (less than
 *  missing it). Not one already playing in tonight's event night. */
export function dropRequest(g: Save, w: WorldDef, id: string): { ok: boolean; text: string } {
    const b = myBar(g, w), n = peekNight(g), i = n?.requests?.booked?.findIndex(x => x.id === id && x.bar === b?.job) ?? -1;
    const r = b?.night.requests?.find(x => x.id === id);
    if (!b || !n || i < 0 || !r) return { ok: false, text: 'That request isn\'t booked.' };
    if (inLiveNight(g, w, id)) return { ok: false, text: 'It\'s part of tonight\'s event night now.' };
    n.requests.booked.splice(i, 1);
    const ask = askerOf(g, w, b.job, b.night, r.who);
    loyalty(g, w, b.job, b.night, ask, -REQUESTS.refused);
    return { ok: true, text: `You gave up ${r.name}.${ask.key && ask.kind !== 'manager' ? ` ${ask.name} is a little disappointed.` : ''}` };
}
const inLiveNight = (g: Save, w: WorldDef, id: string) => !!liveNight(g, w)?.scenes.some(s => s.req === id);
// A shift taken off (a day off, a sick call): a warning for each request booked for that day that no longer has a slot.
offTaken.push((g, w, day) => {
    const b = myBar(g, w), n = peekNight(g); if (!b || !n) return [];
    return n.requests.booked.filter(o => o.bar === b.job && o.day === day).flatMap(o => {
        const r = reqDef(w, o); if (!r || fits(g, w, r, day) || inLiveNight(g, w, r.id)) return [];
        return [requestDays(g, w, r.id).length ? `${r.name} was booked for that shift: move it to another day in the Tonight panel, or it's missed.`
            : `${r.name} was booked for that shift and no other day fits it: give it up in the Tonight panel, or it's missed.`];
    });
});
const dayWord = (g: Save, d: number) => (d === g.day ? 'tonight' : d === g.day + 1 ? 'tomorrow' : `on day ${d}`);
// Loyalty into the book (by the asker's key; a patron type with nobody in the book yet: no one to hold it).
function loyalty(g: Save, w: WorldDef, bar: string, night: NightDef, ask: Asker, n: number) {
    if (!ask.key || !n) return;
    const bk = barOf(g, bar).book, start = ask.kind === 'type' ? ask.def?.loyalty ?? REQUESTS.start : REQUESTS.start;
    const e = (bk[ask.key] ??= { loyalty: start, spend: 0 });
    e.loyalty = Math.max(0, Math.min(100, Math.round(e.loyalty + n)));
}
// What a request done comes to: its grade's money, the asker's loyalty, performance, ranking points; recorded done;
// a good one brings its follow-up to the offers. Lines.
function settleRequest(g: Save, w: WorldDef, id: string, grade: Grade): string[] {
    const b = myBar(g, w); if (!b) return [];
    const n = nightOf(g), r = b.night.requests?.find(x => x.id === id); if (!r) return [];
    n.requests.booked = n.requests.booked.filter(o => !(o.id === id && o.bar === b.job));
    n.requests.done[id] = g.day;
    const p = r.pays ?? {}, lines: string[] = [], ask = askerOf(g, w, b.job, b.night, r.who);
    const cash = Math.round((p.money ?? 0) * REQUESTS.money[grade]);
    if (cash) { const pay = payOf(g, cash); g.player.money += pay; book(g, `${b.o.name}: ${r.name}`, pay); lines.push(`${r.name}: ${grade}, +${money(w, pay)}.`); }
    else lines.push(`${r.name}: ${grade}.`);
    const loy = grade === 'poor' ? -Math.max(2, Math.round(Math.abs(p.loyalty ?? 4) / 2)) : (p.loyalty ?? 0) + (grade === 'great' ? 2 : 0);
    loyalty(g, w, b.job, b.night, ask, loy);
    const perf = grade === 'poor' ? -1 : (p.perf ?? 0);
    if (perf) lines.push(...addPerf(g, w, perf));
    if (grade !== 'poor' && p.board) addScore(g, b.job, p.board);
    if (grade !== 'poor' && r.again) {
        const next = b.night.requests?.find(x => x.id === r.again);
        if (next && !requestBlocked(g, w, next, b) && n.requests.offered.length < NIGHT_KEEP.offered) { n.requests.offered.push({ id: next.id, bar: b.job, day: g.day }); lines.push(`${ask.name || 'They'} would like more: ${next.name}.`); }
    }
    return lines;
}
/** Rolls a request: d20 + its skill + a like of the asker's you know, your role and theirs, your loyalty with them. */
export function rollRequest(g: Save, w: WorldDef, r: RequestDef, rnd: () => number = Math.random): { d20: number; total: number; dc: number; grade: Grade; parts: Part[] } {
    const b = myBar(g, w)!, ask = askerOf(g, w, b.job, b.night, r.who), words = sceneWords(r, r.name), parts: Part[] = [];
    const add = (name: string, n: number) => { if (n) parts.push(part(name, n)); };
    if (ask.avatar) {
        add('Your role and theirs', roleFit(yourRole(g, w), roleOf(g, ask.avatar)));
        const known = knownOf(g, ask.avatar).likes;
        if (likesOf(g, ask.avatar).some(x => known.includes(x) && matchIn(g, words, [x]))) add('A like you know', BARNIGHTS.knownLike);
    }
    const loy = ask.key ? peekNight(g)?.bars?.[b.job]?.book?.[ask.key]?.loyalty ?? 0 : 0;
    add('They trust you', loy >= 70 ? 2 : loy >= 40 ? 1 : 0);
    const skill = barSkill(w, r.skill), bonus = rollBonus(g, w, { skill, tags: ['night', 'request', r.id] });
    const sum = parts.reduce((n, x) => n + x.add, 0), dc = r.dc ?? REQUESTS.dc;
    const d20 = rollD20(g, w, bonus + sum, dc, rnd), total = d20 + bonus + sum;
    return { d20, total, dc, grade: gradeOf(total, dc, d20), parts };
}
// The booked request you can play here and now (a night's during the shift, after closing in the hour after it, a day
// off's anywhere in the day), with its asker.
function requestNow(g: Save, w: WorldDef): { r: RequestDef; o: NightOffer } | null {
    const b = myBar(g, w), n = peekNight(g); if (!b || !n) return null;
    const now = nowAbs(g);
    for (const o of n.requests.booked) {
        if (o.bar !== b.job) continue;
        const r = reqDef(w, o); if (!r) continue;
        const k = takesOf(r); if (k === 'event') continue;
        const s = shiftOn(g, w, b.o, o.day);
        if (k === 'day') { if (o.day === g.day && now % 1440 >= 9 * 60 && now % 1440 < 22 * 60) return { r, o }; continue; }
        if (!s || g.player.loc !== b.place || (g.player.job as any)?.off?.[o.day]) continue;   // (a shift taken off: no slot)
        if (k === 'night' && now >= s.start - 60 && now <= s.end + 60 - REQUESTS.minutes.night) return { r, o };
        if (k === 'after' && now >= s.end - 30 && now <= s.end + 120) return { r, o };
    }
    return null;
}
/** Plays the booked request you can play now: rolled and paid. Lines and what the AI is told. */
// The last minute a booked request can still be played: a day's at 22:00, a shift's an hour after the shift ends, an
// after-closing one two hours after; with no shift that day, the day's end.
function windowEnd(g: Save, w: WorldDef, o: NightOffer): number {
    const b = myBar(g, w), r = reqDef(w, o), k = r ? takesOf(r) : 'night';
    const s = b ? shiftOn(g, w, b.o, o.day) : null;
    if (k === 'day' || !s) return o.day * 1440 + 22 * 60;
    return s.end + (k === 'after' ? 120 : 60);
}
// Working a shift with a request booked for it: the request plays as part of the shift (the shift's own pay covers its
// hour, so nothing more is paid by the hour), rolled and paid as playing it would. An event night's request plays with
// the event night instead; an after-closing or a day-off one stays an action of its own.
shiftStarts.push((g, w, o, s) => {
    const b = myBar(g, w), n = peekNight(g);
    if (!b || !n || b.job !== o.id) return [];
    const x = n.requests.booked.find(q => q.bar === b.job && q.day === s.day && reqDef(w, q) && takesOf(reqDef(w, q)!) === 'night');
    if (!x) return [];
    const r = reqDef(w, x)!, ask = askerOf(g, w, b.job, b.night, r.who);
    const roll = rollRequest(g, w, r);
    const lines = [`During the shift, ${r.name}${tellParts(roll.parts) ? ` (${tellParts(roll.parts)})` : ''}:`, ...settleRequest(g, w, r.id, roll.grade)];
    lines.push(...trainSkill(g, w, barSkill(w, r.skill), roll.grade === 'great' ? 4 : roll.grade === 'good' ? 3 : 1));
    if (r.wear || ask.avatar) barNightsOf(g).take = { who: ask.avatar ? [ask.avatar] : [], ...(r.wear ? { wear: r.wear } : {}), until: nowAbs(g) + 60 };
    return lines;
});
export function playRequest(g: Save, w: WorldDef, rnd: () => number = Math.random): { lines: string[]; ai: string } {
    const x = requestNow(g, w); if (!x) return { lines: [], ai: '' };
    const b = myBar(g, w)!, { r, o } = x, ask = askerOf(g, w, b.job, b.night, r.who);
    if (takesOf(r) === 'night') inShift(g, w, o.day, REQUESTS.minutes.night);
    const roll = rollRequest(g, w, r, rnd);
    const lines = [`${r.name}${tellParts(roll.parts) ? ` (${tellParts(roll.parts)})` : ''}:`, ...settleRequest(g, w, r.id, roll.grade)];
    lines.push(...trainSkill(g, w, barSkill(w, r.skill), roll.grade === 'great' ? 4 : roll.grade === 'good' ? 3 : 1));
    if (r.wear || ask.avatar) barNightsOf(g).take = { who: ask.avatar ? [ask.avatar] : [], ...(r.wear ? { wear: r.wear } : {}), until: nowAbs(g) + 60 };
    const when = takesOf(r) === 'after' ? 'after closing' : takesOf(r) === 'day' ? 'on a day off' : 'during the shift';
    const ai = `{{user}} does a request for ${ask.name || 'the bar'} ${when}: ${r.name}${r.text ? ` (${r.text})` : ''}. ${HOW[roll.grade].replace('the room is with {{user}} all the way', 'it is everything they hoped for').replace('the room notices', 'they notice')}`;
    return { lines, ai };
}
// A day turns: booked requests whose day went by are missed (the asker's loyalty falls), offers older than a week and
// those of a bar you no longer work at go, and the offers are topped up.
function requestsDay(g: Save, w: WorldDef): string[] {
    const n = peekNight(g), b = myBar(g, w), out: string[] = [];
    if (n && b) {
        const past = (o: NightOffer) => o.day < g.day && nowAbs(g) > windowEnd(g, w, o);
        const missed = n.requests.booked.filter(o => o.bar === b.job && past(o));
        for (const o of missed) { const r = reqDef(w, o); if (!r) continue; loyalty(g, w, b.job, b.night, askerOf(g, w, b.job, b.night, r.who), -REQUESTS.missed); out.push(`You missed a request: ${r.name}.`); }
        n.requests.booked = n.requests.booked.filter(o => o.bar === b.job && !past(o));
        n.requests.offered = n.requests.offered.filter(o => o.bar === b.job && g.day - o.day < REQUESTS.week);
    }
    if (b) out.push(...fillOffers(g, w));
    return out;
}

/* ---------- the hooks ---------- */

// The event night starts once you're at the bar on its shift; it ends when every scene is played, when the shift is
// worked (the scenes left play out with it), when you leave before it's over, or when the night is past.
export function watchNight(g: Save, w: WorldDef) {
    const s = peekBarNights(g);
    if (s?.live && !nightOn(g, w)) { delete s.live; return; }   // (the bars switched off: the night is simply gone)
    if (!myBar(g, w)) { if (s?.live) delete s.live; return; }
    const l = s?.live;
    if (!l) { startNight(g, w); return; }
    const o = myJob(g, w), sh = o ? shiftOn(g, w, o, l.day) : null, now = nowAbs(g);
    if (((g.player.job as any)?.worked ?? []).includes(l.day)) { endNight(g, w, 'done'); return; }
    if (!sh || now > sh.end) { endNight(g, w, 'late'); return; }
    if (g.player.loc === l.place) l.here = true;
    else if (l.here) endNight(g, w, 'left');
}
onLook.push(watchNight);
onHour.push((g, w) => { const had = !!peekBarNights(g)?.live; watchNight(g, w); return had && !peekBarNights(g)?.live ? ['The event night is over.'] : []; });
onDay.push((g, w) => {
    if (!myBar(g, w)) return [];
    const out: string[] = [];
    const l = peekBarNights(g)?.live;
    if (l && l.day < g.day - 1) out.push(...endNight(g, w, 'late'));
    out.push(...requestsDay(g, w));
    return out;
});

// (dress) On an event night the people at the bar wear its outfit kind (staff, regulars, the people who come only to
// the bar), from the shift's start (the staff are in an hour early) to its end, and after it until they leave the bar;
// a request being played puts its asker in its own kind for the hour the AI plays it. One person per picture: each
// wears their own outfit's sprites.
dressRules.push((g, w, avatar) => {
    if (!nightOn(g, w)) return null;
    const s = peekBarNights(g), now = nowAbs(g);
    if (s?.take && now < s.take.until && s.take.wear && s.take.who.includes(avatar)) return { kind: kindOf(s.take.wear), explicit: adultOn(g) };
    const b = myBar(g, w); if (!b || g.player.loc !== b.place) return null;
    for (const d of [g.day, g.day - 1]) {
        const x = eventOn(g, w, d);
        if (!x?.ev.wear || now < x.shift.start - 60) continue;
        const kind = kindOf(x.ev.wear);
        if (now <= x.shift.end) return { kind, explicit: adultOn(g), day: d };
        // after the shift, whoever is still at the bar in one of the night's outfits keeps that very one on until they
        // leave (the game forgets what it put on someone once they're gone from the scene); as the outfit itself, not
        // the kind, so a change the story makes now (sim/storydress.ts) holds
        const o = keptOutfit(g, w, avatar, kind);
        if (o) return { outfit: o };
    }
    return null;
});

// The engine's actions at the bar: the event night's next scene, skipping to the result, a booked request.
const act = (x: Partial<ActionDef> & { id: string; name: string; label: string; minutes: number }): ActionDef => ({ icon: '🍸', cost: 0, effects: {}, scene: false, adult: true, tags: ['night'], fact: '{u} worked an event night at {0}.', ...x } as ActionDef);
export const NIGHT_ACTS = { scene: 'x-night-scene', skip: 'x-night-skip', request: 'x-night-request' };
/** What you can do at the bar now (and, for a day off's request, wherever you are). */
export function nightActions(g: Save, w: WorldDef): ActionDef[] {
    if (!nightOn(g, w)) return [];
    const out: ActionDef[] = [], l = liveNight(g, w);
    if (l && g.player.loc === l.place && l.next < l.scenes.length) {
        const sc = l.scenes[l.next], left = l.scenes.length - l.next, name = evDef(g, w, l)?.name ?? l.ev;
        out.push(act({ id: NIGHT_ACTS.scene, name: 'Play the next part', label: `${name}: ${sc.kind} (${l.next + 1} of ${l.scenes.length})`, minutes: BARNIGHTS.scene, effects: { energy: -BARNIGHTS.energy } }));
        out.push(act({ id: NIGHT_ACTS.skip, name: 'Skip to the result', label: `${name}: skip to the result (${left} part${left === 1 ? '' : 's'} left)`, icon: '⏭️', minutes: BARNIGHTS.skip, effects: { energy: -BARNIGHTS.energy * left } }));
    }
    const x = requestNow(g, w);
    if (x) {
        const k = takesOf(x.r), m = REQUESTS.minutes[k];
        out.push(act({ id: NIGHT_ACTS.request, name: x.r.name, label: `Request: ${x.r.name}`, icon: '🌙', minutes: m, effects: { energy: -Math.round(m / 15) }, fact: `{u} did a request: ${x.r.name}.` }));
    }
    return out;
}
engineActions.push(nightActions);
const before = nightLink.act;
nightLink.act = (g, w, a, mates) => {
    if (a.id === NIGHT_ACTS.scene) return playNightScene(g, w);
    if (a.id === NIGHT_ACTS.skip) return skipNight(g, w);
    if (a.id === NIGHT_ACTS.request) return playRequest(g, w);
    return before(g, w, a, mates);
};

// What the AI is told at the bar: tonight's event and its next part, who sat out a part (their limits), the outfit;
// a request booked for tonight. Nothing with the bars off.
sceneLines.push((g, w) => {
    const b = nightOn(g, w) ? myBar(g, w) : null;
    if (!b || g.player.loc !== b.place) return [];
    const out: string[] = [], l = liveNight(g, w);
    if (l) {
        const ev = evDef(g, w, l), sc = l.scenes[l.next];
        out.push(`Tonight is an event night at the bar: ${ev?.name ?? l.ev}${sc ? `; next: ${sc.kind} (${l.next + 1} of ${l.scenes.length})` : ''}${l.last ? `; the last part went ${l.last.grade}` : ''}.${ev?.wear ? ` The staff are dressed for it (${ev.wear}).` : ''}`);
    }
    const x = requestNow(g, w);
    if (x) { const ask = askerOf(g, w, b.job, b.night, x.r.who); out.push(`A request is booked for now: ${x.r.name}${ask.name ? `, for ${ask.name}` : ''}${x.r.text ? ` (${x.r.text})` : ''}. The engine rolls how it goes; play it once {{user}} does it.`); }
    return out;
});

/* ---------- views (the Calendar, the Tonight panel) ---------- */

/** (For session U) Tonight's event night as the panel shows it: its name, its parts so far and the one next. */
export function eventView(g: Save, w: WorldDef): { name: string; scenes: { kind: string; grade?: Grade; with: string[] }[]; next: number; here: boolean } | null {
    const l = liveNight(g, w); if (!l) return null;
    return { name: evDef(g, w, l)?.name ?? l.ev, scenes: l.scenes.map(s => ({ kind: s.kind, ...(s.grade ? { grade: s.grade } : {}), with: s.with.map(a => nameOf(g, a)) })), next: l.next, here: g.player.loc === l.place };
}
/** The Calendar's items for a day: an event night on your shift, the requests booked for it. */
export function nightAgenda(g: Save, w: WorldDef, d: number): { from: number; to?: number; allDay?: boolean; title: string; sub: string; done: boolean; kind: 'barnight' | 'request' }[] {
    const b = myBar(g, w); if (!b) return [];
    const out: ReturnType<typeof nightAgenda> = [], done = peekBarNights(g)?.done ?? {};
    const e = eventOn(g, w, d);
    if (e) out.push({ from: e.shift.start, to: e.shift.end, title: `Event night: ${e.ev.name}`, sub: b.o.name, done: `${e.ev.id}@${d}` in done, kind: 'barnight' });
    for (const o of peekNight(g)?.requests?.booked ?? []) {
        if (o.bar !== b.job || o.day !== d) continue;
        const r = reqDef(w, o); if (!r) continue;
        const s = shiftOn(g, w, b.o, d), k = takesOf(r);
        const from = k === 'day' || !s ? d * 1440 : k === 'after' ? s.end : s.start;
        const lost = d >= g.day && !fits(g, w, r, d) && !inLiveNight(g, w, r.id) && requestNow(g, w)?.r.id !== r.id;
        out.push({ from, ...(k === 'day' ? { allDay: true } : {}), title: `Request: ${r.name}`, sub: lost ? 'No slot that day: move it' : k === 'after' ? 'After closing' : k === 'day' ? 'A day off' : k === 'event' ? 'At the event night' : b.o.name, done: false, kind: 'request' });
    }
    return out;
}
