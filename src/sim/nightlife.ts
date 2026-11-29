// The night bars, life outside them (plans/night-bars.md, session R; requirements §8): what working the bars means once
// you step out of them. The night seat: you hold it while you've worked a bar shift in the last 30 days (sim/nightwork.ts's
// `bars[job].last`, which sim/patrons.ts writes as a night ends), and it is a source of its own in `workSeats`, after
// the industry's. People's stances on it are kept apart from the industry's (sim/stance.ts, `g.nightlife.stance`), so
// someone who knows of your AV work doesn't know of the bars and the other way round; from a profile, a girls' bar
// counter is a step milder (fine for most), the SM bar's stage and the happening bar's floor (a bar whose place or job is
// tagged `kink`) as the profile says; a world's own `stance.night` stands as written. Uneasy slows romance a little
// (less than performing); no is a deal-breaker while you hold the seat, with the talk; a month away from the bars lifts
// it, friendship of 60 softens it a step a season, and telling them first halves it a season: nobody is locked out for
// good (AV-5). Word gets out: a name of its own, smaller than an AV name (a little each night, capped at half the
// scale), recognized only in the night districts (a public place tagged `nightlife` or `nightworld` on a map holding a
// bar), where a stranger may tell the people around (a rumor that can reach a partner); people at the bar while you
// work see you; the bar's staff know; a day job with `stigma` may hear of it (a warning, as caught.ts's, and let go
// the second time in a season at stigma 2). The law's lines (`NightDef.risks`, odds a week, rolled per night worked):
// an inspection (the counter rule, the touting ban) may bring a warning letter, which costs performance, and a second
// within a year suspends the licence a week; a raid shuts the bar a week (`nightOf(g).closed`, the week's shifts off,
// the place won't serve you), and a manager is taken in for a night (sim/prison.ts, with that system on). Burnout: more
// than five nights in a row wear you down (mood each day, and `nightBurnout` for the night's rolls, as the AV rule).
// Nothing here does anything with the `nightwork` system or adult content off; nothing is written before you work a
// night.
import { nowAbs, residentsOf, type Save, type Resident } from '../core/store.js';
import type { WorldDef, Occupation, Stance, ActionDef, NightDef } from '../core/world.js';
import { STANCES } from '../core/industry.js';
import { onDay, onLook, onAction, engineActions, sceneLines, workSeats } from './hooks.js';
import { nightOn, peekNight, nightOf, barJobs, myNight, nightApi, nightRolls } from './nightwork.js';
import {
    learn, knows, tell, startTalk, talkNow, answerTalk, openTalk, softenAll, appliedFor, stanceOf, nightBridge, peekLife, lifeOf,
    stanceRec, STANCE, type LifeStance, type TalkAnswer, type TalkCard,
} from './stance.js';
import { placeWeight, publicPlace, FAME } from './fame.js';
import { placeOf } from './places.js';
import { presentAt } from './people.js';
import { startRumor, startCaughtRumor, rumorPool } from './living.js';
import { addStatus } from './needs.js';
import { note, placeName } from './facts.js';
import { seasonDays } from './time.js';
import { myJob, jobPlace, shiftOn, shiftNow, addPerf, rankOf, careerOf, realDays, type JobState } from './work.js';
import { workWarning, banPlace, CAUGHT } from './caught.js';
import { cellNight } from './prison.js';
import { bondOf } from './social.js';
import { sceneHere } from './homerooms.js';
import { pairOf, YOU } from './rel.js';
import { tallyEvent } from './tally.js';
import { personaName } from '../st/bridge.js';

