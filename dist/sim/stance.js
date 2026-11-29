// Stances (adult industry, the life outside the shoots): what each of the world's people thinks of your work in adult
// video, by seat (performing weighs most, directing less, the label least): fine, uneasy or a deal-breaker ("no"). From
// the world (`ExampleCharacter.stance`), else from their profile. It counts only once they know (a rumor reaching them,
// being told, seeing it, fame of 60) and only while it applies: performing (A's `performingLink`), else directing or a
// label of your own. Uneasy: romance toward you grows more slowly (`stanceLink.gain`) and a partner may have a jealous
// moment after a shoot day. No: they won't start or move up a couple status while you perform (`stanceLink.notYet`), and
// a partner has *the talk* (a card with three answers). Nobody is locked out for good (AV-5): directing or a label is at
// most uneasy for anyone; a season without performing lifts every no and uneasy about performing (an ex who left over it
// can be asked again); a stance softens a step a season at friendship 60+ and through the talk, two steps moving no to
// uneasy and uneasy to fine; friendship never moves with a stance, and storylines never read one unless their own
// condition does (`stance:`). Telling them yourself, first, halves the stance's weight for a season. Nothing here does
// anything with the `industry` system or adult content off, or in a world without an industry.
// (night bars) Work at the night bars is a second source (sim/nightlife.ts): its seat `night` has records of its own
// (`g.nightlife.stance`, the same shape), so learning of one kind of work never means knowing of the other; the
// functions below take the source (`src`, the industry's by default) and the industry's answers are as before.
import { nowAbs, residentsOf } from '../core/store.js';
import { getWorld } from '../core/world.js';
import { STANCES } from '../core/industry.js';
import { onDay, onAction, onRelease, onWrap, stanceLink, industryLink, performingLink, engineActions, sceneLines, workSeats } from './hooks.js';
import { industryOn, peekInd, indOf, outOf, fameOf, fameWords, familyOf, familyLearns, stanceBridge, metPeople, FAME } from './fame.js';
import { exampleOf } from './dayplan.js';
import { needsOf, ownStyle } from './intimacy.js';
import { limitsOf } from './private.js';
import { bondOf } from './social.js';
import { pairOf, setStatus, YOU } from './rel.js';
import { addRomance } from './romance.js';
import { approve, rumorPool } from './living.js';
import { sceneHere } from './homerooms.js';
import { seasonDays } from './time.js';
import { note } from './facts.js';
import { tallyEvent } from './tally.js';
/** The numbers (first guesses, tuned by the long run). */
export const STANCE = {
    /** what a romance gain toward you is multiplied by while a stance applies */
    gain: { uneasy: 0.6, told: 0.8, no: 0.5, direct: 0.8, label: 0.9, night: 0.7, nightTold: 0.85 },
    friend: 30, // telling someone yourself: at friend or more
    soften: 60, // friendship at which a stance softens a step a season
    softMax: 4, // steps (two move no to uneasy, four no to fine)
    jealous: 1 / 3, // a partner uneasy about it, after a shoot day you performed in (told first: half that)
    hurt: { romance: 10, approval: 7 }, // a jealous moment: half of a partner's jealousy, friendship never
    breakup: 15, // the talk's Keep working: romance down as the couple ends (friendship never)
    chartSeen: 0.07, // a week with a title of yours on the chart: each partner who doesn't know sees it (about 1 in 4 a month)
};
/** The source a seat belongs to. */
export const srcOf = (seat) => (seat === 'night' ? 'night' : 'industry');
export const peekLife = (g) => g.nightlife;
export const lifeOf = (g) => (g.nightlife ??= {});
const recs = (g, src = 'industry') => (src === 'night' ? peekLife(g)?.stance : peekInd(g)?.stance);
const recOf = (g, who, src = 'industry') => (src === 'night' ? ((lifeOf(g).stance ??= {})[who] ??= {}) : ((indOf(g).stance ??= {})[who] ??= {}));
const peekRec = (g, who, src = 'industry') => recs(g, src)?.[who];
/** (tests, screens) Someone's record for a source, without writing. */
export const stanceRec = (g, who, src = 'industry') => peekRec(g, who, src);
/** (night bars) What sim/nightlife.ts tells this file: is the bars' source on; the last day you worked a bar shift (a
 *  promise to stop is broken by one after it); a profile's night stance weighed by the bar you work at. */
