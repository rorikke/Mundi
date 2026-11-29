// A bar of your own (requirements/night-bars.md §9, plans/night-bars.md "Decided here"): a venture of kind `bar` with a
// `theme` (`girlsbar`, `smbar`, `happening`) whose day is its nights, not a café's takings. The venture's `job` names the
// bar job it grows from, and that job's book (sim/nightwork.ts, `g.nightwork.bars[job].book`) is the bar's draw: your
// regulars follow you. On a night you run it yourself each of them may come in (seeded by the day, more the more loyal
// and the busier the night, at most the tier's seats), spends what they spent a visit at the old bar, and the house
// keeps its margin; their visit is written into the book as a night at the old bar would be, so they stay warm while you
// keep running it and cool off (patrons.ts's own rule) when you don't. Walk-ins are the tier's `base` × how full it is
// × the calendar's demand, as a café's. The bar job's event nights (their weekdays) lift a night you run. Each theme has
// a line of its own: bottles on the shelf (a girls' bar: the most loyal open a name-tagged bottle now and then),
// workshop fees (an SM bar: a rope workshop on Saturdays, ¥5,000 a student), memberships (a happening bar: members pay
// by the week whoever is at the door). On a night you don't run it only a share of the walk-ins and a few regulars come
// (the tier's `alone`, a manager's lift), so it pays well only while you run it, as the label (AV-4). Tiers, styles,
// upgrades bought or found in the city, staff from the world's pool, the week's report and selling are the venture
// engine's (sim/ventures.ts); this file only fills `kindEarn` for the kind, keeps the regulars' visits and its own small
// record (`s.bar`), tells you once when a bar is on offer, and adds the night's words to the AI's venture line.
// With the `nightwork` or `business` system or adult content off, nothing here reads or writes the save.
import { adultOn, type Save } from '../core/store.js';
import { systemOn, type WorldDef, type VentureDef, type WeekdayId } from '../core/world.js';
import { onDay, kindEarn, ventureLink } from './hooks.js';
import { venturesOf, ventureDef, kindOf, tierOf, fill, demandOn, waysOpen, weekOf, type VentureState } from './ventures.js';
import { peekBar, barOf, busyness, barShut, barName } from './nightwork.js';
import { guestName, REGULAR, PATRON_START } from './patrons.js';
import { placeOf } from './places.js';
import { money } from './needs.js';

export type BarTheme = 'girlsbar' | 'smbar' | 'happening';
export const BAR_THEMES: BarTheme[] = ['girlsbar', 'smbar', 'happening'];

/** The bar's numbers (first guesses, tuned by the long run, plans/night-bars.md L). By tier (tier 1 first, index 0
 *  unused): `seats` the most of your book who can come in on a night; `margin` what the house keeps of what a regular
 *  spends. `odds`: a regular's chance of coming in on a night you run it, `from` + loyalty × `per`, at most `max`.
 *  `away`: the share of them who still come when you don't. `spend`: a visit's spend for a regular without one yet.
 *  `event`: an event night's lift (the bar job's event weekdays, on a night you run it). The themes' lines: `bottle`
 *  (who opens one: loyalty from `loyal`, the chance on a visit, its price, the share kept), `workshop` (the weekday,
 *  students by tier, more by its Name up to `fame`× at the ceiling, the fee a student), `members` (members by tier,
 *  more by its Name, the fee a week). */
export const BAR = {
    seats: [0, 8, 14, 22],
    margin: [0, 0.18, 0.24, 0.3],
    odds: { from: 0.04, per: 1 / 250, max: 0.5 },
    away: 0.25,
    spend: 6000,
    event: 1.25,
    bottle: { loyal: 70, odds: 0.25, price: 20000, keep: 0.5 },
    workshop: { day: 'sat' as WeekdayId, students: [0, 3, 5, 8], fame: 1, fee: 5000 },
    members: { n: [0, 8, 16, 30], fame: 1, fee: 1500 },
};
/** What each theme's own line is called (in the week's report and the AI's line). */
export const THEME_LINE: Record<BarTheme, string> = { girlsbar: 'bottles on the shelf', smbar: 'workshop fees', happening: 'memberships' };