/** The numbers (first guesses, tuned by the long run, session L). */
export const NIGHTLIFE = {
    seatDays: 30,      // the night seat holds this long after your last bar shift
    /** a name at the bars: each night worked adds `night` × what's left below `max` (never past it: half an AV name's
     *  scale); a week without a night fades `fade` × (1 + fame/50) */
    fame: { night: 0.4, max: 50, fade: 1 },
    recognize: 0.06,   // a night district's public place: fame/100 × the place's weight × this (an AV name: 0.08)
    tags: ['nightlife', 'nightworld'],   // the tags of a night district's places
    coworker: 2,       // a day job's roll when a coworker already knows of the bars: × this
    letter: 0.5,       // an inspection finds something (a warning letter)
    perf: { staff: -5, manager: -10 },   // a warning letter: your performance (a manager answers for it)
    licence: 2,        // warning letters within `licenceDays` that suspend the licence a week
    licenceDays: 360,
    closed: 7,         // days a raid (or a suspended licence) shuts the bar
    row: 5,            // nights in a row before they wear you down
    burn: 2,           // each night in a row over `row`: the night's rolls (nightBurnout)
    wornMood: -3,      // …and mood, each day after one
    helloMinutes: 60,  // a stranger who knows you from the bars and says hello: the AI hears of it this long
};
const MANAGER = /manager|owner|chief|master|mama|successor/i;

/** The night bars' part of the save (`g.nightlife`), besides the stance records and the talk (sim/stance.ts). `fame`:
 *  your name at the bars (0–50); `counted`: nights per bar already counted; `wk`: the week last settled; `look`: today's
 *  places rolled; `seen`: the last time someone recognized you; `warn`: a day job's last warning; `letters`: warning
 *  letter days per bar; `law`: the last brush with the law; `worn`: the day burnout last cost mood. */
export interface LifeSave extends LifeStance {
    fame?: number;
    counted?: Record<string, number>;
    wk?: number;
    look?: { day: number; at: string[]; hit?: true };
    seen?: { at: number; place: string; how: 'rumor' | 'hello' };
    warn?: { job: string; day: number };
    letters?: Record<string, number[]>;
    law?: { day: number; bar: string; what: 'clean' | 'letter' | 'suspended' | 'raid'; cell?: true };
    worn?: number;
}
const peek = (g: Save) => peekLife(g) as LifeSave | undefined;
const life = (g: Save) => lifeOf(g) as LifeSave;
const round1 = (n: number) => Math.round(n * 10) / 10;
const nameOf = (g: Save, who: string) => g.cast[who]?.name ?? who;
const COUPLE = ['casual', 'dating', 'engaged', 'married'];
const partnerOf = (g: Save, who: string) => COUPLE.includes(pairOf(g, who, YOU)?.status ?? '');

/* ---------- the night seat ---------- */

/** The last day you worked a shift at a bar (any bar job of the world), or null. */
export function lastBarDay(g: Save, w: WorldDef): number | null {
    const bars = peekNight(g)?.bars;
    if (!bars) return null;
    let last: number | null = null;
    for (const o of barJobs(w)) { const d = bars[o.id]?.last; if (typeof d === 'number' && (last === null || d > last)) last = d; }
    return last;
}
/** The bars whose seat you hold: a shift there in the last 30 days. */
export function barsHeld(g: Save, w: WorldDef): Occupation[] {
    const bars = peekNight(g)?.bars;
    if (!bars || !nightOn(g, w)) return [];
    return barJobs(w).filter(o => { const d = bars[o.id]?.last; return typeof d === 'number' && g.day - d < NIGHTLIFE.seatDays; });
}
/** Do you hold the night seat now (the bars playing, a bar shift in the last 30 days)? */
export const holdsNight = (g: Save, w: WorldDef) => barsHeld(g, w).length > 0;
nightApi.seat = holdsNight;
// the bars are the second source of work people have a stance on (the industry's stays first: it unshifts itself)
workSeats.push({ id: 'night', on: (g, w) => nightOn(g, w), seat: (g, w) => (nightApi.seat(g, w) ? 'night' : null) });

// A bar's stage or floor rather than its counter: its place (or the job) is tagged `kink` (Tokyo's SM bar and happening
// bar; the girls' bar isn't).
function placesOf(o: Occupation): string[] {
    const ps = [o.place, ...(o.ranks ?? []).map(r => r.place)];
    for (const t of Object.values(o.tracks ?? {})) if (t) ps.push((t as any).place, ...((t as any).ranks ?? []).map((r: any) => r?.place));
    return [...new Set(ps.filter((p): p is string => typeof p === 'string' && !!p))];
}
export function kinkBar(w: WorldDef, o: Occupation): boolean {
    if ((o.tags ?? []).includes('kink')) return true;
    return placesOf(o).some(p => (w.places.find(x => x.id === p)?.tags ?? []).includes('kink'));
}
// The bars a stance is about: the ones you hold, else the bar job you have, else none (a counter).
function barsAbout(g: Save, w: WorldDef): Occupation[] {
    const held = barsHeld(g, w);
    if (held.length) return held;
    const o = myJob(g, w);
    return o && barJobs(w).some(b => b.id === o.id) ? [o] : [];
}
/** A profile's stance on the night bars, weighed by the bar: at a counter a step milder (no → uneasy, uneasy → fine),
 *  at a stage or a floor as the profile says. */
