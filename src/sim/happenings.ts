// Things that come to you (Life-Sim social, phase 4): neighbors knocking at your door, friends asking your advice,
// and the big moments in the lives of the people you know (a promotion, an engagement, a birthday…).
// Every one of them is one of the world's people (a card): no extras are made up. One at a time, as a card on screen
// with a choice; what you choose is the engine's to apply (bonds, approval, their lives).
import { nowAbs, type Save, type Resident, residentsOf } from '../core/store.js';
import { systemOn, type WorldDef } from '../core/world.js';
import { breakOf } from './daylife.js';
import { onHour, onDay } from './hooks.js';
import { social, bondOf, bump, textFrom } from './social.js';
import { quiet, personaName } from '../st/bridge.js';
import { note, facts, fill } from './facts.js';
import { exampleOf } from './dayplan.js';
import { playerHomeId } from './places.js';
import { homeSpot, takenHomes, homeKey, normalizeHomes } from './homes.js';
import { partnersOf, setStatus, fr, ro, gain, lose, attracted } from './rel.js';
import { shutOut, CRUSH } from './romance.js';
import { familyBlocked } from './family.js';

const H = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const rnd = (g: Save, salt: string) => H(`${g.world}|${g.day}|${g.minutes}|${salt}`);
const dayRnd = (g: Save, salt: string) => H(`${g.world}|${g.day}|${salt}`);

/* ---------- how many cards a world needs ---------- */

// How many people (cards) make each mode work: `min` it works, `good` it feels pleasant, `lively` it feels alive.
export const CAST_LEVELS = { lifesim: { min: 4, good: 8, lively: 15 }, rpg: { min: 6, good: 12, lively: 20 } } as const;
export const NEIGHBORS_MIN = 2;   // people (cards) living in your area for neighbors to come by
export const FRIEND_BOND = 40;    // close enough to ask you for advice
export const KNOWN_BOND = 25;     // close enough that their big moments reach you
export function castLevel(n: number, mode: 'lifesim' | 'rpg' | 'custom' = 'lifesim') {
    const l = CAST_LEVELS[mode === 'rpg' ? 'rpg' : 'lifesim'];
    const level = n >= l.lively ? 'lively' : n >= l.good ? 'pleasant' : n >= l.min ? 'works' : 'too few';
    return { n, level, ...l, tip: level === 'lively' ? 'The world feels alive.' : level === 'pleasant' ? `Pleasant. ${l.lively}+ people make it feel alive.` : level === 'works' ? `It works, but quiet. ${l.good}+ people make it pleasant, ${l.lively}+ alive.` : `Too few people: ${l.min} at least (${l.good}+ for a pleasant world).` };
}

/* ---------- the queue ---------- */

export type Kind = 'welcome' | 'borrow' | 'noise' | 'chat' | 'consult' | 'life' | 'birthday' | 'sick';
export interface Happening { id: string; kind: Kind; avatar: string; at: number; text: string; choices: [string, string][]; data?: any }
const queue = (g: Save): Happening[] => ((social(g) as any).happen ??= []);
export const currentHappening = (g: Save): Happening | null => queue(g)[0] ?? null;
function push(g: Save, h: Omit<Happening, 'id' | 'at'>) {
    const q = queue(g);
    if (q.length >= 3 || q.some(x => x.avatar === h.avatar && x.kind === h.kind)) return;
    q.push({ ...h, id: `h${nowAbs(g)}_${q.length}_${h.avatar.slice(0, 6)}`, at: nowAbs(g) });
}
const say = (g: Save, avatar: string, text: string, me: boolean) => {
    const s = social(g);
    (s.threads[avatar] ??= []).push({ me, text, at: nowAbs(g) });
    if (!me) s.unread[avatar] = (s.unread[avatar] ?? 0) + 1;
};
const L = (g: Save) => { const l = ((g as any).living ??= {}); l.consults ??= []; l.hap ??= {}; return l as { consults: Consult[]; hap: Record<string, number>; homeKey?: string; ties?: any[]; asking?: Asking }; };
const isKid = (g: Save, a: string) => ((g as any).family?.kids ?? []).some((k: any) => k.avatar === a);
const livesWithYou = (r: Resident) => (r as any).homeWith === '__you';

/* ---------- neighbors ---------- */