/** The bar's own record, kept on its venture (`s.bar`, read with defaults): this week's (`week`) visits from your book,
 *  event nights run and what the theme's line made, and last week's. (The bars already said to be on offer are the
 *  save's `g.barventure.told`, written only when one is.) */
export interface BarWeek { n: number; visits: number; events: number; line: number }
export interface BarRecordV { week: BarWeek; last?: BarWeek }

const H = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
const WD: WeekdayId[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const wdOf = (day: number) => WD[(((day - 1) % 7) + 7) % 7];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const at = (list: number[], tier: number) => list[clamp(Math.round(tier), 1, list.length - 1)] ?? 0;

/* ---------- is it on ---------- */

/** Do bars of your own play: the `nightwork` and `business` systems and adult content on. */
export const barsOn = (g: Save | null | undefined, w: WorldDef | null | undefined): w is WorldDef => !!g && !!w && systemOn(w, 'nightwork') && systemOn(w, 'business') && adultOn(g);
/** Is this venture entry a bar? */
export const isBar = (d: VentureDef | null | undefined): d is VentureDef => kindOf(d) === 'bar';
/** A bar's theme (its entry's, else the girls' bar). */
export const themeOf = (d: VentureDef): BarTheme => (BAR_THEMES.includes(d.theme as BarTheme) ? d.theme as BarTheme : 'girlsbar');
/** Your bar, while bars play (null without one). */
export function myBar(g: Save, w: WorldDef): { s: VentureState; d: VentureDef } | null {
    if (!barsOn(g, w)) return null;
    for (const s of venturesOf(g)) { const d = ventureDef(w, s.id); if (isBar(d)) return { s, d }; }
    return null;
}
/** The bar's record, its week the one of `day` (made on first write; a new week puts the one before in `last`). */
export function barRecord(s: VentureState, day: number): BarRecordV {
    const r = ((s as any).bar ??= {}) as BarRecordV;
    if (!r.week || r.week.n !== weekOf(day)) { if (r.week) r.last = r.week; r.week = { n: weekOf(day), visits: 0, events: 0, line: 0 }; }
    return r;
}
/** The bar's record if it has one (never writes). */
export const peekBarRecord = (s: VentureState): Partial<BarRecordV> => (s as any).bar ?? {};

/* ---------- the night ---------- */

/** A regular's chance of coming in on a night you run it (before the night's busyness). */
export const visitOdds = (loyalty: number) => clamp(BAR.odds.from + loyalty * BAR.odds.per, 0, BAR.odds.max);
/** What a regular spends a visit: what they spent at the old bar on average, else the engine's guess. */
const spendOf = (e: { spend: number; n?: number }) => (e.n && e.spend > 0 ? e.spend / e.n : BAR.spend);
/** The bar job's event weekdays (its night's and its tracks' nights' events). */
export function eventDays(w: WorldDef, job: string | undefined): WeekdayId[] {
    const o = job ? (w.occupations ?? []).find(x => x.id === job) : undefined;
    if (!o) return [];
    const nights = [o.night, ...Object.values(o.tracks ?? {}).map(t => t?.night)];
    return [...new Set(nights.flatMap(n => (n?.events ?? []).flatMap(e => e.days ?? [])))];
}
/** Who of your book would come in on a night (`ran`: you run it; else only a share): their keys, at most the tier's
 *  seats, the most loyal first. Seeded by the day, so a night's guests are the same whenever it's asked. */
export function bookGuests(g: Save, w: WorldDef, d: VentureDef, s: VentureState, day: number, ran: boolean): { key: string; spend: number; loyalty: number }[] {
    const book = d.job ? peekBar(g, d.job)?.book : undefined;
    if (!book) return [];
    const busy = busyness(g, day) * (ran ? 1 : BAR.away);
    const came = Object.entries(book).filter(([key, e]) => e && e.bad !== 'banned' && H(`${g.world}|barv|${s.id}|${key}|${day}`) < visitOdds(e.loyalty ?? PATRON_START) * busy)
        .map(([key, e]) => ({ key, spend: spendOf(e), loyalty: e.loyalty ?? PATRON_START }));
    return came.sort((a, b) => b.loyalty - a.loyalty).slice(0, at(BAR.seats, s.tier));
}
/** The theme's own line on a night: bottles opened by the most loyal who came (a girls' bar), the Saturday workshop's
 *  fees (an SM bar, only when you teach it), the members' fees by the day (a happening bar, whoever is at the door). */
export function themeLine(g: Save, w: WorldDef, d: VentureDef, s: VentureState, day: number, ran: boolean, came: { loyalty: number }[]): number {
    const t = tierOf(d, s.tier), top = Math.max(1, d.tiers.at(-1)?.ceiling ?? t.ceiling), name = clamp((s.stats.fame ?? 0) / top, 0, 1);
    switch (themeOf(d)) {
        case 'girlsbar': return ran ? came.filter(x => x.loyalty >= BAR.bottle.loyal).length * BAR.bottle.odds * BAR.bottle.price * BAR.bottle.keep : 0;
        case 'smbar': return ran && wdOf(day) === BAR.workshop.day ? Math.round(at(BAR.workshop.students, s.tier) * (1 + BAR.workshop.fame * name)) * BAR.workshop.fee : 0;
        case 'happening': return Math.round(at(BAR.members.n, s.tier) * (1 + BAR.members.fame * name)) * BAR.members.fee / 7;
    }
}
/** A night at your bar, in parts (yen before the game's prices, your share and the effects, which sim/ventures.ts
 *  applies): walk-ins, your regulars, the theme's line, an event night's lift; all 0 on a day it's shut (its place's
 *  closed weekday, or a raid on the bar it is). */
export function barNight(g: Save, w: WorldDef, d: VentureDef, s: VentureState, day: number, ran: boolean): { walkins: number; regulars: number; line: number; event: number; came: string[] } {
    const none = { walkins: 0, regulars: 0, line: 0, event: 0, came: [] as string[] };
    const p = placeOf(g, w, s.place) as { closedDays?: string[] } | null;
    if ((p?.closedDays ?? []).includes(wdOf(day))) return none;
    if (d.job && barShut(g, d.job) && (w.occupations ?? []).find(o => o.id === d.job)?.place === s.place) return none;
    const t = tierOf(d, s.tier), share = ran ? 1 : (t.alone ?? 0) + (t.alone && s.manager ? 0.15 : 0);
    const guests = bookGuests(g, w, d, s, day, ran);
    const walkins = (t.base ?? 0) * fill(d, s) * demandOn(g, w, d, s, day) * share;
    const regulars = guests.reduce((a, x) => a + x.spend, 0) * at(BAR.margin, s.tier) * (ran ? 1 : Math.min(1, share * 2));
    const line = themeLine(g, w, d, s, day, ran, guests);
    const event = ran && eventDays(w, d.job).includes(wdOf(day)) ? (walkins + regulars) * (BAR.event - 1) : 0;
    return { walkins, regulars, line, event, came: guests.map(x => x.key) };
}
// (sim/ventures.ts) a bar's day is its night; nothing while bars don't play
kindEarn.push((g, w, d, day, ran) => {
    if (!isBar(d)) return null;
    const s = barsOn(g, w) ? venturesOf(g).find(x => x.id === d.id) : undefined;
    if (!s || day < s.since) return 0;
    const n = barNight(g, w, d, s, day, ran ?? (s.ran ?? []).includes(day));
    return n.walkins + n.regulars + n.line + n.event;
});

/* ---------- the days ---------- */

// The night that ended (yesterday): the regulars who came are written into the old bar's book (a visit, what they
// spent, a little loyalty), so they stay warm; the week's counts kept for its report. At a week's end the report says
// how the nights went.
function nightEnds(g: Save, w: WorldDef, s: VentureState, d: VentureDef): string[] {
    const day = g.day - 1, ran = (s.ran ?? []).includes(day);
    if (day < s.since) return [];
    const wk = barRecord(s, day).week;
    const n = barNight(g, w, d, s, day, ran);
    if (d.job && n.came.length) {
        const b = barOf(g, d.job);
        for (const key of n.came) {
            const e = b.book[key]; if (!e) continue;
            e.last = day; e.n = (e.n ?? 0) + 1; e.spend += Math.round(spendOf(e));
            if (ran) e.loyalty = Math.min(100, e.loyalty + 1);
        }
    }
    wk.visits += n.came.length; wk.line += Math.round(n.line);
    if (n.event) wk.events++;
    // (the night was its week's last: the week's report, beside the takings the venture engine reports; the engine's
    // own day hook has usually closed that week already, so the line goes into the week it was, not the new one)
    if (weekOf(g.day) !== wk.n) {
        const th = themeOf(d), names = n.came.slice(0, 3).map(k => guestName(g, w, d.job!, { key: k }));
        const rep = s.last?.n === wk.n ? s.last : s.week;
        rep.notes = [...rep.notes, `The week's nights: ${wk.visits} visit${wk.visits === 1 ? '' : 's'} from your regulars${wk.events ? `, ${wk.events} event night${wk.events === 1 ? '' : 's'}` : ''}${wk.line ? `, ${THEME_LINE[th]} about ${money(w, wk.line)}` : ''}${names.length ? ` (last night: ${names.join(', ')})` : ''}.`].slice(-8);
    }
    return [];
}
// Once, when a bar of your own is first on offer (your top at a bar reached, or the mentor's ending): a line saying so.
function offered(g: Save, w: WorldDef): string[] {
    if (myBar(g, w)) return [];
    const told: string[] = (g as any).barventure?.told ?? [];
    const out: string[] = [];
    for (const o of waysOpen(g, w)) {
        if (!isBar(o.d) || told.includes(o.d.id)) continue;
        told.push(o.d.id);
        ((g as any).barventure ??= {}).told = told;
        const from = o.d.job ? barName(g, w, o.d.job) : '';
        out.push(o.way === 'partner' ? `${o.d.name}: ${o.with ?? 'the owner'} offers you a share of ${from || 'the bar'} (${money(w, o.cost)}). It waits in the Business app.`
            : `${o.d.name} is yours to open (${money(w, o.cost)}${from ? `; your regulars from ${from} will follow you` : ''}). It waits in the Business app.`);
    }
    return out;
}
/** The bar's day (an onDay hook; the checks call it alone): a bar newly on offer said once, last night's regulars
 *  written into the book, the week's nights in its report. Lines. */
export function barDay(g: Save, w: WorldDef): string[] {
    if (!barsOn(g, w)) return [];
    const out = offered(g, w);
    const m = myBar(g, w);
    if (m) out.push(...nightEnds(g, w, m.s, m.d));
    return out;
}
onDay.push(barDay);

/* ---------- what the AI is told ---------- */

// Beside the venture's own line (sim/ventures.ts ventureLine): the theme, who runs the room, tonight's regulars.
ventureLink.line = (g, w, id) => {
    const m = myBar(g, w);
    if (!m || m.s.id !== id) return '';
    const th = themeOf(m.d), day = g.day, ran = (m.s.ran ?? []).includes(day);
    const who = ran ? bookGuests(g, w, m.d, m.s, day, true).slice(0, 4).map(x => guestName(g, w, m.d.job!, { key: x.key })) : [];
    const kind = { girlsbar: 'a girls\' bar: the staff stay behind the counter and never sit with a guest', smbar: 'an SM bar: every scene negotiated, limits and a safe word, aftercare after', happening: 'a happening bar: couples and invited singles, the house rules kept at the door, nobody touched without a yes' }[th];
    const kept = Object.values((m.d.job ? peekBar(g, m.d.job)?.book : undefined) ?? {}).filter(e => e.loyalty >= REGULAR && e.bad !== 'banned').length;
    return [`It is ${kind}.`, kept ? `${kept} regular${kept === 1 ? '' : 's'} followed {{user}} here from ${barName(g, w, m.d.job!)}.` : '',
        who.length ? `Regulars who may come in tonight: ${who.join(', ')}.` : ''].filter(Boolean).join(' ');
};
