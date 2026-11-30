// The night bars' talk card (plans/night-bars.md, session U2; requirements §8): a partner, or someone who knows of the
// bars and is against them, wants to talk about your work there. It waits under the top bar like the AV talk card
// (ui/takeui.ts) with the same three answers: Keep working, Stop working the bars, Give it time. The two talks are
// separate sources (sim/stance.ts keeps the industry's in `g.industry`, the bars' in `g.nightlife`), so this card never
// draws the AV one or stands in for it, and the HUD's one-card chain puts the AV card first when both wait.
// It calls sim/stance.ts's `talkNow`/`answerTalk` with the 'night' source, which is exactly what sim/nightlife.ts's
// `nightTalkNow`/`answerNightTalk` are: importing sim/nightlife.ts from a screen would load it with the screens, long
// before src/index.ts loads it "after everything it reads", and move its hooks ahead of the set's and the label's.
// Hidden with the `nightwork` system or adult content off (sim/stance.ts's source check: no card at all then).
import { esc, game, toast, notify, saveGame, state, type Save } from '../core/store.js';
import { getWorld, type WorldDef } from '../core/world.js';
import { refreshPrompt } from '../sim/prompt.js';
import { nightOn } from '../sim/nightwork.js';
import { talkNow, answerTalk, type TalkCard } from '../sim/stance.js';
import { ACT } from './reg.js';

/** The bars' talk waiting for its card (sim/nightlife.ts's `nightTalkNow`), or null; never the AV talk. */
export function nightTalk(g: Save, w: WorldDef): TalkCard | null {
    if (!nightOn(g, w)) return null;
    const t = talkNow(g, w, 'night');
    return t && t.src === 'night' ? t : null;
}
function lines(t: TalkCard): { title: string; text: string; keep: string } {
    const nm = `<span data-notr>${esc(t.name)}</span>`;
    const text = t.broken ? `You said you'd stop. ${nm} knows you worked the bars again.`
        : t.partner && t.stance === 'no' ? `${nm} can't be with someone who works the night bars, and wants to know where this is going.`
            : t.stance === 'uneasy' ? `${nm} is uneasy about your work at the bars and wants to talk it through.` : `${nm} is against your work at the bars and wants to talk it through.`;
    const keep = t.partner && t.stance === 'no' ? esc('They will end it.') : esc('Nothing changes between you.');
    return { title: `${nm} wants to talk about your night work`, text, keep };
}
const btns = (keep: string) => `<button data-act="nt-talk" data-how="keep"><span>Keep working</span><small>${keep}</small></button><button class="mu-primary" data-act="nt-talk" data-how="stop"><span>Stop working the bars</span></button><button data-act="nt-talk" data-how="time"><span>Give it time</span></button>`;

/** The card under the top bar, in the scene ('' when there's no bars' talk, or off). */
export function nightTalkAskHtml(g: Save, w: WorldDef): string {
    if (state.view !== 'scene') return '';
    const t = nightTalk(g, w);
    if (!t) return '';
    const x = lines(t);
    return `<div class="mh-invite mh-happen mh-story mh-glass mh-take mh-nighttalk" role="dialog" aria-label="${esc('A talk')}"><span class="mh-story-ic" aria-hidden="true">🍸</span>
        <div><b>${x.title}</b><p>${x.text}</p></div><div class="mh-invite-btns">${btns(x.keep)}</div></div>`;
}
/** The same card in the Tonight panel (ui/tonight.ts), as the AV one is in the Take app ('' when none). */
export function nightTalkInApp(g: Save, w: WorldDef): string {
    const t = nightTalk(g, w);
    if (!t) return '';
    const x = lines(t);
    return `<article class="mu-take-offer is-talk mu-tn-talk"><header class="mu-take-label"><b>${esc('A talk')}</b></header><b class="mu-take-name">${x.title}</b><small>${x.text}</small><span class="mu-take-btns">${btns(x.keep)}</span></article>`;
}

Object.assign(ACT, {
    'nt-talk': (el: HTMLElement) => {
        const g = game(); const w = g && getWorld(g.world); const how = el.dataset.how;
        if (!g || !w || !nightTalk(g, w) || (how !== 'keep' && how !== 'stop' && how !== 'time')) return;
        for (const l of answerTalk(g, w, how, 'night').filter(Boolean)) toast(l, 'info');
        saveGame(); refreshPrompt(); notify();
    },
});