export const nightBridge = { on: () => false, lastDay: () => null, weigh: (_g, _w, _who, s) => s };
const srcOn = (g, w, src) => (src === 'night' ? !!w && nightBridge.on(g, w) : industryOn(g, w));
// the words a source's lines and cards use
const WORK = {
    industry: { work: 'work in adult video', doing: 'performs', stop: 'stop performing' },
    night: { work: 'work at the night bars', doing: 'works the night bars', stop: 'stop working the bars' },
};
const W = (g) => getWorld(g.world);
const rank = (s) => STANCES.indexOf(s);
const atMost = (s, cap) => (rank(s) > rank(cap) ? cap : s);
const COUPLE = ['casual', 'dating', 'engaged', 'married'];
const partnerOf = (g, who) => COUPLE.includes(pairOf(g, who, YOU)?.status ?? '');
const nameOf = (g, who) => g.cast[who]?.name ?? who;
/* ---------- what they think ---------- */
const NO_WORDS = /\bcameras?\b|nobody can know|no one can know|no cameras|never on camera|filmed/i;
/** From someone's profile, when the world sets no stance: a free spirit or an open style is fine; limits about cameras
 *  or nobody knowing, or a devoted style, a deal-breaker; anyone else uneasy. */
export function profileStance(g, who) {
    if (limitsOf(g, who).some(l => NO_WORDS.test(l)))
        return 'no';
    const n = needsOf(g, who);
    if (n.preset === 'free' || ownStyle(g, who) === 'open')
        return 'fine';
    if (n.preset === 'devoted')
        return 'no';
    return 'uneasy';
}
/** Their own stance on a seat of yours, before softening: the world's, else from the profile. Directing is at most
 *  uneasy (a step under performing when the world doesn't say); the label at most uneasy, fine unless performing is a no. */
export function baseStance(g, w, who, seat = 'perform') {
    const r = g.cast[who];
    const set = r ? exampleOf(w, r)?.stance : undefined;
    const perform = set?.perform ?? profileStance(g, who);
    if (seat === 'perform')
        return perform;
    if (seat === 'direct')
        return atMost(set?.direct ?? (perform === 'no' ? 'uneasy' : 'fine'), 'uneasy');
    // (night bars) the bars are a seat of their own: the world's word, else from the profile (sim/nightlife.ts reads
    // which bar you work at to weigh it)
    if (seat === 'night')
        return set?.night ?? nightBridge.weigh(g, w, who, profileStance(g, who));
    return perform === 'no' ? 'uneasy' : 'fine';
}
/** Their stance on a seat now, softened (two steps a stance). */
export function stanceOf(g, w, who, seat = 'perform') {
    const s = baseStance(g, w, who, seat), soft = Math.min(STANCE.softMax, peekRec(g, who, srcOf(seat))?.soft ?? 0);
    return STANCES[Math.max(0, rank(s) - Math.floor(soft / 2))];
}
/* ---------- when it applies ---------- */
/** Days since you last performed (null: never, or A has nothing to say). */
export function sincePerformed(g) {
    const d = performingLink.lastDay(g);
    return d === null || d === undefined ? null : Math.max(0, g.day - d);
}
/** Are you performing now, for stances: A says so, and a season hasn't passed since your last performing day (a
 *  season without performing lifts every stance about it, whatever else A counts). */