// Your neighbors: the world's people who live in your area (not with you, not your children).
export const neighbors = (g: Save) => residentsOf(g).filter(r => r.home.zone === g.player.home.zone && !livesWithYou(r) && !isKid(g, r.avatar));
export const neighborsActive = (g: Save, w: WorldDef) => systemOn(w, 'neighbors') && neighbors(g).length >= NEIGHBORS_MIN;
const homeKeyOf = (g: Save) => `${g.player.home.zone}:${g.player.home.x},${g.player.home.y}`;

function neighborHour(g: Save, w: WorldDef) {
    const l = L(g);
    const key = homeKeyOf(g);
    const moved = l.homeKey !== undefined && l.homeKey !== key;
    if (l.homeKey === undefined) l.homeKey = key;   // an older save: where you live now is not a move
    if (!neighborsActive(g, w) || g.player.loc !== playerHomeId || g.asleep) { if (moved) l.homeKey = key; return; }
    const h = Math.floor(g.minutes / 60);
    if (h < 8 || h > 21) return;
    const list = neighbors(g);
    const pick = (salt: string) => list[Math.floor(rnd(g, salt) * list.length)];
    if (moved) {   // just moved in: someone comes to say welcome
        l.homeKey = key;
        const r = pick('welcome');
        r.met = true;
        push(g, { kind: 'welcome', avatar: r.avatar, text: `${r.name}, who lives nearby, knocks with a little welcome gift.`, choices: [['in', 'Invite them in'], ['door', 'Thank them at the door']] });
        return;
    }
    if (l.hap.neighbor === g.day || rnd(g, 'knock') > 0.06) return;   // now and then, at most once a day
    l.hap.neighbor = g.day;
    const r = pick('who');
    if (shutOut(g, r.avatar)) return;   // a neighbor who dislikes you doesn't come knocking
    const partied = ((g as any).facts ?? []).some((f: any) => f.kind === 'party' && f.place === playerHomeId && nowAbs(g) - f.at < 1440);
    const roll = rnd(g, 'what');
    if (partied && roll < 0.6) push(g, { kind: 'noise', avatar: r.avatar, text: `${r.met ? r.name : 'A neighbor'} knocks: last night's party kept them up.`, choices: [['sorry', 'Apologize'], ['shrug', 'Brush it off']] });
    else if (roll < 0.4) push(g, { kind: 'borrow', avatar: r.avatar, text: `${r.met ? r.name : 'A neighbor'} knocks: could they borrow ${pickThing(w, rnd(g, 'thing'))}?`, choices: [['lend', 'Lend it'], ['no', 'Sorry, not this time']] });
    else push(g, { kind: 'chat', avatar: r.avatar, text: `${r.met ? r.name : 'A neighbor'} stops by your door to chat.`, choices: [['in', 'Let them in'], ['no', 'Not now']] });
}
const pickThing = (w: WorldDef, v: number) => { const list = (w as any).style === 'medieval' || (w.kind ?? '').toLowerCase().includes('medieval') ? ['a cup of flour', 'a hammer', 'some candles', 'a ladder', 'a pot'] : ['some sugar', 'a drill', 'a ladder', 'a phone charger', 'a pan']; return list[Math.floor(v * list.length)]; };

/* ---------- advice (consultation events) ---------- */

// A friend asks your advice about something in their life; if they follow it, their life changes, and a few days
// later you hear how it went (well or not).
export interface Consult { avatar: string; kind: string; choice: string; due: number; good: boolean; text: string }
interface Dilemma { id: string; ask: (g: Save, w: WorldDef, r: Resident, x: any) => string; yes: string; no: string; setup?: (g: Save, w: WorldDef, r: Resident) => any; apply?: (g: Save, w: WorldDef, r: Resident, x: any) => void }
// (museum) the museum's curator keeps the job the museum gave them while they hold it: no offer elsewhere, no quitting
// for a dream (asked or decided on their own), so the museum keeps its curator
// Who a dilemma never moves out of a job: the museum's curator, and anyone the world names (its people keep their jobs,
// as the weekly change in sim/living.ts already leaves them; their own storylines may still move them, and
// `anchored: false` lets one change like anyone). A mentor quitting by chance left careers with nobody at the counter.
export const keepsJob = (w: WorldDef, r: Resident) => {
    const m = w.collection?.museum;
    if (m?.curator && m.curatorJob && r.occupation === m.curatorJob && (r.name === m.curator || r.name.split(/\s+/)[0] === m.curator)) return true;
    const ex = exampleOf(w, r);
    return !!ex && ex.anchored !== false;
};
// the dilemmas' facts (the job one shares its words with sim/living.ts's weekly change, which never moves a named person)
const QUIT_FACT = '{0} quit the job to follow a dream.', TOOK_FACT = '{0} started a new job: {1}.';
/** What the history says when one of the world's people goes back to the job a dilemma took them from. */
export const REJOIN_FACT = { quit: '{0} went back to work as {1}: the dream needed savings first.', took: '{0} went back to work as {1}: the other job didn\'t work out.' };
/** (schema 11) The world's named people a dilemma moved out of their job, before named people were kept out of them, go
 *  back to the job their world gives them: only when that dilemma is the last word on it (what it left still stands:
 *  no job after quitting, the job it gave), so a storyline's job, a room rented to them or a job chosen at the start
 *  stays. A line in the history for each (kind `life`); returns the lines for the player, for those back at the job
 *  the player works (a dilemma's fact long gone from the history is not found: nobody moves then). */
