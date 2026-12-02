// The people of the world: where each one is right now, following their routine (unless she is with you,
// or has plans with you). Shifts, standing appointments, parts in festivals, dates and outings come from
// sim/dayplan.ts; the routine template fills the rest.
import { homeJobOf, npcOut, onShift, SHIFTS } from './hometime.js';
import { festivalSpot } from './festivals.js';
import { eventSpot } from './cityevents.js';
import { lockedHere } from './life.js';
import { nowAbs, changes, residentsOf, type Save, type Resident } from '../core/store.js';
import { systemOn, isScenario, type WorldDef, type Routine } from '../core/world.js';
import { isWeekend } from './time.js';
import { appointmentNow, isWith, skipsWork } from './social.js';
import { worldWeather } from './weather.js';
import { weatherAt } from './worldstate.js';
import { breakNow } from './daylife.js';
import { openAt } from './daynight.js';
import { festivalsOn } from './festivals.js';
import { placeOn, extraRooms, mapOf, tripMinutes } from './places.js';
import { trainHours } from './transit.js';
import { partySpot } from './houseparty.js';
import { stampOf, slotAt, shiftAt, shiftOn, scheduled, dayStep, dayOff, onVacation, broughtNow, adultOn, adultPlaces, jobOf, workPlace, type Stamp, type Shift } from './dayplan.js';
import { guestSpot } from './guests.js';
import { homeIdAt } from './visitors.js';

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