export function performingNow(g, w) {
    if (!performingLink.now(g, w))
        return false;
    const since = sincePerformed(g);
    return since === null || since < seasonDays(g);
}
/** The industry's seat a stance is about now: performing, else directing, else a label; null with none. */
export function activeSeat(g, w) {
    if (performingNow(g, w))
        return 'perform';
    if (industryLink.holds(g, w, 'seat', 'direct'))
        return 'direct';
    if (industryLink.holds(g, w, 'seat', 'label'))
        return 'label';
    return null;
}
// the industry is the first source of work people have a stance on (hooks.ts's workSeats; the night bars add theirs)
workSeats.unshift({ id: 'industry', on: (g, w) => industryOn(g, w), seat: activeSeat });
/** The seat a stance is about now, from the first source that's on and holds one (the industry's first); null with
 *  none, or with every source off. */
export function seatNow(g, w) {
    for (const s of workSeats) {
        if (!s.on(g, w))
            continue;
        const seat = s.seat(g, w);
        if (seat)
            return seat;
    }
    return null;
}
/** Is any source of work people have a stance on on (its system and adult content)? */
export const stancesOn = (g, w) => !!w && workSeats.some(s => s.on(g, w));
/** Do they know of your work (the industry's; with `src` 'night', the night bars')? */
export const knows = (g, who, src = 'industry') => !!peekRec(g, who, src)?.knows;
// How a stance applies for one seat: they know of that source's work (told first within a season weighs half).
function appliedTo(g, w, who, seat) {
    const rec = peekRec(g, who, srcOf(seat));
    if (!rec?.knows)
        return null;
    const told = rec.told !== undefined && g.day - rec.told < seasonDays(g);
    let stance = stanceOf(g, w, who, seat);
    if (told && stance === 'no')
        stance = 'uneasy';
    return { seat, stance, told };
}
/** How their stance applies now (null: it doesn't: they don't know, you hold no seat, or the system or adult is off):
 *  the first source that's on, holds a seat and whose work they know of (the industry's first). With the industry the
 *  only source on, as before: its seat, once they know. */
export function applied(g, w, who) {
    if (!stancesOn(g, w))
        return null;
    for (const s of workSeats) {
        if (!s.on(g, w))
            continue;
        const seat = s.seat(g, w);
        if (!seat)
            continue;
        const a = appliedTo(g, w, who, seat);
        if (a)
            return a;
    }
    return null;
}
/** How their stance on one source's work applies now (null: the source is off or holds no seat, or they don't know). */
export function appliedFor(g, w, who, src) {
    if (!w || !srcOn(g, w, src))
        return null;
    const s = workSeats.find(x => x.id === src);
    const seat = s ? s.seat(g, w) : null;
    return seat && srcOf(seat) === src ? appliedTo(g, w, who, seat) : null;
}
/* ---------- the romance hooks ---------- */
/** What a romance gain toward you is multiplied by (1: nothing in your work slows it). */
export function stanceGain(g, who) {
    const a = applied(g, W(g), who);
    if (!a || a.stance === 'fine')
        return 1;
    if (a.seat === 'perform')
        return a.stance === 'no' ? STANCE.gain.no : a.told ? STANCE.gain.told : STANCE.gain.uneasy;
    // (night bars) a weight of its own: lighter than performing when uneasy, as heavy when it's a no
    if (a.seat === 'night')
        return a.stance === 'no' ? STANCE.gain.no : a.told ? STANCE.gain.nightTold : STANCE.gain.night;
    return a.seat === 'direct' ? STANCE.gain.direct : STANCE.gain.label;
}
/** Words for "not yet": what lifts a deal-breaker (never `ever`: it always lifts). */
export const NOT_YET_WHEN = 'you\'ve gone a season without performing';
/** (night bars) …and for the bars (the seat lapses a month after your last bar shift). */
export const NOT_YET_NIGHT = 'you\'ve been away from the night bars for a month';
/** Why they won't start (or move up to) a couple status with you now: a deal-breaker while you perform (night bars:
 *  or while you work the bars). */
