// The Calendar's agenda: a strip of the next seven days, and the chosen day with everything in it in time order: your
// shifts and classes, plans with people (and photo shoots), what's on in town, festivals, weddings of people you know,
// bills coming due, Lens briefs due, a degree's finals and its first term; the night bars' event nights and booked
// requests (adult content and the night bars on); in adult video (adult content and the industry on), your shoot days, releases, an
// edit's last day and the monthly test. Each opens where you act on it. It reads the engine and moves nothing; the
// buttons are the ones the other apps already have.
import { esc, nowAbs, notify, adultOn, type Save } from '../core/store.js';
import { systemOn, isScenario, type WorldDef } from '../core/world.js';
import { thumb } from '../st/bridge.js';
import { tr } from '../core/tr.js';
import { fmtClock as hm } from '../core/fmt.js';
import { weekday } from '../sim/time.js';
import { placeOf } from '../sim/places.js';
import { openAt } from '../sim/daynight.js';
import { gated } from '../sim/closing.js';
import type { Appointment } from '../sim/social.js';
import { upcoming } from '../sim/plans.js';
import { myJob, shiftOn, isFreelance } from '../sim/work.js';
import { takingNow, classWindow } from '../sim/courses.js';
import { degreeOf, termEndOf, daysToNextTerm, finalsStartOf, FINALS_FROM, FINALS_LAST } from '../sim/degrees.js';
import { comingEvents, isGoing } from '../sim/cityevents.js';
import { upcoming as festivalsAhead } from '../sim/festivals.js';
import { weddingsAhead } from '../sim/longlife.js';
import { billList, billAmount, billName, owed, daysLeft, billsApp } from '../sim/bills.js';
import { peekPhoto, briefOf, photoOn } from '../sim/photo.js';
import { industryOn, inIndustry } from '../sim/industry.js';
import { titlesView, offersView, TITLES } from '../sim/titles.js';
import { nightAgenda } from '../sim/barnights.js';
import { icon } from './icons.js';
import { waitGoBtn } from './waitgo.js';
import { findTarget } from '../sim/waitgo.js';
import { ACT } from './reg.js';

export const AG = { day: 0 };   // the day shown, from today (0) to six days ahead
const DAYS = 7;
interface Item { from: number; to?: number; allDay?: boolean; kind: string; icon: string; /** its own emoji (a city event's, a festival's) */ emoji?: string; title: string; titleData?: boolean; sub: string; /** a longer line under it that wraps (a festival's description) */ note?: string; who?: string; tap?: string; btn?: string; done?: boolean; /** a city event you said you'd go to */ going?: boolean }
export type AgendaItem = Item;
const fmt = (t: string, ...a: string[]) => tr(t).replace(/\{(\d)\}/g, (_, n) => a[Number(n)] ?? '');
const where = (g: Save, w: WorldDef, id: string) => (id.startsWith('home:') ? tr('Your home') : placeOf(g, w, id)?.name ?? '');
const span = (from: number, to?: number) => (to ? `${hm(from % 1440)}–${hm(to % 1440)}` : hm(from % 1440));
// A festival's hours on a day: its place's opening hours (a place that doesn't close: all day; one closed that day says
// so). The day's first opening after a closed spell, run on past midnight when it does (a bar open 18–5).
function hoursOn(g: Save, w: WorldDef, id: string, d: number): string {
    if (!gated(w, id)) return tr('All day');
    const start = d * 1440, step = 15, open = (t: number) => openAt(g, w, id, t);
    const slots = Array.from({ length: 1440 / step }, (_, k) => open(start + k * step));
    if (slots.every(Boolean)) return tr('All day');
    if (!slots.some(Boolean)) return tr('Closed that day');
    const k = slots.findIndex((o, i) => o && i > 0 && !slots[i - 1]), from = start + (k < 0 ? 0 : k) * step;
    let to = from; while (to < start + 2 * 1440 && open(to)) to += step;
    return span(from, to);
}
const KIND_NAME: Record<string, string> = { date: 'Date', party: 'Party', shoot: 'Photo shoot', hangout: 'Hang out' };

