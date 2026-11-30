// Statuses (life, energy, hunger…) and the actions that change them. Everything comes from the world's data:
// which statuses exist, how fast they drop, what happens at zero and what each action costs and gives.
import { eventActions } from './cityevents.js';
import { onAction, decayMods, actionGates, zeroDrainMods, gainMods } from './hooks.js';
import { nowAbs, cfg, adultOk, adultOn, type Save } from '../core/store.js';
import { billNews, cutReason, priceOf } from './bills.js';
import { priceHere } from './worldstate.js';
import { openNow } from './daynight.js';
import { sheetOf, isRpg, changeHp, hpMax } from './rpg.js';
import { activeStatuses, systemOn, type WorldDef, type ActionDef, type StatusDef, isScenario } from '../core/world.js';
import { approve } from './living.js';
import { note } from './facts.js';
import { placeOf, playerHomeId } from './places.js';
import { SECOND_HOME_ID } from './housing.js';
import { homeRooms, roomNow, sceneAt } from './homerooms.js';
import { book } from './ledger.js';
import { extraActions, isBlocked, brokenThings } from './life.js';
import { haveItem } from './shop.js';
import { whenHolds } from './when.js';
import { withYou } from './social.js';
import { guestAt, includedHere } from './stays.js';
import { effectMul } from './effects.js';
import { tallyEvent } from './tally.js';

const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
export const statusDef = (w: WorldDef, id: string) => w.statuses.find(s => s.id === id);
// One currency per world: "$120", "40 g", "300 Berries". (Coins of several metals were dropped: an old world that still
// lists `tiers` just shows its smallest coin, which is what amounts were always counted in.)
export function money(w: WorldDef, v: number): string {
    const n = Math.round(v).toLocaleString('en-US'), sym = w.currency.symbol ?? '';
    return w.currency.after ? `${n}${sym ? ` ${sym}` : ''}` : `${sym}${n}`;
}
// How cheap this world's economy is: the usual pay of a first job, for prices the engine sets itself (a party…).
export const usualPay = (w: WorldDef) => { const p = w.occupations.map(o => o.ranks?.[0]?.pay ?? 0).filter(x => x > 0).sort((a, b) => a - b); return p.length ? p[Math.floor(p.length / 2)] : 16; };

export function addStatus(g: Save, w: WorldDef, id: string, delta: number, timed = false) {
    const d = statusDef(w, id);
    if (!d || (d.adult && !adultOn(g))) return;   // (an adult need, Desire, stays as it was while adult content is off)
    // in the RPG, "life" is your hit points (the need shows the share left): a change goes to the hit points
    if ((id === 'life' || id === 'health') && sheetOf(g) && isRpg(w)) { changeHp(g, w, (delta / d.max) * hpMax(w, sheetOf(g)!)); return; }
    // what slows a need's drain (a perk, a trait: Fit, Lazy) makes what you do cost less of a need that never drops with
    // time, and of energy, which drops while you're awake too (its time drain is scaled in `decayMods`, so `timed` skips it)
    if (delta < 0 && !d.rpg && !timed && (!d.decay || id === 'energy')) delta *= effectMul(g, w, 'drain', id);
    g.player.stats[id] = clamp((g.player.stats[id] ?? d.start) + delta, d.max);
}

// How many whole periods of `every` minutes passed since the rule last ran (and moves its mark forward).
function periods(g: Save, key: string, every: number): number {
    const now = nowAbs(g);
    const last = g.tick[key] ?? now;
    if (g.tick[key] === undefined) { g.tick[key] = now; return 0; }
    const n = Math.floor((now - last) / every);
    if (n > 0) g.tick[key] = last + n * every;
    return n;
}

/* ---------- adult needs (Desire): sim/drive.ts changes them through `zeroDrainMods` and `gainMods` (sim/hooks.ts) ---------- */
// An adult need's decay keeps its fractions (Desire at Low drive loses half a point a step), so the drive's rate is
// what it says; so does energy's, small steps that a perk (Fit: −20%) would otherwise round away. Other needs round
// as they always have.
function decayBy(g: Save, w: WorldDef, s: StatusDef, n: number) {
    if (!s.adult && s.id !== 'energy') { addStatus(g, w, s.id, n, true); return; }
    const key = `carry:${s.id}`, total = n + (g.tick[key] ?? 0), whole = Math.trunc(total);
    g.tick[key] = total - whole;
    if (whole) addStatus(g, w, s.id, whole, true);
}

