// What you have to be at in the coming days: your shifts (not worked, not booked off), the classes of courses you take
// that meet on a schedule (not today's once attended), and the city events you said you'd go to (not called off). Each
// has a place and a start, so the screens can wait until it's time to leave for it (sim/waitgo.ts, the clock) and a
// night's sleep can end in time (sim/stays.ts). Plans with people are kept in sim/plans.ts and added by those callers.
import { nowAbs, type Save } from '../core/store.js';
import { systemOn, type WorldDef } from '../core/world.js';
import { playerHomeId } from './places.js';
import { myJob, shiftOn, offScreen, jobPlace } from './work.js';
import { takingNow, classWindow, studiedToday } from './courses.js';
import { comingEvents, isGoing } from './cityevents.js';

export interface Duty { kind: 'work' | 'class' | 'event'; id: string; title: string; place: string; at: number }

/** Your shifts, classes and the events you're going to that start after now, within `days`, soonest first. */
export function duties(g: Save, w: WorldDef, days = 7): Duty[] {
    const now = nowAbs(g), out: Duty[] = [];
    const job = systemOn(w, 'jobs') ? myJob(g, w) : null, j = g.player.job as any;
    // (work done anywhere, off screen: "here", wherever you are)
    if (job) for (let d = g.day; d <= g.day + days; d++) {
        const s = shiftOn(g, w, job, d);
        if (s && s.start > now && !j?.off?.[s.day] && !(j?.worked ?? []).includes(s.day))
            out.push({ kind: 'work', id: String(s.day), title: `Your shift at ${job.name}`, place: offScreen(w, job) ? g.player.loc : jobPlace(g, job), at: s.start });
    }
    // (a class with no place of its own is studied at home)
    for (const c of takingNow(g, w)) for (let d = g.day; d <= g.day + days; d++) {
        const win = classWindow(g, w, c, d), at = d * 1440 + (win?.from ?? 0);
        if (win && at > now && !(d === g.day && studiedToday(g, c.id))) out.push({ kind: 'class', id: `${c.id}@${d}`, title: c.name, place: c.at ?? playerHomeId, at });
    }
    if (systemOn(w, 'events')) for (const x of comingEvents(g, w, days)) if (isGoing(g, x.key) && !x.off && x.from > now)
        out.push({ kind: 'event', id: x.key, title: x.ev.name, place: x.ev.place, at: x.from });
    return out.sort((a, b) => a.at - b.at);
}