export function stanceNotYet(g, who) {
    const w = W(g), a = applied(g, w, who);
    if (a && a.seat === 'perform' && a.stance === 'no')
        return { ever: false, when: NOT_YET_WHEN };
    const n = a?.seat === 'night' ? a : appliedFor(g, w, who, 'night');
    return n && n.stance === 'no' ? { ever: false, when: NOT_YET_NIGHT } : null;
}
stanceLink.gain = (g, x) => stanceGain(g, x);
stanceLink.notYet = (g, x) => stanceNotYet(g, x);
/* ---------- learning of it ---------- */
/** Do you have work for anyone to know of: fame, performing (or having performed), a seat? */
export function hasWork(g, w) {
    return fameOf(g) > 0 || performingLink.now(g, w) || performingLink.lastDay(g) !== null || industryLink.holds(g, w, 'seat', 'direct') || industryLink.holds(g, w, 'seat', 'label');
}
/** People learn of your work (`how`): remembered once, the first way it reached them. Family takes it as family does
 *  (sim/fame.ts); a partner for whom it's a deal-breaker while you perform has the talk. Lines. */
export function learn(g, w, who, how, src = 'industry') {
    if (!srcOn(g, w, src))
        return [];
    // (family learning of the bars has no scene of its own: fame.ts's message is about adult video)
    const out = [], fam = src === 'industry' ? familyOf(g) : [];
    for (const a of new Set(who)) {
        const r = g.cast[a];
        if (!r || r.onset || a === YOU || peekRec(g, a, src)?.knows)
            continue;
        const rec = recOf(g, a, src);
        rec.knows = g.day;
        rec.how = how;
        if (how === 'told')
            rec.told = g.day;
        if (fam.includes(a))
            out.push(...familyLearns(g, w, a));
    }
    out.push(...openTalk(g, w, src));
    return out;
}
stanceBridge.learn = (g, w, who, how) => learn(g, w, who, how);
stanceBridge.knows = (g, who) => knows(g, who);
/** Tell someone yourself (the scene action *Tell them about your work*): they know, told first (their stance weighs
 *  half for a season). Lines; [] when they knew already. */
export function tell(g, w, who, src = 'industry') {
    if (!srcOn(g, w, src) || !g.cast[who] || knows(g, who, src))
        return [];
    const out = learn(g, w, [who], 'told', src);
    const name = nameOf(g, who), s = stanceOf(g, w, who, src === 'night' ? 'night' : activeSeat(g, w) ?? 'perform');
    note(g, `{u} told {0} about {u}'s ${WORK[src].work}.`, [name], [who], g.player.loc, 'life');
    return [`You told ${name} about your work yourself. ${REACT[s](name)}`, ...out];
}
const REACT = {
    fine: n => `${n} takes it in stride.`,
    uneasy: n => `${n} is uneasy about it, but glad you said it first.`,
    no: n => `${n} doesn't like it at all, but glad you said it first: it'll weigh less for a while.`,
};
/* ---------- the talk ---------- */
// The talk waiting for its card, per source (the industry's in `g.industry.out`, the bars' in `g.nightlife`).
const talkSlot = (g, src) => (src === 'night' ? peekLife(g)?.talk : peekInd(g)?.out?.talk);
function clearTalk(g, src) {
    if (src === 'night') {
        const l = peekLife(g);
        if (l?.talk)
            delete l.talk;
        return;
    }
    const o = peekInd(g)?.out;
    if (o?.talk)
        delete o.talk;
}
// The seat a source's talk is about.
const TALK_SEAT = { industry: 'perform', night: 'night' };
// Is the talk due with a partner: a deal-breaker that applies now, not while they give it time, once a season (or
// at once when you said you'd stop and performed again).
function talkDue(g, w, who, src = 'industry') {
    const a = appliedFor(g, w, who, src);
    if (!a || a.seat !== TALK_SEAT[src] || a.stance !== 'no' || !partnerOf(g, who))
        return false;
    const rec = peekRec(g, who, src);
    if (rec.wait !== undefined && g.day < rec.wait)
        return false;
    if (brokenPromise(g, w, rec, src))
        return true;
    return rec.talk === undefined || g.day - rec.talk >= seasonDays(g);
}
const lastWorked = (g, w, src) => (src === 'night' ? nightBridge.lastDay(g, w) : performingLink.lastDay(g));
const brokenPromise = (g, w, rec, src = 'industry') => rec.promise !== undefined && (lastWorked(g, w, src) ?? -Infinity) > rec.promise;
/** The first partner whose talk is due gets it (one card at a time, per source). Lines. */
export function openTalk(g, w, src = 'industry') {
    const t = talkSlot(g, src);
    if (t && talkNow(g, w, src))
        return [];
    const who = Object.keys(recs(g, src) ?? {}).find(a => talkDue(g, w, a, src));
    if (!who) {
        if (t)
            clearTalk(g, src);
        return [];
    }
    return startTalk(g, w, who, src);
}
/** The talk begins with someone (a partner it's a deal-breaker for, by itself; anyone through the scene action *Talk
 *  about your work*). Lines. */
