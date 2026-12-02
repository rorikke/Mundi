// The Tonight panel (plans/night-bars.md, session U; requirements §10): the night bars' place in the Work app, under
// your job's card while the bars play (the `nightwork` system and adult content on) and your job has a night. It shows
// the bar and whether it opens tonight, the night's card (the lines the last bar shift summed up), tonight's patrons
// with their faces where they're drawn, your book (the regulars and their loyalty), the month's ranking with your row
// marked, and the requests: offered (until when, Take on a day that fits, Refuse) and booked (for which day, Move to
// another day that fits, Give up), with a warning on one whose day lost its slot; and the Work app's badge for requests
// you haven't seen.
// The engine owns every number: the view is `nightApi.tonight` (sim/patrons.ts fills it in, session A), the night's
// lines `nightApi.nightDone` (A), and the answers to a request go through `tonightActs` (sim/barnights.ts's take and
// refuse, session B). This file only draws and calls; until those come, it draws nothing and the buttons do nothing.
// Session U2 adds what life outside the bars brings to it (sim/nightlife.ts, session R): the law's last word at your bar
// (the last inspection or raid), "Closed this week" while a raid or a suspended licence shuts it, and the bars' talk
// card (ui/nighttalk.ts) when someone wants to talk about your night work.
import { esc, game, toast, notify, saveGame, SAVE, type Save } from '../core/store.js';
import { worldFile, getWorld, type WorldDef } from '../core/world.js';
import { num, safeUrl } from '../core/safe.js';
import { nightPeopleOf } from '../core/nightwork.js';
import { nightApi, myNight, peekNight, type TonightView } from '../sim/nightwork.js';
import { takeRequest, refuseRequest, bookRequest, dropRequest, requestsView, type RequestView } from '../sim/barnights.js';
import { NIGHT_KEEP } from '../sim/nightwork.js';
import { money } from '../sim/needs.js';
import { weekday } from '../sim/time.js';
import { peekLife } from '../sim/stance.js';
import type { LifeSave } from '../sim/nightlife.js';   // (a type only: the module isn't loaded from here, see ui/nighttalk.ts)
import { thumb } from '../st/bridge.js';
import { nightTalkInApp } from './nighttalk.js';
import { ACT, INPUT } from './reg.js';

/* ---------- the calls the merge fills in ---------- */

/** The panel's requests (sim/barnights.ts's `requestsView`) and what their buttons call: take (on `day`, or the first
 *  that fits), refuse, move (a booked one to `day`) and give up, each answering with the line to show ('' for none) and
 *  whether it was done. A hook object, so a test can put its own in. */
type Said = { ok: boolean; text: string };
export const tonightActs: {
    list: (g: Save, w: WorldDef) => RequestView[];
    take: (g: Save, w: WorldDef, id: string, day?: number) => Said;
    refuse: (g: Save, w: WorldDef, id: string) => Said;
    move: (g: Save, w: WorldDef, id: string, day: number) => Said;
    drop: (g: Save, w: WorldDef, id: string) => Said;
} = { list: requestsView, take: takeRequest, refuse: refuseRequest, move: bookRequest, drop: dropRequest };

/* ---------- the night's card ---------- */

/** The last bar shift's card (memory only: it's the end of a shift's result, as its toasts are, kept to read again in
 *  the panel until the next night): the bar job, the day it was worked, its lines, and whether it's been seen. */
