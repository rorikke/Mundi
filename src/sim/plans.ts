// Plans with people: meet-ups and dates at a place and time you choose, "come over" (she comes to where you
// are now) and "come with me" (she goes along with you from place to place). Each one depends on how close you
// are and on her routine: she says no when she works or sleeps then, or already has plans.
// Plans you keep raise the bond; standing her up lowers it (and she texts you about it). Someone who owes you a favor
// (sim/stories.ts) says yes to meeting up or coming along when closeness alone wouldn't do, and the favor is spent; no
// favor buys a date. Someone who has left the world's maps (a thread's ending) can't meet you any more.
import { lex } from '../core/lexicon.js';
import { approve, approveAll } from './living.js';
import { addStatus } from './needs.js';
import { effectMul } from './effects.js';
import { feel } from './life.js';
import { note as remember, facts } from './facts.js';
import { nowAbs, type Save, type Resident } from '../core/store.js';
import { systemOn, isScenario, type WorldDef } from '../core/world.js';
import { hm, weekday, WEEKDAYS } from './time.js';
import { placeOf, playerHomeId, travelMinutes, pins, outingId, isOuting, outingName } from './places.js';
import { cateringMul, GRAND_PARTY } from './fixtures.js';
import { routineStep, whereNow, workingAt } from './people.js';
import { social, bondOf, isPartner, bump, livePlan, textFrom, type Appointment, type PlanKind } from './social.js';
import { dating } from './feed.js';
import { shutOut, crushOn, addRomance, sysOn } from './romance.js';
import { romanceBlocked } from './family.js';
import { touch, statusOf, YOU } from './rel.js';
import { intimacyReady } from './intimacy.js';
import { holdGrudge, grudgeOf } from './grudges.js';
import { sawYou } from './warnings.js';
import { personaName } from '../st/bridge.js';
import { favorOwed } from './when.js';
import { callInFavor } from './stories.js';
import { tallyEvent } from './tally.js';
import { visitorsSleep, stayingWithYou } from './visitors.js';

export const HANGOUT_BOND = 15;   // acquaintance: you can hang out
export const DATE_BOND = 50;      // a date needs a good bond, a Spark match or being together
export const COME_BOND = 25;      // "come over now"
export const ALONG_BOND = 15;     // "come with me"
export const HOME_BOND = 50;      // your home is for close people
export const BIG_PARTY = 5;       // guests who came to a party at home for it to count as a big one (life goals' Party host)
const PLAN_LENGTH = 120, ALONG_LENGTH = 240, GRACE = 60;   // they wait an hour before giving up

/** `favor`: they said yes because they owed you a favor (it's spent when the plan is made). `skip`: they skip work for it
 *  (a plan agreed in a scene, agreeInScene). */
export interface Answer { ok: boolean; why: string; favor?: boolean; skip?: true }
const yes: Answer = { ok: true, why: '' };
const matched = (g: Save, avatar: string) => dating(g).matches.includes(avatar);
const close = (g: Save, avatar: string, need: number) => isPartner(g, avatar) || bondOf(g, avatar) >= need;
/** Do they owe you a favor (a street story's)? */
export const owesYou = (g: Save, avatar: string) => favorOwed(g, avatar) > 0;
// Gone from the world's maps (sim/threads.ts: an ending that takes them away).
const goneAway = (g: Save, avatar: string) => !!(g.cast[avatar] as any)?.gone;
// A date: close enough, a dating-app match, or a crush on you whatever the friendship (unless they hate you).
export const canDate = (g: Save, avatar: string) => !shutOut(g, avatar, true) && (close(g, avatar, DATE_BOND) || (matched(g, avatar) && bondOf(g, avatar) >= 10) || crushOn(g, avatar));
// Hanging out: close enough or a match, and not someone who doesn't want you around.
export const canHang = (g: Save, avatar: string) => !shutOut(g, avatar) && !goneAway(g, avatar) && (close(g, avatar, HANGOUT_BOND) || matched(g, avatar) || owesYou(g, avatar));
export const canPlan = (g: Save, avatar: string) => canHang(g, avatar) || canDate(g, avatar);
// "Come with me": close enough, a match or someone you live with; not someone who doesn't want you around (with a
// partner who has a crush on you, it's romantic).
export const canAlong = (g: Save, avatar: string) => !shutOut(g, avatar, isPartner(g, avatar)) && (close(g, avatar, ALONG_BOND) || matched(g, avatar) || housemate(g, avatar) || owesYou(g, avatar));
const NOT_YOU: Answer = { ok: false, why: 'They do not want to spend time with you.' };

// At work then: their shift (a job with a schedule), their routine's work hours, or working late (sim/people.ts).
export const isWorking = (g: Save, w: WorldDef, r: Resident, at: number) => !!workingAt(g, w, r, at);
export function isSleeping(r: Resident, at: number) {
    const h = Math.floor((at % 1440) / 60);
    return routineStep(r, at)[1] === 'home' && (h < 7 || h >= 23);
}
const overlaps = (a: { from: number; to: number }, from: number, to: number) => a.from < to && from < a.to;

// When a plan can start: from half an hour from now up to a week ahead.
export const earliest = (g: Save) => { const n = nowAbs(g) + 30; return n - (n % 30) + 30; };
export function when(g: Save, at: number) {
    const d = Math.floor(at / 1440);
    const day = d === g.day ? 'today' : d === g.day + 1 ? 'tomorrow' : `on ${weekday(d)}`;
    return `${day} at ${hm(at % 1440)}`;
}