/** Something long (`long` minutes or more at once: a shift, a night's sleep, a wait) doesn't count as time at zero:
 *  a need that empties during it starts its crisis's clock when it ends, and one already empty picks its clock up
 *  where it was. What it does at zero waits for the end too; and what moves you or costs you (passing out, a crisis)
 *  never comes within `calm` minutes of its end (a shift takes its toll at the end, which may empty a need then).
 *  Only for needs that drop with time: life knocked to zero in a fight has no wait. */
export const ZERO_HOLD = { long: 60, calm: 60 };
/** When the last long stretch ended (absolute minutes; none in an old save). */
export const longEnd = (g: Save): number | undefined => g.tick?.longEnd;
const calming = (g: Save, s: StatusDef) => !!s.decay && g.tick.longEnd !== undefined && nowAbs(g) < g.tick.longEnd + ZERO_HOLD.calm;

// Runs after every slice of time: decay, damage at zero, passing out, rent. `long`: the minutes of this slice when it
// is part of something long (ZERO_HOLD), else 0.
export function applyTimedRules(g: Save, w: WorldDef, long = 0): string[] {
    const out: string[] = [];
    g.tick ??= {};   // (a Home game that never had needs on)
    for (const s of activeStatuses(w, g)) {
        if (s.decay) {
            const n = periods(g, `decay:${s.id}`, s.decay.everyMinutes);
            // (walking the map costs no energy; energy drains only while you're awake: `awakeOnly`)
            if (n > 0 && !(s.decay.awakeOnly && g.asleep) && !(s.id === 'energy' && (g as any).traveling)) decayBy(g, w, s, -s.decay.amount * n * (cfg(g).decay ?? 1) * decayMods.reduce((m, f) => m * f(g, w, s.id), 1));
        }
        const v = g.player.stats[s.id] ?? s.start;
        // (Home: an empty need only shows, and the AI is told; nobody faints)
        // (above zero, the drain's clock stops too: the next time it empties, the drain starts from then, not from the
        // last time it was empty days ago, all those hours at once)
        if (v > 0 || !s.zero || isScenario(w)) { delete g.tick[`zero:${s.id}`]; delete g.tick[`crisis0:${s.id}`]; delete g.tick[`drain:${s.id}`]; continue; }
        // (what it takes from another need runs from the moment it empties: only the events wait)
        if (s.zero.drain) {
            const z = s.adult ? zeroDrainMods.reduce((z, f) => f(g, w, s, z), s.zero.drain) : s.zero.drain;
            const n = periods(g, `drain:${s.id}`, z.everyMinutes);
            if (n > 0) addStatus(g, w, z.status, -z.amount * n);
        }
        if (long && s.decay) {
            // the crisis's clock stands still (a crisis already had this time keeps its mark, so it can't come again)
            const k = `crisis0:${s.id}`;
            if (g.tick[k] === undefined) g.tick[k] = nowAbs(g);
            else if (g.tick[`crisisDone:${s.id}`] !== g.tick[k]) g.tick[k] += long;
            continue;
        }
        out.push(...crisisCheck(g, w, s));
        if ((s.zero.place || s.zero.text) && g.tick[`zero:${s.id}`] === undefined && !((s.zero.place || s.zero.cost) && calming(g, s))) {
            g.tick[`zero:${s.id}`] = nowAbs(g);
            if (s.id === 'energy') tallyEvent(g, 'collapse');   // passing out from exhaustion
            const cost = s.zero.cost ?? 0;
            if (cost) g.player.money = Math.max(0, g.player.money - cost);
            if (s.zero.place) g.player.loc = s.zero.place === 'home' ? playerHomeId : s.zero.place;
            if (s.zero.restore) addStatus(g, w, s.id, s.zero.restore);
            if (s.zero.text) out.push(s.zero.text.replace('{cost}', money(w, cost)));
        }
    }
    // the bills of your home (rent, water, power): due each week, paid in the Homes app, cut off after a week
    out.push(...billNews(g, w));
    return out;
}