export function weighNight(g: Save, w: WorldDef, s: Stance): Stance {
    if (barsAbout(g, w).some(o => kinkBar(w, o))) return s;
    return STANCES[Math.max(0, STANCES.indexOf(s) - 1)];
}
nightBridge.on = (g, w) => nightOn(g, w);
nightBridge.lastDay = (g, w) => lastBarDay(g, w);
nightBridge.weigh = (g, w, _who, s) => weighNight(g, w, s);

/** Do you have night work for anyone to know of: the seat, or a name at the bars? */
export const hasNightWork = (g: Save, w: WorldDef) => holdsNight(g, w) || (peek(g)?.fame ?? 0) > 0;

/* ---------- a name at the bars ---------- */

/** Your name at the bars (0–50). */
export const nightFame = (g: Save) => peek(g)?.fame ?? 0;
export function addNightFame(g: Save, n: number) {
    const l = life(g);
    l.fame = Math.max(0, Math.min(NIGHTLIFE.fame.max, round1((l.fame ?? 0) + n)));
}
/** A night district's public place: tagged `nightlife` or `nightworld`, on a map that holds a bar. */
export function nightDistrict(g: Save, w: WorldDef, loc = g.player.loc): boolean {
    if (!publicPlace(g, w, loc)) return false;
    const p = placeOf(g, w, loc) as any;
    if (!(p?.tags ?? []).some((t: string) => NIGHTLIFE.tags.includes(t))) return false;
    const maps = new Set(barJobs(w).flatMap(o => placesOf(o)).map(id => w.places.find(x => x.id === id)?.map).filter(Boolean));
    return maps.has(p.map);
}
/** The chance of being recognized from the bars at a place now (0 outside the night districts or with no name). */
export function nightRecognizeChance(g: Save, w: WorldDef, loc = g.player.loc): number {
    if (!nightOn(g, w) || !nightDistrict(g, w, loc)) return 0;
    return Math.min(1, nightFame(g) / 100 * placeWeight(w, placeOf(g, w, loc)?.tags) * NIGHTLIFE.recognize);
}
const barWords = (g: Save, w: WorldDef) => { const b = barsAbout(g, w)[0]; return b ? `from ${placeName(g, w, jobPlace(g, b)) || b.name}` : 'from the night bars'; };

/** Looking at the scene (`onLook`): at your bar during your shift, the people there see you working; in a night
 *  district, a roll once a place a day (one hit a day): a stranger who knows you from the bars tells the people around
 *  (a rumor, adult: they know), or with nobody around just says hello. Returns what happened. */
export function lookNight(g: Save, w: WorldDef, rnd: () => number = Math.random): '' | 'rumor' | 'hello' {
    if (!nightOn(g, w)) return '';
    const loc = g.player.loc;
    const here = () => presentAt(g, w, loc).filter(r => !r.onset && r.avatar !== YOU).map(r => r.avatar);
    const o = myJob(g, w);
    if (o && barJobs(w).some(b => b.id === o.id) && jobPlace(g, o) === loc && shiftNow(g, w, o)) {
        const saw = here().filter(a => !knows(g, a, 'night'));
        if (saw.length) learn(g, w, saw, 'seen', 'night');
    }
    if (!(nightFame(g) > 0) || !nightDistrict(g, w, loc)) return '';
    const l = life(g);
    if (l.look?.day !== g.day) l.look = { day: g.day, at: [] };
    if (l.look.hit || l.look.at.includes(loc)) return '';
    l.look.at.push(loc);
    if (!(rnd() < nightRecognizeChance(g, w, loc))) return '';
    l.look.hit = true;
    const people = here();
    if (people.length) {
        const r = startRumor(g, w, `Someone recognized ${personaName()} at ${placeName(g, w, loc)} ${barWords(g, w)}.`, loc, { first: people, id: `night:seen:${nowAbs(g)}` });
        if (r) {
            r.adult = true; r.about = [YOU];
            learn(g, w, r.knownBy.filter(a => a !== YOU), 'rumor', 'night');
            l.seen = { at: nowAbs(g), place: loc, how: 'rumor' };
            return 'rumor';
        }
    }
    l.seen = { at: nowAbs(g), place: loc, how: 'hello' };
    return 'hello';
}
onLook.push((g, w) => { lookNight(g, w); });

