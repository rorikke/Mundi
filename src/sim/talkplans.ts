// Plans agreed in the chat, read right after the reply that agrees them (the scene verdict, sim/verdict.ts, still
// catches what this misses when the scene ends). Only a reply whose exchange names a day or an hour costs a call: a
// tiny question about the last messages, answered in the verdict's `Plan | …` format, and the engine makes the plan
// as if you'd asked in person (sim/plans.ts, agreeInScene). The plan belongs to that reply until the scene is settled:
// swiped away, edited or deleted, the plan goes with it, and the new reply is read in its turn. A plan the engine
// refuses isn't texted about: the scene is told, so the character takes it back in their next reply.
import { game, saveGame, notify, toast, nowAbs, type Save } from '../core/store.js';
import { getWorld, systemOn, type WorldDef } from '../core/world.js';
import { tr } from '../core/tr.js';
import { quiet, personaName, speakerOf, saveChat } from '../st/bridge.js';
import { fpOf, textOf, openScene, openMessages } from './msglog.js';
import { parsePlans, planFormat, TIME_TALK, tellPlan } from './verdict.js';
import { agreeInScene, dropScenePlan, talkFixes, talkAsks, when } from './plans.js';
import { social } from './social.js';

/** A plan made from a reply: `fp` the reply, `scene` the open window it belongs to (msglog's openScene). */
interface TalkPlan { fp: string; scene: string; appt: string; avatar: string; facts?: string[]; prevSkip?: number | null }
const made = (g: Save): TalkPlan[] => ((social(g) as any).talkPlans ??= []);
const CONTEXT = 6;   // the last messages the question reads
const ASK_HOLD = 180;   // minutes an invitation said in the scene waits for its answer
const asking = new Set<string>();
const fmt = (t: string, ...a: string[]) => tr(t).replace(/\{(\d)\}/g, (_, n) => a[Number(n)] ?? '');

// Called after each reconcile (sim/msglog.ts) with the open messages.
export function afterReconcile(win: any[]) {
    const g = game();
    const w = g && getWorld(g.world);
    if (!g || !w || !systemOn(w, 'plans')) return;
    const scene = openScene(g), here = new Set(win.map(fpOf));
    let changed = false;
    // a settle point since then: those plans are the scene's for good
    const list = made(g), keep: TalkPlan[] = [];
    for (const p of list) {
        if (p.scene !== scene) { changed = true; continue; }
        if (here.has(p.fp)) { keep.push(p); continue; }
        // the reply that made it is gone: so is the plan
        if (dropScenePlan(g, p)) toast(fmt('The plan with {0} is off: that reply is gone.', g.cast[p.avatar]?.name ?? ''), 'info');
        changed = true;
    }
    if (keep.length !== list.length) (social(g) as any).talkPlans = keep;
    // a refusal the scene was told about: until the reply it came from goes, or that person speaks again
    const last = win.at(-1);
    const lastWho = last && !last.is_user ? speakerOf(last) ?? '' : '';
    const fixes = talkFixes(g), lastFp = last ? fpOf(last) : '';
    const still = fixes.filter(f => here.has(f.fp) && !(f.avatar === lastWho && f.fp !== lastFp));
    if (still.length !== fixes.length) { (social(g) as any).talkFix = still; changed = true; }
    // an invitation said in the scene counts while its time is ahead, for a few hours (swipes keep it)
    const asks = talkAsks(g), now = nowAbs(g), live = asks.filter(a => a.at > now && now - (a.asked ?? now) <= ASK_HOLD);
    if (live.length !== asks.length) { (social(g) as any).talkAsk = live; changed = true; }
    if (changed) { saveGame(); notify(); void refresh(); }
    // the newest reply, once
    if (!last || last.is_user || !lastWho || !g.cast[lastWho]?.met || last.extra?.mundi_pl === lastFp || asking.has(lastFp)) return;
    const prev = [...win.slice(0, -1)].reverse().find(m => m.is_user);
    if (!TIME_TALK.test(`${prev ? textOf(prev) : ''}\n${textOf(last)}`)) return;
    void ask(g, w, win.slice(-CONTEXT), lastFp);
}

async function ask(g: Save, w: WorldDef, recent: any[], fp: string) {
    asking.add(fp);
    try {
        const me = personaName();
        const people = [...new Set(recent.filter(m => !m.is_user).map(m => speakerOf(m) ?? ''))].filter(a => g.cast[a]?.met && !g.cast[a].onset).map(a => ({ avatar: a, name: g.cast[a].name }));
        if (!people.length) return;
        const talk = recent.map(m => `${m.is_user ? me : String(m.name ?? '')}: ${textOf(m).slice(0, 600)}`).join('\n');
        const prompt = `In ${w.name}, ${me} is in a scene with ${people.map(p => p.name).join(', ')}. The latest messages:\n${talk}\n\n` +
            `Did ${me} and one of them just agree, in these messages, to meet up later on a given day (both said yes; not a vague "sometime", not called off)? If so, write a line for each plan, exactly like this:\n` +
            planFormat(g, w, me) + `If not, write only: none.`;
        const out = await quiet(prompt, 200, 'You read a scene for plans it made. You answer only with lines in the given format, or none.');
        // swiped away or settled while the question ran: this reply's answer no longer counts
        const now = game();
        const shown = now === g ? openMessages().find(m => fpOf(m) === fp) : null;
        if (!shown) return;
        shown.extra = { ...(shown.extra ?? {}), mundi_pl: fp };
        saveChat();
        let changed = false;
        for (const l of parsePlans(out)) {
            const p = people.find(x => x.name.toLowerCase() === l.name.toLowerCase());
            if (!p) continue;
            const ans = await agreeInScene(g, w, p.avatar, l, { text: false, asked: talkAsks(g).find(a => a.avatar === p.avatar) ?? null });
            console.debug('[Mundi] plan in the chat:', p.name, l, ans);
            if (ans.made && ans.id) {
                made(g).push({ fp, scene: openScene(g), appt: ans.id, avatar: p.avatar, facts: ans.facts, prevSkip: ans.prevSkip });
                tellPlan(g, p.name, ans);
                changed = true;
            } else if (!ans.ok && !ans.known && ans.reason) {
                const what = /date/i.test(l.kind) ? 'go on a date' : 'meet up';
                talkFixes(g).push({ fp, avatar: p.avatar, line: `${p.name} just agreed to ${what} with {{user}} ${when(g, ans.at!)}${ans.where ? ` at ${ans.where}` : ''}, but can't: ${ans.reason} In ${p.name}'s next reply, ${p.name} realizes it and says so in their own words (keeping any secret), and may offer another time.` });
                toast(fmt("{0} can't make it then after all, and will say so.", p.name), 'info');
                changed = true;
            } else if (ans.why === 'unclear') toast(fmt('You agreed to meet {0}, but not clearly where or when: make the plan from their page in People.', p.name), 'info');
        }
        if (changed) { saveGame(); notify(); void refresh(); }
    } catch (e) { console.warn('[Mundi] plans in the chat', e); }
    finally { asking.delete(fp); }
}

// The scene's prompt says what changed (lazily: the prompt module reads half the game).
const refresh = () => import('./prompt.js').then(p => p.refreshPrompt()).catch(() => undefined);