// `skipWork`: they may skip work for it (a plan agreed in a scene where they said so): their shift doesn't say no.
export function check(g: Save, w: WorldDef, avatar: string, place: string, from: number, to: number, kind: PlanKind, need: number, skipWork = false): Answer {
    const r = g.cast[avatar];
    if (!r) return { ok: false, why: 'They are not in this world.' };
    if (goneAway(g, avatar)) return { ok: false, why: 'They have moved away.' };
    const romantic = kind === 'date';
    if (shutOut(g, avatar, romantic)) return NOT_YOU;
    if (grudgeOf(g, avatar)) return { ok: false, why: 'They are still upset with you.' };
    if (romantic && !canDate(g, avatar)) return { ok: false, why: 'They are not ready for a date with you yet.' };
    // a favor they owe you stands in for closeness (never for a date)
    const owed = !romantic && owesYou(g, avatar);
    let favor = false;
    if (!close(g, avatar, need) && !matched(g, avatar) && !(romantic && crushOn(g, avatar))) { if (!owed) return { ok: false, why: 'They do not know you well enough yet.' }; favor = true; }
    if (place === playerHomeId && !close(g, avatar, HOME_BOND)) { if (!owed) return { ok: false, why: 'They are not comfortable going to your home yet.' }; favor = true; }
    let skip = false;
    for (let t = from; t < to; t += 30) {
        if (isWorking(g, w, r, t)) { if (!skipWork) return { ok: false, why: 'They work at that time.' }; skip = true; }
        if (isSleeping(r, t)) return { ok: false, why: 'It is too late (or too early) for them.' };
    }
    if (social(g).appts.some(a => a.avatar === avatar && livePlan(a) && overlaps(a, from, to)))
        return { ok: false, why: 'They already have plans with you then.' };
    return favor || skip ? { ok: true, why: '', ...(favor ? { favor: true } : {}), ...(skip ? { skip: true as const } : {}) } : yes;
}
// A favor that made them say yes is spent, and remembered.
function spendFavor(g: Save, ans: Answer, r: Resident) {
    if (!ans.ok || !ans.favor) return;
    callInFavor(g, r.avatar);
    remember(g, '{u} called in the favor {0} owed them, and {0} said yes.', [r.name], [r.avatar], g.player.loc, 'plan');
}
const favorNote = (ans: Answer, r: Resident) => (ans.ok && ans.favor ? ` (${r.name} owes ${personaName()} a favor, and that is why they agree)` : '');

export function add(g: Save, avatar: string, place: string, from: number, kind: PlanKind, come = false, title = ''): Appointment {
    const s = social(g);
    const a: Appointment = { id: `a${nowAbs(g)}${Math.random().toString(36).slice(2, 6)}`, avatar, place, from, to: from + PLAN_LENGTH, kind, state: 'set', come };
    if (title.trim()) a.title = title.trim().slice(0, 80);
    s.appts.push(a);
    return a;
}

/* ---------- making plans ---------- */

// The fact kept about an invitation; a named event says what it is ("Movie night", "Her birthday dinner").
const inviteFact = (kind: PlanKind, title: string) => title.trim()
    ? (kind === 'date' ? '{u} asked {0} out on a date ("{3}") at {1} for {2}, and {0} said yes.' : '{u} invited {0} to "{3}" at {1} for {2}, and {0} said yes.')
    : (kind === 'date' ? '{u} asked {0} out on a date at {1} for {2}, and {0} said yes.' : '{u} invited {0} to meet up at {1} for {2}, and {0} said yes.');
export const planWhat = (a: { kind: PlanKind; title?: string }) => a.title ? `"${a.title}"` : '';

// A refusal's reason with their name in it, for the AI ("Shiori works at that time.").
const reasonOf = (r: Resident, ans: Answer) => ans.why.replace(/^They (are|do|work|already have) /, (_m, v) => `${r.name} ${({ are: 'is', do: 'does', work: 'works', already: 'already has' } as any)[v.split(' ')[0]] ?? v} `);

// Asks her (by phone) to meet at `place` at `from`. She answers by text, written by the AI to match the decision.
export async function invite(g: Save, w: WorldDef, avatar: string, place: string, from: number, kind: PlanKind, mine: string, title = ''): Promise<Answer> {
    const r = g.cast[avatar];
    const ans = check(g, w, avatar, place, from, from + PLAN_LENGTH, kind, HANGOUT_BOND);
    const where = place === playerHomeId ? `${personaName()}'s place` : placeOf(g, w, place)?.name ?? '';
    const at = `day ${Math.floor(from / 1440)} at ${hm(from % 1440)}`;
    if (ans.ok) { add(g, avatar, place, from, kind, false, title); remember(g, inviteFact(kind, title), [r.name, where, at, title.trim()], [avatar], g.player.loc, 'plan'); spendFavor(g, ans, r); }
    const what = (kind === 'date' ? 'a date' : 'hanging out') + (title.trim() ? ` ("${title.trim()}")` : '');
    const note = ans.ok
        ? `${r.name} ${ans.favor ? 'accepts' : 'happily accepts'} ${what} at ${where}, ${when(g, from)}${favorNote(ans, r)}, in one short ${lex(w, 'msgNoun')}.`
        : `${r.name} declines in one short, ${ans === NOT_YOU ? 'cold' : 'kind'} ${lex(w, 'msgNoun')}. Reason: ${reasonOf(r, ans)}`;
    await textFrom(g, w, avatar, note, ans.ok ? 'Sure! See you there.' : 'Sorry, I can\'t then.', mine);
    return ans;
}