export function startTalk(g, w, who, src = 'industry') {
    if (!srcOn(g, w, src) || !g.cast[who])
        return [];
    const rec = recOf(g, who, src), broken = brokenPromise(g, w, rec, src);
    rec.talk = g.day;
    const card = { who, at: nowAbs(g), ...(broken ? { broken: true } : {}) };
    if (src === 'night')
        lifeOf(g).talk = card;
    else
        outOf(g).talk = card;
    return [`${nameOf(g, who)} wants to talk about your ${WORK[src].work}.`];
}
/** The talk waiting for its card now (null: none, or it no longer applies). Nothing is written. The industry's by
 *  default (the Take app's card); `src` 'night': the bars' (its card carries `src`). */
export function talkNow(g, w, src = 'industry') {
    const t = srcOn(g, w, src) ? talkSlot(g, src) : undefined;
    if (!t || !g.cast[t.who])
        return null;
    const a = appliedFor(g, w, t.who, src);
    if (!a || a.stance === 'fine')
        return null;
    return { who: t.who, name: nameOf(g, t.who), at: t.at, partner: partnerOf(g, t.who), broken: !!t.broken, stance: a.stance, ...(src === 'night' ? { src } : {}) };
}
const ENDED = {
    industry: n => `${n} ended it: they can't be with someone who performs. Once you've stopped for a season, the door is open again.`,
    night: n => `${n} ended it: they can't be with someone who works the night bars. Once you've been away from the bars a month, the door is open again.`,
};
/** The talk's three answers. *Keep working*: a partner ends it (a breakup that can be mended: `was`, romance down,
 *  friendship untouched), anyone else's mind stays as it is. *Stop performing* (night bars: stop working the bars):
 *  they're relieved (a promise; working again brings the talk back at once). *Give it time*: a partner stays a season
 *  whatever happens. Stop and time soften the stance a step. Lines; [] with no talk now. */