/** Everything on a day (an absolute day number), all-day things first, then by time. */
export function dayItems(g: Save, w: WorldDef, d: number): Item[] {
    const out: Item[] = [], now = nowAbs(g), start = d * 1440, end = start + 1440;
    // your shifts
    const job = systemOn(w, 'jobs') && !isFreelance(g, w) ? myJob(g, w) : null;
    const s = job ? shiftOn(g, w, job, d) : null;   // (a night shift shows on the day it starts)
    if (job && s) {
        const j = g.player.job as any, off = j?.off?.[s.day], done = (j?.worked ?? []).includes(s.day);
        out.push({ from: s.start, to: s.end, kind: 'work', icon: 'briefcase', title: fmt('Work: {0}', job.name), sub: off === 'vacation' ? tr('Day off') : off === 'sick' ? tr('Called in sick') : done ? tr('Worked ✓') : span(s.start, s.end), tap: 'data-act="ph-go" data-app="jobs"', done: done || !!off,
            btn: findTarget(g, w, 'work', String(s.day)) ? waitGoBtn({ kind: 'work', id: String(s.day) }) : '' });
    }
    // your classes (courses of your own and a degree's modules)
    if (systemOn(w, 'courses') || systemOn(w, 'institutions')) for (const c of takingNow(g, w)) {
        const win = classWindow(g, w, c, d); if (!win) continue;
        out.push({ from: start + win.from, to: start + win.to, kind: 'class', icon: 'book', title: c.name, titleData: true, sub: `${span(start + win.from, start + win.to)}${c.at ? ` · ${where(g, w, c.at)}` : ''}`, tap: c.degree ? 'data-act="ph-go" data-app="campus"' : 'data-act="course-open"',
            btn: findTarget(g, w, 'class', `${c.id}@${d}`) ? waitGoBtn({ kind: 'class', id: `${c.id}@${d}` }) : '' });
    }
    // plans with people, photo shoots
    for (const a of upcoming(g).filter(x => x.from >= start && x.from < end) as Appointment[]) {
        const name = g.cast[a.avatar]?.name ?? '';
        out.push({ from: a.from, to: a.to, kind: 'plan', icon: a.kind === 'date' ? 'heart' : a.kind === 'shoot' ? 'camera' : a.kind === 'party' ? 'users' : 'calendar',
            title: a.title ? a.title : a.come ? tr('Coming over') : tr(KIND_NAME[a.kind] ?? 'Hang out'), titleData: !!a.title,
            sub: `${span(a.from)} · ${where(g, w, a.place)}`, who: a.avatar, tap: `data-act="ph-person" data-who="${esc(a.avatar)}"`,
            btn: `${!a.come && a.from > now && !isScenario(w) ? waitGoBtn({ kind: 'plan', id: a.id }) : ''}<button class="mu-ghost" data-act="pl-cancel" data-id="${esc(a.id)}" title="${esc(fmt('Cancel with {0}', name))}">${esc(tr('Cancel'))}</button>` });
    }
    // what's on in town
    for (const x of comingEvents(g, w, DAYS).filter(x => x.from >= start && x.from < end)) {
        const going = isGoing(g, x.key), live = x.from <= now && x.to > now && !x.off;
        out.push({ from: x.from, to: x.to, kind: 'event', icon: 'star', emoji: x.ev.icon || '🎉', title: x.ev.name, titleData: true, sub: x.off ? tr('Called off: rain') : `${span(x.from, x.to)} · ${where(g, w, x.ev.place)}`, done: x.off, going,
            btn: x.off ? '' : live && g.player.loc !== x.ev.place ? `<button class="mu-primary" data-act="go" data-loc="${esc(x.ev.place)}">${esc(tr('Go now'))}</button>`
                : live ? '' : `${going ? waitGoBtn({ kind: 'event', id: x.key }) : ''}<button class="mu-ghost" data-act="ce-go" data-key="${esc(x.key)}">${esc(going ? tr('✓ Going') : tr("I'll go"))}</button>` });
    }
    if (industryOn(g, w)) industryItems(g, w, d, out);
    // (night bars) an event night on your shift at the bar, the requests booked for the day (both open the Work app)
    for (const x of nightAgenda(g, w, d)) out.push({ from: x.from, ...(x.to ? { to: x.to } : {}), ...(x.allDay ? { allDay: true } : {}), kind: x.kind, icon: x.kind === 'barnight' ? 'star' : 'calendar', emoji: x.kind === 'barnight' ? '🍸' : '🌙',
        title: x.title, sub: x.allDay ? x.sub : `${span(x.from, x.to)} · ${x.sub}`, done: x.done, tap: 'data-act="ph-go" data-app="jobs"' });
    // festivals, weddings, bills and briefs: all day (an adult festival, such as the industry's expo, only with adult content on)
    for (const x of festivalsAhead(g, w, DAYS).filter(x => x.day <= d && d < x.day + (x.f.days ?? 1) && (!x.f.adult || adultOn(g)))) {
        // where it's held (one without a place is all over town), and on the day a way to get there: you join it at its place any time
        const at = x.f.place && w.places.some(p => p.id === x.f.place) ? x.f.place : '';
        out.push({ from: start, allDay: true, kind: 'festival', icon: 'sparkles', emoji: x.f.icon || '🎊', title: x.f.name, titleData: true,
            sub: at ? `${hoursOn(g, w, at, d)} · ${where(g, w, at)}` : '', note: x.f.desc ?? '',
            btn: at && d === g.day && g.player.loc !== at ? `<button class="mu-primary" data-act="go" data-loc="${esc(at)}">${esc(tr('Go now'))}</button>` : '' });
    }
    if (systemOn(w, 'romance')) for (const x of weddingsAhead(g, w).filter(x => x.day === d && (g.cast[x.a]?.met || g.cast[x.b]?.met)))
        out.push({ from: start, allDay: true, kind: 'wedding', icon: 'heart', title: fmt('{0} and {1} get married', g.cast[x.a]?.name ?? '', g.cast[x.b]?.name ?? ''), sub: '', who: g.cast[x.a]?.met ? x.a : x.b });
    if (systemOn(w, 'bills')) {
        const due = billList(w).filter(b => billAmount(g, w, b.id) && (owed(g, b.id) ? d === g.day : g.day + daysLeft(g, b.id) === d));
        if (due.length) out.push({ from: start, allDay: true, kind: 'bill', icon: 'wallet', title: due.length === 1 ? fmt('{0} due', billName(w, due[0].id)) : tr('Bills due'),
            sub: due.length === 1 ? '' : due.map(b => billName(w, b.id)).join(' · '), tap: `data-act="ph-go" data-app="${billsApp(w)}"` });
    }
    // a degree: the term's finals (each of its days, until they're sat), or the first term beginning
    const deg = degreeOf(g, w);
    if (deg?.termDay && deg.picks.length && !deg.finals && d >= Math.max(g.day, finalsStartOf(g)) && d <= termEndOf(g)) {
        const where = (w.institutions ?? []).find(i => i.id === deg.inst)?.name ?? '';
        out.push({ from: start, allDay: true, kind: 'finals', icon: 'cap', title: tr(d === termEndOf(g) ? 'Finals: last day' : 'Finals'), sub: fmt('At {0}, start between {1} and {2} (3 h)', where, hm(FINALS_FROM), hm(FINALS_LAST)), tap: 'data-act="ph-go" data-app="campus"' });
    }
    if (deg && !deg.termDay && g.day + daysToNextTerm(g) === d) out.push({ from: start, allDay: true, kind: 'term', icon: 'cap', title: tr('Your first term begins'), sub: '', tap: 'data-act="ph-go" data-app="campus"' });
    if (photoOn(w)) for (const t of peekPhoto(g).open.filter(t => t.due === d))
        out.push({ from: start, allDay: true, kind: 'brief', icon: 'camera', title: fmt('Brief due: {0}', briefOf(w, t.brief)?.name ?? ''), sub: '', tap: 'data-act="ph-go" data-app="photos"' });
    return out.sort((a, b) => Number(!!b.allDay) - Number(!!a.allDay) || a.from - b.from);
}

