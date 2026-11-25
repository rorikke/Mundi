// The night bars (plans/night-bars.md): the shared core the bars' jobs play on. A bar's job carries a `night`
// (core/world.ts NightDef: earning lines, patrons, drawn people, roster guests, event nights, requests, the ranking's
// names, rules and risks); this file keeps the save's record (`g.nightwork`), says when the bars play at all (the
// `nightwork` system and adult content on, a job with a night) and declares what the other files fill in: the night
// and patrons (sim/patrons.ts, session A), event nights and requests (sim/barnights.ts, B), life outside the bars
// (sim/nightlife.ts, R) and the Tonight panel's views (ui/tonight.ts, U). Until they come, nothing here changes play.
import { adultOn, type Save } from '../core/store.js';
import { systemOn, type WorldDef, type Occupation, type NightDef } from '../core/world.js';
import { myJob } from './work.js';
import { trackOf } from './tracks.js';

/** One patron in your book at a bar (by the patron's key: a drawn person's or a roster performer's id, a Tokyo
 *  regular's avatar, or `<type>:<n>` for a text-only one). Days are game days. `bad`: how it turned (obsessive, a
 *  complainer, banned); `beats`: story beats seen. */
export interface BookEntry { loyalty: number; spend: number; last?: number; bad?: string; beats?: number }
/** A request offered or booked (`day`: when offered or the day it's booked for). */
export interface NightOffer { id: string; bar: string; day: number }
/** The save's record (`g.nightwork`, read with defaults; a save without one has never worked a night). Per bar job:
 *  the book, this month's ranking, requests offered, booked and done, Messages slots used today, nights worked and the
 *  last one; `closed`: a bar shut by a raid until a day. */
export interface NightSave {
    bars: Record<string, {
        book: Record<string, BookEntry>;
        board?: { month: number; rows: { who: string; score: number }[] };
        nights: number; last?: number;
    }>;
    requests: { offered: NightOffer[]; booked: NightOffer[]; done: Record<string, number> };
    slots?: { day: number; used: number };
    closed?: { bar: string; until: number };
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
export function barOf(g: Save, bar: string) { return (nightOf(g).bars[bar] ??= { book: {}, nights: 0 }); }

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

/* ---------- what the other sessions fill in ---------- */

/** The Tonight panel's view (ui/tonight.ts draws it; sim/patrons.ts and sim/barnights.ts fill it in, session A/B). */
export interface TonightView {
    bar: string; name: string; open: boolean;
    patrons: { who: string; name: string; loyalty: number; here: boolean }[];
    board: { who: string; score: number; you?: boolean }[];
    requests: { id: string; name: string; text: string; booked: boolean }[];
}
/** The calls between the sessions (each fills its own in; until then nothing happens). `tonight`: the panel's view, or
 *  null; `nightDone`: a shift at a bar ended (sim/patrons.ts sums it up: the night's card lines); `seat`: you hold the
 *  night bars' seat now (worked a bar shift lately: sim/nightlife.ts). */
export const nightApi: {
    tonight: (g: Save, w: WorldDef) => TonightView | null;
    nightDone: (g: Save, w: WorldDef, job: string, hours: number) => string[];
    seat: (g: Save, w: WorldDef) => boolean;
} = { tonight: () => null, nightDone: () => [], seat: () => false };