export function answerTalk(g, w, how, src = 'industry') {
    const t = talkNow(g, w, src);
    clearTalk(g, src);
    if (!t)
        return [];
    const rec = recOf(g, t.who, src), name = t.name;
    if (how === 'keep') {
        if (!t.partner || t.stance !== 'no')
            return [`${name} listens, but it doesn't change how they feel about it.`];
        setStatus(g, t.who, YOU, null);
        addRomance(g, t.who, -STANCE.breakup);
        rec.left = g.day;
        delete rec.wait;
        delete rec.promise;
        note(g, `{0} ended it with {u} over {u}'s ${WORK[src].work}.`, [name], [t.who], g.player.loc, 'love');
        return [ENDED[src](name)];
    }
    rec.soft = Math.min(STANCE.softMax, (rec.soft ?? 0) + 1);
    if (how === 'stop') {
        rec.promise = g.day;
        delete rec.wait;
        note(g, `{u} told {0} they would ${WORK[src].stop}.`, [name], [t.who], g.player.loc, 'love');
        return [`${name} is relieved: you said you'd ${WORK[src].stop}.`];
    }
    if (t.partner)
        rec.wait = g.day + seasonDays(g);
    note(g, '{0} agreed to give {u}\'s work some time.', [name], [t.who], g.player.loc, 'love');
    return [t.partner ? `${name} will give it time: a season, and then you'll talk again.` : `${name} will give it some thought.`];
}
/* ---------- after a shoot ---------- */
/** A shoot wrapped (`onWrap`): a partner uneasy about it may have a jealous moment (half a partner's jealousy: romance
 *  and approval, never friendship). Lines. */
export function afterShoot(g, w, t, rnd = Math.random) {
    if (!industryOn(g, w) || !t.you.includes('perform') || t.cancelled)
        return [];
    const out = [];
    for (const who of Object.keys(recs(g) ?? {})) {
        const a = appliedFor(g, w, who, 'industry');
        if (!a || a.seat !== 'perform' || a.stance !== 'uneasy' || !partnerOf(g, who))
            continue;
        if (!(rnd() < STANCE.jealous * (a.told ? 0.5 : 1)))
            continue;
        const rec = recOf(g, who), name = nameOf(g, who);
        addRomance(g, who, -STANCE.hurt.romance);
        approve(g, who, -STANCE.hurt.approval);
        rec.jealous = g.day;
        tallyEvent(g, 'jealous', 1, who);
        note(g, '{0} was jealous after {u}\'s shoot.', [name], [who], g.player.loc, 'love');
        out.push(`${name} had a hard time with your shoot today: romance −${STANCE.hurt.romance}.`);
    }
    return out;
}
onWrap.push((g, w, t) => afterShoot(g, w, t));
// A release: the people of Tokyo in it know (they were there).
onRelease.push((g, w, t) => (industryOn(g, w) ? learn(g, w, t.cast.filter(a => a !== YOU && !!g.cast[a] && !g.cast[a].onset), 'seen') : []));
/* ---------- day by day ---------- */
/** The day's settling (also called by tests with a roll): word reaching people (a rumor about your work, being in the
 *  industry, fame of 60, a title on the chart while they're your partner), softening by friendship, the talk. Lines. */
export function stanceDay(g, w, rnd = Math.random) {
    if (!industryOn(g, w) || !peekInd(g) || !hasWork(g, w))
        return [];
    const out = [];
    // a rumor about your work (sim/fame.ts starts them with ids beginning `av:`)
    for (const r of rumorPool(g))
        if (r.id.startsWith('av:')) {
            const who = r.knownBy.filter(a => a !== YOU && !knows(g, a));
            if (who.length)
                out.push(...learn(g, w, who, 'rumor'));
        }
    // the industry's own people know everyone in it
    const inside = residentsOf(g).filter(r => r.occupation === w.industry.job && !knows(g, r.avatar)).map(r => r.avatar);
    if (inside.length)
        out.push(...learn(g, w, inside, 'industry'));
    if (fameOf(g) >= FAME.knows) {
        const met = metPeople(g).filter(a => !knows(g, a));
        if (met.length)
            out.push(...learn(g, w, met, 'fame'));
    }
    if (g.day % 7 === 0 && industryLink.holds(g, w, 'chart', 'top 10')) {
        const seen = residentsOf(g).filter(r => partnerOf(g, r.avatar) && !knows(g, r.avatar) && rnd() < STANCE.chartSeen).map(r => r.avatar);
        if (seen.length)
            out.push(...learn(g, w, seen, 'seen'));
    }
    softenAll(g);
    out.push(...openTalk(g, w));
    return out;
}
/** Softening: a step each season at friendship 60+ (and a partner's season of giving it time ends), for a source's
 *  records. */
