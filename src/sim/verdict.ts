// The scene verdict (requirements S-14): when a scene ends (you leave, sleep, skip time, someone who spoke leaves,
// every 30 messages, a "Play as" switch), one quiet AI call reads what was said and judges how it changed what each
// resident who spoke feels about you, in a fixed format (`Name | friendship ±n | romance ±n | why`). It judges what
// the in-scene sources missed (it's told what they already counted), so the same warmth isn't counted twice. With
// "Relationships between people" on, it also says how the scene changed what two residents who both spoke feel about
// each other (`A > B | …`). With adult content on, where a private moment could have happened (a private place, with
// someone ready for it), a line may end with `| intimate`: it counts as one, for less than a private action
// (sim/private.ts). With the Plans system on, a meet-up agreed in the scene comes back as a `Plan | …` line, and the
// engine makes the plan (or the person takes it back by text) as if you had asked in person (sim/plans.ts,
// agreeInScene); it is asked for even with the verdict itself switched off.
// Capture, settle, then ask: the scene is read and its messages settled at once (so swiping or hiding lines later
// can't race with it), and the answer is applied when it comes back. A failure applies nothing and isn't retried.
import { saveGame, nowAbs, notify, toast, TUT, adultOn, type Save, residentIds } from '../core/store.js';
import { tr } from '../core/tr.js';
import { agreeInScene, type SceneAgree } from './plans.js';
import { hm, weekday } from './time.js';
import { systemOn, type WorldDef } from '../core/world.js';
import { quiet, personaName, speakerOf } from '../st/bridge.js';
import { openMessages, openTotals, openSince, readyToSettle, settleNow, addSettled, textOf } from './msglog.js';
import { fr, ro, gain, lose, relOf, relCfg, SOURCES, YOU, type Applied, type DaySnap, type Meter } from './rel.js';
import { facts, factText, placeName } from './facts.js';
import { romanceBlocked, familyBlocked } from './family.js';
import { finishMoments } from './moments.js';
import { toldInScene } from './threads.js';
import { grudgeOf, holdGrudge, makeUp, GRUDGE } from './grudges.js';
import type { Change } from './romance.js';
import { verdictCould, verdictIntimate } from './private.js';
import { privateScene } from './scenepeople.js';
import { scenePlace } from './homerooms.js';

export const MIN_MESSAGES = 4;   // passing through a place (a greeting, a word) costs no AI call
export const verdictOn = (g: Save) => relCfg(g).verdict !== false;
// Talk that names a day or an hour: only then is a plan worth asking about (with the verdict off, or after a reply).
export const TIME_TALK = /\b\d{1,2}(:\d{2})?\s*(am|pm|h|o'?clock)\b|\b\d{1,2}:\d{2}\b|\b(at|by|around) (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight|\d{1,2})\b|\b(tonight|tomorrow|this evening|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
// The "Plan | …" line's format, for the verdict and the check after a reply (sim/talkplans.ts).
export const planFormat = (g: Save, w: WorldDef, me: string) =>
    `Plan | Name | the place, as named in the scene | today 21:00 | hang out\n` +
    `The day is today, tomorrow or a weekday (now it is ${weekday(g.day)}, ${hm(g.minutes)}), then the time in 24-hour form; if only a part of the day was said, write that instead (tomorrow evening), and if no time at all, the day alone (Sunday). One line for each plan. ${systemOn(w, 'romance') ? 'Write date instead of hang out for a romantic date. ' : ''}For ${me}'s home write: ${me}'s home. If they said or clearly showed they would skip work or take time off for it, end the line with: | skips work. `;

/* ---------- the answer ---------- */

/** One line of a verdict. `to`: an "A > B" line (how A's feelings for B changed). `madeUp`: the optional "made up"
 *  marker: you apologized or made amends, which ends a grudge (sim/grudges.ts). `intimate` (adult content): the optional
 *  "intimate" marker, there only when given: the scene was a private moment between them and you. */
export interface VerdictLine { name: string; to?: string; f: number; r: number; why: string; madeUp: boolean; intimate?: true }
const LINE = /^\s*[-*•]?\s*([^|\n>]+?)\s*(?:>\s*([^|\n]+?)\s*)?\|\s*friendship\s*([+-]?\s*\d)\s*\|\s*romance\s*([+-]?\s*\d)\s*\|\s*([^|\n]+?)\s*((?:\|\s*(?:made\s*up|intimate)\s*)*)$/i;
const step = (v: string) => Math.max(-3, Math.min(3, Number(v.replace(/\s+/g, '')) || 0));
export function parseVerdict(text: string): VerdictLine[] {
    const out: VerdictLine[] = [];
    for (const raw of String(text ?? '').replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, '').split('\n')) {
        const m = LINE.exec(raw.replace(/\*\*/g, ''));
        if (!m) continue;
        const marks = (m[6] ?? '').toLowerCase();
        out.push({ name: m[1].trim(), ...(m[2] ? { to: m[2].trim() } : {}), f: step(m[3]), r: step(m[4]), why: m[5].trim().slice(0, 160), madeUp: /made\s*up/.test(marks), ...(marks.includes('intimate') ? { intimate: true as const } : {}) });
    }
    return out;
}

