// Life-Sim systems: needs in words, feelings that fade, the lifestyle shop's older names (sim/shop.ts has it), quick
// gigs, the gym, college, things at home that break, scene lock, NPCs who invite you, and who lets you into their home.
// All decided by the engine; the AI only narrates.
import { nowAbs, type Save, type Resident } from '../core/store.js';
import { takingNow, studyBlock, studySession, payDue, learning, CLASS_MINUTES } from './courses.js';
import { countUp } from './skills.js';
import { courseworkAction, addCoursework } from './degrees.js';
import type { WorldDef, ActionDef, StatusDef } from '../core/world.js';
import { systemOn, isScenario } from '../core/world.js';
import { lex } from '../core/lexicon.js';
import { onDay, onHour, tierLink, engineActions } from './hooks.js';
import { money } from './needs.js';
import type { Breakable } from '../core/presets.js';
import { social, bondOf, isPartner, mayInvite, sendInvite, freeToMeet, type PlanKind } from './social.js';
import { note } from './facts.js';
import { placeOf, playerHomeId } from './places.js';
import { whereNow, residents } from './people.js';
import { shutOut } from './romance.js';
import { grudgeOf } from './grudges.js';
import { sceneHere, roomNow, bedroomDoor, doorShut, doorWords } from './homerooms.js';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const rnd = (g: Save, salt: string) => { let h = 2166136261; const s = `${g.world}|${g.day}|${g.minutes}|${salt}`; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const life = (g: Save) => {
    const p = g.player as any;
    p.items ??= []; p.broken ??= []; p.fitness ??= 0; p.study ??= { enrolled: false, classes: 0, passed: 0, degree: false };
    return p as { items: string[]; broken: string[]; fitness: number; study: { enrolled: boolean; classes: number; passed: number; degree: boolean }; aspiration?: string; aspDone?: string[] };
};
export const lifeOf = life;

/* ---------- needs in words (46) ---------- */

const WORDS: Record<string, [string, string, string, string]> = {
    energy: ['Exhausted', 'Tired', 'Rested', 'Full of energy'],
    hunger: ['Starving', 'Hungry', 'Satisfied', 'Full'],
    thirst: ['Parched', 'Thirsty', 'Fine', 'Hydrated'],
    mood: ['Miserable', 'Down', 'Good', 'Great'],
    hygiene: ['Filthy', 'Grubby', 'Clean', 'Fresh'],
    life: ['Badly hurt', 'Hurt', 'Healthy', 'In great shape'],
    health: ['Badly hurt', 'Hurt', 'Healthy', 'In great shape'],
};
export function needWord(s: StatusDef, v: number) {
    const w = WORDS[s.id] ?? ['Very low', 'Low', 'Good', 'Very good'];
    const pct = (v / (s.max || 100)) * 100;
    return pct <= 15 ? w[0] : pct <= 45 ? w[1] : pct <= 80 ? w[2] : w[3];
}

/* ---------- feelings that fade ---------- */

export interface Feeling { avatar: string; tag: string; until: number }
export const feelingsOf = (g: Save) => (((social(g) as any).feel ??= []) as Feeling[]);
export function feel(g: Save, avatar: string, tag: string, days: number) {
    const list = feelingsOf(g).filter(f => !(f.avatar === avatar && f.tag === tag));
    list.push({ avatar, tag, until: nowAbs(g) + days * 1440 });
    (social(g) as any).feel = list.slice(-80);
}
export const activeFeelings = (g: Save, avatar: string) => feelingsOf(g).filter(f => f.avatar === avatar && f.until > nowAbs(g));
export function feelingLine(g: Save, present: Resident[]) {
    const parts = present.map(r => { const f = activeFeelings(g, r.avatar); return f.length ? `${r.name}: ${f.map(x => `${x.tag} (for ${Math.max(1, Math.ceil((x.until - nowAbs(g)) / 1440))} more day${Math.ceil((x.until - nowAbs(g)) / 1440) > 1 ? 's' : ''})`).join(', ')}` : ''; }).filter(Boolean);
    return parts.length ? `Current feelings toward {{user}} — ${parts.join('; ')}. Let them color the tone, whatever the overall bond.` : '';
}

/* ---------- life goals ---------- */

// Life goals live in sim/goals.ts; these names stay for the screens that still read them.
export { ASPIRATIONS, aspirationOf, setAspiration, type Aspiration } from './goals.js';

/* ---------- the lifestyle shop ---------- */

// It lives in sim/shop.ts; these names stay for the screens and systems that read them here.
export { shopItems, hasItem, shopPrice, buy, travelFactor, sleepMood, type Item } from './shop.js';

/* ---------- things at home that break ---------- */

const breakables = (w: WorldDef | null | undefined): Breakable[] => ((w?.homes as any)?.breakables ?? []) as Breakable[];
const thing = (w: WorldDef | null | undefined, id: string) => breakables(w).find(b => b.id === id)?.name ?? id;
export const brokenThings = (g: Save, w?: WorldDef | null) => (systemOn(w, 'breakdowns') ? life(g).broken : []).map(id => thing(w, id));
const blocked = (g: Save, w?: WorldDef | null) => new Set(!systemOn(w, 'breakdowns') ? [] : life(g).broken.flatMap(id => breakables(w).find(b => b.id === id)?.blocks ?? []));

/* ---------- actions the engine adds ---------- */

const x = (a: Partial<ActionDef> & { id: string; label: string }): ActionDef => ({ name: a.label, cost: 0, minutes: 60, effects: {}, ...a } as ActionDef);
// Only what comes from the game's own state: paying to fix what broke, studying the course you take, a degree's coursework,
// and what other systems add (`engineActions`).
export function extraActions(g: Save, w: WorldDef): ActionDef[] {
    const out: ActionDef[] = [];
    if (g.player.loc === playerHomeId) for (const b of life(g).broken) out.push(x({ id: `x-repair-${b}`, label: `Pay someone to fix ${thing(w, b)}`, icon: '🧰', minutes: 60, cost: Number((w.homes as any).repairCost ?? 0), effects: {} }));
    // one class a day for each course you take (a scheduled one only in its hours), and paying a fee that holds one back
    for (const cur of takingNow(g, w)) {
        if (!studyBlock(g, w, cur)) out.push(x({ id: `x-study-${cur.id}`, label: `Study: ${cur.name}`, icon: cur.icon || '📚', minutes: CLASS_MINUTES, effects: { energy: -12, mood: -2, hunger: -6 } }));
        const due = learning(g).due[cur.id] ?? 0;
        if (due > 0 && g.player.money >= due) out.push(x({ id: `x-coursefee-${cur.id}`, label: `Pay what you owe for ${cur.name}`, icon: '💳', minutes: 5, effects: {} }));
    }
    // a degree's coursework, where you can study
    const work = courseworkAction(g, w); if (work) out.push(work);
    // (other systems' own: the hourly studio rental)
    for (const f of engineActions) out.push(...f(g, w));
    return out;
}
// Which world actions are blocked by something broken at home.
export const isBlocked = (g: Save, a: ActionDef, w?: WorldDef | null) => !!a.home && blocked(g, w).has(a.id);

// After an action (the engine's own and the world's): its special results.
export function afterAction(g: Save, w: WorldDef, a: ActionDef, success: boolean | null): string[] {
    const l = life(g); const out: string[] = [];
    if (a.id === 'x-workout' || a.id === 'x-treadmill' || a.id === 'x-run') l.fitness = Math.min(100, l.fitness + (a.id === 'x-run' ? 3 : 5));
    if (a.id.startsWith('x-repair-')) { const b = a.id.slice(9); l.broken = l.broken.filter(x => x !== b); out.push(`${cap(thing(w, b))} works again.`); }
    if (a.id === 'fix' && success && l.broken.length) { const b = l.broken.shift()!; out.push(`You fixed ${thing(w, b)}.`); }
    if (a.id.startsWith('x-study-')) out.push(...studySession(g, w, a.id.slice(8)));
    if (a.id.startsWith('x-coursefee-')) { const t = payDue(g, w, a.id.slice(12)); if (t) out.push(t); }
    if (a.id === 'x-coursework') out.push(...addCoursework(g, w, a.minutes));
    if (a.id === 'cook') countUp(g, 'meals');
    if ((a.id === 'x-workout' || a.id === 'x-treadmill') && success) countUp(g, 'workouts');
    if (a.id === 'x-paint' && success) countUp(g, 'paintings');
    if (a.id === 'x-enroll') { l.study.enrolled = true; note(g, '{u} enrolled in classes.', [], [], g.player.loc, 'study'); }
    if (a.id === 'x-class') l.study.classes++;
    if (a.id === 'x-exam') {
        l.study.classes = 0;
        if (success) {
            l.study.passed++;
            if (l.study.passed >= 3 && !l.study.degree) {
                l.study.degree = true; l.study.enrolled = false;
                (g.player.traits.education ??= []).push('Degree');
                note(g, '{u} graduated!', [], [], g.player.loc, 'study'); out.push('You graduated!');
            }
        }
    }
    return out;
}

/* ---------- who lets you in ---------- */

/** Whether you get into someone's home (`home:<avatar>`), and what you're told at the door. The one who answers is the
 *  person the home is named after (in a shared home, the household's own); their own rule (ExampleCharacter.door) comes
 *  before how close you are. */
export function doorAnswer(g: Save, w: WorldDef, loc: string): { ok: boolean; text: string } {
    if (!loc.startsWith('home:') || loc === playerHomeId) return { ok: true, text: '' };
    const r = g.cast[loc.slice(5)];
    if (!r) return { ok: true, text: '' };
    // a guest's room is a room of your house: you can always go in (whoever is staying there, however close you are)
    if ((r as any).guest) return { ok: true, text: '' };
    const home = whereNow(g, w, r) === loc;
    if (shutOut(g, r.avatar)) return { ok: false, text: lex(w, home ? 'doorOut' : 'doorNobody', r.name) };   // they dislike you: no key, no way in
    if (isScenario(w)) return bedroomDoor(g, r, home, false, w);   // Home: a bedroom down the hall, not a house across town
    // their own rule (nobody comes in, or not yet) before how close you are: no key, and at the door they keep you there
    if (doorShut(g, w, r)) return { ok: false, text: home ? doorWords(w, r) : lex(w, 'doorNobody', r.name) };
    if (isPartner(g, r.avatar) || bondOf(g, r.avatar) >= 50) return { ok: true, text: home ? '' : `${r.name} is out, but you know where the key is.` };
    if (!home) return { ok: false, text: lex(w, 'doorNobody', r.name) };
    if (bondOf(g, r.avatar) >= 15) return { ok: true, text: lex(w, 'doorIn', r.name) };
    return { ok: false, text: lex(w, 'doorOut', r.name) };
}

/* ---------- scene lock: people do not walk out in the middle of a conversation ---------- */

export function lockScene(g: Save, w: WorldDef) {
    // (homerooms) in a home with rooms, only the people in your room, kept in that room (`room`)
    const here = sceneHere(g, w).map(r => r.avatar), room = roomNow(g, w)?.id;
    (social(g) as any).lock = { loc: g.player.loc, who: here, until: nowAbs(g) + 60, ...(room ? { room } : {}) };
}
export function lockedHere(g: Save, avatar: string): string | null {
    const l = (social(g) as any).lock as { loc: string; who: string[]; until: number } | undefined;
    if (!l || l.loc !== g.player.loc || nowAbs(g) >= l.until || !l.who.includes(avatar)) return null;
    return l.loc;
}

/* ---------- people who invite you ---------- */

/** `initiative`: they asked you themselves (sim/initiative.ts): a date, or "come over tonight?" from a casual partner. */
export interface Invite { avatar: string; place: string; from: number; kind: PlanKind; initiative?: 'date' | 'casual' }
export const pendingInvite = (g: Save): Invite | null => ((social(g) as any).invite ?? null);
export const clearInvite = (g: Save) => { (social(g) as any).invite = null; };
// (someone whose tier doesn't let them invite you yet, an end-game character before her Confidante tier, waits)
function maybeInvite(g: Save, w: WorldDef): string[] {
    const h = Math.floor(g.minutes / 60);
    const roll = rnd(g, 'invite');
    if (!systemOn(w, 'plans') || pendingInvite(g) || h < 9 || h > 20 || roll > 0.05 * tierLink.inviteMax(g)) return [];
    const pool = residents(g).filter(r => r.met && !(r as any).gone && (bondOf(g, r.avatar) >= 25 || isPartner(g, r.avatar)) && !shutOut(g, r.avatar, isPartner(g, r.avatar)) && !grudgeOf(g, r.avatar) && r.leisure.length && tierLink.invites(g, r.avatar) && mayInvite(g, r.avatar));
    if (!pool.length) return [];
    // (museum) someone whose tier makes them reach out more (Tamaki from her Sweetheart tier) weighs more, and the hour's
    // chance grows with them; with nobody like that, 5% and a fair pick as ever
    const ws = pool.map(x => tierLink.inviteOdds(g, x.avatar)), total = ws.reduce((a, b) => a + b, 0);
    if (roll > 0.05 * total / pool.length) return [];
    let pickAt = rnd(g, 'who') * total, i = 0;
    while (i < pool.length - 1 && (pickAt -= ws[i]) >= 0) i++;
    const r = pool[i];
    const from = freeToMeet(g, w, r.avatar, nowAbs(g) + 120);
    if (from === null) return [];   // (you or they work the rest of the day)
    const place = r.leisure[Math.floor(rnd(g, 'where') * r.leisure.length)];
    const inv: Invite = { avatar: r.avatar, place, from, kind: isPartner(g, r.avatar) && systemOn(w, 'romance') ? 'date' : 'hangout' };
    sendInvite(g, inv);
    const s = social(g);
    const text = lex(w, 'inviteText', placeOf(g, w, place)?.name ?? 'the usual place', `${String(Math.floor((from % 1440) / 60)).padStart(2, '0')}:${String(from % 60).padStart(2, '0')}`);
    (s.threads[r.avatar] ??= []).push({ me: false, text, at: nowAbs(g) });
    s.unread[r.avatar] = (s.unread[r.avatar] ?? 0) + 1;
    return [];
}

/* ---------- the daily and hourly rules ---------- */

onDay.push((g, w) => {
    const out: string[] = [];
    const l = life(g);
    // something at home may break (not everything at once)
    const free = (systemOn(w, 'breakdowns') ? breakables(w) : []).map(b => b.id).filter(b => !l.broken.includes(b));
    if (free.length && rnd(g, 'break') < 0.05) {   // a small chance each day
        const b = free[Math.floor(rnd(g, 'which') * free.length)];
        l.broken.push(b);
        note(g, '{0} broke at home.', [cap(thing(w, b))], [], playerHomeId, 'home');
        out.push(lex(w, 'brokeHome', thing(w, b)));
    }
    // fitness fades a little if you never train
    l.fitness = Math.max(0, l.fitness - 1);
    // feelings that ran out are forgotten
    (social(g) as any).feel = feelingsOf(g).filter(f => f.until > nowAbs(g));
    return out;
});
// (an invitation whose time came before you could answer it is let go: nobody's fault)
onHour.push(g => { const inv = pendingInvite(g); if (inv && inv.from <= nowAbs(g)) clearInvite(g); return []; });
onHour.push((g, w) => maybeInvite(g, w));

// How the player looks, for the AI.
export const physiqueLine = (g: Save) => { const f = life(g).fitness; return f >= 70 ? '{{user}} is visibly fit and athletic.' : f >= 40 ? '{{user}} is in good shape.' : ''; };
export const moneyText = money;