export function softenAll(g, src = 'industry') {
    for (const [who, rec] of Object.entries(recs(g, src) ?? {})) {
        if (!g.cast[who])
            continue;
        if (rec.wait !== undefined && g.day >= rec.wait)
            delete rec.wait;
        if (bondOf(g, who) < STANCE.soften) {
            delete rec.fsoft;
            continue;
        }
        if (rec.fsoft === undefined) {
            rec.fsoft = g.day;
            continue;
        }
        if (g.day - rec.fsoft >= seasonDays(g)) {
            rec.fsoft = g.day;
            if ((rec.soft ?? 0) < STANCE.softMax)
                rec.soft = (rec.soft ?? 0) + 1;
        }
    }
}
onDay.push((g, w) => stanceDay(g, w));
/* ---------- the scene actions: telling them, talking it through ---------- */
const TELL = 'x-avtell-', TALK = 'x-avtalk-';
/** The actions offered where you are: *Tell <name> about your work* (someone here at friend or more who doesn't know),
 *  *Talk about your work with <name>* (someone here who knows and is uneasy or against it, once a season). */
export function stanceActions(g, w) {
    if (!industryOn(g, w) || !hasWork(g, w) || peekInd(g)?.out?.talk)
        return [];
    const out = [];
    for (const r of sceneHere(g, w).filter(x => !x.onset && x.avatar !== YOU)) {
        if (!knows(g, r.avatar)) {
            if (bondOf(g, r.avatar) < STANCE.friend)
                continue;
            const s = stanceOf(g, w, r.avatar, activeSeat(g, w) ?? 'perform');
            out.push({ id: TELL + r.avatar, name: 'Your work', label: `Tell ${r.name} about your work`, icon: '🎬', cost: 0, minutes: 20, effects: {},
                outcomes: [{ weight: 1, text: `{{user}} tells ${r.name} about their work in adult video, before ${r.name} hears it from someone else. ${REACT[s](r.name)}` }] });
            continue;
        }
        const a = appliedFor(g, w, r.avatar, 'industry'), rec = peekRec(g, r.avatar);
        if (!a || a.stance === 'fine' || (rec.talk !== undefined && g.day - rec.talk < seasonDays(g)))
            continue;
        out.push({ id: TALK + r.avatar, name: 'Your work', label: `Talk about your work with ${r.name}`, icon: '🎬', cost: 0, minutes: 30, effects: {},
            outcomes: [{ weight: 1, text: `{{user}} and ${r.name} talk openly about {{user}}'s work in adult video and how ${r.name} feels about it.` }] });
    }
    return out;
}
engineActions.push(stanceActions);
onAction.push((g, w, a) => {
    if (a.id.startsWith(TELL))
        tell(g, w, a.id.slice(TELL.length));
    else if (a.id.startsWith(TALK))
        startTalk(g, w, a.id.slice(TALK.length));
});
/* ---------- what the AI is told ---------- */
const SEAT_WORDS = { perform: 'work in adult video', direct: 'directing adult video', label: 'adult video label', stills: 'stills photography for adult video', night: 'work at the night bars' }; // (stills: never a stance's seat, activeSeat)
/** For each person here who knows: their stance in words ("Kaho is uneasy about {{user}}'s work in adult video"), and
 *  an ex who left over it once it has lifted. */