export const NIGHT_CARD = { job: '', day: -1, lines: [] as string[] };
SAVE.hooks.push(() => { Object.assign(NIGHT_CARD, { job: '', day: -1, lines: [] }); });
/** Keep a night's lines for the card (called with what `nightApi.nightDone` returned). */
export function keepNight(g: Save, job: string, lines: unknown): void {
    const list = Array.isArray(lines) ? lines.map(x => String(x ?? '')).filter(Boolean) : [];
    if (list.length) Object.assign(NIGHT_CARD, { job, day: g.day, lines: list });
}
// `nightApi.nightDone` is filled in by sim/patrons.ts (session A), which may load before or after this file and may set
// it by assignment: a setter wraps whatever it's given, so every night's lines reach the card without A calling the UI
// (sim/ never imports ui/), whichever order the modules load in.
{
    let fn = nightApi.nightDone;
    const wrap = (f: typeof fn): typeof fn => (g, w, job, hours) => { const out = f(g, w, job, hours); keepNight(g, job, out); return out; };
    let wrapped = wrap(fn);
    Object.defineProperty(nightApi, 'nightDone', { configurable: true, enumerable: true, get: () => wrapped, set: (f: typeof fn) => { fn = f; wrapped = wrap(f); } });
}

/* ---------- small words ---------- */

const n = (x: unknown) => esc(String(Math.round(num(x))));
const bar = (v: unknown) => `<span class="mu-bond"><i style="width:${Math.max(0, Math.min(100, Math.round(num(v))))}%"></i></span>`;
const LOYALTY = (v: number) => (v >= 80 ? 'Devoted' : v >= 60 ? 'Loyal' : v >= 35 ? 'Warm' : v >= 15 ? 'Curious' : 'New');

/** A patron's face, where they're drawn: one of the world's people or someone at the bar by their card (`g.cast`),
 *  a drawn person of this bar by id, or a roster performer by id; else a blank (a text-only patron). Through safeUrl. */
function faceOf(g: Save, w: WorldDef, job: string, who: string): string {
    let u = '';
    if (g.cast[who]) u = thumb(who);
    else {
        const p = nightPeopleOf(w, job).find(x => x.id === who) ?? ((w as any).industry?.roster ?? []).find((x: any) => x?.id === who);
        u = p?.avatar ? worldFile(w, p.avatar) : '';
    }
    u = safeUrl(u);
    return u ? `<img class="mu-tn-face" src="${esc(u)}" alt="" loading="lazy">` : '<span class="mu-tn-face is-blank" aria-hidden="true">🍸</span>';
}

/* ---------- the law (session U2) ---------- */

/** Is the bar shut now, and until when (sim/nightlife.ts's `barClosed`: the day it opens again, or null). The same two
 *  lines rather than an import, so sim/nightlife.ts keeps loading where src/index.ts puts it (see ui/nighttalk.ts). */
export function barClosedUntil(g: Save, bar: string): number | null {
    const c = peekNight(g)?.closed;
    return c && c.bar === bar && g.day < num(c.until) ? num(c.until) : null;
}
const ago = (g: Save, d: number) => (d >= g.day ? 'today' : d === g.day - 1 ? 'yesterday' : `${Math.round(g.day - d)} days ago`);
const LAW: Record<string, (when: string) => string> = {
    clean: when => `Inspectors came through ${when}: nothing was found.`,
    letter: when => `Inspectors left a warning letter ${when}.`,
    suspended: when => `A second warning letter ${when}: the licence was suspended.`,
    raid: when => `The police raided the bar ${when}.`,
};
/** The law's last word at this bar (`peekLife(g).law`, briefly) and "Closed this week" while it's shut ('' for none). */
function lawHtml(g: Save, job: string): string {
    const out: string[] = [];
    const until = barClosedUntil(g, job);
    if (until !== null) out.push(`<p class="mu-tn-closed"><b>${esc('Closed this week')}</b> <small>${esc(until === g.day + 1 ? 'Opens again tomorrow' : `Opens again ${weekday(until)}, day ${Math.round(until)}`)}</small></p>`);
    const law = (peekLife(g) as LifeSave | undefined)?.law;
    const say = law && law.bar === job ? LAW[law.what] : undefined;
    if (law && say) out.push(`<p class="mu-tn-law is-${esc(law.what)}">${esc(say(ago(g, num(law.day))) + (law.what === 'raid' && law.cell ? ' You spent the night in a cell.' : ''))}</p>`);
    return out.join('');
}

/* ---------- the panel ---------- */

