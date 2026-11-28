// Sleeping away from home (E6): a capsule hotel, a manga café's booth, a room at a ryokan. A place with `sleep` lets
// you book the night (its price), sleep there until its check-out hour, and use what the night includes (the ryokan's
// dinner, baths and breakfast) from booking until you leave the next morning; a guest is never locked out. Waking up
// there sets `player.stayed` (the `stayed` condition in sim/when.ts). How well you rest depends on the bed.
// A collapse that takes you to a hospital (a need's crisis with `stay`) keeps you there for the night: a free bed until
// the morning, and the shifts until then are sick days. You may still walk out; nothing waits for you.
// A night's sleep (and a nap) ends in time to set off for your shift, a class or an event you said you'd go to.
import { nowAbs, type Save } from '../core/store.js';
import { addStatus } from './needs.js';
import { isScenario, activeStatuses, systemOn, type WorldDef, type PlaceSleep } from '../core/world.js';
import { onHour, onLook } from './hooks.js';
import { sickLeave, myJob, nextShift, jobPlace, offScreen } from './work.js';
import { takingNow, nextClass, classWindow } from './courses.js';
import { comingEvents, isGoing } from './cityevents.js';
import { travelMinutes } from './places.js';
import { priceOf } from './bills.js';
import { whenHolds } from './when.js';
import { note } from './facts.js';
import { book } from './ledger.js';
import { effectMul } from './effects.js';
import { tallyEvent, nightTogetherJust } from './tally.js';
import { pricePerk } from './worldstate.js';

/** A night booked at a place: `day` is the evening it starts. `stayed` (on the player) is the morning after. `ward`:
 *  kept in a hospital bed after a collapse (the place needs no `sleep` of its own). */
export interface Booking { place: string; day: number; ward?: boolean }
/** A hospital bed for the night after a collapse: free, a fair rest, out by ten. */
export const WARD: PlaceSleep = { price: 0, rest: 'fair', until: 10 };
/** What a night gives back of a night at home (energy, the world's other sleep restores), and the mood it leaves. */
export const REST: Record<PlaceSleep['rest'], { share: number; mood: number }> = {
    poor: { share: 0.45, mood: -4 }, fair: { share: 0.7, mood: 0 }, good: { share: 0.9, mood: 2 }, great: { share: 1, mood: 6 },
};

const bookingOf = (g: Save) => (g.player as any).booked as Booking | undefined;
// The place's own beds, or the ward's when you were kept there (that night, until the morning's check-out).
const placeSleep = (w: WorldDef, place: string, g?: Save): PlaceSleep | null => {
    const b = g && bookingOf(g);
    if (b?.ward && b.place === place && (b.day === g!.day || (b.day === g!.day - 1 && g!.minutes < checkOut(w, WARD)))) return WARD;
    return w.places.find(p => p.id === place)?.sleep ?? null;
};
const stayedOf = (g: Save) => (g.player as any).stayed as { place: string; day: number } | undefined;
/** The hour you must leave in the morning (minutes after midnight). */
export const checkOut = (w: WorldDef, s: PlaceSleep) => (s.until !== undefined ? Math.round(s.until * 60) : w.sleep.until);

/** Can you sleep here (a place with `sleep` whose own condition holds)? Never in a Home: its rooms are the house's. */
export function sleepHere(g: Save, w: WorldDef, place = g.player.loc): PlaceSleep | null {
    const s = placeSleep(w, place, g);
    return s && !isScenario(w) && whenHolds(g, w, s.when, { place, key: `sleep|${place}` }) ? s : null;
}
/** What a night costs here now (after the difficulty). */
export const nightPrice = (g: Save, s: PlaceSleep, w?: WorldDef, place = g.player.loc) => Math.max(0, Math.round(priceOf(g, s.price ?? 0) * pricePerk(g, w, place)));
/** Is a night booked here (tonight's, not slept yet: booked today, or before midnight and still up)? */
export function bookedHere(g: Save, w: WorldDef, place = g.player.loc): boolean {
    const b = bookingOf(g), s = placeSleep(w, place, g);
    return !!b && !!s && b.place === place && (b.day === g.day || (b.day === g.day - 1 && g.minutes < checkOut(w, s)));
}
/** A guest here: booked tonight, or slept here and not yet past the check-out hour. */
export function guestAt(g: Save, w: WorldDef, place = g.player.loc): boolean {
    const s = placeSleep(w, place, g);
    if (!s) return false;
    if (bookedHere(g, w, place)) return true;
    const st = stayedOf(g);
    return !!st && st.place === place && st.day === g.day && g.minutes < checkOut(w, s);
}
/** Actions this place's night includes, free for a guest. */
export const includedHere = (g: Save, w: WorldDef, place = g.player.loc): string[] => (guestAt(g, w, place) ? placeSleep(w, place, g)?.includes ?? [] : []);