// "Plan | Name | place | when | hang out [| skips work]": a meet-up the scene agreed on.
export function parsePlans(text: string): SceneAgree[] {
    const out: SceneAgree[] = [];
    for (const raw of String(text ?? '').replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, '').split('\n')) {
        const p = raw.replace(/\*\*/g, '').replace(/^\s*[-*•]\s*/, '').split('|').map(x => x.trim());
        if (p.length < 4 || !/^plans?$/i.test(p[0]) || !p[1] || !p[2] || !p[3]) continue;
        out.push({ name: p[1], place: p[2].slice(0, 80), when: p[3], kind: p[4] ?? '', skip: p.slice(4).some(x => /skip|time off|day off/i.test(x)) });
    }
    return out;
}

/* ---------- judging a scene ---------- */

export interface Verdict { day: number; changes: Change[] }
const NONE = { done: Promise.resolve(null as Verdict | null) };
let capturing = false;

// Ends the scene for the records and, when there's enough to judge, asks for the verdict. `end`: the scene is over
// (leaving, sleeping, "Play as"), so it settles even when it's too short to judge; otherwise (a time skip, someone
// leaving, a long scene) nothing happens under 4 messages. Returns the pending answer (applied when it comes).
export async function verdictNow(g: Save, w: WorldDef, reason: string, { end = false } = {}): Promise<{ done: Promise<Verdict | null> }> {
    if (TUT.save || capturing) return NONE;
    capturing = true;
    try {
        await readyToSettle();   // replies still being read are judged first
        const msgs = openMessages();
        if (!end && msgs.length < MIN_MESSAGES) return NONE;
        // capture what the scene was
        const me = personaName();
        const spoke = [...new Set(msgs.filter(m => !m.is_user).map(m => speakerOf(m) ?? ''))].filter(a => g.cast[a]?.met && !g.cast[a].onset);   // ((adult industry) a performer on a set: never judged)
        const people = spoke.map(a => ({ avatar: a, name: g.cast[a].name }));
        const counted = openTotals(g);
        const since = openSince(g);
        const noted = facts(g).filter(f => f.at >= since).map(f => `- ${placeName(g, w, f.place)}: ${factText(f, me)}`);
        let talk = msgs.map(m => `${m.is_user ? me : String(m.name ?? '')}: ${textOf(m).slice(0, 400)}`).join('\n');
        if (talk.length > 9000) talk = talk.slice(-9000);
        const playing = String((g as any).swap?.avatar ?? '');
        const day = g.day;
        // the moments the story was asked to play with the people who spoke are done (A-0)
        const finished = finishMoments(g, spoke);
        toldInScene(g, w, finished);   // a secret told in this scene is known from now
        const moments = finished.map(m => `${g.cast[m.who]?.name ?? ''}: ${m.text}`);
        // then settle: from here on, editing these messages changes nothing
        settleNow(`v${nowAbs(g)}`);
        // with the verdict off, a call only for plans, and only when the talk named a day or an hour
        const judge = verdictOn(g), plans = systemOn(w, 'plans') && (judge || TIME_TALK.test(talk));
        if (msgs.length < MIN_MESSAGES || !people.length || (!judge && !plans)) { console.debug('[Mundi] scene verdict skipped:', reason, `${msgs.length} messages`); return NONE; }
        console.debug('[Mundi] scene verdict queued:', reason, `${msgs.length} messages`);
        const romance = systemOn(w, 'romance');
        const between = systemOn(w, 'relations') && people.length >= 2;
        // (adult) who a private moment could have happened with here: the verdict may say it did
        const privateHere = adultOn(g) && romance && privateScene(g, w, scenePlace(g, w));
        const could = people.filter(p => verdictCould(g, w, p.avatar, privateHere)).map(p => p.avatar);
        const hurt = people.map(p => { const gr = grudgeOf(g, p.avatar); return gr ? `${p.name} (${gr.tag.replace(/^Hurt: /, '')})` : ''; }).filter(Boolean);
        const already = people.map(p => { const c = counted[p.avatar]; return c && (c.f || c.r) ? `${p.name}: friendship ${c.f >= 0 ? '+' : ''}${c.f.toFixed(1)}${c.r ? `, romance ${c.r >= 0 ? '+' : ''}${c.r.toFixed(1)}` : ''}` : ''; }).filter(Boolean);
        const plansAsk = plans ? `If ${me} and one of them clearly agreed in this scene to meet up later on a given day (both said yes; not a vague "sometime", not called off), add a line for each plan, exactly like this:\n` + planFormat(g, w, me) : '';
        const prompt = `A scene in ${w.name} between ${me} and ${people.map(p => p.name).join(', ')} has just ended.\n\n` +
            `${noted.length ? `What surely happened meanwhile:\n${noted.join('\n')}\n\n` : ''}What was said:\n${talk}\n\n` +
            `${judge && moments.length ? `The story asked for these moments in this scene (judge how ${me} responded to them, if they happened): ${moments.join(' ')}\n\n` : ''}` +
            `${judge && already.length ? `Already counted during the scene (from talking and warm replies, in points): ${already.join('; ')}. Judge only what that missed; do not count the same warmth again.\n\n` : ''}` +
            (judge ? `Judge how this scene changed how each of these people feels about ${me}: ${people.map(p => p.name).join(', ')}. Write one line for each, exactly like this:\n` +
            `Name | friendship +1 | romance 0 | a short reason\n` +
            `Friendship${romance ? ' and romance go' : ' goes'} from -3 to +3; 0 when nothing changed. ${romance ? 'Romance only moves with flirting, a date or intimacy. ' : 'Always write romance 0. '}` +
            `Insults, fights, cruelty or broken promises are negative. Be honest, not generous. ` : `Say only whether ${me} made plans with ${people.map(p => p.name).join(', ')}. `) +
            (judge && hurt.length ? `Still hurt by ${me}: ${hurt.join('; ')}. If ${me} sincerely apologized or made amends to one of them in this scene, end that person's line with: | made up. ` : '') +
            (judge && could.length ? `If ${me} and ${could.length > 1 ? 'one of them' : people.find(p => p.avatar === could[0])!.name} clearly had sex in this scene (more than flirting or kissing), end that person's line with: | intimate. ` : '') +
            (judge && between ? `When the scene clearly changed how one of them feels about another of them (not about ${me}), add a line for that too, like this:
${people[0].name} > ${people[1].name} | friendship -1 | romance 0 | a short reason
` : '') +
            plansAsk + `Write only the lines${judge ? '' : ' (nothing if there were no such plans)'}.`;
        const done = quiet(prompt, 400, 'You judge how a scene changed relationships. You answer only with lines in the given format.')
            .then(async out => { const v = judge ? apply(g, w, out, people, playing, day, could) : null; if (plans) await scenePlans(g, w, out, people); return v; })
            .catch(e => { console.warn('[Mundi] scene verdict', e); return null; });
        return { done };
    } finally { capturing = false; }
}

