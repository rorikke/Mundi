// State in three layers:
//  - settings(): Mundi's own settings, saved by SillyTavern (interface preferences, the list of games);
//  - game(): the current save, stored INSIDE the open group chat's metadata (the save is the chat itself);
//  - state: this session only (open screens, selection, drafts), never saved.
import { ctx, selectedGroup } from '../st/bridge.js';
export const EXT = 'mundi';
export const ROOT_ID = 'mundi-root';
// Phones: 'port' (upright: the HUD stacks in rows over the dialogue box), 'land' (sideways: the HUD on the left half, the dialogue box on the right), '' (a computer).
export function deviceMode() {
    const mq = (q) => !!globalThis.matchMedia?.(q).matches;
    if (mq('(max-width: 760px)'))
        return 'port';
    if (mq('(pointer: coarse) and (max-height: 520px)'))
        return 'land';
    return '';
}
// Mundi's screen is zoomed by the Overall scale: what the browser measures (mouse, getBoundingClientRect) is on the
// screen, while positions set inside Mundi are before the zoom. Divide screen pixels by this to place things inside.
export function uiZoom() {
    const m = document.getElementById('mundi-main');
    const z = m && m.offsetWidth ? m.getBoundingClientRect().width / m.offsetWidth : 1;
    return z > 0.2 && z < 5 ? z : 1;
}
export const onPhone = () => !!document.getElementById(ROOT_ID)?.dataset.mobile;
const UI_DEFAULTS = {
    theme: 'dark', scale: 100, sceneText: 100, sound: true, volume: 50, music: true, musicVolume: 35, weatherSound: true, weatherVolume: 60, narrateActions: true, aiTexts: true,
    hudAutoHide: false, dialogOpacity: 80, accent: 'blue', layout: 'vn', vn: 'box',
    dialogPos: 'center', spriteSize: 100, spriteW: 100, spriteY: 0, cardMode: true, font: 'default', avatarShape: 'rect', imgLayout: 'left', dialogBlur: 12, dateFormat: 'DD/MM/YYYY', timeFormat: '24',
    scalePhone: 85, scaleLand: 80, hudPhone: 85, hudLand: 80,
};
let ready = null;
export function settings() {
    const all = ctx().extensionSettings;
    const s = (all[EXT] ??= {});
    if (ready === s)
        return s;
    s.lang ??= 'en';
    s.openOnStart ??= false;
    s.ui ??= { ...UI_DEFAULTS };
    for (const [k, v] of Object.entries(UI_DEFAULTS))
        s.ui[k] ??= v;
    s.games ??= [];
    s.lastGame ??= null;
    s.last ??= s.lastGame ? { kind: 'world', group: s.lastGame } : null;
    s.lib ??= { view: 'list', fav: {}, folders: {} };
    s.lib.fav ??= {};
    s.lib.folders ??= {};
    s.lib.view ??= 'list';
    ready = s;
    return s;
}
export const UI = () => settings().ui;
export const saveSettings = () => ctx().saveSettingsDebounced();
// The world's people: everyone in the cast but a job-only performer on a set (adult industry), who is in the cast only
// for the shoot's scene and never in a routine, a list, a rumor, a plan or a condition. Code that means "every card in
// the group" (syncing the group chat, speakers' colours, Home mode's guests, repairs) reads g.cast itself.
export const residentsOf = (g) => Object.values(g.cast).filter(r => !r.onset);
export const residentIds = (g) => Object.keys(g.cast).filter(a => !g.cast[a].onset);
export const cfg = (g) => (g.cfg ??= {});
// (E15) Adult content, per save: asked at the new game, changeable in the save's settings, off by default. Without it,
// whatever a world marks `adult` (places, jobs, actions, lore, people, a feeling) is left out of the game.
export const adultOn = (g) => !!g && cfg(g).adult === true;
export const isAdultItem = (x) => !!x && typeof x === 'object' && x.adult === true;
/** Is this world item part of this save's game (not adult, or adult content is on)? */
export const adultOk = (g, x) => !isAdultItem(x) || adultOn(g);
// How time passes: "action" (default) only what you do moves the clock (eating, sleeping, working, travelling);
// "live" the clock also runs by itself in real time (World → Rules).
export const clockMode = (g) => cfg(g).clock ?? 'action';
// The tutorial's practice world: a save kept only in memory (no chat, no group, nothing written to SillyTavern).
export const TUT = { save: null };
// Save safety (core/saves.ts): the first time a save is seen it is checked once (migrated to the current format,
// backed up first, and its links to the world repaired). A save from a newer Mundi is never written: the game plays
// a detached copy of it (`SAVE.shadow`), so nothing, not even SillyTavern saving the chat, can overwrite the original.
export const SAVE = {
    hooks: [],
    seen: new WeakSet(),
    shadow: new WeakMap(),
    readOnly: false,
};
export function game() {
    if (TUT.save)
        return TUT.save;
    const m = ctx().chatMetadata;
    const g = m?.mundi?.v === 1 ? m.mundi : null;
    if (!g)
        return null;
    if (!SAVE.seen.has(g)) {
        SAVE.seen.add(g);
        SAVE.readOnly = false;
        for (const h of SAVE.hooks)
            h(g);
    }
    return SAVE.shadow.get(g) ?? g;
}
export function setGame(s) { ctx().chatMetadata.mundi = s; }
export const saveGame = () => { if (!TUT.save && !SAVE.readOnly)
    ctx().saveMetadataDebounced(); };