/** Books tonight here: pays and remembers it. Returns '' when done, or why it can't be. */
export function bookNight(g: Save, w: WorldDef, place = g.player.loc): string {
    const s = sleepHere(g, w, place);
    if (!s) return 'You can\'t stay the night here.';
    if (bookedHere(g, w, place)) return '';
    const cost = nightPrice(g, s, w, place);
    if (g.player.money < cost) return 'Not enough money for the night.';
    g.player.money -= cost;
    if (cost) book(g, w.places.find(p => p.id === place)?.name ?? 'A night away', -cost);
    (g.player as any).booked = { place, day: g.day } as Booking;
    return '';
}
/** Minutes of sleep from now to the morning: you wake at the usual hour (the world's `sleep.until`), or at the check-out
 *  hour when it comes first; a later check-out leaves time for breakfast. */
export function nightMinutes(g: Save, w: WorldDef, s: PlaceSleep): number {
    const until = Math.min(checkOut(w, s), w.sleep.until);
    return g.minutes < until ? until - g.minutes : 1440 - g.minutes + until;
}
/* ---------- how long you sleep ---------- */
// A full night is eight hours, and a shorter one gives back its share (restAfterNight). In bed by the evening, you sleep
// until the morning (longer if you need more and the bed allows); later than that (after midnight, by day), until
// you're rested. So a minute before the morning is no longer a whole night, nor a minute after it a whole day.
export const FULL_NIGHT = 8 * 60;
const EVENING = 11 * 60;   // the morning at most this far away: you went to bed in the evening (from 20:00 for 7:00)
const MIN_SLEEP = 60;
const untilHour = (g: Save, at: number) => (g.minutes < at ? at - g.minutes : 1440 - g.minutes + at);
// What a night here gives back of energy at most (the bed's share, the perks), and so what it gives per minute.
function energyNight(g: Save, w: WorldDef, inn: PlaceSleep | null) {
    const v = (w.sleep.restore.energy ?? 0) * effectMul(g, w, 'rest', ['sleep', inn ? 'sleep away' : 'sleep home']);
    return inn ? v * (REST[inn.rest] ?? REST.fair).share : v;
}
/** Minutes of sleep until energy is back where this bed takes it (a full night without energy in play). */
export function restNeeded(g: Save, w: WorldDef, inn: PlaceSleep | null): number {
    const e = activeStatuses(w, g).find(s => s.id === 'energy'), night = energyNight(g, w, inn);
    if (!e || night <= 0) return FULL_NIGHT;
    const gap = Math.min(e.max, night) - (g.player.stats.energy ?? e.start);
    return gap <= 0 ? 0 : Math.min(FULL_NIGHT, Math.ceil((gap / night) * FULL_NIGHT / 15) * 15);
}
/** Minutes of sleep from now (`inn`: a bed away from home; null for your own or a host's). A bed you must leave by its
 *  check-out hour wakes you then at the latest. */
