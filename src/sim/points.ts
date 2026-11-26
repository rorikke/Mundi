// Life points (save key `points`): what the rewards shop (sim/rewards.ts) spends. The active goal pays the most: each
// step (the step's own `reward.points`, else 100) and finishing it (the goal's own `reward.points`, else 200; twice that
// with a daruma bought for it), through the `onGoalStep` hook sim/goals.ts calls. Second sources pay a little, so goals stay the main way: a festival or a city
// event the first time each year (10), a street story finished (15), a secret learned (20), a thread you knew reaching
// its end (20), a keepsake you never had before (10), a like or a hard limit of someone's learned (10, once each: adult
// content only, from `learn()` through `onLearned`); at most 60 a day from these together, so nothing can be farmed.
// (museum) A level of the museum's renown the first time it's reached pays 30, once each, outside the cap.
// (track 7, sim/milestones.ts) The end game's milestones, once each and inside the cap: a display hall complete (30), the
// museum at 100% (100), the record at each quarter (20), the first home bought (20), a venture at its top tier (40); what
// the day's cap can't hold is owed and paid first thing on the next days, inside theirs.
// Every gain goes through `pointsFor()` (sim/perks.ts), so perks with a `points` effect add their share. All of it
// belongs to the `goals` system: with it off nothing is earned. Read with `??=` (no new schema).
import { toast, adultOn, type Save } from '../core/store.js';
import { systemOn, getWorld, appsOf, type WorldDef } from '../core/world.js';
import { goalOf, GOAL_POINTS } from '../core/goals.js';
import { pointsFor, type PointSource } from './perks.js';
import { seasonDays } from './time.js';
import { onGoalStep, onLearned, onDay } from './hooks.js';

/** What a second source pays (before perks), and how much of them a day counts at most. */
export const SECOND_POINTS: Record<'festival' | 'event' | 'story' | 'secret' | 'thread' | 'keepsake' | 'learned' | 'museum' | 'hall' | 'record' | 'home' | 'venture', number> = { festival: 10, event: 10, story: 15, secret: 20, thread: 20, keepsake: 10, learned: 10, museum: 30,
    hall: 30, record: 20, home: 20, venture: 40 };
/** (track 7) The museum at 100% (a `hall` milestone of its own). */
export const MUSEUM_DONE_POINTS = 100;
export const DAILY_CAP = 60;

/** One thing bought in the rewards shop: the item, the day, for whom, during which goal. Kept for the items' limits
 *  (sim/rewards.ts). */
export interface Bought { id: string; day: number; person?: string; goal?: string }
/** The ledger. `have`: points to spend; `earned`: all ever earned; `today`: what second sources gave on `day`; `years`:
 *  festivals and city events already paid this year (`festival:<id>` → the year); `kinds`: keepsakes already paid
 *  for; `bought`: what was bought (for limits); `double`: goals a daruma was bought for; `log`: the last gains and
 *  spendings, newest last (for the Rewards tab); `told`: what Insight has told about each person; `learned`: the likes and
 *  limits already paid for ("person>like:words"); (track 7) `owed`: milestone points the day's cap couldn't hold, paid on
 *  the next days. */
export interface Points {
    have: number; earned: number; today: { day: number; n: number }; years: Record<string, number>; kinds: string[];
    bought: Bought[]; double: string[]; log: { day: number; n: number; why: string }[]; told: Record<string, string[]>; learned: string[];
    owed?: number;
}
export function pointsState(g: Save): Points {
    const p = ((g as any).points ??= {}) as Points;
    p.have ??= 0; p.earned ??= 0; p.today ??= { day: g.day, n: 0 }; p.years ??= {}; p.kinds ??= []; p.bought ??= []; p.double ??= []; p.log ??= []; p.told ??= {}; p.learned ??= [];
    return p;
}
/** Points you have to spend (0 without a ledger yet; reading doesn't make one). */
export const pointsOf = (g: Save): number => ((g as any).points?.have ?? 0) as number;
export const yearOf = (g: Save, day = g.day) => Math.floor((Math.max(1, day) - 1) / (4 * seasonDays(g)));

