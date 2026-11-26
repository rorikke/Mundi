// Life goals: the goal you follow (D-1; two at once once the rewards shop's A second life goal is bought: each in
// its own slot, with its own counts and hold, and every rule below holds for each), its steps done in order, what a step and a finished goal give, and the
// goals a game offers. A step is a condition (sim/when.ts); a counted objective ("cook 15 meals") counts only while
// its goal is the active one (D-8): when a goal becomes active the save notes the tally's counters it reads, and when
// it's paused what changed is added to that goal's own counts, so switching never resets anything and never hands out
// what was done for another goal. States ("Cooking 5", "rank 4") count at once. A step with `hold` must keep holding for
// that long; a counted objective it says `not` of ("no missed shift") counts from when the hold began, so a miss starts
// it over. Finishing a goal gives its perk for good (sim/perks.ts reads `done`: by goal id, never a trait: D-12).
// Points are the ledger's (sim/points.ts listens to `onGoalStep`); the screens are ui/'s. Everything belongs to the
// `goals` system: with it off nothing moves. Old saves: the old aspiration and the ones finished (`player.aspiration`,
// `player.aspDone`) are read once into this state and left where they are.
import { nowAbs, adultOk, adultOn, type Save, residentsOf, residentIds } from '../core/store.js';
import { systemOn, activeStatuses, getWorld, type WorldDef, type GoalDef, type GoalStep, type StepReward, type When } from '../core/world.js';
import { goalsOf, goalOf, isSystemNeed, FOLDED_GOALS, SKILL_GROUPS, GENERAL_GOALS, GOAL_CATEGORIES } from '../core/goals.js';
import type { EffectDef } from '../core/traits.js';
import { whenHolds, parseWhen, namedIn, personNamed, countKey, countedOf, moneyAmount, homeMap, PLACE_REGULAR, knownHave } from './when.js';
import { tally, tallyOf, beenTo, isRegular } from './tally.js';
import { onHour, onGoalStep, goalLink } from './hooks.js';
import { addStatus } from './needs.js';
import { addKeepsake } from './social.js';
import { note } from './facts.js';
import { book } from './ledger.js';
import { seasonDays } from './time.js';
import { skillsOf, levelOf } from './hobbies.js';
import { offeredOf } from './courses.js';
import { degreesOffered, degreeOf } from './degrees.js';
import { threadsOf } from './threads.js';
import { placeOk } from './dayplan.js';
import { styleOf } from './intimacy.js';
import { homeWorth, housingOn } from './housing.js';

/** The mood a step gives when it says nothing of its own reward (the general goals' steps), and the mood a finished
 *  goal gives on top. */
export const STEP_MOOD = 10, GOAL_MOOD = 30;

/* ---------- the state (save key `goals`) ---------- */

/** `active`: the goal you follow (null: none). `done`: goals finished (their perks are yours). `steps`: steps done per
 *  goal (the `goal` condition reads both). `counts`: what paused goals counted while they were active (by tally key).
 *  `snap`/`bases`: the tally's counters the active goal reads, as they were when it became active (`bases`: the keys
 *  noted; a key `base|avatar` belongs to its base). `hold`: the current step's hold (since when; the counters it reads as
 *  they were then). `told`: the last "pick a goal" notice given (`pick:<goals finished>`), `notice` its text for the
 *  phone. `read`: the old aspirations were read. */
/** One goal followed: `active` (null: none), the tally's counters it reads as they were when it became active
 *  (`snap`/`bases`) and its current step's `hold`. The state is the first slot itself; `second` the other. */
export interface GoalSlot {
    active: string | null; snap: Record<string, number>; bases: string[];
    hold: { goal: string; step: number; from: number; snap: Record<string, number>; bases: string[] } | null;
}
export interface GoalsState extends GoalSlot {
    done: string[]; steps: Record<string, number>;
    counts: Record<string, Record<string, number>>;
    told: string;
    /** Goals you may follow at once: 2 once A second life goal is bought (missing: 1); `second` is the other slot. */
    slots?: number; second?: GoalSlot; notice?: { text: string; day: number }; read?: boolean;
    /** When you were last seen asleep (absolute minutes): a need's hold isn't started over in the night or just after. */
    slept?: number;
    /** (track 7) The perk each finished goal's note was given for, for goals whose perk says what it `was`: a save that
     *  finished such a goal before its perk changed is told once. */
    perks?: Record<string, string>;
}
export function goalsState(g: Save): GoalsState {
    const s = ((g as any).goals ??= {}) as GoalsState;
    s.active ??= null; s.done ??= []; s.steps ??= {}; s.counts ??= {}; s.snap ??= {}; s.bases ??= []; s.hold ??= null; s.told ??= '';
    if ((s.slots ?? 1) >= 2) { const b = (s.second ??= emptySlot()); b.active ??= null; b.snap ??= {}; b.bases ??= []; b.hold ??= null; }
    if (!s.read) readOld(g, s);
    return s;
}
const emptySlot = (): GoalSlot => ({ active: null, snap: {}, bases: [], hold: null });
/** The slots you have: one, or two once A second life goal is bought. */
export function goalSlots(g: Save): GoalSlot[] { const s = goalsState(g); return (s.slots ?? 1) >= 2 && s.second ? [s, s.second] : [s]; }
/** The ids of the goals you follow (the first slot's first), whether or not this game offers them now. */
export const followedIds = (g: Save): string[] => goalSlots(g).map(x => x.active).filter((x): x is string => !!x);
const slotOf = (g: Save, id: string): GoalSlot | null => goalSlots(g).find(x => x.active === id) ?? null;
/** Do you have the second slot (A second life goal)? */
export const hasSecondSlot = (g: Save): boolean => (goalsState(g).slots ?? 1) >= 2;
/** The rewards shop's A second life goal: a second slot, for good. False when you have it already. */
export function addGoalSlot(g: Save): boolean {
    const s = goalsState(g);
    if ((s.slots ?? 1) >= 2) return false;
    s.slots = 2; s.second ??= emptySlot();
    return true;
}
const fold = (id: string) => FOLDED_GOALS[id] ?? id;
// Old saves (G7): the aspirations finished count as goals finished (In top shape as Athlete), and the one followed is the
// active goal, counting from now (D-8). The old fields stay where they are.
function readOld(g: Save, s: GoalsState) {
    s.read = true;
    const p = g.player as { aspiration?: string; aspDone?: string[] } | undefined;
    for (const id of Array.isArray(p?.aspDone) ? p!.aspDone : []) if (typeof id === 'string' && !s.done.includes(fold(id))) s.done.push(fold(id));
    const a = typeof p?.aspiration === 'string' && p.aspiration ? fold(p.aspiration) : '';
    if (!a || s.active || s.done.includes(a)) return;
    const w = getWorld(g.world), goal = w ? goalOf(w, a) : null;
    s.active = a;
    if (w && goal) noteCounts(g, s, w, goal);
}