// Asked in person (she is right here): the engine decides, the scene plays it (no phone messages).
export function inviteFace(g: Save, w: WorldDef, avatar: string, place: string, from: number, kind: PlanKind, title = ''): Answer & { where: string; when: string } {
    const r = g.cast[avatar];
    const ans = check(g, w, avatar, place, from, from + PLAN_LENGTH, kind, HANGOUT_BOND);
    const where = place === playerHomeId ? `${personaName()}'s place` : placeOf(g, w, place)?.name ?? '';
    const at = `day ${Math.floor(from / 1440)} at ${hm(from % 1440)}`;
    if (ans.ok) { add(g, avatar, place, from, kind, false, title); remember(g, inviteFact(kind, title), [r.name, where, at, title.trim()], [avatar], g.player.loc, 'plan'); spendFavor(g, ans, r); }
    return { ...ans, where: place === playerHomeId ? 'my place' : where, when: when(g, from) };
}

/** An invitation said in the scene, waiting for that person's reply (sim/talkplans.ts reads it): the plan made from
 *  the reply keeps your place and the event's name when it's the one you asked for. */
export interface TalkAsk { avatar: string; place: string; at: number; kind: PlanKind; title?: string; asked?: number }
export const talkAsks = (g: Save): TalkAsk[] => ((social(g) as any).talkAsk ??= []);
// Asked of someone who is right here in the scene (the plan form, in person or on the phone): nothing is decided yet.
// The AI gets the invitation and the engine's view of it (their day, how close you are), and answers in their own
// way: yes, no, or another time or place; the plan comes from what the reply agrees (sim/talkplans.ts), under the
// usual rules.
export function askInScene(g: Save, w: WorldDef, avatar: string, place: string, at: number, kind: PlanKind, title = ''): { ask: string; where: string; when: string } {
    const r = g.cast[avatar];
    const ans = check(g, w, avatar, place, at, at + PLAN_LENGTH, kind, HANGOUT_BOND);
    const where = place === playerHomeId ? `${personaName()}'s place` : placeOf(g, w, place)?.name ?? (isOuting(place) ? outingName(place) : '');
    const view = ans.ok ? `It fits ${r.name}'s day.`
        : ans.why === 'They work at that time.' ? (canSkipFor(g, avatar, at)
            ? `${r.name} works then: they may say no, suggest another time, or choose to skip work or take time off for it, if that fits them and the moment.`
            : `${r.name} works then and can't take time off: they say no, and may suggest another time.`)
        : `${r.name} can't: ${reasonOf(r, ans)} They say no in their own way, and may suggest something else.`;
    const list = talkAsks(g).filter(a => a.avatar !== avatar);
    list.push({ avatar, place, at, kind, asked: nowAbs(g), ...(title.trim() ? { title: title.trim().slice(0, 80) } : {}) });
    (social(g) as any).talkAsk = list;
    const what = kind === 'date' ? 'go on a date' : 'hang out';
    return {
        ask: `[{{user}} asks ${r.name}, here in the scene, to ${what}${title.trim() ? ` ("${title.trim()}")` : ''} at ${where}, ${when(g, at)}. ${view} ${r.name} answers this in their own way: yes, no, or another time or place. Write ${r.name}'s reply.]`,
        where: place === playerHomeId ? 'my place' : where, when: when(g, at),
    };
}

/* ---------- plans agreed in a scene ---------- */

// The scene verdict (sim/verdict.ts) reports a meet-up agreed in the chat; the engine places it and decides, as if
// you had asked in person. They may skip work for it when the scene says so, if they're close enough to you, and once
// a week at most: the AI picks the moment, the engine keeps it rare.
export const SKIP_BOND = COME_BOND;
const SKIP_EVERY = 7 * 1440;
const skipped = (g: Save): Record<string, number> => ((social(g) as any).skipped ??= {});
export const canSkipFor = (g: Save, avatar: string, from: number) =>
    (close(g, avatar, SKIP_BOND) || crushOn(g, avatar)) && !(from - (skipped(g)[avatar] ?? -Infinity) < SKIP_EVERY);

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const SMALL = new Set(['the', 'and', 'at', 'in', 'of', 'a', 'an', 'to', 'by', 'near', 'outside', 'front']);
const words = (t: string) => norm(t).split(' ').filter(x => x.length > 1 && !SMALL.has(x));
// The place a scene named, among the places a plan can be at (as in the Plans app). A Home's "somewhere out" takes
// any name; elsewhere a name that matches nothing makes no plan ('').
export function placeNamed(g: Save, w: WorldDef, said: string): string {
    const t = norm(said), me = norm(personaName());
    if (!t) return '';
    if (/\b(my|your) (place|home|flat|apartment|room)\b/.test(t) || (me && t.startsWith(me) && /\b(place|home|flat|apartment|room)\b/.test(t))) return playerHomeId;
    const list = (isScenario(w) ? pins(g, w).filter(p => !p.link && !p.home) : w.places.filter(p => !p.link)).map(p => ({ id: p.id, n: norm(p.name) }));
    const exact = list.find(p => p.n === t || norm(p.id) === t);
    if (exact) return exact.id;
    const within = list.filter(p => p.n && (t.includes(p.n) || p.n.includes(t))).sort((a, b) => b.n.length - a.n.length)[0];
    if (within) return within.id;
    const ws = new Set(words(said));
    const scored = list.map(p => { const pw = words(p.n); return { id: p.id, s: pw.length ? pw.filter(x => ws.has(x)).length / pw.length : 0 }; }).sort((a, b) => b.s - a.s);
    if (scored[0] && scored[0].s >= 0.67 && !(scored[1] && scored[1].s === scored[0].s)) return scored[0].id;
    return isScenario(w) ? outingId(said) : '';
}
// The day a scene named (today, tonight, tomorrow, a weekday within the week ahead), or null.
function dayNamed(g: Save, t: string): number | null {
    if (/\btomorrow\b/.test(t)) return g.day + 1;
    const wd = WEEKDAYS.findIndex(x => new RegExp(`\\b${x.toLowerCase()}\\b`).test(t));
    if (wd >= 0) { for (let k = 0; k < 7; k++) if (weekday(g.day + k) === WEEKDAYS[wd]) return g.day + k; }
    return /\b(today|tonight|this (morning|afternoon|evening))\b/.test(t) ? g.day : null;
}
// A part of the day said without an hour: the hours to try, the likeliest first (minutes after midnight).
const PARTS: [RegExp, number[]][] = [
    [/\btonight\b/, [1200, 1140, 1260]],
    [/\bmorning\b/, [600, 540, 660]],
    [/\b(lunch|noon|midday)\b/, [720, 750, 780]],
    [/\bafternoon\b/, [900, 840, 780, 960]],
    [/\b(evening|dinner|after work)\b/, [1140, 1080, 1200]],
    [/\bnight\b/, [1260, 1200, 1320]],
];
const DAY_ONLY = [1140, 1080, 1200, 900];   // a day and nothing more: an evening, else the afternoon
// The times a scene named, the likeliest first: one for "today 21:00", "tomorrow 9:30 pm", "Friday 20:00"; a few for
// "tomorrow evening" or "Sunday" (the engine takes the first that suits them). None if no day or hour was said.
export function timesNamed(g: Save, said: string): number[] {
    const t = norm(said), d = dayNamed(g, t);
    const m = /\b(\d{1,2})(?: (\d{2}))?(?: ?(am|pm))?\b/.exec(t.replace(/(\d)(am|pm)\b/, '$1 $2'));
    if (m) {
        let h = Number(m[1]); const min = Number(m[2] ?? 0), ap = m[3];
        if (ap === 'pm' && h < 12) h += 12; else if (ap === 'am' && h === 12) h = 0;
        else if (!ap && h < 12 && /\b(tonight|evening|night)\b/.test(t)) h += 12;
        if (h > 24 || min > 59) return [];
        return [(d ?? g.day) * 1440 + (h % 24) * 60 + min + (h === 24 ? 1440 : 0)];
    }
    const part = PARTS.find(([re]) => re.test(t))?.[1];
    if (part) return part.map(x => (d ?? g.day) * 1440 + x);
    return d == null ? [] : DAY_ONLY.map(x => d * 1440 + x);
}
export const timeNamed = (g: Save, said: string) => timesNamed(g, said)[0] ?? -1;

