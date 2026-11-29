// State in three layers:
//  - settings(): Mundi's own settings, saved by SillyTavern (interface preferences, the list of games);
//  - game(): the current save, stored INSIDE the open group chat's metadata (the save is the chat itself);
//  - state: this session only (open screens, selection, drafts), never saved.
import { ctx, selectedGroup } from '../st/bridge.js';
import type { Routine, StartDef } from './world.js';
import type { StartRel } from './feel.js';

export const EXT = 'mundi';
export const ROOT_ID = 'mundi-root';
// Phones: 'port' (upright: the HUD stacks in rows over the dialogue box), 'land' (sideways: the HUD on the left half, the dialogue box on the right), '' (a computer).
export function deviceMode(): '' | 'port' | 'land' {
    const mq = (q: string) => !!globalThis.matchMedia?.(q).matches;
    if (mq('(max-width: 760px)')) return 'port';
    if (mq('(pointer: coarse) and (max-height: 520px)')) return 'land';
    return '';
}
// Mundi's screen is zoomed by the Overall scale: what the browser measures (mouse, getBoundingClientRect) is on the
// screen, while positions set inside Mundi are before the zoom. Divide screen pixels by this to place things inside.
export function uiZoom(): number {
    const m = document.getElementById('mundi-main');
    const z = m && m.offsetWidth ? m.getBoundingClientRect().width / m.offsetWidth : 1;
    return z > 0.2 && z < 5 ? z : 1;
}
export const onPhone = () => !!document.getElementById(ROOT_ID)?.dataset.mobile;

export interface UiPrefs {
    theme: 'dark'; scale: number; sceneText: number;
    sound: boolean; volume: number; music: boolean; musicVolume: number;
    /** (E12) place sounds (on unless false) and their volume, % of the interface volume (default 60) */
    ambience?: boolean; ambienceVolume?: number;
    /** weather sounds (the rain), apart from the interface sounds */ weatherSound: boolean; weatherVolume: number;
    /** a thing you do in a scene (shower, cook…): the AI narrates it right away */ narrateActions: boolean;
    /** characters' texts (answers to invitations, letters…) written by the AI; off: short ready-made replies */ aiTexts: boolean;
    hudAutoHide: boolean; dialogOpacity: number; accent: string;
    layout: 'vn' | 'classic' | 'cards'; vn: 'box' | 'nobox' | 'subtitle';   // how the scene shows the conversation
    dialogPos?: 'center' | 'left'; spriteSize?: number; spriteY?: number; spriteW?: number; cardMode?: boolean;
    font?: string; primary?: string; secondary?: string;
    chatSwap?: boolean; avatarShape?: 'none' | 'circle' | 'square' | 'rect'; imgLayout?: 'left' | 'center' | 'right' | 'wrap';
    dialogBlur?: number; colors?: Record<string, string>; dateFormat?: string; timeFormat?: '24' | '12';
    scalePhone?: number; scaleLand?: number; hudPhone?: number; hudLand?: number;   // hud*: the game HUD on a phone, on top of the overall scale
      // the overall scale on a phone (upright and sideways); `scale` is for computers
}
export interface LastPlayed { kind: 'world' | 'chat'; group?: string; avatar?: string; chatId?: string }
export interface GameEntry { groupId: string; world: string; title: string; persona: string; created: number; last: number }
export interface Settings {
    lang: string; openOnStart: boolean; ui: UiPrefs; games: GameEntry[]; lastGame: string | null;
    last: LastPlayed | null;   // what "Continue" opens: the last world save or scenario chat played in Mundi
    uiLoc?: Record<string, Record<string, string>>;
    lib: LibPrefs;
    /** groups of people the player made in the Library (Presets): who, households, relations, how they see you */
    castPresets?: CastPreset[];
    /** (E16) starts the player saved from a new game ("Save as a start"), by world id (Library → Starts) */
    starts?: Record<string, StartDef[]>;
    /** "Something else…" in Things to do (ui/custom.ts); off unless the player turns it on */
    customAction?: boolean;
    /** "Play as" someone else of the world (ui/lifeui.ts, sim/playas.ts); off unless the player turns it on */
    playAs?: boolean;
    /** adult content for new games, when the player asked Mundi to remember their answer; unset: a new game asks
     *  (and starts with it off) */
    adultNew?: boolean;
}
/** A preset of people. `hh[].ties`: family in each household; `rels`: starting relations (core/feel.ts). Presets saved
 *  before family-only ties have old relations there (any type and a tone): ui/castpresets.ts converts them on read. */