/* ---------- counting while active (D-8) ---------- */

const baseOf = (key: string) => key.split('|')[0];
const round2 = (n: number) => Math.round(n * 100) / 100;
// Notes the tally's counters of one base (and its per-person keys) into a snapshot, once.
function noteBase(g: Save, snap: Record<string, number>, bases: string[], base: string) {
    if (bases.includes(base)) return;
    bases.push(base);
    const c = tally(g).count;
    for (const k of Object.keys(c)) if (k === base || k.startsWith(`${base}|`)) snap[k] = c[k];
}
// The counters a way of doing a step reads (`did`, `attended`), and those it says `not` of.
function readsOf(w: WorldDef, when: When | undefined): { all: string[]; not: string[] } {
    const all: string[] = [], not: string[] = [];
    for (const c of parseWhen(when).conds) {
        if (c.key !== 'did' && c.key !== 'attended') continue;
        for (const v of c.values) { const x = countedOf(c.key, v); if (!x) continue; const k = countKey(w, c.key, x.what); all.push(k); if (c.not) not.push(k); }
    }
    return { all, not };
}
const waysOf = (st: GoalStep) => [st.when, ...(st.or ?? [])];
function noteCounts(g: Save, s: GoalSlot, w: WorldDef, goal: GoalDef) {
    s.snap = {}; s.bases = [];
    for (const st of goal.steps) for (const way of waysOf(st)) for (const k of readsOf(w, way).all) noteBase(g, s.snap, s.bases, k);
}
/** What a goal has counted for a tally key (`event:meal`, `tag:karaoke`…): its paused counts, plus what changed since
 *  it became active when it is one you follow (two goals followed at once both count what you do). */
export function goalCount(g: Save, id: string, key: string): number {
    const own = goalsState(g).counts[id]?.[key] ?? 0, slot = slotOf(g, id);
    if (!slot) return own;
    noteBase(g, slot.snap, slot.bases, baseOf(key));   // a key the goal didn't read when it was picked starts counting now
    return round2(own + Math.max(0, tallyOf(g, key) - (slot.snap[key] ?? 0)));
}
// Pausing the goal in a slot: what it counted is added to its own counts.
function pause(g: Save, s: GoalsState, slot: GoalSlot) {
    const id = slot.active;
    if (!id) return;
    const c = tally(g).count, own = (s.counts[id] ??= {});
    for (const k of Object.keys(c)) {
        if (!slot.bases.includes(baseOf(k))) continue;
        const d = c[k] - (slot.snap[k] ?? 0);
        if (d > 0) own[k] = round2((own[k] ?? 0) + d);
    }
    if (!Object.keys(own).length) delete s.counts[id];
    slot.active = null; slot.snap = {}; slot.bases = []; slot.hold = null;
}

/* ---------- what a game offers ---------- */