export interface SceneAgree { name: string; place: string; when: string; kind: string; skip: boolean }
/** What came of a plan agreed in a scene. `made`: the plan stands (new; `id` the appointment, `facts` what was noted,
 *  `prevSkip` the skip it replaced, so a reply swiped away can take it all back: dropScenePlan); `known`: it was
 *  already set (the Plans app, the chat after a reply, an earlier verdict); `reason`: why not, for the AI. */
export type SceneAnswer = Answer & { made?: boolean; known?: boolean; where?: string; at?: number; id?: string; facts?: string[]; prevSkip?: number | null; reason?: string };
// `text`: a refusal makes them text you to take it back (after the scene; during it, the scene is told instead).
export async function agreeInScene(g: Save, w: WorldDef, avatar: string, l: SceneAgree, { text = true, asked = null as TalkAsk | null } = {}): Promise<SceneAnswer> {
    const r = g.cast[avatar];
    if (!r || !systemOn(w, 'plans')) return { ok: false, why: '' };
    const place = placeNamed(g, w, l.place) || (asked?.place ?? ''), times = timesNamed(g, l.when), now = nowAbs(g);
    if (!place || !times.length) return { ok: false, why: 'unclear' };
    const ahead = times.filter(t => t > now && t <= now + 7 * 1440);
    if (!ahead.length) return { ok: false, why: 'late' };
    const kind: PlanKind = (/date/i.test(l.kind) || (!l.kind.trim() && asked?.kind === 'date')) && systemOn(w, 'romance') && canDate(g, avatar) ? 'date' : 'hangout';
    const where = place === playerHomeId ? `${personaName()}'s place` : placeOf(g, w, place)?.name ?? l.place;
    // already planned then (the Plans app, the chat after a reply, an earlier verdict): nothing new
    const set = ahead.find(t => social(g).appts.some(a => a.avatar === avatar && livePlan(a) && overlaps(a, t, t + PLAN_LENGTH)));
    if (set != null) return { ok: false, why: 'They already have plans with you then.', known: true, where, at: set };
    // the likeliest hour that suits them; skipping work only when no hour does, and the scene said so
    const tryAt = (t: number, skip: boolean) => check(g, w, avatar, place, t, t + PLAN_LENGTH, kind, HANGOUT_BOND, skip);
    let from = ahead[0], ans = tryAt(from, false);
    for (const t of ahead.slice(1)) { if (ans.ok) break; const a = tryAt(t, false); if (a.ok) { from = t; ans = a; } }
    if (!ans.ok && l.skip) for (const t of ahead) { if (!canSkipFor(g, avatar, t)) continue; const a = tryAt(t, true); if (a.ok) { from = t; ans = a; break; } }
    if (ans.ok) {
        const title = asked && asked.place === place && asked.at === from ? asked.title ?? '' : '';   // the plan you asked for keeps its name
        const a = add(g, avatar, place, from, kind, false, title);
        const prevSkip = skipped(g)[avatar] ?? null;
        if (ans.skip) { a.skip = true; skipped(g)[avatar] = from; }
        const noted = [remember(g, inviteFact(kind, title), [r.name, where, `day ${Math.floor(from / 1440)} at ${hm(from % 1440)}`, title], [avatar], g.player.loc, 'plan')].map(factKey);
        if (ans.skip) noted.push(factKey(remember(g, '{0} skipped work to meet {u}.', [r.name], [avatar], g.player.loc, 'plan')));
        spendFavor(g, ans, r);
        return { ...ans, made: true, where, at: from, id: a.id, facts: noted, prevSkip };
    }
    // agreed in the scene, but the engine says no: they write to take it back
    const what = kind === 'date' ? 'a date' : 'meeting up';
    if (!text) return { ...ans, where, at: from, reason: reasonOf(r, ans) };
    await textFrom(g, w, avatar, `In person, ${r.name} agreed to ${what} with ${personaName()} at ${where}, ${when(g, from)}, but now realizes they can't make it after all. They apologize in one short, ${ans === NOT_YOU ? 'cool' : 'kind'} ${lex(w, 'msgNoun')} and may suggest another time. Reason: ${reasonOf(r, ans)}`, "I'm so sorry, I can't make it then after all.");
    return { ...ans, where, at: from };
}
// A fact told apart from the others: ids alone repeat once the list is full (the minute and the list's length).
const factKey = (f: { id: string; t: string; a?: string[] }) => `${f.id}|${f.t}|${(f.a ?? []).join('|')}`;
// A plan made from a reply that is gone (swiped away, edited, deleted) before it started: taken back without a trace,
// as if never agreed (no grudge, unlike calling it off). A favor it spent stays spent.
export function dropScenePlan(g: Save, p: { appt: string; avatar: string; facts?: string[]; prevSkip?: number | null }): boolean {
    const s = social(g), a = s.appts.find(x => x.id === p.appt);
    if (!a || a.state !== 'set' || a.from <= nowAbs(g)) return false;
    s.appts = s.appts.filter(x => x !== a);
    if (a.skip) { if (p.prevSkip == null) delete skipped(g)[p.avatar]; else skipped(g)[p.avatar] = p.prevSkip; }
    const gone = new Set(p.facts ?? []);
    if (gone.size) { const list = facts(g); for (let i = list.length - 1; i >= 0; i--) if (gone.has(factKey(list[i]))) list.splice(i, 1); }
    return true;
}