// Applies an answer to the values as they are now. Each step is worth 2 points; gains are paced, losses in full.
// `could`: (adult) who a private moment could have happened with when the scene was captured.
function apply(g: Save, w: WorldDef, out: string, people: { avatar: string; name: string }[], playing: string, day: number, could: string[] = []): Verdict | null {
    const lines = parseVerdict(out);
    if (!lines.length) { console.debug('[Mundi] scene verdict: no usable lines'); return null; }
    // toward whom: you, unless you switched to someone else since (then the one you were)
    const sw = (g as any).swap;
    const to = String(sw?.avatar ?? '') === playing ? YOU : (playing || String(sw?.origCard ?? '') || YOU);
    const changes: Change[] = [];
    const st = relOf(g);
    const who = (n: string) => people.find(x => x.name.toLowerCase() === n.toLowerCase());
    const done = new Set<string>();
    for (const l of lines) {
        if (l.to) {   // "A > B": how A's feelings for B changed (both spoke in the scene)
            const a = who(l.name), b = who(l.to);
            if (!a || !b || a === b || !systemOn(w, 'relations') || done.has(`${a.avatar}>${b.avatar}`)) continue;
            done.add(`${a.avatar}>${b.avatar}`);
            const ch = moveBy(g, a.avatar, b.avatar, l.f, systemOn(w, 'romance') && !familyBlocked(g, a.avatar, b.avatar) ? l.r : 0);
            if (ch.length) addSettled(g, { fp: 'verdict', who: a.avatar, kind: 'verdict', at: nowAbs(g), why: `${l.why} (${b.name})`, ch });
            continue;
        }
        const p = who(l.name);
        if (!p || changes.some(c => c.avatar === p.avatar)) continue;
        const f0 = Math.round(fr(g, p.avatar, to)), r0 = Math.round(ro(g, p.avatar, to));
        const ch = moveBy(g, p.avatar, to, l.f, systemOn(w, 'romance') && !romanceBlocked(g, p.avatar) ? l.r : 0);
        changes.push({ avatar: p.avatar, name: p.name, why: l.why, f0, f1: Math.round(fr(g, p.avatar, to)), r0, r1: Math.round(ro(g, p.avatar, to)) });
        addSettled(g, { fp: 'verdict', who: p.avatar, kind: 'verdict', at: nowAbs(g), why: l.why, ch });
        // a clear loss leaves a grudge; amends end one (A-4; only toward you)
        if (to === YOU) { if (l.madeUp) makeUp(g, p.avatar); else if (l.f <= -2) holdGrudge(g, p.avatar, l.why, l.f <= -3 ? GRUDGE.worse : GRUDGE.days); }
        // (adult) a private moment the scene was, where one could have happened
        if (l.intimate && to === YOU && could.includes(p.avatar) && adultOn(g)) verdictIntimate(g, w, p.avatar);
        if (st.day?.day === day) (st.day.why[p.avatar] ??= []).push(l.why);
    }
    saveGame(); notify();
    return { day, changes };
}