// Threads in this game whose people are all in it (the owner and everyone their conditions name), with the living world on.
// What a game offers is asked every game hour and at every redraw of the phone (the badge), and finding each person a
// storyline's conditions name is the slow part, so the answer is kept until something it depends on changes: the day,
// the living world, adult content, or who is in the game, by which name, and who has left the maps.
const keptThreads = new WeakMap<Save, { w: WorldDef; key: string; list: ReturnType<typeof threadsOf> }>();
function threadsHere(g: Save, w: WorldDef) {
    if (!systemOn(w, 'living')) return [];
    const key = `${g.day}|${adultOn(g)}|${residentsOf(g).map(r => `${r.avatar}:${r.name}:${(r as any).gone ? 1 : 0}`).join(',')}`;
    const k = keptThreads.get(g);
    if (k && k.w === w && k.key === key) return k.list;
    const list = threadsOf(g, w).filter(({ t, r }) => !(r as any).gone && [t.reveal, ...t.stages.map(x => x.when), ...(t.endings ?? []).map(x => x.when)]
        .every(c => namedIn(c).people.every(n => { const p = personNamed(g, n); return !!p && !(p as any).gone; })));
    keptThreads.set(g, { w, key, list });
    return list;
}
const SKILL = /^(\S+)\s+(\d+)(?:\s+x(\d+))?$/i;
const VISITED_N = /^(\d+)(\s+regular)?(?:\s+in\s+(\S+))?$/i;
// Places a `visited` count can be about, on a map or area (`home`: whichever map has homes), and a place one can be
// at in this game (not a pin to another map, not private, its adult content on).
// (museum) the museum's place counts as none of its district's places, as in `visited: all in` (sim/when.ts)
const countable = (w: WorldDef, map?: string) => w.places.filter(p => !p.link && !p.private && !p.adult && !p.venture && !p.room && p.id !== w.collection?.museum?.place && (!map || p.map === map || w.maps.find(x => x.id === p.map)?.area === map));
const reachable = (g: Save, w: WorldDef, id: string) => { const p = w.places.find(x => x.id === id); return !!p && !p.link && !p.private && placeOk(g, w, id); };
// Could this value of a condition ever hold in this game? (A course count beyond the world's courses, a skill it lacks,
// a need off in this game, more keepsakes or places than it has, a place it doesn't have or can't reach, regulars with
// the living world off, more secrets than its threads can give, a better home than a first one in the dearest area.)
function canHold(g: Save, w: WorldDef, key: string, v: string, inPlay: Set<string>): boolean {
    switch (key) {
        case 'course': return /^\d+$/.test(v) ? offeredOf(w, g).length >= Number(v) : offeredOf(w, g).some(c => c.id === v);
        // a degree needs the world's degrees; a club, a school with clubs; the scholarship, the one you hold, or (before
        // you enroll) a degree with a merit scholarship. A degree's own schools only: what you study for now, or any.
        case 'degree': {
            const all = degreesOffered(w), cur = degreeOf(g, w);
            const mine = cur ? all.filter(x => x.d.id === cur.id) : all;
            if (!mine.length) return false;
            if (v === 'club') return mine.some(x => !!x.inst.clubs?.length);
            if (v === 'scholarship') return cur ? cur.scholarship === 'held' : mine.some(x => (x.d.aid ?? []).some(a => a.kind === 'merit'));
            return true;
        }
        case 'skill': {
            const m = v.match(SKILL); if (!m) return true;
            const have = new Set(skillsOf(w, g).map(x => x.id)), many = Number(m[3] ?? 1);
            if (m[1] === 'any') return have.size >= many;
            if (SKILL_GROUPS[m[1]]) return SKILL_GROUPS[m[1]].filter(x => have.has(x)).length >= many;
            return have.has(m[1]);
        }
        case 'need': { const id = v.split(/\s+/)[0]; return id === 'all' ? inPlay.size > 0 : inPlay.has(id); }
        // more keepsakes, or places, than the world has
        case 'holds': { const ks = w.keepsakes ?? []; return /^\d+$/.test(v) ? ks.length >= Number(v) : v.startsWith('kind:') ? ks.some(k => !!k.kind && (v === 'kind:any' || k.kind === v.slice(5))) : ks.some(k => k.id === v); }
        case 'visited': {
            const m = v.match(VISITED_N);
            if (m) {
                if (m[2] && !systemOn(w, 'living')) return false;
                const maps = !m[3] ? [undefined] : m[3].toLowerCase() === 'home' ? [...new Set(w.homes.zones.map(z => z.map))] : [m[3]];
                return maps.some(map => countable(w, map).length >= Number(m[1]));
            }
            if (/^(all(\s+in\s+\S+)?|map|maps)$/i.test(v)) return true;
            const r = v.match(PLACE_REGULAR);
            return (!r || systemOn(w, 'living')) && reachable(g, w, r ? r[1] : v);
        }
        // (adult) a partner with an open style needs someone who has one (or the world's open relationships); two
        // partners need two people; getting caught needs an action with a risk
        case 'partner': {
            if (v === 'open') return systemOn(w, 'romance') && residentIds(g).some(a => styleOf(g, a) === 'open');
            return !/^\d+$/.test(v) || (systemOn(w, 'romance') && residentIds(g).length >= Number(v));
        }
        case 'did': { const c = countedOf('did', v); return !c || !['risky', 'caught'].includes(c.what) || (w.actions ?? []).some(a => (a.risk ?? 0) > 0); }
        // a better home than your first: not when the first was already in the dearest area (Porto Alto's heir)
        case 'home': {
            if (v.toLowerCase() !== 'better') return true;
            // (housing: a home you can only buy counts while the system is on)
            const first = tally(g).home?.first ?? g.player.home?.zone;
            return w.homes.zones.some(z => ((z.rent ?? 0) > 0 || housingOn(w)) && homeWorth(w, z.id) > homeWorth(w, first));
        }
        case 'known': return systemOn(w, 'romance');   // (adult: the goals that ask for it are adult)
        // (track 7) more ventures of a sort than this game has (adult ones only with adult content on), a tier or
        // discoveries beyond them; more halls than are here; a record hall that isn't one, or adult without adult
        // content; more rooms and fixtures, or things, than the world has
        case 'venture': {
            const m = v.trim().match(/^(?:(\d+)\s+)?(\S+)(?:\s+(?:tier\s+(\d+|top)|discoveries\s+(\d+)|\S+))?$/i); if (!m) return true;
            const like = (w.ventures ?? []).filter(d => adultOk(g, d) && (m[2] === 'any' || d.id === m[2] || d.track === m[2] || d.kind === m[2]));
            const fit = like.filter(d => (!m[3] || m[3].toLowerCase() === 'top' || (d.tiers?.length ?? 1) >= Number(m[3])) && (!m[4] || (d.discoveries?.length ?? 0) >= Number(m[4])));
            return fit.length >= Number(m[1] ?? 1);
        }
        case 'piece': { const h = v.match(/^halls\s+(\d+)$/i); return !h || (w.collection?.halls ?? []).filter(x => !x.record && adultOk(g, x)).length >= Number(h[1]); }
        case 'record': { const m = v.match(/^(?:\d+|all)\s+in\s+(\S+)$/i); if (!m) return true; const h = w.collection?.halls.find(x => x.id === m[1]); return !!h?.record && adultOk(g, h); }
        case 'fixtures': return (w.homes.fixtures ?? []).filter(f => adultOk(g, f)).length >= Number(v);
        case 'owns': return !/^\d+$/.test(v) || ((w.catalogs as any)?.shop ?? []).filter((it: { adult?: boolean }) => adultOk(g, it)).length >= Number(v);
        case 'secrets': return threadsHere(g, w).length >= Number(v);
        case 'helped': {
            const good = threadsHere(g, w).filter(({ t }) => (t.endings ?? []).some(e => e.good));
            return /^\d+$/.test(v) ? good.length >= Number(v) : good.some(({ t }) => t.id === v);
        }
        default: return true;
    }
}
// One way of doing a step: possible here unless it can't be read (or says nothing: it would hold at once), names
// someone or a thread not in this game (D-4), or asks for something this game can't give.
function wayPossible(g: Save, w: WorldDef, way: When | undefined, inPlay: Set<string>): boolean {
    const p = parseWhen(way);
    if (p.error || !p.conds.length) return false;
    const named = namedIn(way);
    if (named.people.some(n => { const p = personNamed(g, n); return !p || !!(p as any).gone; })) return false;
    if (named.threads.length) { const here = new Set(threadsHere(g, w).map(x => x.t.id)); if (named.threads.some(t => !here.has(t))) return false; }
    return p.conds.every(c => c.not || c.values.some(v => canHold(g, w, c.key, v, inPlay)));
}
/** Does this game offer the goal? Adult goals only with adult content on; its `offer` condition while you haven't
 *  started it (D-23: a goal begun or finished stays), and a starter until you finish a goal that isn't one; a need it can't do without must be in play in this game; and every
 *  step must have a way that can be done here. (Systems the world has off: `goalsOf`.) */