// A need left at zero long enough becomes a crisis, once per time it hits zero: you faint, people see it, it costs.
// The people who saw it remember it (and may gossip); for a few hours the AI knows it just happened.
function crisisCheck(g: Save, w: WorldDef, s: StatusDef): string[] {
    const c = s.zero?.crisis;
    if (!c) return [];
    const now = nowAbs(g);
    const start = (g.tick[`crisis0:${s.id}`] ??= now);
    if (calming(g, s) || now - start < (c.after ?? 0) || g.tick[`crisisDone:${s.id}`] === start || g.tick[`crisisDay:${s.id}`] === g.day) return [];   // once a time, and once a day
    const where = g.player.loc;
    const placeName = placeOf(g, w, where)?.name ?? 'home';
    const saw = sceneAt(g, w, where).filter(r => r.met);
    if (c.shame && !saw.length) return [];   // a crisis about what people think (the smell) needs someone to see it
    g.tick[`crisisDone:${s.id}`] = start; g.tick[`crisisDay:${s.id}`] = g.day;
    tallyEvent(g, 'crisis');
    const cost = priceOf(g, c.cost ?? 0);
    if (cost) { g.player.money = Math.max(0, g.player.money - cost); book(g, s.name, -cost); }
    if (c.restore) addStatus(g, w, s.id, c.restore);
    if (c.mood && s.id !== 'mood') addStatus(g, w, 'mood', c.mood);
    for (const r of saw) if (c.shame) approve(g, r.avatar, -c.shame);
    if (c.seen) note(g, c.seen, [placeName], saw.map(r => r.avatar), where, 'crisis');
    if (c.place) g.player.loc = c.place === 'home' ? playerHomeId : c.place;
    (g as any).lastCrisis = { need: s.id, at: now, text: (c.seen ?? '').replace('{u}', '{{user}}').replace('{0}', placeName) };
    return c.text ? [c.text.replace('{cost}', money(w, cost)).replace('{place}', placeName)] : [];
}
// For the AI, for a few hours after a crisis: what just happened.
export function crisisLine(g: Save): string {
    const c = (g as any).lastCrisis;
    return c && c.text && nowAbs(g) - c.at < 180 ? `Just now: ${c.text} {{user}} is still shaken.` : '';
}