export function stanceLines(g, w, present) {
    if (!industryOn(g, w))
        return [];
    const parts = [];
    for (const r of present) {
        const rec = peekRec(g, r.avatar);
        if (!rec?.knows)
            continue;
        const a = appliedFor(g, w, r.avatar, 'industry');
        if (a) {
            const what = `{{user}}'s ${SEAT_WORDS[a.seat]}`;
            parts.push(a.stance === 'fine' ? `${r.name} knows about ${what} and is fine with it`
                : a.stance === 'uneasy' ? `${r.name} is uneasy about ${what}${a.told ? ', but glad {{user}} told them first' : ''}${rec.jealous !== undefined && g.day - rec.jealous < 3 ? ' (hurt after the last shoot)' : ''}`
                    : `${r.name} can't accept ${what}: no romance with {{user}} while {{user}} performs`);
        }
        else if (rec.left !== undefined && !performingNow(g, w))
            parts.push(`${r.name} ended it with {{user}} over performing, but {{user}} has stopped since, and ${r.name} could be open to trying again`);
        else
            parts.push(`${r.name} knows about {{user}}'s past work in adult video`);
    }
    const t = talkNow(g, w), here = t && present.some(r => r.avatar === t.who);
    if (here)
        parts.push(`${t.name} wants to talk seriously about {{user}}'s work${t.broken ? ': {{user}} said they would stop, and didn\'t' : ''}`);
    return parts.length ? [`About {{user}}'s work in adult video: ${parts.join('; ')}.`] : [];
}
sceneLines.push((g, w, present) => stanceLines(g, w, present));
/* ---------- the condition keys `fame` and `stance` ---------- */
/** The person a `stance:` value names (full name, or first name, any case). */
function named(g, n) {
    const s = n.trim().toLowerCase();
    return residentsOf(g).find(r => r.name.toLowerCase() === s) ?? residentsOf(g).find(r => r.name.toLowerCase().split(/\s+/)[0] === s) ?? null;
}
const STANCE_V = /^(.*\S)\s+(fine|uneasy|no)$/i;
/** Their stance on what you do now (performing, else directing, else a label; performing with none), softened. */
export function stanceNow(g, w, who) {
    return stanceOf(g, w, who, activeSeat(g, w) ?? 'perform');
}
const prev = { holds: industryLink.holds, words: industryLink.words, count: industryLink.count };
industryLink.holds = (g, w, key, v) => {
    if (key === 'fame')
        return industryOn(g, w) && /^\d+$/.test(v) && fameOf(g) >= Number(v);
    if (key === 'stance') {
        const m = STANCE_V.exec(v), r = m ? named(g, m[1]) : null;
        return industryOn(g, w) && !!r && stanceNow(g, w, r.avatar) === m[2].toLowerCase();
    }
    return prev.holds(g, w, key, v);
};
industryLink.words = (g, w, key, v) => {
    if (key === 'fame')
        return /^\d+$/.test(v) ? `a fame of ${Number(v)} (${Math.floor(fameOf(g))} now)` : '';
    if (key === 'stance') {
        const m = STANCE_V.exec(v);
        if (!m)
            return '';
        const r = named(g, m[1]), s = m[2].toLowerCase();
        return `${r?.name ?? m[1]} ${s === 'fine' ? 'fine with' : s === 'uneasy' ? 'uneasy about' : 'against'} your work in adult video`;
    }
    return prev.words(g, w, key, v);
};
industryLink.count = (g, w, key, v) => {
    if (key === 'fame')
        return /^\d+$/.test(v) ? Math.floor(fameOf(g)) : null;
    if (key === 'stance')
        return null;
    return prev.count(g, w, key, v);
};
/** Everyone's stance as a screen might list it (people who know, or anyone with a record): who, the stance now, whether
 *  it applies, how they learned. */
export function stancesView(g, w) {
    if (!industryOn(g, w))
        return [];
    return Object.entries(recs(g) ?? {}).filter(([a]) => !!g.cast[a]).map(([a, rec]) => {
        const ap = appliedFor(g, w, a, 'industry');
        return { who: a, name: nameOf(g, a), stance: ap?.stance ?? stanceNow(g, w, a), applies: !!ap && ap.stance !== 'fine', knows: !!rec.knows, how: rec.how, told: rec.told !== undefined, left: rec.left !== undefined };
    });
}
export { fameWords };