export function goalFits(g: Save, w: WorldDef, goal: GoalDef): boolean {
    if (!adultOk(g, goal)) return false;
    if (goal.offer && !begun(g, goal.id) && !whenHolds(g, w, goal.offer, { key: `offer|${goal.id}` })) return false;
    if (goal.starter && !begun(g, goal.id) && realDone(g, w) > 0) return false;
    const inPlay = new Set(activeStatuses(w, g).filter(x => !x.rpg).map(x => x.id));
    if ((goal.needs ?? []).some(id => !isSystemNeed(id) && !inPlay.has(id))) return false;
    return goal.steps.every(st => waysOf(st).some(way => wayPossible(g, w, way, inPlay)));
}
/** The goals this game offers (finished ones included: the Goals app shows them with a check). */
export function offeredGoals(g: Save, w: WorldDef): GoalDef[] {
    return goalsOf(w).filter(x => goalFits(g, w, x));
}
// A goal you follow, finished, or paused with something done or counted.
/** Goals finished that aren't starters (what `goal: 5` counts). */
export const realDone = (g: Save, w: WorldDef) => goalsState(g).done.filter(id => !goalOf(w, id)?.starter).length;
const begun = (g: Save, id: string) => { const s = goalsState(g); return followedIds(g).includes(id) || s.done.includes(id) || !!s.steps[id] || !!s.counts[id]; };
const offered = (g: Save, w: WorldDef, id: string | null) => (id ? offeredGoals(g, w).find(x => x.id === id) ?? null : null);
/** Can this goal be picked now (offered, not finished, not one you follow)? */
export function canPick(g: Save, w: WorldDef, id: string): boolean {
    const s = goalsState(g);
    return systemOn(w, 'goals') && !!offered(g, w, id) && !s.done.includes(id) && !followedIds(g).includes(id);
}

/* ---------- picking, steps, finishing ---------- */