// Actions available where the player is (a café sells coffee; at home you can cook). (E14) A place can add its own
// (`actions`, or an action's `places`) and drop the ones its tags bring (`generic: false`); an action's `when` decides
// when it's offered (sim/when.ts), and one that needs company only shows with someone with you. (E6) A guest staying
// the night is never locked out, and what the night includes is free.
export function actionsHere(g: Save, w: WorldDef): ActionDef[] {
    const atHome = g.player.loc === playerHomeId || g.player.loc === SECOND_HOME_ID;   // (housing: your second home too)
    const pl0 = w.places.find(p => p.id === g.player.loc);
    const tags = placeOf(g, w, g.player.loc)?.tags ?? [];
    const own = (a: ActionDef) => !!pl0 && (!!a.places?.includes(pl0.id) || !!pl0.actions?.includes(a.id));
    const generic = pl0?.generic !== false;
    const guest = !atHome && guestAt(g, w, g.player.loc), free = includedHere(g, w);
    const on = new Set(activeStatuses(w, g).map(s => s.id));
    // an action only about needs that are not in play (seeing a doctor in Life-Sim) is left out
    // (a scenario keeps them all: in one house, what you do is part of the scene even with needs off)
    const useful = (a: ActionDef) => { const ids = Object.keys(a.effects ?? {}); return !!a.outing || isScenario(w) || !ids.length || ids.some(id => on.has(id)); };
    const broken = brokenThings(g, w).length > 0;
    const closed = !atHome && !guest && systemOn(w, 'living') && !openNow(g, w, g.player.loc);   // a closed place: only what can be done anywhere
    // a scenario: the actions chosen for this room when the game started (instead of those its tags bring)
    const chosen: string[] | undefined = isScenario(w) ? (g as any).cfg?.roomActs?.[g.player.loc] : undefined;
    // Home: no money, so nothing to earn or pay, and going out has its own button (Go out)
    const homeMode = isScenario(w);
    const earns = (a: ActionDef) => a.cost < 0 || ((a.roll as any)?.success?.money ?? 0) > 0 || !!a.outing;
    // (E15) adult actions only with adult content on (not only those at adult places: a private bath, a night at home)
    const base = w.actions.filter(useful).filter(a => adultOk(g, a)).filter(a => !homeMode || !earns(a)).filter(a => !isBlocked(g, a, w)).filter(a => a.id !== 'fix' || broken)
        .filter(a => homeMode || !a.needsItem || haveItem(g, w, a.needsItem)).filter(a => chosen || own(a) || !(a.notTags ?? []).some(t => tags.includes(t))).filter(a => chosen ? (a.anywhere || chosen.includes(a.id)) : (a.home && atHome)
        || (a.place && a.place === g.player.loc) || own(a)
        || (!a.home && !a.place && !a.places && (a.anywhere || (generic && (a.tags ?? []).some(t => tags.includes(t)))))).filter(a => !closed || a.anywhere)
        .filter(a => !a.when || whenHolds(g, w, a.when, { id: a.id, key: a.id })).filter(a => !a.together?.needed || withYou(g, w).length > 0)
        .filter(a => !actionGates.length || canDo(g, w, a));
    // prices after the difficulty; at home, what a cut-off service stops is left out
    // out and about, what you buy costs what it costs in this region now (the living world)
    const here = atHome ? 1 : priceHere(g, w);
    // (a closed place still lets in a course's class held there: the pole club and the rope bar teach before they open)
    const extra = extraActions(g, w).filter(a => !closed || (a.id.startsWith('x-study-') && ((w.catalogs as any)?.courses ?? []).some((c: { id: string; at?: string }) => `x-study-${c.id}` === a.id && c.at === g.player.loc)));
    const all = [...base, ...extra, ...eventActions(g, w, base)].filter(a => !atHome || !cutReason(g, a.id, w));
    // Home: a bathroom or a shower room is not where you grab a snack (what can be done anywhere stays out of it,
    // unless it was chosen for that room)
    const pl = placeOf(g, w, g.player.loc);
    if (homeMode) {
        const kinds = roomKinds(pl), wet = kinds.wet;
        const list = all.filter(a => !earns(a)).filter(a => !wet || !a.anywhere || !!chosen?.includes(a.id));
        const pool = w.actions.filter(useful).filter(a => !earns(a)).filter(a => !isBlocked(g, a, w));
        return homeRoomActions(pl, kinds, list, pool, chosen).map(a => (a.cost ? { ...a, cost: 0 } : a));
    }
    const priced = all.map(a => (a.cost ? { ...a, cost: free.includes(a.id) && a.cost > 0 ? 0 : a.cost > 0 ? Math.round(priceOf(g, a.cost) * here) : priceOf(g, a.cost) } : a));
    // (homerooms) in a home with rooms, only what fits the room you're in (nothing added from the world, prices and
    // earning actions as they are)
    const room = atHome ? roomNow(g, w) : null;
    if (!room) return priced;
    const mine = room.bed === 'you', theirs = !!room.bed && !mine;
    const kinds = roomKinds(room, true);
    const elsewhere = new Set(homeRooms(g, w, g.player.loc).filter(r => r.id !== room.id).flatMap(r => r.actions ?? []));
    const listed = (room.actions ?? []).filter(id => !priced.some(a => a.id === id));
    const extraHere = w.actions.filter(a => listed.includes(a.id)).filter(useful).filter(a => adultOk(g, a)).filter(a => !isBlocked(g, a, w)).filter(a => !a.needsItem || haveItem(g, w, a.needsItem)).filter(a => !cutReason(g, a.id, w))
        .filter(a => !a.when || whenHolds(g, w, a.when, { id: a.id, key: a.id })).filter(a => !a.together?.needed || withYou(g, w).length > 0).filter(a => !actionGates.length || canDo(g, w, a))
        .map(a => (a.cost ? { ...a, cost: free.includes(a.id) && a.cost > 0 ? 0 : priceOf(g, a.cost) } : a));
    return [...priced.filter(a => (room.actions ?? []).includes(a.id) || (!elsewhere.has(a.id) && fitsRoom(a, kinds) && (!kinds.wet || !a.anywhere)
        && (!theirs || a.anywhere || !!a.together) && (mine || !(a.tags ?? []).some(t => t === 'solo' || t === 'bedroom')))), ...extraHere];
}