/** The panel's view now, or null (the bars off, adult off, no job with a night, or nothing filled in yet). */
export function tonightView(g: Save, w: WorldDef): { job: string; v: TonightView } | null {
    const mine = myNight(g, w);
    if (!mine) return null;
    const v = nightApi.tonight(g, w);
    return v ? { job: mine.job, v } : null;
}
function cardHtml(g: Save, job: string): string {
    if (NIGHT_CARD.job !== job || !NIGHT_CARD.lines.length) return '';
    const when = NIGHT_CARD.day === g.day ? 'Tonight' : NIGHT_CARD.day === g.day - 1 ? 'Last night' : `Day ${n(NIGHT_CARD.day)}`;
    return `<div class="mu-tn-card"><h5>${esc(when)}</h5><ul>${NIGHT_CARD.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>`;
}
type Patron = TonightView['patrons'][number];
const patronRow = (g: Save, w: WorldDef, job: string, p: Patron) => `<li class="mu-tn-patron">${faceOf(g, w, job, String(p.who ?? ''))}<span><b data-notr>${esc(p.name)}</b>
    <small>${esc(LOYALTY(num(p.loyalty)))} · loyalty ${n(p.loyalty)}${p.here ? ' · here tonight' : ''}</small>${bar(p.loyalty)}</span></li>`;