// Adult video: the shoot days of titles you perform in or direct (the label's commissioned titles have none of yours), their
// releases and edits' last days, and the monthly test (overdue: today). Take's words; everything opens Take.
function industryItems(g: Save, w: WorldDef, d: number, out: Item[]) {
    const start = d * 1440, take = 'data-act="ph-go" data-app="take"';
    for (const t of titlesView(g, w).titles) {
        if (t.cancelled || !t.you.some(s => s === 'perform' || s === 'direct')) continue;
        if (t.shoot === d && (t.q === undefined || d === g.day)) out.push({ from: start + TITLES.call * 60, to: start + TITLES.lastCall * 60, kind: 'shoot', icon: 'film', title: fmt('Shoot: {0}', t.name),
            sub: [fmt('Call at {0}', hm(TITLES.call * 60)), t.label, t.place || t.set].filter(Boolean).join(' · '), tap: take, done: t.q !== undefined });
        if (t.state === 'edit' && t.shoot + TITLES.editDays === d) out.push({ from: start, allDay: true, kind: 'edit', icon: 'film', title: fmt('Last day to edit: {0}', t.name), sub: tr("Edit it by this day, or the label's editor will"), tap: take });
        if (t.q !== undefined && t.release === d) out.push({ from: start, allDay: true, kind: 'release', icon: 'film', title: fmt('Release: {0}', t.name), sub: [tr('Out in the shops'), t.label].filter(Boolean).join(' · '), tap: take });
    }
    if (!inIndustry(g, w)) return;
    const v = offersView(g, w), due = v.testDue ? g.day : Math.max(g.day, v.testNext);
    if (due === d) out.push({ from: start, allDay: true, kind: 'test', icon: 'clock', title: tr('The monthly test, at a clinic'), sub: v.testDue ? tr('Your monthly test is overdue: take it at a clinic before you can sign or shoot.') : '', tap: take });
}