/* ---------- the law's lines ---------- */

/** Is a bar shut now (a raid, a suspended licence)? Its last day shut, or null. */
export function barClosed(g: Save, bar: string): number | null {
    const c = peekNight(g)?.closed;
    return c && c.bar === bar && g.day < c.until ? c.until : null;
}
/** Are you a manager at this bar (a rank named for it, or the career's top)? */
export function managerAt(g: Save, o: Occupation): boolean {
    if (MANAGER.test(rankOf(g, o)?.name ?? '')) return true;
    return (g.player.job?.rank ?? 0) >= careerOf(g, o).ranks.length - 1;
}
// The bar shut for `days`: the save's `closed`, the week's shifts off (no pay, no absence, as caught.ts's raid) and
// the place won't serve you.
function closeBar(g: Save, w: WorldDef, o: Occupation, days: number) {
    nightOf(g).closed = { bar: o.id, until: g.day + days };
    const j = g.player.job as JobState | null;
    if (j && j.id === o.id) {
        const off = (j.off ??= {});
        for (let d = g.day; d < g.day + days; d++) { const s = shiftOn(g, w, o, d); if (s && !(j.worked ?? []).includes(d) && !off[d]) off[d] = 'closed'; }
    }
    banPlace(g, jobPlace(g, o), days);
}
/** An inspection at your bar (the ward office and the police: the counter rule, the touting ban). Clean, or a warning
 *  letter: performance down (more for a manager); the second within a year suspends the licence for a week. Lines. */
export function inspect(g: Save, w: WorldDef, o: Occupation, rnd: () => number = Math.random): string[] {
    const l = life(g), bar = placeName(g, w, jobPlace(g, o)) || o.name;
    if (!(rnd() < NIGHTLIFE.letter)) {
        l.law = { day: g.day, bar: o.id, what: 'clean' };
        return [`Inspectors came through ${bar}: the counter rule, the touting ban. Nothing was found.`];
    }
    const letters = ((l.letters ??= {})[o.id] ?? []).filter(d => g.day - d < NIGHTLIFE.licenceDays);
    letters.push(g.day);
    l.letters[o.id] = letters;
    const boss = managerAt(g, o);
    const out = [`Inspectors came through ${bar} and left a warning letter (touting at the door, the counter rule).${boss ? ' As a manager, it\'s yours to answer for.' : ''}`];
    out.push(...addPerf(g, w, boss ? NIGHTLIFE.perf.manager : NIGHTLIFE.perf.staff));
    note(g, '{0} got a warning letter from the inspectors.', [bar], [], jobPlace(g, o), 'work');
    if (letters.length >= NIGHTLIFE.licence) {
        closeBar(g, w, o, NIGHTLIFE.closed);
        l.letters[o.id] = [];
        l.law = { day: g.day, bar: o.id, what: 'suspended' };
        out.push(`A second letter within a year: ${bar}'s licence is suspended for ${NIGHTLIFE.closed} days.`);
        return out;
    }
    l.law = { day: g.day, bar: o.id, what: 'letter' };
    return out;
}
/** A raid on your bar, on a night you worked (public indecency, the line between play and prostitution): the bar shuts
 *  for a week, mood down, a rumor that you were there; a manager spends the night in a cell (with the prison system
 *  on). Lines. */