/** Why this action can't be done here now ('' when it can): what the `actionGates` hooks say (a place that won't serve
 *  you after you were caught there). With none: always ''. */
export function whyNot(g: Save, w: WorldDef, a: ActionDef): string {
    for (const f of actionGates) { const why = f(g, w, a); if (why) return why; }
    return '';
}
/** Can this action be done here now (no gate says no)? `actionsHere` leaves out the ones that can't. */
export const canDo = (g: Save, w: WorldDef, a: ActionDef) => !whyNot(g, w, a);

// Water, power… of a kind of home, paid with the rent.
export const billsOf = (w: WorldDef, kind: string) => Object.values(w.homes.kinds[kind]?.bills ?? {}).reduce((a, b) => a + b, 0);

export function canAfford(g: Save, a: ActionDef) { return g.player.money >= a.cost; }

export function applyAction(g: Save, w: WorldDef, a: ActionDef) {
    g.player.money -= a.cost;
    if (a.cost) book(g, a.name, -a.cost);
    for (const [id, v] of Object.entries(a.effects)) addStatus(g, w, id, v > 0 ? restGain(g, w, a, id, v) : v);
    for (const f of onAction) f(g, w, a);
}
/** What effects (life goals' perks, boosts) add to what an action gives back: food (its hunger and thirst), a bath (an
 *  action tagged `bath`: all it gives); aimed at `food` or `bath`, the action, or its tags. An effect aimed at the action
 *  itself (its id or one of its tags but `food` and `bath`: karaoke) adds to everything it gives, mood included. The
 *  same with none. */
export function restGain(g: Save, w: WorldDef, a: { id: string; tags?: string[] }, id: string, v: number): number {
    const food = id === 'hunger' || id === 'thirst', bath = !food && (a.tags ?? []).includes('bath');
    const k = food || bath ? effectMul(g, w, 'rest', [food ? 'food' : 'bath', a.id, ...(a.tags ?? [])]) : effectMul(g, w, 'rest', [a.id, ...(a.tags ?? [])].filter(t => t !== 'food' && t !== 'bath'), { exact: true });
    const out = k === 1 ? v : Math.round(v * k);
    return gainMods.length ? gainMods.reduce((x, f) => f(g, w, a, id, x), out) : out;
}

// A short line for the AI about how the player feels (only what stands out: a need at `FEEL_LOW` or below).
export const FEEL_LOW = 25;
export function feelings(g: Save, w: WorldDef): string {
    const low = activeStatuses(w, g).filter(s => (g.player.stats[s.id] ?? s.start) <= FEEL_LOW).map(s => `${s.name.toLowerCase()} is low (${g.player.stats[s.id]}/${s.max})`);
    return [low.length ? `How {{user}} feels: ${low.join(', ')}.` : '', crisisLine(g)].filter(Boolean).join('\n');
}

// Is there enough energy for this? `drain` is how much each need goes down (positive numbers). Returns the reason
// it cannot be done, or '' when it can. Only energy stops you; the other needs simply drop.
export function tooTired(g: Save, w: WorldDef, drain: Record<string, number>, what: string): string {
    const s = activeStatuses(w, g).find(x => x.id === 'energy');
    const need = s ? drain[s.id] ?? 0 : 0;
    if (!s || need <= 0) return '';
    const have = Math.round(g.player.stats[s.id] ?? s.start);
    return have < need ? `Not enough ${s.name.toLowerCase()} to ${what} (it takes ${Math.round(need)}, you have ${have}). Sleep or rest first.` : '';
}