export interface CastPreset { id: string; name: string; cast: string[]; hh: { members: string[]; ties: { a: string; b: string; type: string; tone?: string }[] }[]; rels: StartRel[]; approval: Record<string, number>;
    /** each one's own ways (gender, pace, styles…), where the preset sets them */ people?: Record<string, any> }
// Favorites and folders for personas and lorebooks (SillyTavern only has them for characters, as folder tags).
export interface LibFolder { id: string; name: string; items: string[] }
export interface LibPrefs { view: 'list' | 'grid'; fav: Record<string, string[]>; folders: Record<string, LibFolder[]> }

const UI_DEFAULTS: UiPrefs = {
    theme: 'dark', scale: 100, sceneText: 100, sound: true, volume: 50, music: true, musicVolume: 35, weatherSound: true, weatherVolume: 60, narrateActions: true, aiTexts: true,
    hudAutoHide: false, dialogOpacity: 80, accent: 'blue', layout: 'vn', vn: 'box',
    dialogPos: 'center', spriteSize: 100, spriteW: 100, spriteY: 0, cardMode: true, font: 'default', avatarShape: 'rect', imgLayout: 'left', dialogBlur: 12, dateFormat: 'DD/MM/YYYY', timeFormat: '24',
    scalePhone: 85, scaleLand: 80, hudPhone: 85, hudLand: 80,
};

let ready: Settings | null = null;
export function settings(): Settings {
    const all = ctx().extensionSettings;
    const s = (all[EXT] ??= {}) as Settings;
    if (ready === s) return s;
    s.lang ??= 'en';
    s.openOnStart ??= false;
    s.ui ??= { ...UI_DEFAULTS };
    for (const [k, v] of Object.entries(UI_DEFAULTS)) (s.ui as any)[k] ??= v;
    s.games ??= [];
    s.lastGame ??= null;
    s.last ??= s.lastGame ? { kind: 'world', group: s.lastGame } : null;
    s.lib ??= { view: 'list', fav: {}, folders: {} };
    s.lib.fav ??= {}; s.lib.folders ??= {}; s.lib.view ??= 'list';
    ready = s;
    return s;
}
export const UI = () => settings().ui;
export const saveSettings = () => ctx().saveSettingsDebounced();

/* ---------- the save, inside the chat ---------- */

export interface Resident {
    avatar: string; name: string; occupation: string | null;
    home: { zone: string; x: number; y: number; n?: number; /** a second (third…) flat at the same address, when every home is taken */ unit?: number };
    routine: Routine; leisure: string[]; met: boolean;
    /** you've learned what they do (seen them at work, or got to know them: sim/jobknown.ts); absent = not yet */
    jobKnown?: boolean;
    /** (adult industry) a job-only performer, in the cast only while on a set (sim/onset.ts): the title being shot and
     *  the set's place. Never one of the world's people (see residentsOf). A photo call's performer has an empty title
     *  (sim/photocall.ts); (night bars) someone who exists only at a bar, or a roster performer there as a customer, has
     *  an empty title and `bar`, the bar job's id (sim/patrons.ts). */
    onset?: { title: string; place: string; bar?: string };
}
// The world's people: everyone in the cast but a job-only performer on a set (adult industry), who is in the cast only
// for the shoot's scene and never in a routine, a list, a rumor, a plan or a condition. Code that means "every card in
// the group" (syncing the group chat, speakers' colours, Home mode's guests, repairs) reads g.cast itself.
export const residentsOf = (g: Save): Resident[] => Object.values(g.cast).filter(r => !r.onset);
export const residentIds = (g: Save): string[] => Object.keys(g.cast).filter(a => !g.cast[a].onset);
export interface Save {
    v: 1; world: string; lang: string; day: number; minutes: number; speed: number; asleep?: boolean;
    player: {
        /** `rent`: the weekly rent your start asks in this home instead of the home's (StartDef.rent); gone when you move */
        loc: string; home: { zone: string; kind: string; x: number; y: number; n?: number; rent?: number };
        stats: Record<string, number>; money: number; traits: Record<string, string[]>; attrs?: Record<string, number>; origin: string;
        /** Places bought in the rewards shop beyond a trait group's `max` (group id → how many more): sim/traits.ts */
        traitSlots?: Record<string, number>;
        job: { id: string; rank: number; shifts: number; path?: string[]; referral?: string } | null; rentPaidDay: number;
        /** (E16) the start chosen at the new game (a world start's id, or 'custom'), and its premise for the AI */
        start?: string; premise?: string;
        /** (homerooms) the room you're in at the home at `loc` (a room id, `bed:you` or `bed:<avatar>`); valid only
         *  while `loc` is still where you are: once you're elsewhere it's forgotten (by the clock or the next look,
         *  sim/homerooms.ts), so leaving the home in any way clears it */
        room?: { loc: string; id: string };
    };
    cast: Record<string, Resident>;
    tick: Record<string, number>;   // last time (absolute minutes) each timed rule ran
    log: { day: number; minutes: number; text: string }[];
}