export function raid(g: Save, w: WorldDef, o: Occupation): string[] {
    const place = jobPlace(g, o), where = placeName(g, w, place) || o.name, out: string[] = [];
    closeBar(g, w, o, NIGHTLIFE.closed);
    tallyEvent(g, 'caught');
    addStatus(g, w, 'mood', CAUGHT.mood);
    out.push(`The police raided ${where} last night. It's shut for ${NIGHTLIFE.closed} days.`);
    startCaughtRumor(g, w, `${personaName()} was at ${where} when the police raided it.`, place, { id: `night:raid:${o.id}:${nowAbs(g)}` });
    const l = life(g);
    l.law = { day: g.day, bar: o.id, what: 'raid' };
    if (managerAt(g, o)) {
        const cell = cellNight(g, w, `the raid on ${where}`);
        if (cell.length) { l.law.cell = true; out.push(...cell); }
    }
    note(g, '{0} was raided by the police.', [where], [], place, 'work');
    return out;
}
// A night worked at your bar: the law's odds a week, spread over the nights you work a week (a raid first).
function lawNight(g: Save, w: WorldDef, o: Occupation, night: NightDef, rnd: () => number): string[] {
    const r = night.risks;
    if (!r || barClosed(g, o.id) !== null) return [];
    const per = realDays(o, rankOf(g, o));
    if ((r.raid ?? 0) > 0 && rnd() < (r.raid ?? 0) / per) return raid(g, w, o);
    if ((r.inspect ?? 0) > 0 && rnd() < (r.inspect ?? 0) / per) return inspect(g, w, o, rnd);
    return [];
}

/* ---------- burnout ---------- */

/** Nights in a row at your bar, up to last night (or tonight, worked already). */
export function nightsInARow(g: Save, w: WorldDef): number {
    const j = g.player.job as JobState | null;
    if (!j || !myNight(g, w)) return 0;
    const days = new Set(j.worked ?? []);
    let d = days.has(g.day) ? g.day : g.day - 1, n = 0;
    while (days.has(d)) { n++; d--; }
    return n;
}
/** What a night's rolls lose now (sim/patrons.ts and sim/barnights.ts read it): 2 a night in a row over five. */
export const nightBurnout = (g: Save, w: WorldDef) => NIGHTLIFE.burn * Math.max(0, nightsInARow(g, w) - NIGHTLIFE.row);
// (merge) a worn-out night rolls worse (sim/nightwork.ts's night, sim/barnights.ts's event-night scenes)
nightRolls.push((g, w) => -nightBurnout(g, w));

/* ---------- day by day ---------- */

// A day job with stigma hears of the bars (once a week settled): fame/100 × 0.3, doubled when a coworker knows; a
// warning, and with stigma 2 let go the second time in a season.
function dayJob(g: Save, w: WorldDef, rnd: () => number): string[] {
    const fame = nightFame(g), o = myJob(g, w) as any, j = g.player.job as JobState | null;
    if (!(fame > 0) || !o || !j || barJobs(w).some(b => b.id === o.id)) return [];
    const stigma = Number(o.stigma ?? 0);
    if (!(stigma > 0) || !(j.worked ?? []).some(d => d > g.day - 8 && d < g.day)) return [];
    const mates = residentsOf(g).some(r => r.occupation === o.id && knows(g, r.avatar, 'night'));
    if (!(rnd() < fame / 100 * FAME.stigma * (mates ? NIGHTLIFE.coworker : 1))) return [];
    const l = life(g), out = [`Word reached ${o.name} that you work at the night bars.`];
    if (stigma >= 2 && l.warn?.job === j.id && g.day - l.warn.day < seasonDays(g)) {
        g.player.job = null; delete l.warn;
        note(g, '{u} was let go ({0}).', [o.name], [], o.place, 'work');
        out.push(`You were let go from ${o.name}: it was the second time this season.`);
        return out;
    }
    out.push(...workWarning(g, w, CAUGHT.atWork));
    l.warn = { job: j.id, day: g.day };
    if (stigma >= 2) out.push('Another time this season and you are out.');
    return out;
}

/** The day's settling (also called by tests with a roll): the nights worked since yesterday (a name at the bars, the
 *  law's odds), the week (the name fading without a night, a day job hearing of it), word reaching people (rumors,
 *  the bar's staff), softening, the talk, a closed bar opening again, burnout. Lines. */