// (photography) A photo shoot for a brief (sim/assignments.ts, the Lens app's Set the shoot): the subject already said
// yes to the brief, so it doesn't ask how close you are; their day still does (work, sleep, other plans with you), and
// someone who doesn't want you around or holds a grudge says no. The engine decides, the scene plays it.
export function inviteShoot(g: Save, w: WorldDef, avatar: string, place: string, from: number, minutes: number, title: string): Answer & { id?: string; where: string; when: string } {
    const r = g.cast[avatar];
    const ans = check(g, w, avatar, place, from, from + minutes, 'shoot', -100);
    const where = place === playerHomeId ? `${personaName()}'s place` : placeOf(g, w, place)?.name ?? '';
    let id: string | undefined;
    if (ans.ok && r) {
        const a = add(g, avatar, place, from, 'shoot', false, title); a.to = from + Math.max(60, minutes); id = a.id;
        remember(g, '{u} set up a photo shoot with {0} at {1} for {2} ("{3}").', [r.name, where, `day ${Math.floor(from / 1440)} at ${hm(from % 1440)}`, title.trim()], [avatar], g.player.loc, 'plan');
    }
    return { ...ans, ...(id ? { id } : {}), where, when: when(g, from) };
}

// (adult industry) A shoot day for a title (sim/titles.ts): a co-star from Tokyo's cast already said yes to the title,
// so it doesn't ask how close you are; their day still does (work, sleep, other plans with you), and someone who doesn't
// want you around or holds a grudge says no. The engine decides, the set plays it.
export function inviteSet(g: Save, w: WorldDef, avatar: string, place: string, from: number, minutes: number, title: string): Answer & { id?: string; where: string; when: string } {
    const r = g.cast[avatar];
    const ans = check(g, w, avatar, place, from, from + minutes, 'set', -100);
    const where = placeOf(g, w, place)?.name ?? '';
    let id: string | undefined;
    if (ans.ok && r) {
        const a = add(g, avatar, place, from, 'set', false, title); a.to = from + Math.max(60, minutes); id = a.id;
        remember(g, '{u} and {0} have a shoot day at {1} on {2} ("{3}").', [r.name, where, `day ${Math.floor(from / 1440)} at ${hm(from % 1440)}`, title.trim()], [avatar], g.player.loc, 'plan');
    }
    return { ...ans, ...(id ? { id } : {}), where, when: when(g, from) };
}

// "Come over": she comes to where you are now, as soon as she gets here.
export async function callOver(g: Save, w: WorldDef, avatar: string, mine: string): Promise<Answer & { at?: number }> {
    const r = g.cast[avatar];
    const now = nowAbs(g);
    const here = g.player.loc;
    if (whereNow(g, w, r) === here) return { ok: false, why: 'They are already here.' };
    const trip = Math.max(15, travelMinutes(g, w, whereNow(g, w, r), here));
    const from = now + trip;
    const kind: PlanKind = isPartner(g, avatar) ? 'date' : 'hangout';
    let ans = check(g, w, avatar, here, now, from + PLAN_LENGTH, kind, COME_BOND);
    if (ans.ok && isWorking(g, w, r, now)) ans = { ok: false, why: 'They are at work right now.' };
    const where = here === playerHomeId ? `${personaName()}'s place (not ${r.name}'s home: ${r.name} has to come over)` : placeOf(g, w, here)?.name ?? '';
    if (ans.ok) { social(g).appts = social(g).appts.filter(a => !(a.avatar === avatar && a.come && livePlan(a))); add(g, avatar, here, from, kind, true); spendFavor(g, ans, r); }
    const note = ans.ok
        ? `${r.name} agrees to come to ${where} now${favorNote(ans, r)} and says they will be there in about ${trip} minutes, in one short ${lex(w, 'msgNoun')}.`
        : `${r.name} says they can't come over to ${where} right now, in one short, ${ans === NOT_YOU ? 'cold' : 'kind'} ${lex(w, 'msgNoun')}. Reason: ${ans.why.replace(/^They (are|do|work|already have) /, (_m, v) => `${r.name} ${({ are: 'is', do: 'does', work: 'works', already: 'already has' } as any)[v.split(' ')[0]] ?? v} `).replace(/^__never__/, `${r.name} `)}`;
    await textFrom(g, w, avatar, note, ans.ok ? 'On my way!' : 'I can\'t right now, sorry.', mine);
    return { ...ans, at: from };
}