// The open chat's save, or null when the open chat is not a Mundi game.
// Per-save world settings (Globe → World → Advanced). Missing values mean the world's defaults.
export interface WorldCfg { /** minutes pass with each message you send (default on), `msgMin`–`msgMax` by its length (sim/chattime.ts) */ perMessage?: boolean; msgMin?: number; msgMax?: number; /** Home: the housemates leave the house (work, errands, nights out; default on) */ npcOut?: boolean; travel?: number; decay?: number; seasonDays?: number; /** relationships (World → Rules → Relationships) */ rel?: RelCfg; lore?: string[]; clock?: 'action' | 'live'; /** open relationships: no jealousy, date several people freely */ poly?: boolean;
    /** (E15) adult content on (see adultOn) */ adult?: boolean }
// Per-save relationship settings. Missing values mean the defaults (sim/pace.ts).
export interface RelCfg {
    /** pacing per meter: E = points at full rate, H = points more until gains come at half rate */
    pace?: { f?: { E?: number; H?: number }; r?: { E?: number; H?: number } };
    /** game minutes for half of the recent gains' weight to fade (default 480) */
    halfLife?: number;
    /** show the raw numbers and each message's changes (for tuning; never sent to the AI) */
    debug?: boolean;
    /** judge each scene when it ends (one AI call per scene; default on) */
    verdict?: boolean;
    /** when you stop playing someone, their feelings follow how everyone now feels about them ('copy', default) or
     *  stay as they were when you took their place ('keep') */
    playAs?: 'copy' | 'keep';
    /** how fast romance fades without contact (× the default; 0 = never) */
    fade?: number;
    /** how often characters take the initiative with you (default 'normal'; 'off' turns all of it off) */
    initiative?: 'off' | 'rarely' | 'normal' | 'often';
    /** strong feelings toward you spread to their close friends (default on) */
    spread?: boolean;
}
export const cfg = (g: Save): WorldCfg => (((g as any).cfg ??= {}) as WorldCfg);
// (E15) Adult content, per save: asked at the new game, changeable in the save's settings, off by default. Without it,
// whatever a world marks `adult` (places, jobs, actions, lore, people, a feeling) is left out of the game.
export const adultOn = (g: Save | null | undefined): boolean => !!g && cfg(g).adult === true;
export const isAdultItem = (x: unknown): boolean => !!x && typeof x === 'object' && (x as { adult?: unknown }).adult === true;
/** Is this world item part of this save's game (not adult, or adult content is on)? */
export const adultOk = (g: Save | null | undefined, x: unknown): boolean => !isAdultItem(x) || adultOn(g);
// How time passes: "action" (default) only what you do moves the clock (eating, sleeping, working, travelling);
// "live" the clock also runs by itself in real time (World → Rules).
export const clockMode = (g: Save) => cfg(g).clock ?? 'action';
// The tutorial's practice world: a save kept only in memory (no chat, no group, nothing written to SillyTavern).
export const TUT = { save: null as Save | null };
// Save safety (core/saves.ts): the first time a save is seen it is checked once (migrated to the current format,
// backed up first, and its links to the world repaired). A save from a newer Mundi is never written: the game plays
// a detached copy of it (`SAVE.shadow`), so nothing, not even SillyTavern saving the chat, can overwrite the original.
export const SAVE = {
    hooks: [] as ((g: Save) => void)[],
    seen: new WeakSet<object>(),
    shadow: new WeakMap<object, Save>(),
    readOnly: false,
};
export function game(): Save | null {
    if (TUT.save) return TUT.save;
    const m = ctx().chatMetadata;
    const g = m?.mundi?.v === 1 ? (m.mundi as Save) : null;
    if (!g) return null;
    if (!SAVE.seen.has(g)) { SAVE.seen.add(g); SAVE.readOnly = false; for (const h of SAVE.hooks) h(g); }
    return SAVE.shadow.get(g) ?? g;
}
export function setGame(s: Save) { ctx().chatMetadata.mundi = s; }
export const saveGame = () => { if (!TUT.save && !SAVE.readOnly) ctx().saveMetadataDebounced(); };
export const nowAbs = (g: Save) => g.day * 1440 + g.minutes;