const LOG = 30;
function log(p: Points, day: number, n: number, why: string) { p.log.push({ day, n, why }); if (p.log.length > LOG) p.log.splice(0, p.log.length - LOG); }
/** Adds `n` points (already counted) to the ledger. */
function credit(g: Save, n: number, why: string): number {
    if (!(n > 0)) return 0;
    const p = pointsState(g);
    p.have += n; p.earned += n; log(p, g.day, n, why);
    return n;
}
/** Takes `n` points to spend (false when there aren't enough). */
export function spendPoints(g: Save, n: number, why: string): boolean {
    const p = pointsState(g);
    if (n > p.have) return false;
    p.have -= n; if (n) log(p, g.day, -n, why);
    return true;
}
export const pointsLine = (n: number) => `+${n} life point${n === 1 ? '' : 's'}`;
// Where points go, said with a gain until you've bought something, once a week at most (so a new player learns the
// shop exists without every line saying it). `hinted`: the day it was last said.
const HINT_EVERY = 7;
function shopHint(g: Save, w: WorldDef): string {
    const p = pointsState(g) as Points & { hinted?: number };
    if (p.bought.length || !systemOn(w, 'goals') || (p.hinted !== undefined && g.day - p.hinted < HINT_EVERY)) return '';
    p.hinted = g.day;
    return ` · spend them in the ${appsOf(w).find(a => a.id === 'goals')?.name ?? 'Goals'} app's Rewards tab`;
}

/* ---------- the active goal ---------- */

let skipping = false;
/** While the rewards shop's "Skip a step" does its step, that step pays nothing (points would buy it back). */
export function whileSkipping<T>(f: () => T): T { skipping = true; try { return f(); } finally { skipping = false; } }

/** A step of the active goal was done (the `onGoalStep` hook): its points, and the goal's when it was the last. */
export function payStep(g: Save, w: WorldDef, goal: string, step: number, last: boolean): string[] {
    if (!systemOn(w, 'goals')) return [];
    const def = goalOf(w, goal), out: string[] = [];
    const raw = skipping ? 0 : def?.steps[step]?.reward?.points ?? GOAL_POINTS.step;
    const n = credit(g, pointsFor(g, w, 'step', raw), `step:${goal}:${step}`);
    if (n) out.push(`${pointsLine(n)}${last ? '' : shopHint(g, w)}`);
    if (last) {
        const p = pointsState(g), twice = p.double.includes(goal);
        const m = credit(g, pointsFor(g, w, 'goal', (def?.reward?.points ?? GOAL_POINTS.goal) * (twice ? 2 : 1)), `goal:${goal}`);
        if (twice) p.double = p.double.filter(x => x !== goal);
        if (m) out.push(`${pointsLine(m)} for finishing it${twice ? ' (doubled)' : ''}${shopHint(g, w)}`);
    }
    return out;
}
onGoalStep.push(payStep);

/** Points for a milestone outside life goals (graduating: sim/degrees.ts), once per key and outside the day's cap.
 *  Returns the line to show ('' when nothing was paid). */
export function milestonePoints(g: Save, w: WorldDef | null | undefined, n: number, key: string, why: string): string {
    if (!w || !systemOn(w, 'goals')) return '';
    const p = pointsState(g);
    if (p.kinds.includes(key)) return '';
    p.kinds.push(key);
    const got = credit(g, n, key);
    return got ? `${pointsLine(got)} ${why}${shopHint(g, w)}` : '';
}

/* ---------- second sources ---------- */

/** (track 7) A milestone of the end game (sim/milestones.ts): `n` points (before perks), once per key, inside the day's
 *  cap; what the cap can't hold today is owed to the next days. Returns the line to show ('' when nothing was paid now,
 *  or it was paid before). `what`: the milestone in words, for the line. */