// Outdoor places are the ones only for leisure (a park, a beach); a café or a mall has a roof.
const outdoors = (w: WorldDef, id: string) => { const t = w.places.find(p => p.id === id)?.tags ?? []; return t.includes('leisure') && !t.some(x => ['food', 'shop', 'service', 'work', 'study'].includes(x)); };
// Her neighborhood: the map her home is on (the player's, for someone who lives with you).
export const homeMapOf = (g: Save, w: WorldDef, r: Resident) => {
    const h = (r as any).homeWith === '__you' ? g.player.home : r.home;
    return w.homes.zones.find(z => z.id === h?.zone)?.map ?? '';
};
// Where she spends her free time. On a working day she stays around home or work (her favorite spots there, or any
// spot for leisure on those maps), and right after a shift near work (drinks after work); on a day off her favorites
// anywhere, and now and then a day out in another town (farther towns less often). On vacation, somewhere away. A
// random hangout is never an adult place; adult places are only for games with adult content.
function leisurePool(g: Save, w: WorldDef, r: Resident, day: number, stepHour: number, st?: Stamp) {
    const adult = adultOn(g);
    const fun = (p: { tags?: string[]; link?: string }) => !p.link && !!p.tags?.includes('leisure');
    const wild = (p: { tags?: string[]; link?: string; adult?: boolean }) => fun(p) && !p.adult;
    const banned = adult ? null : adultPlaces(w);
    // (business) a venture of yours they like the look of joins their favorites for the day (sim/ventures.ts makes the
    // list once a day; read from the save here, so this file needs no venture code)
    const hang: string[] = ((g as any).ventures?.hang?.day === day ? (g as any).ventures.hang.who?.[r.avatar] : null) ?? [];
    const pool = r.leisure.length ? (hang.length ? [...r.leisure, ...hang] : r.leisure) : w.places.filter(wild).map(p => p.id);
    const all = banned?.size ? pool.filter(id => !banned.has(id)) : pool;
    const on = all.filter(id => placeOn(g, w, id));   // a scenario: only the rooms of this game
    const mine = on.length ? on : isScenario(w) ? w.places.filter(p => fun(p) && placeOn(g, w, p.id)).map(p => p.id) : all;
    if (isScenario(w)) mine.push(...extraRooms(g).filter(fun).map(p => p.id));   // rooms added for this game are used too
    const homeMap = homeMapOf(g, w, r);
    if (!homeMap || w.maps.length < 2) return mine;
    const mapOf = (id: string) => w.places.find(p => p.id === id)?.map;
    const job = isScenario(w) ? null : jobOf(g, w, r);
    const workMap = job ? mapOf(job.place) : undefined;
    const near = (map?: string) => w.places.filter(p => wild(p) && p.map === map).map(p => p.id);
    if (!st && !isScenario(w)) st = stampOf(g, w);
    if (st && onVacation(g, w, r, day, st)) { const far = w.places.filter(p => wild(p) && p.map !== homeMap && p.map !== workMap).map(p => p.id); if (far.length) return far; }
    if (!(st ? dayOff(g, w, r, day, st) : isWeekend(day))) {
        if (workMap && workMap !== homeMap && afterWork(g, w, r, day, stepHour, st)) { const own = mine.filter(id => mapOf(id) === workMap); const n = near(workMap); if (own.length || n.length) return own.length ? own : n; }
        const own = mine.filter(id => mapOf(id) === homeMap || (!!workMap && mapOf(id) === workMap));
        return own.length ? own : near(homeMap).length ? near(homeMap) : mine;
    }
    // a day out: one in three days off (one in two on a holiday with no place of its own, like Golden Week)
    const holiday = festivalsOn(g, w, day).some(f => !f.place && (!!f.audience?.length || f.crowd !== undefined));
    if (hash(`${r.avatar}|out|${day}`) % (holiday ? 2 : 3) === 0) {
        const trip = (id: string) => w.maps.find(m => m.id === mapOf(id))?.trip ?? 0;
        const away = w.places.filter(p => wild(p) && p.map !== homeMap).map(p => p.id).filter(id => trip(id) <= 30 || hash(`${r.avatar}|far|${mapOf(id)}|${day}`) % 1000 < 30000 / trip(id));
        if (away.length) return [...mine, ...away];
    }
    return mine;
}
// Within three hours after the end of her shift today (or of her routine's work hours).
function afterWork(g: Save, w: WorldDef, r: Resident, day: number, stepHour: number, st?: Stamp) {
    const at = day * 1440 + stepHour * 60;
    if (st && scheduled(g, w, r)) { for (const d of [day, day - 1]) { const s = shiftOn(g, w, r, d, st); if (s && at >= s.to && at - s.to < 180) return true; } return false; }
    const steps = isWeekend(day) ? r.routine.weekend : r.routine.weekday;
    const i = steps.findIndex(x => x[0] === stepHour);
    return i > 0 && steps[i - 1][1] === 'work';
}
function leisureSpot(g: Save, w: WorldDef, r: Resident, day: number, stepHour: number, st?: Stamp) {
    let list = leisurePool(g, w, r, day, stepHour, st);
    // a place closed at that hour is out (the living world); with all of them closed, she stays home
    if (systemOn(w, 'living')) { list = list.filter(id => openAt(g, w, id, day * 1440 + stepHour * 60)); if (!list.length) return `home:${r.avatar}`; }
    // rain changes plans: outdoor spots are skipped for somewhere with a roof (or home)
    // (a region with a weather of its own may be dry while it rains elsewhere)
    const wet = (id: string) => weatherAt(g, w, id, day).rain;
    // it rains on her plans: an outdoor spot of hers is wet (or, with none, it rains in the world)
    const raining = list.some(id => outdoors(w, id)) ? list.some(id => outdoors(w, id) && wet(id)) : worldWeather(g, w, day).rain;
    if (raining) {
        const dry = list.filter(id => !outdoors(w, id) || !wet(id));
        list = dry.length ? dry : w.places.filter(p => !p.adult && (p.tags ?? []).some(t => t === 'food' || t === 'shop')).map(p => p.id);
        if (!list.length || hash(`${r.avatar}|rain|${day}`) % 3 === 0) return `home:${r.avatar}`;
    }
    return list[hash(`${r.avatar}|${day}|${stepHour}`) % list.length] ?? `home:${r.avatar}`;
}

// The step of her routine at a given moment (absolute minutes): [start hour, 'home' | 'work' | 'leisure' | place id].
export function routineStep(r: Resident, at: number): [number, string] {
    const day = Math.floor(at / 1440), h = Math.floor((at % 1440) / 60);
    const steps = isWeekend(day) ? r.routine.weekend : r.routine.weekday;
    let cur = steps[0];
    for (const s of steps) if (s[0] <= h) cur = s;
    return cur as [number, string];
}

