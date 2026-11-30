// The Tonight panel (plans/night-bars.md, session U; requirements §10): the night bars' place in the Work app, under
// your job's card while the bars play (the `nightwork` system and adult content on) and your job has a night. It shows
// the bar and whether it opens tonight, the night's card (the lines the last bar shift summed up), tonight's patrons
// with their faces where they're drawn, your book (the regulars and their loyalty), the month's ranking with your row
// marked, and the requests offered (Take, Refuse) and booked; and the Work app's badge for requests you haven't seen.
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
import { takeRequest, refuseRequest } from '../sim/barnights.js';
import { weekday } from '../sim/time.js';
import { peekLife } from '../sim/stance.js';
import type { LifeSave } from '../sim/nightlife.js';   // (a type only: the module isn't loaded from here, see ui/nighttalk.ts)
import { thumb } from '../st/bridge.js';
import { nightTalkInApp } from './nighttalk.js';
import { ACT } from './reg.js';

/* ---------- the calls the merge fills in ---------- */

/** What a request's buttons call: sim/barnights.ts's `takeRequest`/`refuseRequest`, each answering with the line to
 *  show ('' for none). A hook object, so a test can put its own in. */
export const tonightActs: {
    take: (g: Save, w: WorldDef, id: string) => string;
    refuse: (g: Save, w: WorldDef, id: string) => string;
} = { take: (g, w, id) => takeRequest(g, w, id).text, refuse: (g, w, id) => refuseRequest(g, w, id).text };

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
function requestsHtml(v: TonightView): string {
    const list = Array.isArray(v.requests) ? v.requests : [];
    const open = list.filter(r => !r.booked), booked = list.filter(r => r.booked);
    const row = (r: TonightView['requests'][number]) => `<li class="mu-tn-req${r.booked ? ' is-booked' : ''}" data-req="${esc(r.id)}"><b data-notr>${esc(r.name)}</b>${r.text ? `<small data-notr>${esc(r.text)}</small>` : ''}
        ${r.booked ? '<em>Booked</em>' : `<span class="mu-tn-btns"><button data-act="tn-take" data-id="${esc(r.id)}">Take</button><button class="mu-ghost" data-act="tn-refuse" data-id="${esc(r.id)}">Refuse</button></span>`}</li>`;
    return `<h5>Requests</h5>${open.length || booked.length ? `<ul class="mu-tn-reqs">${[...booked, ...open].map(row).join('')}</ul>` : `<p class="mu-muted">${esc('No requests this week.')}</p>`}`;
}
/** The Tonight panel for the Work app ('' when it doesn't show: the bars off, adult off, no job with a night). */
export function tonightHtml(g: Save, w: WorldDef): string {
    const t = tonightView(g, w);
    if (!t) return '';
    const { job, v } = t;
    return `<section class="mu-ph-card mu-tn" data-keep="tonight"><h4><span data-notr>${esc(v.name)}</span><em class="mu-tn-open${v.open ? ' is-open' : ''}">${esc(v.open ? 'Open tonight' : 'Closed tonight')}</em></h4>
        ${lawHtml(g, job)}${nightTalkInApp(g, w)}${cardHtml(g, job)}${patronsHtml(g, w, job, v)}${boardHtml(v)}${requestsHtml(v)}</section>`;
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

function answer(el: HTMLElement, how: 'take' | 'refuse') {
    const g = game(); const w = g && getWorld(g.world); const id = el.dataset.id;
    if (!g || !w || !id || !tonightView(g, w)) return;
    const said = tonightActs[how](g, w, id);
    if (said) toast(said, how === 'take' ? 'success' : 'info');
    saveGame(); notify();
}
Object.assign(ACT, {
    'tn-take': (el: HTMLElement) => answer(el, 'take'),
    'tn-refuse': (el: HTMLElement) => answer(el, 'refuse'),
});