// The plans the scene agreed on, made by the engine (sim/plans.ts); you hear what came of each one.
async function scenePlans(g: Save, w: WorldDef, out: string, people: { avatar: string; name: string }[]) {
    let any = false;
    for (const l of parsePlans(out)) {
        const p = people.find(x => x.name.toLowerCase() === l.name.toLowerCase());
        if (!p) continue;
        const ans = await agreeInScene(g, w, p.avatar, l);
        any = true;
        if (ans.made) tellPlan(g, p.name, ans);
        else if (ans.why === 'unclear') toast(fmt('You agreed to meet {0}, but not clearly where or when: make the plan from their page in People.', p.name), 'info');
        else if (!ans.known && ans.why && ans.why !== 'late') toast(fmt("{0} can't make the plan after all (see your messages).", p.name), 'warn');
        console.debug('[Mundi] scene plan:', p.name, l, ans);
    }
    if (any) { saveGame(); notify(); }
}
const fmt = (t: string, ...a: string[]) => tr(t).replace(/\{(\d)\}/g, (_, n) => a[Number(n)] ?? '');
export const whenText = (g: Save, at: number) => { const d = Math.floor(at / 1440); return d === g.day ? fmt('today at {0}', hm(at % 1440)) : d === g.day + 1 ? fmt('tomorrow at {0}', hm(at % 1440)) : fmt('on {0} at {1}', tr(weekday(d)), hm(at % 1440)); };
/** The notice for a plan made from the scene. */
export const tellPlan = (g: Save, name: string, ans: { skip?: true; where?: string; at?: number }) =>
    toast(ans.skip ? fmt('Plans with {0}: {1}, {2} (they skip work for it).', name, ans.where ?? '', whenText(g, ans.at!)) : fmt('Plans with {0}: {1}, {2}.', name, ans.where ?? '', whenText(g, ans.at!)), 'success');