const dayName = (g: Save, d: number) => (d === g.day ? tr('Today') : d === g.day + 1 ? tr('Tomorrow') : tr(weekday(d)));
function itemHtml(g: Save, it: Item): string {
    const face = it.who ? `<img src="${esc(thumb(it.who))}" alt="">` : it.emoji ? `<i class="mu-ag-ic is-emoji" aria-hidden="true">${esc(it.emoji)}</i>` : `<i class="mu-ag-ic">${icon(it.icon)}</i>`;
    const title = it.titleData ? `<span data-notr>${esc(it.title)}</span>` : esc(it.title);
    const who = it.who && it.kind === 'plan' ? `<small class="mu-ag-who" data-notr>${esc(g.cast[it.who]?.name ?? '')}</small>` : '';
    const body = `${face}<span><b>${title}</b>${who}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}${it.note ? `<small class="mu-ag-note" data-notr>${esc(it.note)}</small>` : ''}</span>`;
    return `<li class="mu-ag-item is-${it.kind} ${it.done ? 'is-done' : ''} ${it.allDay ? 'is-allday' : ''}">${it.tap ? `<button class="mu-ag-open" ${it.tap}>${body}</button>` : `<div class="mu-ag-open">${body}</div>`}${it.btn ?? ''}</li>`;
}

/** The strip of days (each with how many things it holds) and the chosen day's agenda. */
export function agendaHtml(g: Save, w: WorldDef): string {
    AG.day = Math.max(0, Math.min(DAYS - 1, AG.day));
    const days = Array.from({ length: DAYS }, (_, i) => g.day + i);
    const counts = days.map(d => dayItems(g, w, d).length);
    const d = g.day + AG.day, items = dayItems(g, w, d), now = nowAbs(g);
    const strip = `<nav class="mu-ag-days">${days.map((x, i) => `<button class="${i === AG.day ? 'is-on' : ''} ${i === 0 ? 'is-today' : ''}" data-act="ag-day" data-v="${i}" aria-pressed="${i === AG.day}">
        <small>${esc(i === 0 ? tr('Today') : tr(weekday(x)).slice(0, 3))}</small><b>${x}</b>${counts[i] ? `<i>${counts[i]}</i>` : '<i class="is-none"></i>'}</button>`).join('')}</nav>`;
    // today: a line where the time is now, between what's over and what's next
    let rows = '', marked = AG.day !== 0;
    for (const it of items) {
        if (!marked && !it.allDay && it.from > now) { rows += `<li class="mu-ag-now"><span>${esc(hm(now % 1440))}</span></li>`; marked = true; }
        rows += itemHtml(g, it);
    }
    return `${strip}<section class="mu-ag"><h4>${esc(dayName(g, d))}${AG.day > 1 ? ` <small>${esc(fmt('Day {0}', String(d)))}</small>` : ''}</h4>
        ${items.length ? `<ol class="mu-ag-list">${rows}</ol>` : `<p class="mu-muted mu-ag-empty">${esc(isScenario(w) ? tr('Nothing planned that day.') : tr('Nothing planned that day. Open someone in People to invite them out.'))}</p>`}</section>`;
}
Object.assign(ACT, { 'ag-day': (el) => { AG.day = Number(el.dataset.v) || 0; notify(); } });