export function settleRejoin(g: Save, w: WorldDef): string[] {
    if (!systemOn(w, 'jobs')) return [];
    const list = facts(g), tell: string[] = [];
    for (const r of Object.values(g.cast)) {
        if ((r as any).gone || r.onset) continue;
        const ex = exampleOf(w, r), job = ex?.occupation ? w.occupations.find(o => o.id === ex.occupation) : undefined;
        if (!ex || ex.anchored === false || !job || r.occupation === job.id) continue;
        let last: (typeof list)[number] | undefined;
        for (let i = list.length - 1; i >= 0 && !last; i--) { const f = list[i]; if ((f.t === QUIT_FACT || f.t === TOOK_FACT) && f.who?.includes(r.avatar)) last = f; }
        if (!last) continue;
        const still = last.t === QUIT_FACT ? !r.occupation : !!r.occupation && w.occupations.find(o => o.id === r.occupation)?.name === last.a?.[1];
        if (!still) continue;
        const t = last.t === QUIT_FACT ? REJOIN_FACT.quit : REJOIN_FACT.took;
        r.occupation = job.id;
        // their rank: quitting never took it, so it's still theirs; another job's did, so they start again at the rank
        // their world gives them (sim/dayplan.ts's seedRanks gives it once more, the next time ranks are read)
        if (last.t === TOOK_FACT) {
            const l = (g as any).living;
            if (l?.ranks) delete l.ranks[r.avatar];
            if (Array.isArray(l?.ranked)) l.ranked = l.ranked.filter((a: string) => a !== r.avatar);
        }
        note(g, t, [r.name, job.name], [r.avatar], job.place || `home:${r.avatar}`, 'life');
        if (g.player.job?.id === job.id) tell.push(fill(t, [r.name, job.name]));
    }
    return tell;
}
const others = (g: Save, r: Resident) => residentsOf(g).filter(x => x.avatar !== r.avatar && !isKid(g, x.avatar));
const DILEMMAS: Dilemma[] = [
    { id: 'job', yes: 'Take it', no: 'Stay where you are',
        setup: (g, w, r) => { const list = w.occupations.filter(o => o.id !== r.occupation); return systemOn(w, 'jobs') && list.length && !keepsJob(w, r) ? list[Math.floor(dayRnd(g, `job|${r.avatar}`) * list.length)].id : null; },
        ask: (_g, w, _r, x) => `I got an offer to work as ${w.occupations.find(o => o.id === x)?.name.toLowerCase() ?? 'something new'}. Should I take it?`,
        apply: (g, w, r, x) => { const o = w.occupations.find(j => j.id === x); if (o && !keepsJob(w, r)) { r.occupation = o.id; delete ((g as any).living?.ranks ?? {})[r.avatar]; note(g, '{0} started a new job: {1}.', [r.name, o.name], [r.avatar], o.place, 'life'); } } },
    // someone they have a crush on; whether it works depends on how that person feels about them
    { id: 'crush', yes: 'Go for it', no: 'Wait a little',
        setup: (g, w, r) => { if (!systemOn(w, 'romance') || !systemOn(w, 'relations')) return null; const taken = (a: string) => partnersOf(g, a).length > 0; if (taken(r.avatar)) return null; const list = others(g, r).filter(x => !taken(x.avatar) && ro(g, r.avatar, x.avatar) >= CRUSH && attracted(g, r.avatar, x.avatar) && !familyBlocked(g, r.avatar, x.avatar)); return list.length ? list[Math.floor(dayRnd(g, `crush|${r.avatar}`) * list.length)].avatar : null; },
        ask: (g, _w, _r, x) => `I really like ${g.cast[x]?.name ?? 'someone'}. Should I ask them out?`,
        apply: (g, _w, r, x) => { if (!g.cast[x] || partnersOf(g, x).length || !attracted(g, x, r.avatar)) return; if (dayRnd(g, `crushyes|${r.avatar}`) < 0.1 + 0.85 * Math.min(1, ro(g, x, r.avatar) / 50)) { setStatus(g, r.avatar, x, 'dating'); note(g, '{0} and {1} started dating.', [r.name, g.cast[x].name], [r.avatar, x], g.player.loc, 'life'); } } },
    { id: 'move', yes: 'Move', no: 'Stay',
        setup: (g, w, r) => { const z = w.homes.zones.filter(z => z.id !== r.home.zone && z.spots.length); return z.length && !livesWithYou(r) ? z[Math.floor(dayRnd(g, `move|${r.avatar}`) * z.length)].id : null; },
        ask: (_g, w, _r, x) => `I'm thinking of moving to ${w.homes.zones.find(z => z.id === x)?.name ?? 'another part of town'}. What do you think?`,
        apply: (g, w, r, x) => { const z = w.homes.zones.find(z => z.id === x); if (!z) return; const spot = homeSpot(w, z.id, takenHomes(g), g.player.home); const key = homeKey(r.home); for (const m of residentsOf(g)) if (homeKey(m.home) === key) m.home = { ...spot }; normalizeHomes(g); note(g, '{0} moved to {1}.', [r.name, z.name], [r.avatar], `home:${r.avatar}`, 'life'); } },
    // someone they dislike or have a rival tie with; apologizing brings them a little closer, standing firm apart
    { id: 'feud', yes: 'Apologize', no: 'Stand your ground',
        setup: (g, w, r) => { if (!systemOn(w, 'relations')) return null; const list = others(g, r).filter(x => fr(g, r.avatar, x.avatar) < 0); return list.length ? list[Math.floor(dayRnd(g, `feud|${r.avatar}`) * list.length)].avatar : null; },
        ask: (g, _w, _r, x) => `I had a fight with ${g.cast[x]?.name ?? 'someone'}. Should I apologize?` },
    { id: 'quit', yes: 'Follow your dream', no: 'Keep your job',
        setup: (_g, w, r) => (systemOn(w, 'jobs') && r.occupation && !keepsJob(w, r) ? 'dream' : null),
        ask: () => 'I\'m thinking of quitting my job to do something I really love. Is that crazy?',
        apply: (g, w, r) => { if (keepsJob(w, r)) return; const o = w.occupations.find(j => j.id === r.occupation); r.occupation = null; note(g, '{0} quit the job to follow a dream.', [r.name], [r.avatar], o?.place ?? `home:${r.avatar}`, 'life'); } },
    { id: 'study', yes: 'Do it', no: 'Not now', setup: () => 'study', ask: () => 'Should I go back to studying? I\'d have less time, but…' },
];
// How a feud turns out: an apology brings both a little closer (+3 friendship each way), standing firm pushes them
// apart (−3).
function feudEnds(g: Save, a: string, b: string, apologized: boolean) {
    if (!g.cast[a] || !g.cast[b]) return;
    for (const [x, y] of [[a, b], [b, a]]) { if (apologized) gain(g, 'f', x, y, 3, false); else lose(g, 'f', x, y, 3); }
}
// The advice you gave decides it. Following it (yes) changes their life; either way, you hear how it went.
function adviceDay(g: Save, w: WorldDef): string[] {
    const out: string[] = [];
    const l = L(g);
    // how earlier advice turned out
    for (const c of l.consults.filter(c => c.due <= g.day)) {
        const r = g.cast[c.avatar]; if (!r) continue;
        if ((c as any).alone) { note(g, c.good ? '{0}\'s decision turned out well.' : '{0}\'s decision did not turn out well.', [r.name], [r.avatar], `home:${r.avatar}`, 'life'); if (r.met) out.push(c.good ? `${r.name}'s decision turned out well.` : `Things did not go well for ${r.name}.`); continue; }
        if (c.good) { bump(g, r.avatar, 4); approveBy(g, r.avatar, 6); note(g, '{0} is glad they listened to {u}\'s advice.', [r.name], [r.avatar], `home:${r.avatar}`, 'life'); say(g, r.avatar, 'You were right, thank you. Things turned out well.', false); out.push(`${r.name} is glad they listened to you.`); }
        else { bump(g, r.avatar, -2); approveBy(g, r.avatar, -4); note(g, '{0} regrets following {u}\'s advice.', [r.name], [r.avatar], `home:${r.avatar}`, 'life'); say(g, r.avatar, 'Honestly… it did not go the way we hoped.', false); out.push(`${r.name} regrets following your advice.`); }
    }
    l.consults = l.consults.filter(c => c.due > g.day);
    // a question left unanswered for two days: they decide on their own
    const a = l.asking;
    if (a && g.day - a.day >= 2) { const r = g.cast[a.avatar]; l.asking = undefined; if (r) out.push(...decide(g, w, r, a, 'maybe')); }
    if (!systemOn(w, 'consults') || l.asking) return out;
    // a friend comes to you, about every few days (their message is written by the AI when it goes out)
    const friends = residentsOf(g).filter(r => r.met && bondOf(g, r.avatar) >= FRIEND_BOND && !isKid(g, r.avatar) && !l.consults.some(c => c.avatar === r.avatar));
    if (!friends.length || dayRnd(g, 'consult') > 0.25) return out;
    const r = friends[Math.floor(dayRnd(g, 'consultwho') * friends.length)];
    const order = [...DILEMMAS].sort((a, b) => dayRnd(g, `d|${a.id}`) - dayRnd(g, `d|${b.id}`));
    for (const d of order) {
        const x = d.setup ? d.setup(g, w, r) : true;
        if (x === null || x === undefined) continue;
        l.asking = { avatar: r.avatar, d: d.id, x, ask: d.ask(g, w, r, x), day: g.day, sent: false };
        break;
    }
    return out;
}