/** The goals you follow now that this game offers, slot by slot. */
export function activeGoals(g: Save, w: WorldDef): GoalDef[] {
    return systemOn(w, 'goals') ? goalSlots(g).map(x => offered(g, w, x.active)).filter((x): x is GoalDef => !!x) : [];
}
/** The goal you follow now (the first, with two), if this game offers it. */
export function activeGoal(g: Save, w: WorldDef): GoalDef | null {
    return activeGoals(g, w)[0] ?? null;
}
// The slot a newly picked goal goes into: the one asked for, else the first free (or holding a goal this game doesn't
// offer now), else the first.
function slotFor(g: Save, w: WorldDef, slot?: number): GoalSlot {
    const slots = goalSlots(g);
    if (slot !== undefined && slots[slot]) return slots[slot];
    return slots.find(x => !offered(g, w, x.active)) ?? slots[0];
}
/** Follow this goal (switching needs no warning: the one it replaces is paused and keeps its progress). `slot`: the
 *  goal it takes the place of when you follow two (0 or 1); missing, a free slot, else the first. Returns what happened
 *  at once (a step whose objectives already hold is done). */
export function pickGoal(g: Save, w: WorldDef, id: string, slot?: number): string[] {
    if (!canPick(g, w, id)) return [];
    const s = goalsState(g), goal = offered(g, w, id)!, at = slotFor(g, w, slot);
    pause(g, s, at);
    at.active = id;
    noteCounts(g, at, w, goal);
    note(g, '{u} set a life goal: {0}.', [goal.name], [], g.player.loc, 'goal');
    return checkGoals(g, w);
}
const holdMinutes = (g: Save, h: number | 'season') => (h === 'season' ? seasonDays(g) : h) * 1440;
/** After waking, how long a need may stay low before a hold on it starts over (breakfast, a drink: every night empties
 *  hunger and thirst). */
export const WAKE_GRACE = 120;
// While you sleep and in the first hours after you wake, a held step's `need` objectives don't start it over (D-22): the
// way still has to hold without them.
const needGrace = (g: Save, s: GoalsState) => !!g.asleep || (s.slept !== undefined && nowAbs(g) - s.slept <= WAKE_GRACE);
const withoutNeeds = (way: When | undefined): string => parseWhen(way).conds.filter(c => c.key !== 'need').map(c => `${c.key}: ${c.not ? 'not ' : ''}${c.values.join(' or ')}`).join('; ');
// What a held step's way reads: counts it says `not` of from when the hold began (0 before it begins), the rest as the
// goal counts them.
function heldCount(g: Save, s: GoalSlot, id: string, not: string[]) {
    const h = s.hold;
    return (key: string) => {
        if (!not.includes(baseOf(key))) return goalCount(g, id, key);
        if (!h) return 0;
        noteBase(g, h.snap, h.bases, baseOf(key));
        return Math.max(0, tallyOf(g, key) - (h.snap[key] ?? 0));
    };
}
// Is the current step of the goal in this slot done now? (Starts or ends its hold as its objectives hold or stop
// holding.)
function stepDone(g: Save, w: WorldDef, state: GoalsState, s: GoalSlot, goal: GoalDef): boolean {
    const i = state.steps[goal.id] ?? 0, st = goal.steps[i];
    if (!st) return false;
    const key = `goal|${goal.id}|${i}`;
    if (!st.hold) return waysOf(st).some(way => whenHolds(g, w, way, { key, count: k => goalCount(g, goal.id, k) }));
    if (s.hold && (s.hold.goal !== goal.id || s.hold.step !== i)) s.hold = null;
    const holds = (way: When | undefined) => whenHolds(g, w, way, { key, count: heldCount(g, s, goal.id, readsOf(w, way).not) });
    const ok = waysOf(st).some(holds);
    if (!ok) {
        // a hold already going on: in the night and just after waking, its needs may be low (the rest must hold)
        if (s.hold && needGrace(g, state) && waysOf(st).some(way => parseWhen(way).conds.some(c => c.key === 'need') && holds(withoutNeeds(way)))) return false;
        s.hold = null; return false;
    }
    if (!s.hold) {
        s.hold = { goal: goal.id, step: i, from: nowAbs(g), snap: {}, bases: [] };
        for (const way of waysOf(st)) for (const k of readsOf(w, way).not) noteBase(g, s.hold.snap, s.hold.bases, k);
        return false;
    }
    return nowAbs(g) - s.hold.from >= holdMinutes(g, st.hold);
}
const moodInPlay = (g: Save, w: WorldDef) => activeStatuses(w, g).some(x => x.id === 'mood');
// What a step, or finishing a goal, gives (its points are the ledger's): its mood (`mood` when it says nothing), a
// keepsake, money. Returns the keepsake given.
function give(g: Save, w: WorldDef, goal: GoalDef, r: StepReward | undefined, mood: number) {
    const m = r ? r.mood ?? 0 : mood;
    if (m && moodInPlay(g, w)) addStatus(g, w, 'mood', m);
    const k = r?.keepsake ? (w.keepsakes ?? []).find(x => x.id === r.keepsake) : undefined;
    if (k) addKeepsake(g, k.id);
    if (r?.money && r.money > 0) { g.player.money += r.money; book(g, goal.name, r.money); }
    return k;
}
// The current step counts as done: its reward, a fact, the goal finished after the last one, and whatever listens
// (`onGoalStep`: the points ledger). A skipped step goes the same way.
function finishStep(g: Save, w: WorldDef, s: GoalsState, slot: GoalSlot, goal: GoalDef): string[] {
    const i = s.steps[goal.id] ?? 0, st = goal.steps[i], last = i >= goal.steps.length - 1;
    s.steps[goal.id] = i + 1;
    slot.hold = null;
    const out: string[] = [];
    const k = give(g, w, goal, st.reward, STEP_MOOD);
    note(g, '{u} reached a step of a life goal ({0}): {1}.', [goal.name, st.name], [], g.player.loc, 'goal');
    out.push(`Life goal step done: ${st.name} (${goal.name}).${k ? ` You got: ${k.name}.` : ''}`);
    if (last) {
        if (!s.done.includes(goal.id)) s.done.push(goal.id);
        delete s.counts[goal.id];
        slot.active = null; slot.snap = {}; slot.bases = [];
        const gk = give(g, w, goal, goal.reward, GOAL_MOOD);
        note(g, '{u} reached a life goal: {0}!', [goal.name], [], g.player.loc, 'goal');
        if (goal.perk?.was) (s.perks ??= {})[goal.id] = goal.perk.name;   // (a new finish has the new perk: nothing to tell)
        out.push(`Life goal reached: ${goal.name}!${goal.perk ? ` Perk: ${goal.perk.name}.` : ''}${gk ? ` You got: ${gk.name}.` : ''}`);
    }
    for (const f of onGoalStep) out.push(...f(g, w, goal.id, i, last));
    return out;
}
/** Moves the goals you follow on: every step that's done now, in order (a held one waits for its time), slot by slot.
 *  Then the notice when there's a goal to pick. Runs every game hour; returns the lines to show. */