export const sleepPlan = (g: Save, w: WorldDef, inn: PlaceSleep | null): number => wakePlan(g, w, inn).mins;
/** The same, with what wakes you early (your shift, a class, an event you're going to), when something does. */
export function wakePlan(g: Save, w: WorldDef, inn: PlaceSleep | null): { mins: number; due: WakeFor | null } {
    const morning = inn ? nightMinutes(g, w, inn) : untilHour(g, w.sleep.until);
    const need = Math.max(MIN_SLEEP, restNeeded(g, w, inn));
    const mins = morning <= EVENING ? Math.max(morning, need) : need;
    const night = inn ? Math.min(mins, untilHour(g, checkOut(w, inn))) : mins;
    const due = wakeFor(g, w, night);
    return { mins: due ? due.at - nowAbs(g) : night, due };
}
/* ---------- waking in time ---------- */
// The night ends in time to set off for what you have to be at: your shift, a class on a schedule, a city event you said
// you'd go to (a plan with someone or a party asks first instead: ui/appts.ts). Less than half an hour before you'd
// have to leave, the night isn't cut: going to bed that close to it is choosing to miss it (a nap passes `soonest` 0,
// since it ends early anyway).
export const WAKE_MIN = 30;
export interface WakeFor { at: number; what: 'work' | 'class' | 'event' }
export function wakeFor(g: Save, w: WorldDef, mins: number, soonest = WAKE_MIN): WakeFor | null {
    const now = nowAbs(g), from = g.player.loc, all: WakeFor[] = [];
    const leave = (at: number, place: string | undefined, what: WakeFor['what']) => { if (at > now) all.push({ at: at - (place ? travelMinutes(g, w, from, place) : 0), what }); };
    const o = systemOn(w, 'jobs') ? myJob(g, w) : null, s = o ? nextShift(g, w, o) : null;
    if (o && s) leave(s.start, offScreen(w, o) ? undefined : jobPlace(g, o), 'work');
    for (const c of takingNow(g, w)) {
        const d = nextClass(g, w, c), win = d !== null ? classWindow(g, w, c, d) : null;
        if (win) leave(d! * 1440 + win.from, c.at, 'class');
    }
    if (systemOn(w, 'events')) for (const x of comingEvents(g, w, 2)) if (!x.off && isGoing(g, x.key)) leave(x.from, x.ev.place, 'event');
    return all.filter(x => x.at - now >= soonest && x.at < now + mins).sort((a, b) => a.at - b.at)[0] ?? null;
}
/** After the night: what it gave back (share of a night at home, by the bed), and you remember where you woke up. */
export function wakeUpAt(g: Save, w: WorldDef, place: string, s: PlaceSleep) {
    delete (g.player as any).booked;
    (g.player as any).stayed = { place, day: g.day };
    const name = w.places.find(p => p.id === place)?.name ?? place;
    note(g, '{u} spent the night at {0}.', [name], [], place, 'stay');
    tallyEvent(g, 'night_away');
    return REST[s.rest] ?? REST.fair;
}
/* ---------- kept in hospital after a collapse ---------- */

/** Are you kept in a hospital bed tonight (here, or at `place`)? */
export const inWard = (g: Save, w: WorldDef, place = g.player.loc) => placeSleep(w, place, g) === WARD;
/** You're kept for the night where the collapse took you: a free bed until the morning (sleep there as anywhere), and
 *  the shifts until you're let out are sick days. */
export function admit(g: Save, w: WorldDef, place: string) {
    (g.player as any).booked = { place, day: g.minutes < WARD.until! * 60 ? g.day - 1 : g.day, ward: true } as Booking;
    const out = (g.day + (g.minutes < WARD.until! * 60 ? 0 : 1)) * 1440 + WARD.until! * 60;
    sickLeave(g, w, out);
    note(g, '{u} was kept overnight at {0} after collapsing.', [w.places.find(p => p.id === place)?.name ?? place], [], place, 'crisis');
}
// After a crisis that takes you somewhere to stay (a collapse: the hospital), once, while you're there.
export function lookCollapse(g: Save, w: WorldDef) {
    const c = (g as any).lastCrisis as { need: string; at: number; ward?: boolean } | undefined;
    if (!c || c.ward || nowAbs(g) - c.at > 120) return;
    const crisis = w.statuses.find(s => s.id === c.need)?.zero?.crisis;
    if (!crisis?.stay || !crisis.place || crisis.place === 'home' || g.player.loc !== crisis.place || isScenario(w)) return;
    c.ward = true;
    admit(g, w, crisis.place);
}
onHour.push((g, w) => { lookCollapse(g, w); return []; });
onLook.push(lookCollapse);