// What a friend is asking you, once their message has gone out (your next message to them is your answer).
export interface Asking { avatar: string; d: string; x: any; ask: string; day: number; sent: boolean }
export const askingFrom = (g: Save, avatar: string): Asking | null => { const a = L(g).asking; return a && a.sent && a.avatar === avatar ? a : null; };
// Sends the waiting question as a message written by the AI in their voice. Never while they are in the scene with
// you (they would just say it): it waits until you are apart.
export async function deliverAsk(g: Save, w: WorldDef, inScene: (avatar: string) => boolean): Promise<string> {
    const a = L(g).asking; const r = a && g.cast[a.avatar];
    if (!a || !r || a.sent || inScene(a.avatar)) return '';
    a.sent = true;
    const me = personaName();
    await textFrom(g, w, a.avatar, `${r.name} wants ${me}'s advice about something in their own life: ${a.ask} ${r.name} writes to ask, in their own words and voice, with a little context, and ends with the question.`, a.ask);
    const s = social(g); s.unread[a.avatar] = (s.unread[a.avatar] ?? 0) + 1;
    return r.name;
}
// Your written answer: the AI only judges what it means (yes, no or maybe); the engine decides what happens, and
// their reply says what they decided.
export async function answerAdvice(g: Save, w: WorldDef, avatar: string, text: string): Promise<string> {
    const a = askingFrom(g, avatar); const r = g.cast[avatar]; const d = a && DILEMMAS.find(x => x.id === a.d);
    if (!a || !r || !d) return '';
    const me = personaName();
    let verdict: 'yes' | 'no' | 'maybe' = 'maybe';
    try {
        const out = (await quiet(`${r.name} asked ${me} for advice: "${a.ask}"\n${me} answered: "${text}"\n\nWhat does ${me}'s answer mean? YES = do it (${d.yes.toLowerCase()}). NO = do not (${d.no.toLowerCase()}). MAYBE = unclear, avoids the question, or leaves it to ${r.name}.\nAnswer with one word: YES, NO or MAYBE.`, 8)).toLowerCase();
        verdict = /\byes\b/.test(out) ? 'yes' : /\bno\b/.test(out) ? 'no' : 'maybe';
    } catch { /* the AI is offline: they decide on their own */ }
    L(g).asking = undefined;
    const before = social(g).threads[avatar]?.length ?? 0;
    const news = decide(g, w, r, a, verdict, true);
    const took = verdict === 'maybe' ? (L(g).consults.at(-1)?.choice === 'yes') : verdict === 'yes';
    const plan = took ? d.yes.toLowerCase() : d.no.toLowerCase();
    const why = verdict === 'maybe' ? `${me}'s answer did not settle it, so ${r.name} decides on their own: ${plan}.` : `${r.name} follows ${me}'s advice: ${plan}.`;
    social(g).threads[avatar] = (social(g).threads[avatar] ?? []).slice(0, before);
    await textFrom(g, w, avatar, `${why} ${r.name} answers ${me}'s message, says what they decided and how they feel about it.`, verdict === 'maybe' ? `I think I'll ${plan}. Thanks for listening.` : `You're right. I'll ${plan}. Thank you!`, text);
    return news.join(' ');
}
// The decision: following the advice changes their life; in a few days, you hear how it went (with no credit or
// blame when they decided on their own).
function decide(g: Save, w: WorldDef, r: Resident, a: Asking, verdict: 'yes' | 'no' | 'maybe', answered = false): string[] {
    const d = DILEMMAS.find(x => x.id === a.d); if (!d) return [];
    const alone = verdict === 'maybe';
    const yes = alone ? dayRnd(g, `alone|${r.avatar}|${d.id}`) < 0.5 : verdict === 'yes';
    if (yes && d.apply) d.apply(g, w, r, a.x);
    if (d.id === 'feud') feudEnds(g, r.avatar, a.x, yes);
    if (!alone) bump(g, r.avatar, 3);
    L(g).consults.push({ avatar: r.avatar, kind: d.id, choice: yes ? 'yes' : 'no', due: g.day + 3, good: dayRnd(g, `out|${r.avatar}|${d.id}`) < 0.6, text: a.ask, ...(alone ? { alone: true } : {}) } as Consult);
    note(g, alone ? '{0} decided on their own: {1}.' : '{0} asked {u} for advice and followed it: {1}.', [r.name, (yes ? d.yes : d.no).toLowerCase()], [r.avatar], g.player.loc, 'meet');
    return answered ? [] : [`${r.name} decided on their own: ${(yes ? d.yes : d.no).toLowerCase()}.`];
}
const approveBy = (g: Save, avatar: string, v: number) => { const l = ((g as any).living ??= {}); l.approval ??= {}; l.approval[avatar] = Math.max(-100, Math.min(100, (l.approval[avatar] ?? 0) + v)); };