export const nowAbs = (g) => g.day * 1440 + g.minutes;
export const state = {
    open: false,
    view: 'menu',
    menuTab: 'main',
    settingsTab: 'game',
    sel: null, // place selected on the map
    busy: '', // a message while something slow happens ('' = idle)
    generating: false,
    wizard: null, // new game wizard data
    modal: null,
    sprites: {},
    composer: '',
    impersonating: false,
    backTo: 'menu',
    mapView: { z: 1, x: 0, y: 0 },
    saves: null, // load screen cache
    lib: {
        tab: 'characters', scope: '', q: '', sel: null, entry: null,
        edit: false, adv: false, draft: {}, lore: null,
        picked: [], anchor: null, picking: false, folder: null, favOnly: false,
        searching: false, expr: null, sprites: null, bgs: null,
    },
    gal: { albums: null, album: null, photo: null }, // gallery screen
};
/* ---------- drawing ---------- */
let renderFn = null;
let queued = false;
export const onRender = (fn) => { renderFn = fn; };
// Counted on every change outside the clock (each notify(), each prompt refresh): what the simulation keeps for the
// current game minute or day (where people are, the day's events and festivals) is worked out again after one.
let changeCount = 0;
export const changes = () => changeCount;
export const changed = () => { changeCount++; };
export function notify() {
    changed();
    if (queued)
        return;
    queued = true;
    const run = () => { if (!queued)
        return; queued = false; renderFn?.(); };
    requestAnimationFrame(run);
    setTimeout(run, 120); // the tab may be in the background, where animation frames stop
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
export const asset = (f) => new URL(`../../assets/${f}`, import.meta.url).href;
/** This session's notices, oldest first (never saved: the Log is for reading back what went by too fast). */
export const toastLog = [];
const LOG_MAX = 300;
let onLogged = null;
export const watchToastLog = (fn) => { onLogged = fn; };
// How long a notice stays once its turn comes: a moment to notice it, then about 15 characters a second.
const readMs = (text) => Math.min(20000, Math.max(4000, 1500 + text.length * 65));
const live = [];
const SHOWN = 3;
const HOLD = { on: false };
function armToast(n, wait) {
    clearTimeout(n.t1);
    clearTimeout(n.t2);
    n.t1 = window.setTimeout(() => n.el.classList.add('is-out'), wait);
    n.t2 = window.setTimeout(() => dropToast(n), wait + 400);
}
function dropToast(n) {
    clearTimeout(n.t1);
    clearTimeout(n.t2);
    n.el.remove();
    const i = live.indexOf(n);
    if (i < 0)
        return;
    live.splice(i, 1);
    if (i === 0)
        nextToast();
    layToasts();
}
function nextToast() {
    while (live[0] && !live[0].el.isConnected)
        live.shift(); // (Mundi's screen was rebuilt meanwhile)
    const h = live[0];
    if (!h || h.on || HOLD.on)
        return;
    h.on = true;
    if (!h.hover)
        armToast(h, h.ms);
}
const sfx = (kind) => globalThis.__muSfx?.(kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info');
// which notices are on screen, and the line for the ones still waiting
function layToasts() {
    const host = document.getElementById('mundi-toasts');
    if (!host)
        return;
    host.classList.toggle('is-held', HOLD.on);
    live.forEach((n, i) => n.el.classList.toggle('is-wait', i >= SHOWN));
    const more = live.length - SHOWN;
    let bar = host.querySelector('.mu-toast-more');
    if (more <= 0) {
        bar?.remove();
        return;
    }
    if (!bar) {
        bar = document.createElement('button');
        bar.type = 'button';
        bar.className = 'mu-toast-more';
        bar.addEventListener('click', () => { for (const n of [...live])
            dropToast(n); });
    }
    host.appendChild(bar); // (always last)
    const text = `Close all (${more} more)`;
    if (bar.dataset.text !== text) {
        bar.dataset.text = text;
        bar.textContent = text;
    }
}
/** While a dialog has the screen, notices wait (hidden, not counting down); the oldest starts again in full after. */
export function holdToasts(on) {
    if (HOLD.on === on)
        return;
    HOLD.on = on;
    const h = live[0];
    for (const n of live)
        n.hover = false; // (a hidden notice gets no mouseleave)
    if (on && h) {
        clearTimeout(h.t1);
        clearTimeout(h.t2);
        h.el.classList.remove('is-out');
        h.on = false;
    }
    if (!on && h)
        sfx(h.kind);
    layToasts();
    nextToast();
}
export function toast(msg, kind = 'info', o = {}) {
    const g = game();
    toastLog.push({ msg, kind, source: o.source, title: o.title, at: Date.now(), ...(g ? { gid: selectedGroup() ?? undefined, day: g.day, min: g.minutes } : {}) });
    if (toastLog.length > LOG_MAX)
        toastLog.splice(0, toastLog.length - LOG_MAX);
    onLogged?.();
    const host = document.getElementById('mundi-toasts');
    if (!host) {
        console.log('[Mundi]', msg);
        return;
    }
    const el = document.createElement('div');
    el.className = `mu-toast is-${kind} ${o.source ? 'is-ext' : ''}`;
    el.title = 'Click to close';
    if (o.source) {
        // a message from SillyTavern itself (or one of its extensions): shown as it is, never translated by Mundi
        el.innerHTML = `<small class="mu-toast-src">(${esc(o.source)})</small>${o.title ? `<b data-notr>${esc(o.title)}</b>` : ''}<span data-notr>${esc(msg)}</span>`;
    }
    else
        el.textContent = msg;
    // the ✕ says a click closes it; while the mouse is over it, it does not go away
    const x = document.createElement('span');
    x.className = 'mu-toast-x';
    x.setAttribute('aria-hidden', 'true');
    x.textContent = '✕';
    el.appendChild(x);
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    host.insertBefore(el, host.querySelector('.mu-toast-more'));
    if (!HOLD.on && live.length < SHOWN)
        sfx(kind);
    const n = { el, ms: Math.max(o.ms ?? 0, readMs(`${o.title ?? ''} ${msg}`)), t1: 0, t2: 0, on: false, hover: false, kind };
    live.push(n);
    el.addEventListener('mouseenter', () => { n.hover = true; clearTimeout(n.t1); clearTimeout(n.t2); el.classList.remove('is-out'); });
    el.addEventListener('mouseleave', () => { n.hover = false; if (n.on)
        armToast(n, 1500); });
    el.addEventListener('click', () => dropToast(n));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        dropToast(n);
    } });
    layToasts();
    nextToast();
}
export function busy(label, job) {
    state.busy = label;
    notify();
    return job().finally(() => { state.busy = ''; notify(); });
}