/* ---------- session ---------- */

export type View = 'menu' | 'load' | 'settings' | 'newgame' | 'map' | 'scene' | 'library' | 'gallery' | 'chat' | 'worldcfg' | 'creator';
export const state = {
    open: false,
    view: 'menu' as View,
    menuTab: 'main',
    settingsTab: 'game',
    sel: null as string | null,            // place selected on the map
    busy: '' as string,                    // a message while something slow happens ('' = idle)
    generating: false,
    wizard: null as any,                   // new game wizard data
    modal: null as any,
    sprites: {} as Record<string, any[] | null>,
    composer: '',
    impersonating: false,
    backTo: 'menu' as View,
    mapView: { z: 1, x: 0, y: 0 },
    saves: null as any[] | null,           // load screen cache
    lib: {                                 // library screen
        tab: 'characters', scope: '', q: '', sel: null as string | null, entry: null as string | null,
        edit: false, adv: false, draft: {} as Record<string, any>, lore: null as { name: string; data: any } | null,
        picked: [] as string[], anchor: null as string | null, picking: false, folder: null as string | null, favOnly: false,
        searching: false, expr: null as string | null, sprites: null as any[] | null, bgs: null as any,
    },
    gal: { albums: null as any[] | null, album: null as string | null, photo: null as number | null },   // gallery screen
};

/* ---------- drawing ---------- */

let renderFn: (() => void) | null = null;
let queued = false;
export const onRender = (fn: () => void) => { renderFn = fn; };
// Counted on every change outside the clock (each notify(), each prompt refresh): what the simulation keeps for the
// current game minute or day (where people are, the day's events and festivals) is worked out again after one.
let changeCount = 0;
export const changes = () => changeCount;
export const changed = () => { changeCount++; };
export function notify() {
    changed();
    if (queued) return;
    queued = true;
    const run = () => { if (!queued) return; queued = false; renderFn?.(); };
    requestAnimationFrame(run);
    setTimeout(run, 120);   // the tab may be in the background, where animation frames stop
}

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]!));
export const asset = (f: string) => new URL(`../../assets/${f}`, import.meta.url).href;

export type ToastKind = 'info' | 'success' | 'error' | 'warn';
/** A notice as it was shown, for the Log (☰ menu). `gid`, `day`, `min`: the game open then and its time. */
export interface ToastRow { msg: string; kind: ToastKind; source?: string; title?: string; at: number; gid?: string; day?: number; min?: number }
/** This session's notices, oldest first (never saved: the Log is for reading back what went by too fast). */
export const toastLog: ToastRow[] = [];
const LOG_MAX = 300;
let onLogged: (() => void) | null = null;
export const watchToastLog = (fn: () => void) => { onLogged = fn; };