// Home: what fits each room. Eating and drinking happen in the kitchen (everything) and the dining room (a meal, a
// coffee, a drink, a snack: not cooking); the TV and video games are in the living room; washing up (a shower,
// brushing your teeth…) is in the bathrooms; working out (the treadmill too) is in the gym. What you chose for a room
// in the Home creator stays as you chose it.
const FOODY = (a: ActionDef) => (a.effects?.hunger ?? 0) > 0 || (a.effects?.thirst ?? 0) > 0;
const SCREEN = (a: ActionDef) => /^x-(tv|games)$/.test(a.id) || /\b(tv|video ?games?)\b/i.test(a.label ?? '');
const WASHY = (a: ActionDef) => (a.effects?.hygiene ?? 0) > 0;
// Home: an action made for one room of a Home (the pool, the garage…) also fits the same kind of room in any other
// Home, by its name (a pool you added and called "Piscina" gets swimming and sunbathing too).
const ROOM_KINDS = [/pool|piscina/i, /garage|garagem|garaje/i, /laundry|lavander/i, /front ?yard|porch|varanda|porche|jard[ií]n?|garden|quintal|yard/i, /storage|dep[oó]sito|trastero|despensa|attic|s[oó]t[aã]o/i, /dining|jantar|comedor/i, /gym|academia|gimnasio/i, /kitchen|cozinha|cocina/i, /living|sala de estar|sal[oó]n|lounge/i, /bath|banheiro|ba[nñ]o|shower|chuveiro|lavabo|toilet|washroom/i];
export function placeFits(place: string, room: { id: string; name?: string } | null | undefined): boolean {
    if (!room) return false;
    if (place === room.id) return true;
    const who = `${room.id} ${room.name ?? ''}`;
    return ROOM_KINDS.some(re => re.test(place) && re.test(who));
}
const SPORTY = (a: ActionDef) => (!WASHY(a) && (a.tags ?? []).includes('sport')) || a.id === 'x-treadmill';
const KITCHEN_ONLY = new Set(['cook', 'water', 'x-coffee']);
/** What a room is, for the things to do: a Home's room by its id and name (a scenario's rooms are places), or a
 *  room inside a home by its tags (`kitchen`, `living`, `gym`, `bath`, `food`). */
export interface RoomKinds { food: boolean; kitchen: boolean; living: boolean; gym: boolean; wet: boolean }
export function roomKinds(pl: { id: string; name: string; tags?: string[] } | null | undefined, byTags = false): RoomKinds {
    const tags = pl?.tags ?? [];
    if (byTags) return { food: tags.includes('food'), kitchen: tags.includes('kitchen'), living: tags.includes('living'), gym: tags.includes('gym'), wet: tags.includes('bath') };
    const who = `${pl?.id ?? ''} ${pl?.name ?? ''}`;
    return {
        food: tags.includes('food'),
        kitchen: /kitchen|cozinha|cocina/i.test(who),
        living: /living|lounge|family room|tv room|sala de estar|sal[oó]n/i.test(who),
        gym: /gym|academia|gimnasio/i.test(who),
        wet: !!pl && /bath|shower|wash|toilet|restroom|banheiro|lavabo|chuveiro|ba[nñ]o|aseo|ducha/i.test(`${pl.id} ${pl.name}`),
    };
}
/** Does this action fit a room of this kind (the workout in the gym, the TV in the living room…)? */
export const fitsRoom = (a: ActionDef, k: RoomKinds) => (SPORTY(a) ? k.gym : WASHY(a) ? k.wet : FOODY(a) ? k.food && (k.kitchen || !KITCHEN_ONLY.has(a.id)) : SCREEN(a) ? k.living : true);
function homeRoomActions(pl: { id: string; name: string; tags?: string[] } | null | undefined, kinds: RoomKinds, list: ActionDef[], pool: ActionDef[], chosen: string[] | undefined): ActionDef[] {
    const fits = (a: ActionDef) => fitsRoom(a, kinds);
    const keep = list.filter(a => !!chosen?.includes(a.id) || fits(a));
    const have = new Set(keep.map(a => a.id));
    const add = chosen ? [] : pool.filter(a => !have.has(a.id) && (FOODY(a) || SCREEN(a) || WASHY(a) || SPORTY(a) || (!!a.place && placeFits(a.place, pl))) && fits(a) && (!!a.place || a.home || a.anywhere || !a.tags?.length || a.tags.some(t => (pl?.tags ?? []).includes(t))) && (!a.place || placeFits(a.place, pl)));
    return [...keep, ...add];
}