/** Out of the house, off-screen (a scenario): not at any place. */
export const OUT = 'out';
// Where her routine puts her at a given moment (plans and company left aside): a role, a standing appointment, a date
// or an outing that day (sim/dayplan.ts), else her shift, else her routine.
export function routineAt(g: Save, w: WorldDef, r: Resident, at: number): string {
    if ((r as any).gone) return OUT;   // left the world's maps (a thread's ending, sim/threads.ts)
    return slotAt(g, w, r, at)?.place ?? routineCore(g, w, r, at);
}
// Her shift or her routine template's step. With a job that has a schedule, the template only fills the rest: its
// work hours are free time, and a day off follows its weekend steps.
function routineCore(g: Save, w: WorldDef, r: Resident, at: number, st?: Stamp): string {
    const day = Math.floor(at / 1440);
    // someone who lives with you (or with someone else) is at that home; someone staying with you, at yours
    const homeId = homeIdAt(g, w, r, at);
    // Home: a job you wrote for them has its shift (out of the house while it lasts); without one, their routine
    if (isScenario(w)) {
        const [start, target] = routineStep(r, at);
        const j = homeJobOf(r), out = npcOut(g);
        if (out && onShift(j, at)) return OUT;
        const shifted = !!SHIFTS.find(x => x.id === j.shift && x.from !== undefined) || j.shift === 'off';
        if (target === 'work' && shifted) return leisureSpot(g, w, r, day, start);   // their own hours replace the routine's
        if (target === 'home') return homeId;
        // work, errands and nights out happen off-screen (`OUT`), and they come back later (or they stay in)
        if (target === 'work' || target === 'out') return out ? OUT : leisureSpot(g, w, r, day, start);
        if (target === 'leisure') return eventSpot(g, w, r.avatar, at) ?? festivalSpot(g, w, at, { map: homeMapOf(g, w, r) }) ?? leisureSpot(g, w, r, day, start);
        return w.places.some(p => p.id === target) && placeOn(g, w, target) ? target : leisureSpot(g, w, r, day, start);
    }
    st ??= stampOf(g, w);
    const shift = scheduled(g, w, r) ? shiftAt(g, w, r, at, st) : null;
    if (shift) return shift.place;
    const near = scheduled(g, w, r) ? aroundShift(g, w, r, at, st) : null;
    if (near) return near.shift.place;
    const late = lateNight(g, w, r, at, homeId, st);
    if (late) return late;
    const step = dayStep(g, w, r, at, st), start = step[0];
    const target = step[1] === 'work' && scheduled(g, w, r) ? 'leisure' : step[1];
    if (target === 'home') return homeId;
    if (target === 'work') {
        const job = jobOf(g, w, r);
        return job ? workPlace(g, w, r, job) : leisureSpot(g, w, r, day, start, st);
    }
    if (target === 'leisure') return eventSpot(g, w, r.avatar, at) ?? festivalSpot(g, w, at, { map: homeMapOf(g, w, r) }) ?? leisureSpot(g, w, r, day, start, st);   // on a festival day, free time is spent there
    return w.places.some(p => p.id === target) && placeOn(g, w, target) && (adultOn(g) || !w.places.find(p => p.id === target)?.adult) ? target : homeId;
}
// People come in a while before their shift and stay on a while after it (a chance to talk with them off the clock).
// Only on their own time: their plans (a date, a standing appointment, a role, an errand) are checked before this, so
// they win; an off-screen job has nothing to come early to.
export const AROUND_SHIFT = 60;
export function aroundShift(g: Save, w: WorldDef, r: Resident, at: number, st = stampOf(g, w)): { shift: Shift; before: boolean } | null {
    const day = Math.floor(at / 1440);
    for (const d of [day - 1, day, day + 1]) {
        const s = shiftOn(g, w, r, d, st);
        if (!s || s.place === OUT) continue;
        if (at >= s.from - AROUND_SHIFT && at < s.from) return { shift: s, before: true };
        if (at >= s.to && at < s.to + AROUND_SHIFT) return { shift: s, before: false };
    }
    return null;
}
// (E36) A night out past the last train: where she was when it left (a standing appointment, a date, her free time)
// and home is more than a short taxi ride away, so she stays out until the first train (there while it's open, else
// somewhere open all night on that map) instead of going home or on somewhere else; after a night like that she sleeps
// in until noon (work still comes first). Only in a world with trains, with the living world on.
const NEAR = 20, LIE_IN = 12 * 60;
function lateNight(g: Save, w: WorldDef, r: Resident, at: number, homeId: string, st: Stamp): string | null {
    const t = trainHours(w);
    if (!t || t.last === t.first || !systemOn(w, 'living')) return null;
    const step = dayStep(g, w, r, at, st)[1];
    if (step !== 'home' && step !== 'leisure' && !(step === 'work' && scheduled(g, w, r))) return null;
    // the night `at` belongs to: the last train before it, the first one after that
    const day = Math.floor(at / 1440);
    let last = day * 1440 + t.last;
    if (last > at) last -= 1440;
    const first = last + ((t.first - t.last + 1440) % 1440);
    if (at === last) return null;   // (where she is as the last train leaves: the night is worked out from it)
    if (at < first) return stayOut(g, w, r, last, first, at, homeId, st);
    if (at >= first - t.first + LIE_IN) return null;
    return stayOut(g, w, r, last, first, first - 1, homeId, st) ? homeId : null;
}
/** (E36) Out past the last train right now, waiting for the first one (what the AI is told). */
export function waitingForTrain(g: Save, w: WorldDef, r: Resident, at = nowAbs(g)): boolean {
    if (isScenario(w) || !trainHours(w)) return false;
    const homeId = homeIdAt(g, w, r, at);
    const x = lateNight(g, w, r, at, homeId, stampOf(g, w));
    return !!x && x !== homeId;
}
// Where she waits for the first train, or null when she went home (nothing out past the last train, or home is near).
function stayOut(g: Save, w: WorldDef, r: Resident, last: number, first: number, at: number, homeId: string, st: Stamp): string | null {
    const s = slotAt(g, w, r, last, st);
    let out = s && s.to > last && s.to < first ? s.place : null;
    if (!out && !s && !shiftAt(g, w, r, last, st)) { const k = dayStep(g, w, r, last, st)[1]; if (k === 'leisure' || (k === 'work' && scheduled(g, w, r))) out = routineCore(g, w, r, last, st); }
    if (!out || out.startsWith('home:') || out === OUT || mapOf(g, w, out) === mapOf(g, w, homeId) || tripMinutes(g, w, out, homeId) <= NEAR) return null;
    if (openAt(g, w, out, at)) return out;
    const adult = adultOn(g), map = mapOf(g, w, out);
    const open = w.places.filter(p => p.map === map && !p.link && (!p.adult || adult) && (p.tags ?? []).some(x => x === 'leisure' || x === 'food') && placeOn(g, w, p.id) && openAt(g, w, p.id, at));
    return open.length ? open[hash(`${r.avatar}|night|${last}`) % open.length].id : null;
}
/** Where they work at that moment (their shift, their routine's work hours for a job without a schedule, or working
 *  late), or null when they aren't working. */