export function checkGoals(g: Save, w: WorldDef): string[] {
    if (!systemOn(w, 'goals')) return [];
    const s = goalsState(g), out: string[] = [];
    if (g.asleep) s.slept = nowAbs(g);
    for (const slot of goalSlots(g)) {
        const goal = offered(g, w, slot.active);
        for (let n = 0; goal && slot.active === goal.id && n < goal.steps.length && stepDone(g, w, s, slot, goal); n++) out.push(...finishStep(g, w, s, slot, goal));
    }
    out.push(...pickNotice(g, w), ...perkNotes(g, w, s));
    return out;
}
// (track 7, G-1) A goal finished before the world changed its perk (the perk says what it `was`): told once.
function perkNotes(g: Save, w: WorldDef, s: GoalsState): string[] {
    const out: string[] = [];
    for (const id of s.done) {
        const goal = goalOf(w, id), p = goal?.perk;
        if (!goal || !p?.was || s.perks?.[id] === p.name) continue;
        const was = s.perks?.[id] ?? p.was;
        (s.perks ??= {})[id] = p.name;
        out.push(`Your perk from ${goal.name} is now ${p.name}: ${p.desc ?? ''} (it was ${was}).`.replace(':  (', ' ('));
    }
    return out;
}
// A goal you follow (`id`; missing: the first).
const followedGoal = (g: Save, w: WorldDef, id?: string) => (id ? activeGoals(g, w).find(x => x.id === id) ?? null : activeGoal(g, w));
/** Can the current step of a goal you follow (`id`; missing: the first) be skipped (a step that isn't its last)? */
export function canSkip(g: Save, w: WorldDef, id?: string): boolean {
    const goal = followedGoal(g, w, id);
    return !!goal && (goalsState(g).steps[goal.id] ?? 0) < goal.steps.length - 1;
}
/** Counts the current step of a goal you follow (`id`; missing: the first) as done, with its reward, the way a real step
 *  is (the rewards shop's Skip a step; its once-per-goal limit is the shop's). */
export function skipStep(g: Save, w: WorldDef, id?: string): string[] {
    if (!canSkip(g, w, id)) return [];
    const goal = followedGoal(g, w, id)!, slot = slotOf(g, goal.id)!;
    const out = finishStep(g, w, goalsState(g), slot, goal);
    return [...out, ...checkGoals(g, w)];
}

/* ---------- leading you to a goal (D-7) ---------- */

/** A slot with no goal followed and one to pick: the Goals app's badge. */
export function needsPick(g: Save, w: WorldDef): boolean {
    if (!systemOn(w, 'goals')) return false;
    const s = goalsState(g), now = activeGoals(g, w);
    return now.length < goalSlots(g).length && offeredGoals(g, w).some(x => !s.done.includes(x.id) && !now.includes(x));
}
// One notice each time a slot is left without a goal (a new game, a goal just finished, a second slot bought); never
// blocks anything.
function pickNotice(g: Save, w: WorldDef): string[] {
    const s = goalsState(g), one = !!activeGoal(g, w), at = `pick:${s.done.length}${one ? ':2' : ''}`;
    if (s.told === at || !needsPick(g, w)) return [];
    s.told = at;
    const starter = suggestedGoals(g, w, 1)[0];
    const text = one ? 'Pick a second life goal in the Goals app: you can follow two at once.'
        : starter?.starter ? `Pick a life goal in the Goals app: ${starter.name} is a short one to start with.`
        : s.done.length ? 'Pick your next life goal in the Goals app.' : 'Pick a life goal in the Goals app: it guides your days, and finishing it gives you a perk.';
    s.notice = { text, day: g.day };
    return [text];
}

/* ---------- for the screens ---------- */