export function lifeDay(g: Save, w: WorldDef, rnd: () => number = Math.random): string[] {
    if (!nightOn(g, w)) return [];
    const n = peekNight(g), out: string[] = [];
    if (n?.closed && g.day >= n.closed.until) delete n.closed;
    if (!n && !peek(g)) return [];
    // the nights since the last count
    const m = myNight(g, w);
    for (const o of barJobs(w)) {
        const nights = n?.bars?.[o.id]?.nights ?? 0, l = peek(g), was = l?.counted?.[o.id] ?? 0;
        if (nights <= was) { if (l?.counted && nights < was) l.counted[o.id] = nights; continue; }
        const lw = life(g);
        (lw.counted ??= {})[o.id] = nights;
        for (let i = was; i < nights; i++) {
            addNightFame(g, NIGHTLIFE.fame.night * (1 - nightFame(g) / NIGHTLIFE.fame.max));
            if (m && m.job === o.id) { const tracked = myJob(g, w); if (tracked) out.push(...lawNight(g, w, tracked, m.night, rnd)); }
        }
    }
    // the week
    const l = life(g), wk = Math.floor((g.day - 1) / 7);
    if (l.wk === undefined || l.wk > wk) l.wk = wk;
    else if (l.wk < wk) {
        l.wk = wk;
        const last = lastBarDay(g, w), f = nightFame(g);
        if (f > 0 && (last === null || g.day - last > 7)) addNightFame(g, -NIGHTLIFE.fame.fade * (1 + f / 50));
        out.push(...dayJob(g, w, rnd));
    }
    if (hasNightWork(g, w)) {
        // a rumor about the bars (ids beginning `night:`), and the bar's own staff
        for (const r of rumorPool(g)) if (r.id.startsWith('night:')) { const who = r.knownBy.filter(a => a !== YOU && !knows(g, a, 'night')); if (who.length) out.push(...learn(g, w, who, 'rumor', 'night')); }
        const held = new Set(barsHeld(g, w).map(o => o.id));
        const staff = residentsOf(g).filter(r => held.has(r.occupation ?? '') && !knows(g, r.avatar, 'night')).map(r => r.avatar);
        if (staff.length) out.push(...learn(g, w, staff, 'industry', 'night'));
    }
    softenAll(g, 'night');
    out.push(...openTalk(g, w, 'night'));
    // burnout: a day after a night in a row over five
    const row = nightsInARow(g, w), j = g.player.job as JobState | null;
    if (row > NIGHTLIFE.row && (j?.worked ?? []).includes(g.day - 1) && l.worn !== g.day) {
        l.worn = g.day;
        addStatus(g, w, 'mood', NIGHTLIFE.wornMood);
        out.push(`${row} nights in a row are wearing you down: take a night off.`);
    }
    return out;
}
onDay.push((g, w) => lifeDay(g, w));

/* ---------- the talk, the scene actions ---------- */

/** The bars' talk waiting for its card (a partner it's a deal-breaker for), or null. */
export const nightTalkNow = (g: Save, w: WorldDef): TalkCard | null => talkNow(g, w, 'night');
/** The bars' talk answered: *Keep working* (a partner ends it), *Stop working the bars*, *Give it time*. Lines. */
export const answerNightTalk = (g: Save, w: WorldDef, how: TalkAnswer) => answerTalk(g, w, how, 'night');

const REACT: Record<Stance, (n: string) => string> = {
    fine: n => `${n} takes it in stride.`,
    uneasy: n => `${n} is uneasy about it, but glad you said it first.`,
    no: n => `${n} doesn't like it at all, but glad you said it first: it'll weigh less for a while.`,
};
const TELL = 'x-nighttell-', TALK = 'x-nighttalk-';
/** The actions offered where you are: *Tell <name> about your night work* (someone here at friend or more who doesn't
 *  know of the bars), *Talk about your night work with <name>* (someone who knows and is uneasy or against it, once a
 *  season). */
