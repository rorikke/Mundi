// City events: what happens in town each week (a festival on the beach, a show or a match at the stadium, a fair at
// the mall, an open mic at the bar). The world says the weekday, how often, where and when. They are in the calendar;
// you go if you want ("I'll go" sets a reminder). While one lasts, people with free time gather there, the AI knows,
// and there is something to do: enjoy it (a ticket, mood), and perform there if your hobby is good enough.
// An outdoor one is called off when it rains. Some are on only in some seasons (E9); one that says who comes
// (`audience`, E23) draws people one by one, for a few hours (sim/dayplan.ts), and may give someone a part in it.
import { nowAbs, changes, type Save, adultOn } from '../core/store.js';
import { systemOn, type WorldDef, type CityEventDef, type ActionDef } from '../core/world.js';
import { worldWeather } from './weather.js';
import { note } from './facts.js';
import { onHour, onDay } from './hooks.js';
import { tallyAttend } from './tally.js';
import { earn } from './points.js';
import { levelOf } from './hobbies.js';
import { seasonDays, SEASONS } from './time.js';

export interface EventTime { key: string; ev: CityEventDef; day: number; from: number; to: number; off: boolean }
const on = (w: WorldDef | null | undefined) => !!w && systemOn(w, 'events') && !!w.cityEvents?.length;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

interface CityState { going: string[]; went: string[]; told: string[] }
export const cityOf = (g: Save): CityState => { const c = ((g as any).city ??= {}); c.going ??= []; c.went ??= []; c.told ??= []; return c as CityState; };

// The events of a day (day 1 is a Monday). Asked for twice each time someone's free time is worked out, so each day's
// list is kept: it depends only on the world's events and places, the day's weather, the length of the seasons and
// adult content (a world edit comes with a click, changes() in core/store.ts).
const kept = new WeakMap<WorldDef, { list: CityEventDef[]; len: number; places: unknown; n: number; by: Map<string, EventTime[]> }>();
export function eventsOn(g: Save, w: WorldDef, day: number): EventTime[] {
    if (!on(w) || day < 1) return [];
    const n = changes();
    let k = kept.get(w);
    if (!k || k.list !== w.cityEvents || k.len !== w.cityEvents!.length || k.places !== w.places || k.n !== n || k.by.size > 400) kept.set(w, k = { list: w.cityEvents!, len: w.cityEvents!.length, places: w.places, n, by: new Map() });
    const key = `${g.world}|${day}|${seasonDays(g)}|${adult(g)}`;
    let list = k.by.get(key);
    if (!list) k.by.set(key, list = dayEvents(g, w, day));
    return list.slice();
}
const adult = (g: Save) => adultOn(g);
// On that day of the year: its seasons and days of the season (E9), when it gives them.
function inSeason(g: Save, e: CityEventDef, day: number) {
    const sd = seasonDays(g), season = SEASONS[Math.floor((Math.max(1, day) - 1) / sd) % 4].id, ds = ((Math.max(1, day) - 1) % sd) + 1;
    return (!e.seasons?.length || e.seasons.includes(season)) && (!e.seasonDays || (ds >= e.seasonDays[0] && ds <= e.seasonDays[1]));
}
function dayEvents(g: Save, w: WorldDef, day: number): EventTime[] {
    const wd = (day - 1) % 7, week = Math.floor((day - 1) / 7);
    return w.cityEvents!.filter(e => (e.weekday === wd || !!e.weekdays?.includes(wd)) && w.places.some(p => p.id === e.place) && week % Math.max(1, e.every ?? 1) === (e.week ?? 0) % Math.max(1, e.every ?? 1)
        && inSeason(g, e, day) && (!e.adult || adult(g)) && (!w.places.find(p => p.id === e.place)?.adult || adult(g)))
        .map(e => { const from = day * 1440 + Math.round((e.from ?? 18) * 60); return { key: `${e.id}@${day}`, ev: e, day, from, to: from + Math.round((e.hours ?? 3) * 60), off: !!e.outdoor && worldWeather(g, w, day).rain }; });
}
// What is on right now (or at `at`), anywhere or at one place.
export function liveEvents(g: Save, w: WorldDef, at = nowAbs(g)): EventTime[] {
    const d = Math.floor(at / 1440);
    return [...eventsOn(g, w, d - 1), ...eventsOn(g, w, d)].filter(x => x.from <= at && at < x.to && !x.off);
}
export const eventHere = (g: Save, w: WorldDef, place = g.player.loc, at = nowAbs(g)) => liveEvents(g, w, at).find(x => x.ev.place === place) ?? null;
// The next ones (for the calendar): from now to `days` ahead, the ones still to come or going on.
export function comingEvents(g: Save, w: WorldDef, days = 7): EventTime[] {
    const now = nowAbs(g); const out: EventTime[] = [];
    for (let d = g.day - 1; d <= g.day + days; d++) out.push(...eventsOn(g, w, d).filter(x => x.to > now && x.from < now + days * 1440));
    return out.sort((a, b) => a.from - b.from);
}
export const isGoing = (g: Save, key: string) => cityOf(g).going.includes(key);
export function toggleGoing(g: Save, key: string): boolean {
    const c = cityOf(g);
    if (c.going.includes(key)) { c.going = c.going.filter(k => k !== key); return false; }
    c.going.push(key); return true;
}