/** Steps done of a goal, how many it has, and whether it's finished, followed, or paused with progress kept. */
export function goalProgress(g: Save, w: WorldDef, id: string): { done: number; total: number; finished: boolean; active: boolean; paused: boolean } {
    const s = goalsState(g), goal = goalOf(w, id), total = goal?.steps.length ?? 0, finished = s.done.includes(fold(id));
    const done = finished ? total : Math.min(total, s.steps[fold(id)] ?? 0);
    const on = followedIds(g).includes(fold(id));
    return { done, total, finished, active: on, paused: !finished && !on && (done > 0 || !!s.counts[fold(id)]) };
}
/** One objective of a step as the Goals app shows it: the condition's text, whether it holds, and where a number says
 *  how far you are (`have` of `need`: meals cooked 6 of 15, Cooking 3 of 5, places visited, money saved). */
export interface Objective { text: string; key: string; not: boolean; ok: boolean; have?: number; need?: number }
/** The current step of a goal (or `step`), each way of doing it with its objectives, and its hold (days held so far, days
 *  it needs). Counts are the goal's own (D-8). */
export function stepProgress(g: Save, w: WorldDef, id: string, step?: number): { step: number; name: string; ways: Objective[][]; hold?: { days: number; need: number } } | null {
    const goal = goalOf(w, id); if (!goal) return null;
    const s = goalsState(g), i = step ?? Math.min(goal.steps.length - 1, s.steps[goal.id] ?? 0), st = goal.steps[i];
    if (!st) return null;
    const slot = slotOf(g, goal.id), live = st.hold && slot && (s.steps[goal.id] ?? 0) === i ? slot : null;
    const ways = waysOf(st).map(way => parseWhen(way).conds.map(c => {
        const text = `${c.key}: ${c.not ? 'not ' : ''}${c.values.join(' or ')}`;
        const count = live ? heldCount(g, live, goal.id, readsOf(w, way).not) : (k: string) => goalCount(g, goal.id, k);
        const o: Objective = { text, key: c.key, not: c.not, ok: whenHolds(g, w, text, { count }) };
        const v = c.values[0];
        if ((c.key === 'did' || c.key === 'attended') && !c.not && c.values.length === 1) {
            const x = countedOf(c.key, v);
            if (x && !x.with) { o.have = count(countKey(w, c.key, x.what)); o.need = x.n; }
        } else if (c.key === 'skill' && !c.not) {
            const m = v.match(SKILL);
            if (m && m[1] !== 'any' && !SKILL_GROUPS[m[1]]) { o.have = levelOf(g, m[1]); o.need = Number(m[2]); }
        } else if (c.key === 'money' && !c.not) { o.have = g.player.money; o.need = moneyAmount(w, v); }
        else if (c.key === 'visited' && /^\d+$/.test(v)) { o.have = countable(w).filter(p => beenTo(g, p.id)).length; o.need = Number(v); }
        else if (c.key === 'known' && !c.not) { const k = knownHave(g, v); if (k) { o.have = k.have; o.need = k.need; } }
        else if (c.key === 'visited' && !c.not && c.values.length === 1) {
            const m = v.match(VISITED_N), map = m?.[3] ? (m[3].toLowerCase() === 'home' ? homeMap(g, w) : m[3]) : undefined;
            if (m && (m[2] || m[3])) { const on = map === '' ? [] : countable(w, map); o.have = on.filter(p => (m[2] ? isRegular(g, p.id) : beenTo(g, p.id))).length; o.need = Number(m[1]); }
        }
        return o;
    }));
    const held = slot?.hold;
    const h = st.hold ? { days: held && held.goal === goal.id && held.step === i ? Math.floor((nowAbs(g) - held.from) / 1440) : 0, need: st.hold === 'season' ? seasonDays(g) : st.hold } : undefined;
    return { step: i, name: st.name, ways, ...(h ? { hold: h } : {}) };
}
/** Goals to suggest (D-7), from where you are: a starter first while you've finished no other goal, then those made for your start, then those you've made progress on, how
 *  far you already are into a goal's first step, and what you're doing (learning goals while you study, career goals
 *  once you hold a job, not before), who you are (a goal training a skill you're good at or an interest covers), the
 *  categories you've finished least; never a finished one or one you follow.
 *  Early on (your first season) a goal that starts by moving out isn't suggested while you share a home: you just got
 *  there. No two of the same category, while there are others. */