// How long a notice stays once its turn comes: a moment to notice it, then about 15 characters a second.
const readMs = (text: string) => Math.min(20000, Math.max(4000, 1500 + text.length * 65));
// Notices, oldest first. SHOWN of them are on screen and the rest wait their turn below a "Close all" line. Only the
// oldest counts down, so the next one's time starts when it goes: a burst is read one at a time instead of vanishing
// together. A click on a notice closes it. While a dialog has the screen (ui/attention.ts) they all hold, hidden and
// not counting, and carry on when it's answered.
interface Live { el: HTMLElement; ms: number; t1: number; t2: number; on: boolean; hover: boolean; kind: ToastKind }
const live: Live[] = [];
const SHOWN = 3;
const HOLD = { on: false };
function armToast(n: Live, wait: number) {
    clearTimeout(n.t1); clearTimeout(n.t2);
    n.t1 = window.setTimeout(() => n.el.classList.add('is-out'), wait);
    n.t2 = window.setTimeout(() => dropToast(n), wait + 400);
}
function dropToast(n: Live) {
    clearTimeout(n.t1); clearTimeout(n.t2); n.el.remove();
    const i = live.indexOf(n);
    if (i < 0) return;
    live.splice(i, 1);
    if (i === 0) nextToast();
    layToasts();
}
function nextToast() {
    while (live[0] && !live[0].el.isConnected) live.shift();   // (Mundi's screen was rebuilt meanwhile)
    const h = live[0];
    if (!h || h.on || HOLD.on) return;
    h.on = true;
    if (!h.hover) armToast(h, h.ms);
}
const sfx = (kind: ToastKind) => (globalThis as any).__muSfx?.(kind === 'error' ? 'error' : kind === 'success' ? 'success' : 'info');
// which notices are on screen, and the line for the ones still waiting
function layToasts() {
    const host = document.getElementById('mundi-toasts');
    if (!host) return;
    host.classList.toggle('is-held', HOLD.on);
    live.forEach((n, i) => n.el.classList.toggle('is-wait', i >= SHOWN));
    const more = live.length - SHOWN;
    let bar = host.querySelector<HTMLButtonElement>('.mu-toast-more');
    if (more <= 0) { bar?.remove(); return; }
    if (!bar) {
        bar = document.createElement('button');
        bar.type = 'button'; bar.className = 'mu-toast-more';
        bar.addEventListener('click', () => { for (const n of [...live]) dropToast(n); });
    }
    host.appendChild(bar);   // (always last)
    const text = `Close all (${more} more)`;
    if (bar.dataset.text !== text) { bar.dataset.text = text; bar.textContent = text; }
}
/** While a dialog has the screen, notices wait (hidden, not counting down); the oldest starts again in full after. */
export function holdToasts(on: boolean) {
    if (HOLD.on === on) return;
    HOLD.on = on;
    const h = live[0];
    for (const n of live) n.hover = false;   // (a hidden notice gets no mouseleave)
    if (on && h) { clearTimeout(h.t1); clearTimeout(h.t2); h.el.classList.remove('is-out'); h.on = false; }
    if (!on && h) sfx(h.kind);
    layToasts();
    nextToast();
}

export function toast(msg: string, kind: ToastKind = 'info', o: { source?: string; title?: string; ms?: number } = {}) {
    const g = game();
    toastLog.push({ msg, kind, source: o.source, title: o.title, at: Date.now(), ...(g ? { gid: selectedGroup() ?? undefined, day: g.day, min: g.minutes } : {}) });
    if (toastLog.length > LOG_MAX) toastLog.splice(0, toastLog.length - LOG_MAX);
    onLogged?.();
    const host = document.getElementById('mundi-toasts');
    if (!host) { console.log('[Mundi]', msg); return; }
    const el = document.createElement('div');
    el.className = `mu-toast is-${kind} ${o.source ? 'is-ext' : ''}`;
    el.title = 'Click to close';
    if (o.source) {
        // a message from SillyTavern itself (or one of its extensions): shown as it is, never translated by Mundi
        el.innerHTML = `<small class="mu-toast-src">(${esc(o.source)})</small>${o.title ? `<b data-notr>${esc(o.title)}</b>` : ''}<span data-notr>${esc(msg)}</span>`;
    } else el.textContent = msg;
    // the ✕ says a click closes it; while the mouse is over it, it does not go away
    const x = document.createElement('span');
    x.className = 'mu-toast-x'; x.setAttribute('aria-hidden', 'true'); x.textContent = '✕';
    el.appendChild(x);
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    host.insertBefore(el, host.querySelector('.mu-toast-more'));
    if (!HOLD.on && live.length < SHOWN) sfx(kind);
    const n: Live = { el, ms: Math.max(o.ms ?? 0, readMs(`${o.title ?? ''} ${msg}`)), t1: 0, t2: 0, on: false, hover: false, kind };
    live.push(n);
    el.addEventListener('mouseenter', () => { n.hover = true; clearTimeout(n.t1); clearTimeout(n.t2); el.classList.remove('is-out'); });
    el.addEventListener('mouseleave', () => { n.hover = false; if (n.on) armToast(n, 1500); });
    el.addEventListener('click', () => dropToast(n));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dropToast(n); } });
    layToasts();
    nextToast();
}

export function busy<T>(label: string, job: () => Promise<T>): Promise<T> {
    state.busy = label; notify();
    return job().finally(() => { state.busy = ''; notify(); });
}