// Someone who lives with you (your household): going home is going to their home too.
export const housemate = (g: Save, avatar: string) => (g.cast[avatar] as any)?.homeWith === '__you';

// "Come with me": she is here with you and goes along wherever you go, for a few hours.
export function askAlong(g: Save, w: WorldDef, avatar: string): Answer {
    const r = g.cast[avatar];
    const now = nowAbs(g);
    if (!r) return { ok: false, why: '' };
    if (shutOut(g, avatar, isPartner(g, avatar))) return NOT_YOU;
    if (!canAlong(g, avatar)) return { ok: false, why: 'They do not know you well enough yet.' };
    if (workingAt(g, w, r, now) === g.player.loc) return { ok: false, why: 'They are working.' };
    const s = social(g);
    const byFavor = !(close(g, avatar, ALONG_BOND) || matched(g, avatar) || housemate(g, avatar));
    if (!s.with.some(c => c.avatar === avatar)) {
        s.with.push({ avatar, until: now + ALONG_LENGTH }); remember(g, '{0} went along with {u} for a while.', [r.name], [avatar]);
        if (byFavor) spendFavor(g, { ok: true, why: '', favor: true }, r);
    }
    // a plan here is over: she is with you now
    for (const a of s.appts) if (a.avatar === avatar && livePlan(a) && a.from <= now) a.state = 'met', a.to = Math.min(a.to, now);
    return yes;
}
export function letGo(g: Save, avatar: string) {
    const s = social(g);
    s.with = s.with.filter(c => c.avatar !== avatar);
    if ((g as any).party?.members) (g as any).party.members = (g as any).party.members.filter((m: any) => m.avatar !== avatar);   // letting a companion go: they leave the party too
    if ((s as any).solo === avatar) (s as any).solo = '';   // talking alone with them ends when they go
}

export function cancelPlan(g: Save, id: string) {
    const a = social(g).appts.find(x => x.id === id);
    if (!a || a.state !== 'set') return null;
    a.state = 'cancelled';
    approve(g, a.avatar, -4);
    holdGrudge(g, a.avatar, 'you called off your plans');
    remember(g, '{u} called off the plans with {0}.', [g.cast[a.avatar]?.name ?? ''], [a.avatar], g.player.loc, 'plan');
    if (a.from - nowAbs(g) < 120) bump(g, a.avatar, -2);   // last-minute cancels sting a little
    return a;
}
export const upcoming = (g: Save, avatar?: string) => social(g).appts
    .filter(a => a.state === 'set' && a.to > nowAbs(g) && (!avatar || a.avatar === avatar))
    .sort((a, b) => a.from - b.from);

/* ---------- the clock ---------- */