/* ---------- the big moments of their lives ---------- */

// A moment in someone's life (from the long-life engine): the people close to you tell you, and you can answer.
export function lifeMoment(g: Save, w: WorldDef, avatar: string, text: string, tone: 'good' | 'bad') {
    const r = g.cast[avatar];
    if (!r || !r.met || !systemOn(w, 'consults') || bondOf(g, avatar) < KNOWN_BOND) return;
    push(g, { kind: 'life', avatar, text, choices: tone === 'good' ? [['msg', 'Congratulate them'], ['later', 'Later']] : [['msg', 'Comfort them'], ['later', 'Later']], data: { tone } });
}
// Everyone has a birthday (the same day each year of the world: a season-long year of 4 seasons).
export const birthdayOf = (g: Save, avatar: string) => Math.floor(H(`${g.world}|bday|${avatar}`) * yearDays(g));
const yearDays = (g: Save) => 4 * Math.max(1, Math.round((g as any).cfg?.seasonDays ?? 14));
export const isBirthday = (g: Save, avatar: string, day = g.day) => ((day - 1) % yearDays(g)) === birthdayOf(g, avatar);
function momentsDay(g: Save, w: WorldDef): string[] {
    const out: string[] = [];
    if (!systemOn(w, 'consults')) return out;
    for (const r of residentsOf(g)) {
        if (!r.met || bondOf(g, r.avatar) < KNOWN_BOND) continue;
        if (breakOf(g, w, r, g.day)?.kind === 'sick') sickMoment(g, w, r);
        if (isBirthday(g, r.avatar)) { push(g, { kind: 'birthday', avatar: r.avatar, text: `Today is ${r.name}'s birthday.`, choices: [['msg', 'Send your wishes'], ['later', 'Not now']] }); out.push(`It's ${r.name}'s birthday today.`); }
    }
    return out;
}
// Someone close who is home sick (an interruption of their routine).
export function sickMoment(g: Save, w: WorldDef, r: Resident) {
    if (!r.met || !systemOn(w, 'consults') || bondOf(g, r.avatar) < FRIEND_BOND || L(g).hap[`sick|${r.avatar}`] === g.day) return;
    L(g).hap[`sick|${r.avatar}`] = g.day;
    push(g, { kind: 'sick', avatar: r.avatar, text: `${r.name} is home sick today.`, choices: [['msg', 'Send get-well wishes'], ['later', 'Not now']] });
}