// x's feelings toward y move by verdict steps (gains paced, losses in full); returns what changed, for the records.
function moveBy(g: Save, x: string, y: string, f: number, r: number) {
    const ch: { x: string; y: string; m: Meter; d: number; fat: number }[] = [];
    for (const [m, steps] of [['f', f], ['r', r]] as [Meter, number][]) {
        const n = steps * SOURCES.verdict;
        if (n > 0) { const a: Applied = gain(g, m, x, y, n); if (a.d || a.fat) ch.push({ x, y, m, ...a }); }
        else if (n < 0) { const d = lose(g, m, x, y, n); if (d) ch.push({ x, y, m, d: -d, fat: 0 }); }
    }
    return ch;
}

/* ---------- the end of the day ---------- */

// A copy of the day's start values (take it before the night passes: a change after midnight starts a new day).
export const daySnapshot = (g: Save, day: number): DaySnap | null => { const d = relOf(g).day; return d?.day === day ? structuredClone(d) : null; };
// A night begun after midnight ended the day before: what changed since midnight was in that day's recap, so the day
// you wake into starts again from here (at its next change).
export const restartDay = (g: Save) => { delete relOf(g).day; };
// How the day went with everyone: from the day's start values to now, whatever moved them; the reasons come from
// the day's verdicts (and the last one's, when it came after the night).
export function dayChanges(g: Save, start: DaySnap | null, last: Verdict | null): Change[] {
    if (!start) return last?.changes ?? [];
    const why = (a: string) => [...(start.why[a] ?? []), ...(last?.changes.filter(c => c.avatar === a).map(c => c.why) ?? [])];
    const ids = new Set([...Object.keys(start.snap), ...residentIds(g)]);
    const out: Change[] = [];
    for (const a of ids) {
        if (!g.cast[a] || a === YOU) continue;
        const [f0, r0] = (start.snap[a] ?? [0, 0]).map(Math.round);
        const f1 = Math.round(fr(g, a, YOU)), r1 = Math.round(ro(g, a, YOU));
        if (f0 === f1 && r0 === r1) continue;
        out.push({ avatar: a, name: g.cast[a].name, why: [...new Set(why(a))].join('; '), f0, f1, r0, r1 });
    }
    return out;
}

/* ---------- someone who spoke left ---------- */

// Called when the scene's people change (syncScene): a resident who spoke and isn't here any more ends that part.
export function checkLeft(g: Save, w: WorldDef, here: string[]) {
    const msgs = openMessages();
    if (msgs.length < MIN_MESSAGES) return;
    const gone = msgs.some(m => { const a = !m.is_user && speakerOf(m); return a && g.cast[a] && !here.includes(a); });
    if (gone) void verdictNow(g, w, 'someone who spoke left');
}