/** The night's restores (the world's `sleep.restore`): in full at home (`rest` null), its share in a bed elsewhere
 *  (energy never drops below what you had). A night leaves you hungry, thirsty and in need of a wash; the bed sets
 *  the mood (`homeMood`: what your own bed gives). */
export function restAfterNight(g: Save, w: WorldDef, rest: { share: number; mood: number } | null, homeMood = 0, part = 1) {
    // what effects add to a night (life goals' perks, boosts): every night, or at home, or away, or after a night together
    const k = effectMul(g, w, 'rest', ['sleep', rest ? 'sleep away' : 'sleep home', ...(nightTogetherJust(g) ? ['sleep together'] : [])]);
    for (const [id, v0] of Object.entries(w.sleep.restore)) {
        const d = w.statuses.find(s => s.id === id);
        if (!d) continue;
        const v = k === 1 ? v0 : Math.round(v0 * k);
        const cur = g.player.stats[id] ?? d.start, got = rest ? Math.round(v * rest.share) : v;
        const night = id === 'energy' ? (rest ? Math.max(cur, got) : v) : cur + got;
        // a shorter night (`part` of eight hours) gives back that part of it; energy comes back at a night's pace, up to
        // what the bed gives, so a short night when you were only a little tired still leaves you rested
        g.player.stats[id] = Math.min(d.max, part >= 1 ? night : id === 'energy' ? Math.max(cur, Math.min(night, cur + got * part)) : cur + got * part);
        if (d.decay?.awakeOnly) g.tick[`decay:${id}`] = nowAbs(g);   // the waking day starts counting now
    }
    // a better night (a perk) also leaves you less hungry, thirsty and grubby (at home energy is full anyway)
    for (const [id, v] of Object.entries({ hunger: -20, thirst: -25, hygiene: -25 })) addStatus(g, w, id, Math.round((k > 1 ? v / k : v) * part));
    const m = rest ? rest.mood : homeMood;
    if (m && part >= 0.5) addStatus(g, w, 'mood', m);
}

/* ---------- a nap at home ---------- */
// Once a day, by day, in your own bed: an hour and a half that gives back a fixed amount of energy. (A night's share
// for so short a sleep would be worth less than a coffee.) Only with energy in play (the needs system).
export const NAP_MINUTES = 90;
const NAP_ENERGY = 30, NAP_FROM = 9 * 60, NAP_UNTIL = 20 * 60, NAP_TIRED = 80;
/** Whether a nap is offered now (energy in play, the day's hours, none yet today). */
export const napOffered = (g: Save, w: WorldDef) =>
    activeStatuses(w, g).some(s => s.id === 'energy') && g.minutes >= NAP_FROM && g.minutes < NAP_UNTIL && g.tick?.nap !== g.day;
/** Why you can't nap now ('' when you can). */
export function napWhy(g: Save, w: WorldDef): string {
    if (!napOffered(g, w)) return 'You can nap once a day, between 9:00 and 20:00.';
    return (g.player.stats.energy ?? 100) >= NAP_TIRED ? "You're not tired enough to nap." : '';
}
/** What a nap of `mins` gives back (its share of a full one when plans cut it short); marks the day's nap. */
export function restAfterNap(g: Save, w: WorldDef, mins: number) {
    g.tick ??= {}; g.tick.nap = g.day;
    const part = Math.min(1, mins / NAP_MINUTES), tired = (g.player.stats.energy ?? 100) < 40;
    addStatus(g, w, 'energy', Math.round(NAP_ENERGY * effectMul(g, w, 'rest', ['sleep', 'nap']) * part));
    g.tick['decay:energy'] = nowAbs(g);   // the waking hours count again from now
    if (tired && part >= 0.5) addStatus(g, w, 'mood', 3);   // (a nap when you needed one)
    for (const [id, v] of Object.entries({ hunger: -5, thirst: -8, hygiene: -5 })) addStatus(g, w, id, Math.round(v * part));
}