/* ---------- your answer ---------- */

export function answer(g: Save, w: WorldDef, id: string, choice: string): string {
    const q = queue(g); const i = q.findIndex(x => x.id === id); if (i < 0) return '';
    const h = q[i]; q.splice(i, 1);
    const r = g.cast[h.avatar]; if (!r) return '';
    const withYou = (mins: number) => { social(g).with.push({ avatar: r.avatar, until: nowAbs(g) + mins }); r.met = true; };
    switch (h.kind) {
        case 'welcome': bump(g, r.avatar, choice === 'in' ? 6 : 3); note(g, '{0} welcomed {u} to the neighborhood with a gift.', [r.name], [r.avatar], playerHomeId, 'meet'); if (choice === 'in') withYou(60); return choice === 'in' ? `${r.name} comes in for a while.` : `You thank ${r.name} for the gift.`;
        case 'borrow': if (choice === 'lend') { bump(g, r.avatar, 4); approveBy(g, r.avatar, 3); r.met = true; note(g, '{u} lent something to {0}, a neighbor.', [r.name], [r.avatar], playerHomeId, 'meet'); return `${r.name} thanks you and promises to bring it back.`; } bump(g, r.avatar, -2); return `${r.name} understands, a little disappointed.`;
        case 'noise': if (choice === 'sorry') { approveBy(g, r.avatar, 2); r.met = true; return `${r.name} accepts your apology.`; } approveBy(g, r.avatar, -6); bump(g, r.avatar, -3); note(g, '{0} complained about the noise from {u}\'s party; {u} brushed it off.', [r.name], [r.avatar], playerHomeId, 'fight'); return `${r.name} leaves, annoyed.`;
        case 'chat': if (choice === 'in') { withYou(60); bump(g, r.avatar, 2); return `${r.name} comes in to chat.`; } return '';
        case 'consult': {
            const d = DILEMMAS.find(x => x.id === h.data?.d); if (!d) return '';
            const yes = choice === 'yes';
            say(g, r.avatar, yes ? `${d.yes}. I think it's right for you.` : `${d.no}. I don't think it's the moment.`, true);
            if (yes && d.apply) d.apply(g, w, r, h.data.x);
            if (d.id === 'feud') feudEnds(g, r.avatar, h.data.x, yes);
            bump(g, r.avatar, 3);
            L(g).consults.push({ avatar: r.avatar, kind: d.id, choice, due: g.day + 3, good: dayRnd(g, `out|${r.avatar}|${d.id}`) < 0.6, text: h.text });
            note(g, '{0} asked {u} for advice and {u} said: {1}.', [r.name, (yes ? d.yes : d.no).toLowerCase()], [r.avatar], g.player.loc, 'meet');
            return `You told ${r.name}: ${yes ? d.yes : d.no}.`;
        }
        case 'life': case 'birthday': case 'sick':
            if (choice !== 'msg') { if (h.kind === 'birthday' && bondOf(g, r.avatar) >= 60) bump(g, r.avatar, -2); return ''; }
            say(g, r.avatar, h.kind === 'birthday' ? 'Happy birthday! 🎉' : h.kind === 'sick' ? 'Get well soon!' : h.data?.tone === 'good' ? 'Congratulations! So happy for you!' : 'I\'m so sorry. I\'m here if you need me.', true);
            bump(g, r.avatar, 3);
            return `You wrote to ${r.name}.`;
    }
    return '';
}
export const dismissAll = (g: Save) => { (social(g) as any).happen = []; };

onHour.push((g, w) => { neighborHour(g, w); return []; });
onDay.push((g, w) => [...adviceDay(g, w), ...momentsDay(g, w)]);