const BOOK_SHOWN = 8;
function patronsHtml(g: Save, w: WorldDef, job: string, v: TonightView): string {
    const list = Array.isArray(v.patrons) ? v.patrons : [];
    const here = list.filter(p => p.here);
    const book = list.filter(p => num(p.loyalty) > 0).sort((a, b) => num(b.loyalty) - num(a.loyalty));
    const tonight = v.open ? `<h5>Tonight</h5>${here.length ? `<ul class="mu-tn-people">${here.map(p => patronRow(g, w, job, p)).join('')}</ul>` : `<p class="mu-muted">${esc('No one in yet.')}</p>`}` : '';
    const more = book.length - BOOK_SHOWN;
    const yours = `<h5>Your book <small>${esc(book.length === 1 ? '1 regular' : `${Math.round(book.length)} regulars`)}</small></h5>${book.length ? `<ul class="mu-tn-people">${book.slice(0, BOOK_SHOWN).map(p => patronRow(g, w, job, p)).join('')}</ul>${more > 0 ? `<small class="mu-muted">${esc(`and ${more} more`)}</small>` : ''}` : `<p class="mu-muted">${esc('No regulars yet: the patrons you keep show here.')}</p>`}`;
    return tonight + yours;
}
function boardHtml(v: TonightView): string {
    const rows = Array.isArray(v.board) ? v.board : [];
    if (!rows.length) return '';
    return `<h5>This month's ranking</h5><ol class="mu-tn-board">${rows.map((r, i) => `<li class="${r.you ? 'is-you' : ''}"><b>${n(i + 1)}</b><span data-notr>${esc(r.who)}</span><small>${n(r.score)}</small>${r.you ? '<em>You</em>' : ''}</li>`).join('')}</ol>`;
}
// A request's day as the panel says it: tonight (today for a day off's), tomorrow, or its weekday and number.
function dayLabel(g: Save, d: number, takes: RequestView['takes']): string {
    if (d === g.day) return takes === 'day' ? 'Today' : 'Tonight';
    if (d === g.day + 1) return 'Tomorrow';
    return `${weekday(d)}, day ${Math.round(d)}`;
}
const TAKES: Record<RequestView['takes'], string> = { night: 'During a shift', after: 'After closing', event: 'At an event night', day: 'On a day off' };
// Who asks, when it's done and what it pays when it goes well (the engine's numbers: a great one pays a little more).
function reqMeta(w: WorldDef, r: RequestView): string {
    const p = r.pays, bits = [...(r.who ? [`For ${r.who}`] : []), TAKES[r.takes] ?? TAKES.night];
    if (num(p.money) > 0) bits.push(`Pays ${money(w, num(p.money))}`);
    if (num(p.loyalty) > 0) bits.push(`Loyalty +${Math.round(num(p.loyalty))}`);
    if (num(p.board) > 0) bits.push(`Ranking +${Math.round(num(p.board))}`);
    return `<small class="mu-tn-req-meta">${esc(bits.join(' · '))}</small>`;
}
const dayOptions = (g: Save, r: RequestView, days: number[], pick: number) => days.map(d => `<option value="${n(d)}" ${d === pick ? 'selected' : ''}>${esc(dayLabel(g, d, r.takes))}</option>`).join('');
// A booked request: its day (or Now), a warning when its shift was taken off, Move to another day that fits, Give up.
// One that is a part of tonight's live event night (`fixed`) has neither.
function bookedRow(g: Save, w: WorldDef, r: RequestView): string {
    const fixed = r.fixed;
    const other = r.days.filter(d => d !== r.day);
    const choice = r.fits ? [r.day, ...other].sort((a, b) => a - b) : other;
    const move = fixed || !other.length ? ''
        : `<label class="mu-tn-move"><span>${esc('Move to')}</span><select data-input="tn-move" data-id="${esc(r.id)}">${r.fits ? '' : `<option value="" selected disabled>${esc('Pick a day')}</option>`}${dayOptions(g, r, choice, r.day)}</select></label>`;
    const note = r.now ? `<p class="mu-tn-req-now">${esc('You can do it now: it\'s in your actions.')}</p>`
        : r.fits ? ''
        : `<p class="mu-tn-req-warn">${esc(other.length ? 'That shift is off now, so there\'s no slot for it: move it to another day or it\'s missed.' : 'That shift is off now and no other day fits it: give it up, or it\'s missed (which costs more loyalty).')}</p>`;
    return `<li class="mu-tn-req is-booked${r.fits ? '' : ' is-lost'}${r.now ? ' is-now' : ''}" data-req="${esc(r.id)}"><div class="mu-tn-req-top"><b data-notr>${esc(r.name)}</b><em>${esc(r.now ? 'Now' : dayLabel(g, r.day, r.takes))}</em></div>
        ${r.text ? `<small data-notr>${esc(r.text)}</small>` : ''}${reqMeta(w, r)}${note}
        ${fixed ? '' : `<span class="mu-tn-btns">${move}<button class="mu-ghost" data-act="tn-drop" data-id="${esc(r.id)}" title="${esc('Costs a little loyalty, less than missing it')}">${esc('Give up')}</button></span>`}</li>`;
}
// An offered request: how long it stays open, Take on the day picked (the first that fits, chosen), Refuse.
function offeredRow(g: Save, w: WorldDef, r: RequestView, full: boolean): string {
    const until = num(r.until), open = until <= g.day ? 'Last day to take it' : until === g.day + 1 ? 'Open until tomorrow' : `Open until ${weekday(until)}`;
    const take = full ? `<small class="mu-muted">${esc(`You already have ${NIGHT_KEEP.booked} requests booked.`)}</small>`
        : r.days.length ? `<select class="mu-tn-day" aria-label="${esc('Day')}">${dayOptions(g, r, r.days, r.days[0])}</select><button data-act="tn-take" data-id="${esc(r.id)}">${esc('Take')}</button>`
        : `<small class="mu-muted">${esc('No day fits it in the next two weeks.')}</small>`;
    return `<li class="mu-tn-req" data-req="${esc(r.id)}"><div class="mu-tn-req-top"><b data-notr>${esc(r.name)}</b><em class="is-open">${esc(open)}</em></div>
        ${r.text ? `<small data-notr>${esc(r.text)}</small>` : ''}${reqMeta(w, r)}
        <span class="mu-tn-btns">${take}<button class="mu-ghost" data-act="tn-refuse" data-id="${esc(r.id)}">${esc('Refuse')}</button></span></li>`;
}
function requestsHtml(g: Save, w: WorldDef): string {
    const list = tonightActs.list(g, w);
    const booked = list.filter(r => r.booked).sort((a, b) => a.day - b.day), open = list.filter(r => !r.booked).sort((a, b) => num(a.until) - num(b.until));
    const full = booked.length >= NIGHT_KEEP.booked;
    const head = `<h5>Requests${booked.length ? ` <small>${esc(`${booked.length} of ${NIGHT_KEEP.booked} booked`)}</small>` : ''}</h5>`;
    if (!list.length) return `${head}<p class="mu-muted">${esc('No requests this week.')}</p>`;
    return `${head}<ul class="mu-tn-reqs">${booked.map(r => bookedRow(g, w, r)).join('')}${open.map(r => offeredRow(g, w, r, full)).join('')}</ul>`;
}
/** The Tonight panel for the Work app ('' when it doesn't show: the bars off, adult off, no job with a night). */
export function tonightHtml(g: Save, w: WorldDef): string {
    const t = tonightView(g, w);
    if (!t) return '';
    const { job, v } = t;
    return `<section class="mu-ph-card mu-tn" data-keep="tonight"><h4><span data-notr>${esc(v.name)}</span><em class="mu-tn-open${v.open ? ' is-open' : ''}">${esc(v.open ? 'Open tonight' : 'Closed tonight')}</em></h4>
        ${lawHtml(g, job)}${nightTalkInApp(g, w)}${cardHtml(g, job)}${patronsHtml(g, w, job, v)}${boardHtml(v)}${requestsHtml(g, w)}</section>`;
}