export interface PlanNews { text: string; kind: 'info' | 'success' | 'warn'; texted?: string }
// Runs after time passes: reminders, arrivals, missed plans, and company that has to go.
export function planTick(g: Save, w: WorldDef): PlanNews[] {
    const s = social(g);
    const now = nowAbs(g);
    const out: PlanNews[] = [];
    const nameOf = (a: string) => g.cast[a]?.name ?? '?';
    const placeName = (id: string) => (id === playerHomeId ? 'your home' : placeOf(g, w, id)?.name ?? '');
    for (const a of s.appts) {
        if (a.state !== 'set' || !g.cast[a.avatar]) continue;
        if (goneAway(g, a.avatar)) { a.state = 'cancelled'; continue; }   // they moved away (nobody's fault)
        if (!a.warned && !a.come && a.from - now <= 60 && a.from > now) {
            a.warned = true;
            out.push({ text: `Soon: ${nameOf(a.avatar)} at ${placeName(a.place)}, ${hm(a.from % 1440)}.`, kind: 'info' });
        }
        if (now >= a.from && g.player.loc === a.place) {
            a.state = 'met';
            // the event starts: they join you (and follow you) until it is over, and the HUD shows it
            const cw = s.with.find(x => x.avatar === a.avatar);
            if (cw) cw.until = Math.max(cw.until, a.to); else s.with.push({ avatar: a.avatar, until: a.to });
            if (!(s as any).event && !a.come) { (s as any).event = { id: a.id, avatar: a.avatar, kind: a.kind, title: a.title, moodAt: now }; addStatus(g, w, 'mood', (a.kind === 'date' || a.kind === 'party' ? 15 : 10) * (a.kind === 'party' ? effectMul(g, w, 'party', 'mood') * cateringMul((a as any).cater) : 1)); }
            bump(g, a.avatar, a.kind === 'date' ? 8 : 5); touch(g, a.avatar); sawYou(g, a.avatar);
            if (a.kind === 'date' && systemOn(w, 'romance') && !romanceBlocked(g, a.avatar)) addRomance(g, a.avatar, 5 * effectMul(g, w, 'gain', 'dates'));   // a date kept is romantic too (a milestone)
            if (a.kind === 'date') tallyEvent(g, 'date', 1, a.avatar);
            approve(g, a.avatar, 5);
            feel(g, a.avatar, a.kind === 'party' ? 'Had a great time at your party' : a.kind === 'date' ? 'Happy about the date' : 'Glad you kept your word', 1);
            remember(g, a.kind === 'date' ? '{u} and {0} had a date at {1}, as planned.' : '{u} and {0} met up at {1}, as planned.', [nameOf(a.avatar), placeName(a.place)], [a.avatar], a.place, 'plan');
            out.push({ text: a.come ? `${nameOf(a.avatar)} arrived.` : `${nameOf(a.avatar)} is here to meet you.`, kind: 'success' });
        } else if (now >= a.from + GRACE && g.player.loc !== a.place) {
            a.state = 'missed';
            a.to = Math.min(a.to, now);   // she gives up and goes back to her day
            bump(g, a.avatar, a.kind === 'date' ? -10 : -6);
            if (!holdGrudge(g, a.avatar, 'you stood them up')) feel(g, a.avatar, 'Resentful: you stood them up', 3);
            approve(g, a.avatar, -12); approveAll(g, -2, [a.avatar]);
            remember(g, '{u} stood {0} up: {0} waited at {1}, and {u} never came.', [nameOf(a.avatar), placeName(a.place)], [a.avatar], a.place, 'plan');
            out.push({ text: `${nameOf(a.avatar)} waited for you at ${placeName(a.place)}, but you never came.`, kind: 'warn', texted: a.avatar });
            const r = g.cast[a.avatar];
            textFrom(g, w, a.avatar, `${r.name} waited a whole hour for ${personaName()} at ${placeName(a.place)} for ${a.kind === 'date' ? 'their date' : 'their meet-up'}, but ${personaName()} never showed up and never warned them. They ${lex(w, 'msgWrite')} one short ${lex(w, 'msgNoun')}: upset and angry, in their own way.`,
                lex(w, 'stoodUpFallback'))
                .then((t) => { s.unread[a.avatar] = (s.unread[a.avatar] ?? 0) + 1; remember(g, lex(w, 'stoodUpFact'), [r.name, t.length > 160 ? `${t.slice(0, 157)}…` : t], [a.avatar], a.place, 'plan'); })
                .catch(() => { /* offline */ });
        }
    }
    // being out with someone keeps you in a good mood (more than the hourly drop)
    const ev = (s as any).event;
    if (ev && s.with.some(c => c.avatar === ev.avatar)) {
        const hrs = Math.floor((now - (ev.moodAt ?? now)) / 60);
        if (ev.moodAt === undefined) ev.moodAt = now;
        else if (hrs > 0) { addStatus(g, w, 'mood', hrs * (ev.kind === 'hangout' ? 5 : 6) * (ev.kind === 'party' ? effectMul(g, w, 'party', 'mood') * cateringMul((s.appts.find(x => x.id === ev.id) as any)?.cater) : 1)); ev.moodAt += hrs * 60; }
    }
    judgeParties(g, s.appts, now);
    // old plans are forgotten after a few days
    s.appts = s.appts.filter(a => a.to > now - 3 * 1440).slice(-40);
    for (const c of [...s.with]) {
        if (now < c.until || isScenario(w)) continue;   // Home: whoever is with you stays until you part (no timer)
        letGo(g, c.avatar);
        out.push({ text: `${nameOf(c.avatar)} had to go.`, kind: 'info' });
    }
    return out;
}

// A party at home, once it's over (life goals): how many came (8 or more: a big party), and whether everyone who said
// yes came (a party everyone loved, 3 guests at least). Its plans are marked (`judged`), so it counts once.
function judgeParties(g: Save, appts: Appointment[], now: number) {
    const parties = new Map<number, Appointment[]>();
    for (const a of appts) if (a.kind === 'party' && a.place === playerHomeId && !(a as any).judged) { const l = parties.get(a.from) ?? []; l.push(a); parties.set(a.from, l); }
    for (const list of parties.values()) {
        if (list.some(a => a.state === 'set') || now < Math.max(...list.map(a => a.to))) continue;
        const came = list.filter(a => a.state === 'met').length, missed = list.some(a => a.state === 'missed');
        for (const a of list) (a as any).judged = true;
        if (came >= BIG_PARTY) tallyEvent(g, 'big_party');
        if (came >= 3 && !missed) tallyEvent(g, 'loved_party');
        if (came >= GRAND_PARTY) tallyEvent(g, 'grand_party');   // (housing: room for that many in a big home)
    }
}
// A night that's more than a sleepover (life goals): with someone you're a couple with, or who is ready to get
// intimate with you. The AI plays the night; this only says what it could be.
export function nightTogether(g: Save, a: string): boolean {
    if (!sysOn(g, 'romance') || romanceBlocked(g, a)) return false;
    return !!statusOf(g, a, YOU) || intimacyReady(g, a, g.cast[a]?.name ?? '').lean === 'yes';
}