export function workingAt(g: Save, w: WorldDef, r: Resident, at: number): string | null {
    const job = isScenario(w) ? (systemOn(w, 'jobs') ? w.occupations.find(o => o.id === r.occupation) : null) : jobOf(g, w, r);
    if (!job || skipsWork(g, r.avatar, at)) return null;
    const place = isScenario(w) ? job.place : workPlace(g, w, r, job);
    if (scheduled(g, w, r)) { const s = shiftAt(g, w, r, at); if (s) return s.place; }
    else if (routineStep(r, at)[1] === 'work') return place;
    return breakNow(g, w, r, at)?.kind === 'late' ? place : null;
}

export function whereNow(g: Save, w: WorldDef, r: Resident): string {
    if ((r as any).gone) return OUT;                   // she left the world's maps (a thread's ending): kept, never seen
    if (isWith(g, r.avatar)) return g.player.loc;      // she came along with you
    const locked = lockedHere(g, r.avatar);            // in the middle of a conversation with you
    if (locked) return locked;
    const stay = stayingAt(g, r.avatar);               // stopped to talk with you somewhere: stays there a while
    if (stay) return stay;
    const appt = appointmentNow(g, r.avatar);          // plans with you win over the routine
    if (appt) return appt.place;
    const left = (g as any).swap?.left?.[r.avatar];    // the one you played until now stays where you left them for a while
    if (left && nowAbs(g) < left.until) return left.loc;
    const party = partySpot(g, w, r.avatar);         // a scenario's house party: everyone in the common rooms
    if (party) return party;
    const story = broughtNow(g, r.avatar);             // a street story has brought her to its place
    if (story) return story.place;
    const guest = guestSpot(g, w, r);                  // Home: a guest stays in the house (common rooms; at night, their bed)
    if (guest) return guest;
    const brk = breakNow(g, w, r);                     // something interrupted her routine today (an errand, a cold…)
    if (brk) return brk.place;
    if (isScenario(w)) return routineNow(g, w, r);
    const st = stampOf(g, w);
    const slot = slotAt(g, w, r, nowAbs(g), st);       // a role, a standing appointment, a date, an outing
    if (slot) return slot.place;
    return routineNow(g, w, r, st);
}
// Where everyone is gets asked many times in a game minute (every presentAt, each block of the prompt, the hourly
// hooks), so each person's routine answer is kept for the minute. Company, a scene lock, plans, "Play as", a party,
// a story, breaks and the day's plan (sim/dayplan.ts) are checked before it, every time. The answer is worked out
// again when the clock moves, when the person's job, home, leisure or routine changes, when anyone's job changes
// (shifts are spread across a team: the day plan's stamp), when the systems or rules it reads change, and after any
// click or prompt refresh (changes() in core/store.ts), which covers the rest (a spell's weather, a Home's rooms, world
// edits).
interface Kept { r: Resident; routine: Routine; job: string | null; hw?: string; zone?: string; mine?: string; leisure: string[]; n: number; shift?: string; days?: string; loc: string }
interface Minute { at: number; w: WorldDef; n: number; features: unknown; cfg: unknown; rules: string; st?: Stamp; by: Map<string, Kept> }
const kept = new WeakMap<Save, Minute>();
function routineNow(g: Save, w: WorldDef, r: Resident, st?: Stamp): string {
    const at = nowAbs(g), n = changes(), c = (g as any).cfg;
    let k = kept.get(g);
    // (outside a Home, the day plan's stamp covers the rules: the systems, the length of the seasons)
    const rules = st ? '' : rulesOf(w, c);
    if (!k || k.at !== at || k.w !== w || k.n !== n || k.features !== w.features || k.cfg !== c || k.st !== st || k.rules !== rules) kept.set(g, k = { at, w, n, features: w.features, cfg: c, rules, st, by: new Map() });
    const hw = (r as any).homeWith as string | undefined, job = homeJobOf(r), mine = hw === '__you' ? g.player.home?.zone : undefined;
    const x = k.by.get(r.avatar);
    if (x && x.r === r && x.routine === r.routine && x.job === r.occupation && x.hw === hw && x.zone === r.home?.zone && x.mine === mine
        && x.leisure === r.leisure && x.n === r.leisure.length && x.shift === job.shift && x.days === job.days) return x.loc;
    const loc = routineCore(g, w, r, at, st);
    k.by.set(r.avatar, { r, routine: r.routine, job: r.occupation, hw, zone: r.home?.zone, mine, leisure: r.leisure, n: r.leisure.length, shift: job.shift, days: job.days, loc });
    return loc;
}
// The systems and save rules a routine reads (a Home's rooms, the length of the seasons for festivals).
const rulesOf = (w: WorldDef, c: any) => `${systemOn(w, 'living')}|${systemOn(w, 'jobs')}|${systemOn(w, 'events')}|${systemOn(w, 'festivals')}|${c?.seasonDays}|${c?.npcOut}|${c?.rooms?.join(',')}|${c?.extraRooms?.length}`;