export const SUGGEST = { starter: 200, start: 100, paused: 50, near: 40, trueNow: 0.3, fits: 25, noJob: 30, moveOut: 60, doneCat: 10 };
export function suggestedGoals(g: Save, w: WorldDef, n = 3): GoalDef[] {
    const s = goalsState(g), start = (g.player as any).start ?? g.player.origin;
    const list = offeredGoals(g, w).filter(x => !s.done.includes(x.id) && !followedIds(g).includes(x.id));
    const doneIn = (cat: string) => s.done.filter(id => goalOf(w, id)?.category === cat).length;
    const job = !!g.player.job, studying = !!degreeOf(g, w) || ((g.player as any).learning?.taking?.length ?? 0) > 0;
    const fresh = realDone(g, w) === 0;
    const shared = residentsOf(g).some(r => (r as any).homeWith === '__you'), early = g.day < seasonDays(g);
    // your skills (a strength starts one) and the ones your interests cover
    const traits = Object.values((g.player.traits ?? {}) as Record<string, string[]>).flat();
    const mine = new Set([...skillsOf(w, g).filter(h => levelOf(g, h.id) > 0).map(h => h.id), ...traits.flatMap(t => w.traitInfo?.[t]?.covers?.skills ?? [])]);
    const score = (x: GoalDef) => {
        let v = (x.starts ?? []).includes(start) ? SUGGEST.start : 0;
        if (x.starter && fresh) v += SUGGEST.starter;
        if (goalProgress(g, w, x.id).paused) v += SUGGEST.paused;
        v += SUGGEST.near * firstStepNear(g, w, x);
        const first = waysText(x.steps[0]);
        const wantsJob = (x.needs ?? []).includes('jobs') || /\b(rank|job|shift)\b\s*:/.test(first);
        if (wantsJob) v += job ? SUGGEST.fits : -SUGGEST.noJob;
        if (x.category === 'knowledge' && studying) v += SUGGEST.fits;
        if (goalSkills(x).some(k => mine.has(k))) v += SUGGEST.fits;
        if (early && shared && /\bhome:\s*alone\b/.test(first)) v -= SUGGEST.moveOut;
        return v - SUGGEST.doneCat * doneIn(x.category);
    };
    const ranked = list.map((x, i) => ({ x, i, v: score(x) })).sort((a, b) => b.v - a.v || a.i - b.i).map(y => y.x);
    // one per category first, then the rest in order
    const out: GoalDef[] = [], cats = new Set<string>();
    for (const x of ranked) if (out.length < n && !cats.has(x.category)) { out.push(x); cats.add(x.category); }
    for (const x of ranked) if (out.length < n && !out.includes(x)) out.push(x);
    return out;
}
// The skills a goal's steps ask for (a group, "creative", counts as each of its skills).
const goalSkills = (x: GoalDef): string[] => x.steps.flatMap(st => [...waysText(st).matchAll(/\bskill:\s*([a-z_]+)/g)].map(m => m[1])).flatMap(k => SKILL_GROUPS[k] ?? [k]);
// The text of a step's ways ("money: 2 weeks; …"), to read what it asks.
const waysText = (st: GoalStep | undefined) => (st ? waysOf(st).map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' | ') : '');
/** How far you already are into a goal's first step, 0 to 1: its best way, each objective by how much of it you have
 *  (money saved, meals cooked…); one that is simply true right now (you live alone, your needs are fine) counts a
 *  little, so a goal you'd tick off by doing nothing doesn't push out one that fits you. */
function firstStepNear(g: Save, w: WorldDef, x: GoalDef): number {
    if ((goalsState(g).steps[x.id] ?? 0) > 0) return 1;
    const p = stepProgress(g, w, x.id, 0); if (!p || !p.ways.length) return 0;
    const part = (o: Objective) => (o.have !== undefined && o.need ? Math.max(0, Math.min(1, o.have / o.need)) : o.ok ? SUGGEST.trueNow : 0);
    return Math.max(...p.ways.map(way => (way.length ? way.reduce((a, o) => a + part(o), 0) / way.length : 0)));
}
/** The perks you have, from the goals you finished (in the order you finished them). */
export function perksOf(g: Save, w: WorldDef): { goal: string; goalName: string; name: string; desc: string; effects: EffectDef[] }[] {
    return goalsState(g).done.map(id => goalOf(w, id)).filter((x): x is GoalDef => !!x?.perk)
        .map(x => ({ goal: x.id, goalName: x.name, name: x.perk!.name, desc: x.perk!.desc ?? '', effects: x.perk!.effects }));
}
export { GOAL_CATEGORIES };

/* ---------- the AI (G12) ---------- */

/** What the AI is told about your goals (the `you` block): their names, nothing about perks (D-5). */
export function goalLine(g: Save, w: WorldDef): string {
    const list = activeGoals(g, w).map(x => x.name.toLowerCase());
    return list.length > 1 ? `{{user}}'s life goals: ${list.join(' and ')}.` : list.length ? `{{user}}'s life goal: ${list[0]}.` : '';
}

/* ---------- the old names (until the Goals app and the profile are drawn from this file) ---------- */

/** The shape the old Goals app reads: a goal and its progress in steps. */
export interface Aspiration { id: string; name: string; icon: string; desc: string; reward?: string; check: (g: Save, w: WorldDef) => [number, number] }
export const ASPIRATIONS: Aspiration[] = GENERAL_GOALS.map(x => ({ id: x.id, name: x.name, icon: x.icon ?? '⭐', desc: x.desc ?? '', reward: x.perk?.name,
    check: (g: Save, w: WorldDef) => { const p = goalProgress(g, w, x.id); return [p.done, p.total]; } }));
export const aspirationOf = (g: Save): Aspiration | null => ASPIRATIONS.find(a => a.id === goalsState(g).active) ?? null;
export function setAspiration(g: Save, id: string) { const w = getWorld(g.world); if (w) pickGoal(g, w, id); }

/* ---------- hooks ---------- */

onHour.push((g, w) => checkGoals(g, w));
goalLink.active = g => followedIds(g)[0] ?? null;
goalLink.followed = followedIds;
goalLink.addSlot = addGoalSlot;
goalLink.slots = g => goalSlots(g).length;
goalLink.canSkip = canSkip;
goalLink.skip = skipStep;