// Before you travel: who comes along (and who stays, like when you head home and she is not that close).
export function beforeTravel(g: Save, w: WorldDef, to: string): string[] {
    const out: string[] = [];
    for (const c of [...social(g).with]) {
        const r = g.cast[c.avatar];
        if (!r) { letGo(g, c.avatar); continue; }
        if (!isScenario(w) && to === playerHomeId && !close(g, c.avatar, HOME_BOND) && !housemate(g, c.avatar)) { letGo(g, c.avatar); out.push(`${r.name} said goodbye: they are not ready to go to your home.`); }
    }
    return out;
}
// Sleeping: everyone goes home (your partner stays when you sleep at home). Someone staying with you for a few days
// (sim/visitors.ts) has their night counted there, and doesn't "go home": they sleep at yours.
export function beforeSleep(g: Save): string[] {
    const out: string[] = [];
    const stay = (social(g) as any).stay as { avatar: string; where: string } | null;
    visitorsSleep(g);
    for (const c of [...social(g).with]) {
        if (stayingWithYou(g, c.avatar)) {
            if (isPartner(g, c.avatar) && g.player.loc === playerHomeId) c.until = nowAbs(g) + 12 * 60; else letGo(g, c.avatar);
            continue;
        }
        if (stay && stay.avatar === c.avatar && stay.where === g.player.loc) {   // staying the night together
            c.until = Math.max(c.until, nowAbs(g) + 14 * 60); tallyEvent(g, 'overnight', 1, c.avatar);
            if (nightTogether(g, c.avatar)) tallyEvent(g, 'night_together', 1, c.avatar);
            continue;
        }
        if (isPartner(g, c.avatar) && g.player.loc === playerHomeId) { c.until = nowAbs(g) + 12 * 60; if (nightTogether(g, c.avatar)) tallyEvent(g, 'night_together', 1, c.avatar); continue; }
        letGo(g, c.avatar);
        out.push(`${g.cast[c.avatar]?.name ?? ''} went home.`);
    }
    return out;
}

// When the people here work for the rest of today and tomorrow. Without it the scene happily agrees to meet at an
// hour the engine then refuses (a streamer's night shift, unseen from a lecture hall). Only for the people you're
// with (talking only with them, along with you, here for your plan, or alone with you): a crowded bar's every shift
// would cost more than it helps.
export function busyLine(g: Save, w: WorldDef, present: Resident[]): string {
    if (!systemOn(w, 'plans')) return '';
    const s = social(g), now = nowAbs(g), end = (g.day + 2) * 1440;
    const near = (r: Resident) => present.length === 1 || (s as any).solo === r.avatar || s.with.some(c => c.avatar === r.avatar)
        || s.appts.some(a => a.avatar === r.avatar && livePlan(a) && a.from <= now && now < a.to);
    const parts = present.filter(r => r.met && !goneAway(g, r.avatar) && near(r)).map(r => {
        const spans: [number, number][] = [];
        for (let t = now - (now % 30); t < end; t += 30) {
            if (!isWorking(g, w, r, t)) continue;
            const last = spans[spans.length - 1];
            if (last && last[1] === t) last[1] = t + 30; else spans.push([Math.max(t, now), t + 30]);
        }
        const days = [g.day, g.day + 1].map(d => {
            const own = spans.filter(([a]) => Math.floor(a / 1440) === d);
            if (!own.length) return '';
            const at = own.map(([a, b]) => `${hm(a % 1440)}–${b % 1440 ? hm(b % 1440) : '24:00'}`).join(', ');
            return `${d === g.day ? 'today' : 'tomorrow'} ${at}`;
        }).filter(Boolean);
        // skipping is the character's call, within the engine's limits (canSkipFor): say when it can't be
        return days.length ? `${r.name} ${days.join('; ')}${canSkipFor(g, r.avatar, now) ? '' : ' (no time off possible)'}` : '';
    }).filter(Boolean);
    return parts.length ? `At work then, so they can't meet {{user}} at those hours unless they choose to skip work or take time off for it, if that fits them and the moment (then they say so); otherwise they say no, keeping any secret: ${parts.join('. ')}.` : '';
}

/** A plan the chat just agreed on that the engine refused (sim/talkplans.ts): `fp` the reply it came from; the scene
 *  is told until that person's next reply, so they take it back in their own words. */
export interface TalkFix { fp: string; avatar: string; line: string }
export const talkFixes = (g: Save): TalkFix[] => ((social(g) as any).talkFix ??= []);
export const fixLines = (g: Save, present: Resident[]) => talkFixes(g).filter(f => present.some(r => r.avatar === f.avatar)).map(f => f.line);

// For the world prompt: who came with the player, who came to meet them.
export function planLines(g: Save, present: Resident[], w?: WorldDef): string[] {
    const s = social(g);
    const now = nowAbs(g);
    return present.map(r => {
        if (s.with.some(c => c.avatar === r.avatar)) return `${r.name} came along with {{user}} and is spending time with {{user}}.`;
        const a = s.appts.find(x => x.avatar === r.avatar && livePlan(x) && x.from <= now && now < x.to);
        if (!a) {
            // plans still ahead (today or the next days): they both know about them
            const next = s.appts.filter(x => x.avatar === r.avatar && x.state === 'set' && x.from > now && x.from - now <= 3 * 1440).sort((x, y) => x.from - y.from)[0];
            if (!next) return '';
            const d = Math.floor(next.from / 1440), when = `${d === g.day ? 'today' : d === g.day + 1 ? 'tomorrow' : weekday(d)} at ${hm(next.from % 1440)}`;
            const where = next.place === playerHomeId ? "{{user}}'s place" : (w && placeOf(g, w, next.place)?.name) || '';
            return `${r.name} and {{user}} have plans for later: ${next.kind === 'date' ? 'a date' : next.kind === 'party' ? "{{user}}'s party" : next.kind === 'shoot' ? 'a photo shoot' : next.kind === 'set' ? 'a shoot day for a video title' : 'to hang out'}${next.title ? `, "${next.title}"` : ''} ${when}${where ? ` (${where})` : ''}. It has not happened yet.`;
        }
        if (a.come) return `${r.name} came here because {{user}} asked them to come over.`;
        if (a.title) return `${r.name} is here with {{user}} for ${a.kind === 'date' ? 'a date' : a.kind === 'party' ? "{{user}}'s party" : 'their plan'}: "${a.title}" (this is what the event is about).`;
        if (a.kind === 'party') return `${r.name} is at {{user}}'s party.`;
        return a.kind === 'date' ? `${r.name} is here on a date with {{user}}, as they planned.` : `${r.name} came here to hang out with {{user}}, as they planned.`;
    }).filter(Boolean);
}