// The world's people (a job-only performer on a set is not one of them: core/store.ts residentsOf).
export const residents = (g: Save) => residentsOf(g);
// (adult industry) job-only performers on a set at this place (sim/onset.ts): in its scene, and nowhere else
const onSetAt = (g: Save, loc: string) => Object.values(g.cast).filter(r => r.onset?.place === loc);
// (someone you are playing as is not "here": you are them)
const selfOf = (g: Save) => { const s = (g as any).swap; return s ? (s.avatar || s.origCard || '') : ''; };
export const presentAt = (g: Save, w: WorldDef, loc: string) => { const here = residents(g).filter(r => r.avatar !== selfOf(g) && whereNow(g, w, r) === loc); const set = onSetAt(g, loc); return set.length ? [...here, ...set] : here; };

// Someone who stopped to talk with you (a chance encounter) stays where you met for a while, without following you.
export function stayingAt(g: Save, avatar: string): string | null {
    const list = ((g as any).social?.stays ?? []) as { avatar: string; loc: string; until: number }[];
    const now = nowAbs(g);
    const s = list.find(x => x.avatar === avatar && now < x.until);
    return s ? s.loc : null;
}
export function stayHere(g: Save, avatar: string, loc: string, minutes: number) {
    const soc = ((g as any).social ??= {});
    const now = nowAbs(g);
    soc.stays = ((soc.stays ?? []) as { avatar: string; loc: string; until: number }[]).filter(x => x.avatar !== avatar && now < x.until);
    soc.stays.push({ avatar, loc, until: now + minutes });
}