// Where someone with free time goes while an event is on (about half of them; `crowd` in 100). Events that say who
// comes (`audience`) are planned per person instead (sim/dayplan.ts).
export function eventSpot(g: Save, w: WorldDef, avatar: string, at: number): string | null {
    if (!on(w)) return null;
    for (const x of liveEvents(g, w, at)) if (!x.ev.audience?.length && hash(`${avatar}|${x.key}`) % 100 < (x.ev.crowd ?? 50)) return x.ev.place;
    return null;
}

// What there is to do at an event that is on here. `offered`: the world's things to do here now, so an event going by
// one of them (`via`) doesn't show a second button for the same thing.
export function eventActions(g: Save, w: WorldDef, offered: ActionDef[] = []): ActionDef[] {
    const x = on(w) ? eventHere(g, w) : null; if (!x) return [];
    const e = x.ev; const out: ActionDef[] = [];
    if (!cityOf(g).went.includes(x.key) && !(e.via && offered.some(a => a.id === e.via))) out.push({ id: `x-ev-${e.id}`, name: e.name, label: e.action || `Enjoy the ${e.name}`, icon: e.icon ?? '🎉', cost: e.price ?? 0, minutes: e.minutes ?? 120, anywhere: true,
        effects: { mood: e.mood ?? 12, energy: -10 } } as ActionDef);
    const st = e.stage;
    if (st && levelOf(g, st.hobby) >= st.level && !cityOf(g).went.includes(`${x.key}#stage`)) out.push({ id: `x-evs-${e.id}`, name: st.label, label: st.label, icon: '🎤', cost: 0, minutes: 60, anywhere: true, hobby: st.hobby,
        effects: { energy: -10 }, roll: { dc: 12, traits: [], success: { text: 'The crowd loved it.', money: st.pay, effects: { mood: 10 } }, fail: { text: 'A rough set; only a few people clapped.', effects: { mood: -4 } } } } as ActionDef);
    return out;
}
// After one of those: you were there (once per event), and it is remembered. It's asked once the time has passed, so the
// event is the one on here now or when it began: a two-hour show watched to its end is over by then.
// The world's thing to do an event goes by (`via`) counts too, once per event like the event's own button.
export function afterEvent(g: Save, w: WorldDef, a: { id: string; minutes?: number }): string[] {
    if (!on(w)) return [];
    const id = a.id.replace(/^x-evs?-/, ''), own = id !== a.id;
    if (!own && !w.cityEvents!.some(e => e.via === a.id)) return [];
    const x = [eventHere(g, w), eventHere(g, w, g.player.loc, nowAbs(g) - (a.minutes ?? 0))].find(e => !!e && (own ? e.ev.id === id : e.ev.via === a.id)); if (!x) return [];
    const c = cityOf(g), out: string[] = [];
    if ((a.id === `x-ev-${x.ev.id}` || a.id === x.ev.via) && !c.went.includes(x.key)) {
        c.went.push(x.key);
        tallyAttend(g, 'cityevent', x.ev.id);
        const paid = earn(g, w, 'event', x.ev.id); if (paid) out.push(paid);   // the first time this year: life points
        const s = (g.player as any).learning; if (s?.count) s.count.events = (s.count.events ?? 0) + 1;
        note(g, '{u} went to the {0}.', [x.ev.name], [], g.player.loc, 'social');
    }
    if (a.id === `x-evs-${x.ev.id}`) { c.went.push(`${x.key}#stage`); note(g, '{u} performed at the {0}.', [x.ev.name], [], g.player.loc, 'social'); }
    return out;
}
// For the AI: what is going on here.
export function eventLine(g: Save, w: WorldDef): string {
    const x = on(w) ? eventHere(g, w) : null; if (!x) return '';
    return `Happening here now: the ${x.ev.name}${x.ev.desc ? ` (${x.ev.desc})` : ''}, until ${hm(x.to % 1440)}. The place is crowded and lively; people in the crowd are only background.`;
}
export const placeName = (w: WorldDef, id: string) => w.places.find(p => p.id === id)?.name ?? id;

// Reminders for the events you said you would go to (an hour before), and outdoor ones called off by the rain.
onHour.push((g, w) => {
    if (!on(w)) return [];
    const now = nowAbs(g); const c = cityOf(g); const out: string[] = [];
    for (const x of comingEvents(g, w, 1)) {
        if (!c.going.includes(x.key) || c.told.includes(x.key)) continue;
        if (x.off && x.from - now <= 180) { c.told.push(x.key); out.push(`${x.ev.icon ?? '🎉'} The ${x.ev.name} was called off because of the rain.`); }
        else if (!x.off && x.from - now <= 60 && x.to > now) { c.told.push(x.key); out.push(`${x.ev.icon ?? '🎉'} ${x.from > now ? `The ${x.ev.name} starts at ${hm(x.from % 1440)}` : `The ${x.ev.name} is on now`} at ${placeName(w, x.ev.place)}.`); }
    }
    return out;
});
// Old keys are forgotten after two weeks.
onDay.push((g) => {
    const c = (g as any).city as CityState | undefined; if (!c) return [];
    const keep = (k: string) => g.day - Number(k.split('@')[1]?.split('#')[0] ?? g.day) < 14;
    c.going = c.going.filter(keep); c.went = c.went.filter(keep); c.told = c.told.filter(keep);
    return [];
});