export function nightActions(g: Save, w: WorldDef): ActionDef[] {
    if (!nightOn(g, w) || !hasNightWork(g, w) || peek(g)?.talk) return [];
    const out: ActionDef[] = [];
    for (const r of sceneHere(g, w).filter(x => !x.onset && x.avatar !== YOU)) {
        if (!knows(g, r.avatar, 'night')) {
            if (bondOf(g, r.avatar) < STANCE.friend) continue;
            const s = stanceOf(g, w, r.avatar, 'night');
            out.push({ id: TELL + r.avatar, name: 'Your night work', label: `Tell ${r.name} about your night work`, icon: '🍸', cost: 0, minutes: 20, effects: {},
                outcomes: [{ weight: 1, text: `{{user}} tells ${r.name} about their work at the night bars, before ${r.name} hears it from someone else. ${REACT[s](r.name)}` }] } as ActionDef);
            continue;
        }
        const a = appliedFor(g, w, r.avatar, 'night'), rec = stanceRec(g, r.avatar, 'night')!;
        if (!a || a.stance === 'fine' || (rec.talk !== undefined && g.day - rec.talk < seasonDays(g))) continue;
        out.push({ id: TALK + r.avatar, name: 'Your night work', label: `Talk about your night work with ${r.name}`, icon: '🍸', cost: 0, minutes: 30, effects: {},
            outcomes: [{ weight: 1, text: `{{user}} and ${r.name} talk openly about {{user}}'s work at the night bars and how ${r.name} feels about it.` }] } as ActionDef);
    }
    return out;
}
engineActions.push(nightActions);
onAction.push((g, w, a) => {
    if (a.id.startsWith(TELL)) tell(g, w, a.id.slice(TELL.length), 'night');
    else if (a.id.startsWith(TALK)) startTalk(g, w, a.id.slice(TALK.length), 'night');
});

/* ---------- what the AI is told ---------- */

/** For each person here who knows of the bars: their stance in words; a stranger who just recognized you from them; the
 *  talk waiting. */
export function nightStanceLines(g: Save, w: WorldDef, present: Resident[]): string[] {
    if (!nightOn(g, w)) return [];
    const parts: string[] = [], what = '{{user}}\'s work at the night bars';
    for (const r of present) {
        const rec = stanceRec(g, r.avatar, 'night');
        if (!rec?.knows) continue;
        const a = appliedFor(g, w, r.avatar, 'night');
        if (a) parts.push(a.stance === 'fine' ? `${r.name} knows about ${what} and is fine with it`
            : a.stance === 'uneasy' ? `${r.name} is uneasy about ${what}${a.told ? ', but glad {{user}} told them first' : ''}`
                : `${r.name} can't accept ${what}: no romance with {{user}} while {{user}} works the bars`);
        else if (rec.left !== undefined && !holdsNight(g, w)) parts.push(`${r.name} ended it with {{user}} over the night bars, but {{user}} has been away from them since, and ${r.name} could be open to trying again`);
        else parts.push(`${r.name} knows {{user}} used to work at the night bars`);
    }
    const t = nightTalkNow(g, w);
    if (t && present.some(r => r.avatar === t.who)) parts.push(`${t.name} wants to talk seriously about {{user}}'s work at the night bars${t.broken ? ': {{user}} said they would stop, and didn\'t' : ''}`);
    const out = parts.length ? [`About {{user}}'s work at the night bars: ${parts.join('; ')}.`] : [];
    const s = peek(g)?.seen;
    if (s?.how === 'hello' && s.place === g.player.loc && nowAbs(g) - s.at < NIGHTLIFE.helloMinutes) out.push('Someone who knows {{user}} from the night bars has just recognized {{user}} here and says hello.');
    return out;
}
sceneLines.push((g, w, present) => nightStanceLines(g, w, present));

/** Everyone with a record about the bars, as a screen might list it. */
export function nightStancesView(g: Save, w: WorldDef): { who: string; name: string; stance: Stance; applies: boolean; partner: boolean; told: boolean; left: boolean }[] {
    if (!nightOn(g, w)) return [];
    return Object.entries(peek(g)?.stance ?? {}).filter(([a]) => !!g.cast[a]).map(([a, rec]) => {
        const ap = appliedFor(g, w, a, 'night');
        return { who: a, name: nameOf(g, a), stance: ap?.stance ?? stanceOf(g, w, a, 'night'), applies: !!ap && ap.stance !== 'fine', partner: partnerOf(g, a), told: rec.told !== undefined, left: rec.left !== undefined };
    });
}
