// One thing at a time. When several things that wait for an answer come together (an event at work and closing time
// after a shift, the diary and the day's recap after a night…), the screen shows the most pressing one and the next
// once it's answered. Each dialog is drawn from the game's state, so the ones waiting simply come up on the next
// redraw. While one is up, the cards that ask something (an invitation, someone coming over) wait behind it and
// notices hold (core/store.ts), so nothing is drawn over anything else.
import { holdToasts } from '../core/store.js';
import { combatHtml } from './combatui.js';
import { arrestHtml } from './adventureui.js';
import { audienceHtml } from './factionsui.js';
import { diaryWaitHtml, dayRecapHtml, birthHtml, workEventHtml, milestoneOn } from './relui.js';
import { doorbellHtml } from './guestsui.js';
import { journeyHtml, closingTimeHtml } from './map.js';
import { transitionOn } from './lifeui.js';
// Most pressing first: a fight and the guards can't wait; the night's diary and recap come before the new day's
// business; what happened at work comes before being shown out of the place it happened in; a journey or the last
// train is the answer to a trip you just asked for.
const DIALOGS = [
    combatHtml, arrestHtml, audienceHtml,
    diaryWaitHtml, dayRecapHtml, birthHtml,
    workEventHtml, doorbellHtml,
    journeyHtml, closingTimeHtml,
];
const UP = { waiting: false };
/** A dialog is up or about to be (the ask cards wait meanwhile). */
export const dialogUp = () => UP.waiting;
/** The one dialog to draw now (in a game). A moment on screen (the end of a shift, a new level with someone) plays out
 *  first: meanwhile a clear layer keeps clicks from reaching the game under it, and notices still show. */
export function dialogHtml() {
    let html = '';
    for (const f of DIALOGS) {
        html = f();
        if (html)
            break;
    }
    UP.waiting = !!html;
    const moment = !!html && (transitionOn() || milestoneOn());
    holdToasts(!!html && !moment);
    return moment ? '<div class="mu-hold-veil" aria-hidden="true"></div>' : html;
}
/** Out of a game nothing waits. */
export function noDialog() { UP.waiting = false; holdToasts(false); }