export function milestone(g: Save, w: WorldDef | null | undefined, source: 'hall' | 'record' | 'home' | 'venture', key: string, n: number, what: string): string {
    if (!w || !systemOn(w, 'goals') || !key) return '';
    const p = pointsState(g), k = `${source}:${key}`;
    if (p.kinds.includes(k)) return '';
    p.kinds.push(k);
    if (p.today.day !== g.day) p.today = { day: g.day, n: 0 };
    const all = pointsFor(g, w, source, n), now = Math.max(0, Math.min(all, DAILY_CAP - p.today.n));
    if (all > now) p.owed = (p.owed ?? 0) + all - now;
    p.today.n += now;
    const got = credit(g, now, k);
    return got ? `${pointsLine(got)} (${what})${all > now ? `, ${all - now} more owed to the next days` : ''}${shopHint(g, w)}` : all > now ? `${pointsLine(all)} (${what}), owed to the next days` : '';
}
// (track 7) Owed milestone points, first thing each day inside its cap.
onDay.push((g, w) => {
    const p = (g as any).points as Points | undefined;
    if (!p?.owed || !w || !systemOn(w, 'goals')) return [];
    pointsState(g);
    if (p.today.day !== g.day) p.today = { day: g.day, n: 0 };
    const now = Math.min(p.owed, DAILY_CAP - p.today.n);
    if (!(now > 0)) return [];
    p.owed -= now; p.today.n += now;
    if (!p.owed) delete p.owed;
    return [`${pointsLine(credit(g, now, 'owed'))} (owed)`];
});

// A like or a hard limit of someone's learned (sim/intimacy.ts `learn()`, whoever called it: a great night, a limit met,
// Pillow talk the action or the item): once each, and only with adult content on. Said as a toast: the caller's own lines
// don't know about it.
onLearned.push((g, who, what, value) => {
    if (!adultOn(g)) return;
    const line = earn(g, getWorld(g.world), 'learned', `${who}>${what}:${value}`);
    if (line) toast(line, 'success');
});

// What the line says where the source isn't plain from what came before it (a secret, an ending in the day's news).
const SAID: Partial<Record<PointSource, string>> = { secret: ' (a secret learned)', thread: ' (a story you followed came to its end)' };
/** Points from a second source, once each where the source says so (`key`: a festival or event id, a keepsake id),
 *  inside the day's cap. Returns the line to show ('' when nothing was paid). */
export function earn(g: Save, w: WorldDef | null | undefined, source: Exclude<PointSource, 'step' | 'goal'>, key = ''): string {
    if (!w || !systemOn(w, 'goals')) return '';
    const p = pointsState(g);
    if (source === 'festival' || source === 'event') { const k = `${source}:${key}`; if (p.years[k] === yearOf(g)) return ''; p.years[k] = yearOf(g); }
    if (source === 'keepsake') { if (!key || p.kinds.includes(key)) return ''; p.kinds.push(key); }
    if (source === 'learned') { if (!key || p.learned.includes(key)) return ''; p.learned.push(key); }   // (counted even when the day's cap left nothing)
    // (museum) a renown level reached the first time (`renown:<n>`): once each and outside the day's cap, as a milestone
    if (source === 'museum') {
        const k = `museum:${key}`;
        if (!key || p.kinds.includes(k)) return '';
        p.kinds.push(k);
        return `${pointsLine(credit(g, pointsFor(g, w, source, SECOND_POINTS.museum), k))}${shopHint(g, w)}`;
    }
    if (p.today.day !== g.day) p.today = { day: g.day, n: 0 };
    const n = Math.min(pointsFor(g, w, source, SECOND_POINTS[source]), DAILY_CAP - p.today.n);
    if (!(n > 0)) return '';
    p.today.n += n;
    // (the log says whom a learned like was about, never the words)
    const why = source === 'learned' ? `learned:${key.split('>')[0]}` : key ? `${source}:${key}` : source;
    return `${pointsLine(credit(g, n, why))}${SAID[source] ?? ''}${shopHint(g, w)}`;
}