/* ---------- the badge ---------- */

// Which offered requests you've seen (the save's night record, `seen`: a request's id → the day it was offered), so the
// badge shows one offered again later as new.
const offeredHere = (g: Save, job: string) => (peekNight(g)?.requests?.offered ?? []).filter(o => o?.bar === job);
/** A request offered at your bar that you haven't seen (the Work app's badge). */
export function tonightBadge(g: Save, w: WorldDef): boolean {
    const mine = myNight(g, w);
    if (!mine) return false;
    const seen: Record<string, number> = (peekNight(g) as any)?.seen ?? {};
    return offeredHere(g, mine.job).some(o => seen[o.id] !== o.day);
}
/** Opening the Work app: the requests offered are seen (the badge goes). Writes only into a save with a night record. */
export function seeTonight(g: Save, w: WorldDef): boolean {
    const mine = myNight(g, w), rec = peekNight(g) as any;
    if (!mine || !rec || !tonightBadge(g, w)) return false;
    const seen: Record<string, number> = {};
    for (const o of rec.requests?.offered ?? []) if (o?.id) seen[o.id] = o.day;   // (only what's offered now: it doesn't grow)
    rec.seen = seen;
    return true;
}

/* ---------- the buttons ---------- */

// Take reads the day picked beside its button; Move is the day list itself, on change.
function answer(el: HTMLElement, how: 'take' | 'refuse' | 'move' | 'drop') {
    const g = game(); const w = g && getWorld(g.world); const id = el.dataset.id;
    if (!g || !w || !id || !tonightView(g, w)) return;
    const pick = how === 'take' ? el.closest?.('li')?.querySelector<HTMLSelectElement>('.mu-tn-day')?.value : how === 'move' ? (el as HTMLSelectElement).value : '';
    const day = pick ? Number(pick) : undefined;
    if (how === 'move' && day === undefined) return;
    const said = how === 'take' ? tonightActs.take(g, w, id, day) : how === 'move' ? tonightActs.move(g, w, id, day!) : tonightActs[how](g, w, id);
    if (said.text) toast(said.text, !said.ok ? 'warn' : how === 'take' || how === 'move' ? 'success' : 'info');
    saveGame(); notify();
}
Object.assign(ACT, {
    'tn-take': (el: HTMLElement) => answer(el, 'take'),
    'tn-refuse': (el: HTMLElement) => answer(el, 'refuse'),
    'tn-drop': (el: HTMLElement) => answer(el, 'drop'),
});
INPUT['tn-move'] = (el: HTMLInputElement) => answer(el, 'move');
