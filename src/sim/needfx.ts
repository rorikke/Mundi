// What each of the player's needs does to them right now, in short lines for its tooltip on the HUD ("−2 on dice
// rolls", "A crisis in 3 h"). It reads the same thresholds the rules use (dice, shifts, interviews, the AI's line,
// the world's rules at zero, Desire's afterglow), so the tooltip says what the engine does.
import { nowAbs, type Save } from '../core/store.js';
import { activeStatuses, systemOn, isScenario, type WorldDef, type StatusDef } from '../core/world.js';
import { FEEL_LOW, ZERO_GRACE, zeroReadyAt } from './needs.js';
import { LOW_ROLL, LOW_ROLL_COST } from './dice.js';
import { INTERVIEW_LOW } from './skills.js';
import { SHIFT_NEEDS, shiftNeeds, myJob } from './work.js';
import { zeroDrainMods } from './hooks.js';
import { afterglow, DESIRE } from './drive.js';

const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n * 10) / 10)}`;
const dur = (m: number) => { m = Math.max(1, Math.ceil(m)); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`; };
const per = (m: number) => (m === 60 ? 'an hour' : `every ${dur(m)}`);

/** The lines for one need at its value now ("No effect now" when nothing applies). */
export function needEffects(g: Save, w: WorldDef, s: StatusDef): string[] {
    const v = g.player.stats[s.id] ?? s.start, out: string[] = [];
    const inPlay = activeStatuses(w, g), nameOf = (id: string) => inPlay.find(x => x.id === id)?.name ?? id;
    const home = isScenario(w);   // a Home game: no jobs, and an empty need only shows (nobody faints)
    if (v <= FEEL_LOW) out.push('The AI plays it in your scenes');
    if ((s.id === 'energy' || s.id === 'mood') && v <= LOW_ROLL) out.push(`${signed(-LOW_ROLL_COST)} on dice rolls`);
    if (!home && systemOn(w, 'jobs')) {
        if (myJob(g, w) && SHIFT_NEEDS.ids.includes(s.id)) {
            if (v < SHIFT_NEEDS.low) out.push(`${signed(-SHIFT_NEEDS.lowCost)} work performance a shift`);
            else if ((s.id === 'energy' || s.id === 'mood') && shiftNeeds(g) > 0) out.push(`${signed(SHIFT_NEEDS.goodGain)} work performance a shift`);
        }
        const iv = INTERVIEW_LOW[s.id];
        if (iv && v < iv.below) out.push(`${signed(-iv.cost)} at job interviews`);
    }
    if (s.id === DESIRE && inPlay.some(x => x.id === 'mood')) { const k = afterglow(g, w); if (k > 0) out.push(`Afterglow: ${nameOf('mood')} drains ${Math.round(k * 100)}% slower`); }
    if (v <= 0 && s.zero && !home) out.push(...atZero(g, w, s, inPlay));
    return out.length ? out : ['No effect now'];
}

// Empty: what the world's rule takes from another need, and how long until the crisis (once a time it empties, once
// a day, as sim/needs.ts runs it).
function atZero(g: Save, w: WorldDef, s: StatusDef, inPlay: StatusDef[]): string[] {
    const out: string[] = [], z0 = s.zero!, to = z0.drain && inPlay.find(x => x.id === z0.drain!.status);
    if (z0.drain && to) {
        const z = s.adult ? zeroDrainMods.reduce((z, f) => f(g, w, s, z), z0.drain) : z0.drain;
        out.push(`Drains ${to.name}: ${signed(-z.amount)} ${per(z.everyMinutes)}`);
    }
    const c = z0.crisis;
    if (c) {
        const start = g.tick?.[`crisis0:${s.id}`], done = start !== undefined && g.tick[`crisisDone:${s.id}`] === start;
        if (!done && g.tick?.[`crisisDay:${s.id}`] !== g.day) {
            // (its clock starts once the wait after it emptied is over: sim/needs.ts ZERO_GRACE)
            const ready = zeroReadyAt(g, s.id), wait = ready === undefined ? (s.decay ? ZERO_GRACE.mins : 0) : Math.max(0, ready - nowAbs(g));
            const left = start === undefined ? (c.after ?? 0) + wait : Math.max((c.after ?? 0) - (nowAbs(g) - start), wait), seen = c.shame ? ' if people are around' : '';
            out.push(left > 0 ? `A crisis in ${dur(left)}${seen}` : `A crisis any moment now${seen}`);
        }
    }
    return out;
}
