// The world creator: everything a world is made of, editable (Porto Alto itself could be built with it).
// A world starts from a base (a copy of Porto Alto, or the Modern rules with an empty map) and is saved as a
// JSON file in SillyTavern's user files. Inputs bind to the draft by path: data-path="statuses.2.name".
import { TIME_SLOTS } from '../sim/daynight.js';
import { WEATHER_KINDS } from '../sim/weather.js';
import { DATING_PROMPTS } from '../sim/feed.js';
import { LABELS } from '../sim/photo.js';
import { safeUrl } from '../core/safe.js';
import { money } from '../sim/needs.js';
import { DEFAULT_EXPENSES } from '../sim/bills.js';
import { lex, lexGroups, lexDefault } from '../core/lexicon.js';
import { slidesHtml, toneTag } from './slides.js';
import { houseMapsHtml, PE } from './planedit.js';
import { MEDIEVAL_RPG, MODERN_RPG, POWERS_RPG } from '../core/rpgdef.js';
import { TIE_TYPES } from '../sim/living.js';
import { FRIEND_TIERS, ROMANCE_TIERS } from '../sim/romance.js';
import { GOVERNMENTS, POWERS } from '../sim/realm.js';
import { state, notify, esc, toast, busy } from '../core/store.js';
import { WEEKDAY_IDS, getWorld, shortDesc, WORLD_DESC_MAX, worldFile, worlds, styleOf, isCustom, gameMode, GAME_MODES, SYSTEMS, systemOn, appSystem, isScenario, worldTags, allTags, WORLD_TAGS, RPG_LOCKED, RPG_NOTE, worldLocked, PLACE_ROLES, type WorldDef, type HallDef, type SlotDef, type PieceSource, type MuseumDef, type MuseumUpgrade, type DigDef, type PersonTier, type IntimateProfile, type GameMode, type GoalDef, type GoalStep, type RewardDef, type Rank, type VentureDef, type Ritual, type BriefDef, type PhotoClient, type PhotobookDef, type Occupation, type JobTrack, type Stance, type GenreDef, type LabelDef, type SetDef, type RosterPerson } from '../core/world.js';
import { statsOf, statName, STAT_NAMES, VENTURE_STATS, EXEC_STATS } from '../core/ventures.js';
import { STYLES, inWorld } from './styles.js';
import { SKINS } from './skins.js';

import { tr, setWorldDicts } from '../core/tr.js';
import { lorebooks, DEFAULT_EXPRESSIONS } from '../st/bridge.js';
import { hm, WEEKDAYS } from '../sim/time.js';
import { newWorldFrom, worldInLang, saveWorld, deleteWorld, exportWorld, importWorld, uploadWorldPicture, appsOf, slug, newId } from '../sim/creator.js';
import { mapEditorHtml, ME } from './mapedit.js';
import { pickFile } from './cropper.js';
import { icon, ICON_NAMES } from './icons.js';
import { ACT, INPUT } from './reg.js';
import { personPanel, SCOPES, ROLE_NAME, DRIVE_NAME } from './personui.js';
import { R_NAME, F_NAME, PRESETS as INTIMACY_PRESETS } from '../sim/intimacy.js';
import { cleanPerson, cleanIntimate, gendersOf } from '../sim/gender.js';
import { whenError, namedIn, parseWhen, PARTNER_VALUES } from '../sim/when.js';
import { SHOP_CATS, SHOP_LIMITS, SHOP_NOW_MAX, SHOP_SHIP_MAX, catOf, shopCat, isAdultItem, onlineOf, shipOf } from '../sim/shop.js';
import type { ShopItem } from '../core/presets.js';
import { RESALE, SIZES, buyable, buyOnly, housingOn, fixturesOf, lettable, LETTING } from '../sim/housing.js';
import { skillsOf } from '../sim/hobbies.js';
import { WORK_PRESETS, worldPreset } from '../sim/work.js';
import { STANDARD_TRAIT_INFO, EFFECT_KINDS, TRAIT_LIMITS, OUT_OF_WORK, clampEffect, isEffectKind, type EffectKind, type EffectDef, type EffectLimits, type TraitInfo } from '../core/traits.js';
import { GENERAL_GOALS, GENERAL_REWARDS, GOAL_CATEGORIES, PERK_LIMITS, BOOST_LIMITS, BOOST_DAYS, GOAL_POINTS, REWARD_KINDS, PERSON_KINDS, SKILL_GROUPS, systemNeedsOff } from '../core/goals.js';
import { TALLY_EVENTS } from '../sim/tally.js';
import { SECOND_POINTS } from '../sim/points.js';
import { missingFromRecord, MUSEUM_PRICE_MAX } from '../core/collection.js';
import { INDUSTRY, INDUSTRY_PAY_MAX, STANCES } from '../core/industry.js';
import { NIGHT_MAX, NIGHT_PAY_MAX, nightPeopleOf } from '../core/nightwork.js';
import { PHOTO_KINDS, CLIENT_KINDS, GEAR_KINDS, PHOTO_WORDS, SMALL_BOARD, FULL_BOARD, BRIEF_DAYS, BRIEF_DC, BRIEF_HOURS, BRIEF_REP, PHOTO_PAY_MAX, ANY_STUDIO, SUBJECT_KINDS, cameraAllows } from '../core/photo.js';

type Tab = 'photo' | 'industry' | 'business' | 'economy' | 'realm' | 'customs' | 'rpg' | 'general' | 'features' | 'needs' | 'maps' | 'homes' | 'actions' | 'jobs' | 'goals' | 'courses' | 'shop' | 'collection' | 'words' | 'character' | 'people' | 'lore' | 'books';
const TABS: [Tab, string][] = [['general', 'General'], ['features', 'Features'], ['needs', 'Needs'], ['maps', 'Maps & places'], ['homes', 'Homes & rent'],
    ['actions', 'Things to do'], ['jobs', 'Jobs'], ['photo', 'Photography'], ['industry', 'Industry'], ['goals', 'Goals & rewards'], ['business', 'Business'], ['courses', 'Courses'], ['shop', 'Shop'], ['collection', 'Collection'], ['words', 'Words (lexicon)'], ['character', 'Character creation'], ['rpg', 'RPG'], ['customs', 'Customs & calendar'], ['realm', 'Realm & factions'], ['economy', 'Economy & skies'], ['people', 'People & routines'], ['lore', 'Lore'], ['books', 'Lorebooks & notes']];
// A scenario (one house, its residents) leaves out the tabs about towns, careers and kingdoms (a switch shows them), and
// life goals, photography and the adult industry (a Home has them off).
const SCENARIO_HIDES: Tab[] = ['realm', 'economy', 'rpg', 'goals', 'photo', 'industry'];
export const CW = {
    w: null as WorldDef | null, tab: 'general' as Tab, dirty: false, saving: false, confirmDel: false, leaveAsk: false, nameMiss: false,
    sel: { courses: 0, needs: 0, actions: 0, jobs: 0, zones: 0, kinds: '', traits: 0, origins: 0, people: 0, routine: '', lore: 0, tinfo: '' } as Record<string, any>,
    start: null as null | { name: string; style: string; base: string; mode: 'copy' | 'empty'; game: GameMode; scenario?: boolean },
    allTabs: false,
    view: false,   // opened from a game to look through: every tab shows, nothing can change (see VIEW_ACTS)
};
export const W = () => CW.w!;

/* ---------- binding by path ---------- */

export function getPath(path: string): any { return path.split('.').reduce((o: any, k) => (o == null ? undefined : o[k]), CW.w); }
export function setPath(path: string, v: any) {
    if (CW.view) return;
    const keys = path.split('.'); const last = keys.pop()!;
    if ([...keys, last].some(k => k === '__proto__' || k === 'constructor' || k === 'prototype')) return;   // (an id from a file can't reach the built-in objects)
    let o: any = CW.w;
    // (a field inside something that isn't an object, a condition written as text, is left alone: writing into it throws)
    for (const k of keys) { o[k] ??= /^\d+$/.test(last) ? [] : {}; o = o[k]; if (typeof o !== 'object') return; }
    if (v === undefined) delete o[last]; else o[last] = v;
    CW.dirty = true;
}
const val = (p: string) => esc(getPath(p) ?? '');
export const txt = (label: string, p: string, ph = '') => `<label class="mu-field"><span>${label}</span><input data-input="cw" data-path="${esc(p)}" data-focus="${esc(p)}" value="${val(p)}" placeholder="${esc(ph)}"></label>`;
export const area = (label: string, p: string, rows = 3, ph = '') => `<label class="mu-field"><span>${label}</span><textarea rows="${rows}" data-input="cw" data-path="${esc(p)}" data-focus="${esc(p)}" placeholder="${esc(ph)}">${val(p)}</textarea></label>`;
export const num = (label: string, p: string, min = 0, step = 1) => `<label class="mu-field"><span>${label}</span><input type="number" min="${min}" step="${step}" data-input="cw" data-type="num" data-path="${esc(p)}" data-focus="${esc(p)}" value="${val(p)}"></label>`;
export const chk = (label: string, p: string, hint = '', inverse = false) => `<label class="mu-check"><input type="checkbox" data-input="cw" data-type="${inverse ? 'nbool' : 'bool'}" data-path="${esc(p)}" ${(inverse ? getPath(p) !== false : !!getPath(p)) ? 'checked' : ''}><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`;
export const sel = (label: string, p: string, opts: [string, string][], type = '') => `<label class="mu-field"><span>${label}</span><select data-input="cw" data-path="${esc(p)}" ${type ? `data-type="${esc(type)}"` : ''}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(getPath(p) ?? '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const time = (label: string, p: string) => `<label class="mu-field"><span>${label}</span><input type="time" data-input="cw" data-type="time" data-path="${esc(p)}" value="${hm(Number(getPath(p) ?? 0))}"></label>`;
const csv = (label: string, p: string, hint = '') => `<label class="mu-field"><span>${label}</span><input data-input="cw" data-type="csv" data-path="${esc(p)}" data-focus="${esc(p)}" value="${esc((getPath(p) ?? []).join(', '))}">${hint ? `<small class="mu-muted">${hint}</small>` : ''}</label>`;
const color = (label: string, p: string) => `<label class="mu-field mu-cw-color"><span>${label}</span><input type="color" data-input="cw" data-path="${esc(p)}" value="${val(p) || '#888888'}"></label>`;
// `drop`: none picked leaves nothing in the file (a track's list left to the job's)
const chips = (list: string[], p: string, drop = false) => { const on: string[] = getPath(p) ?? []; return `<div class="mu-chips">${list.map(x => `<button class="mu-chip ${on.includes(x) ? 'is-on' : ''}" data-act="cw-chip" data-path="${esc(p)}" data-v="${esc(x)}" ${drop ? 'data-drop="1"' : ''}>${esc(x)}</button>`).join('')}</div>`; };
// A number held between two bounds as it is typed (a skill level 1–10, a share 0–1); a whole number when it steps by 1.
export const bounded = (label: string, p: string, lo: number, hi: number, step = 1) => `<label class="mu-field"><span>${label}</span><input type="number" min="${lo}" max="${hi}" step="${step}" data-input="cw" data-type="num" data-clamp="${lo},${hi}" ${step === 1 ? 'data-int="1"' : ''} data-path="${esc(p)}" data-focus="${esc(p)}" value="${val(p)}"></label>`;
// (adult) The mark on what only plays with adult content on, so it's plain which parts of a world need it.
const ADULT = '<em class="mu-cw-adult" title="Only with adult content on">Adult</em>';
// A switch whose "off" leaves nothing in the file (no `false`), for the newer marks: a world that never had them gains none.
export const flag = (label: string, p: string, hint = '', adult = false) => `<label class="mu-check"><input type="checkbox" data-input="cw" data-type="flag" data-path="${esc(p)}" ${getPath(p) ? 'checked' : ''}><span>${label}${adult ? ` ${ADULT}` : ''}${hint ? `<small>${hint}</small>` : ''}</span></label>`;
// Words separated by commas, or a text, where nothing typed leaves nothing in the file (an optional id, a job's tags).
export const words = (label: string, p: string, hint = '', ph = '') => `<label class="mu-field"><span>${label}</span><input data-input="cw" data-type="words" data-path="${esc(p)}" data-focus="${esc(p)}" value="${esc((getPath(p) ?? []).join(', '))}" placeholder="${esc(ph)}">${hint ? `<small class="mu-muted">${hint}</small>` : ''}</label>`;
/** An item's picture (keepsakes, shop items, home fixtures, rewards, museum upgrades): its field and an upload. */
const picField = (p: string, name: string) => `<div class="mu-row mu-cw-inline mu-cw-pic">${optTxt("Picture (a file in the world's folder or a /user/files/ address; empty: the icon)", p, 'items/lucky_cat.avif')}<button class="mu-ghost mu-ibtn" data-act="cw-room-img" data-path="${esc(p)}" data-name="${esc(name)}" title="Upload">${icon('upload')}</button></div>`;
export const optTxt = (label: string, p: string, ph = '', hint = '') => `<label class="mu-field"><span>${label}</span><input data-input="cw" data-type="opt" data-path="${esc(p)}" data-focus="${esc(p)}" value="${val(p)}" placeholder="${esc(ph)}">${hint ? `<small class="mu-muted">${hint}</small>` : ''}</label>`;
// One per line (likes, limits), kept as typed while typing; nothing typed leaves nothing in the file.
const lines = (label: string, p: string, rows = 4, ph = '') => `<label class="mu-field"><span>${label}</span><textarea rows="${rows}" data-input="cw" data-type="lines" data-path="${esc(p)}" data-focus="${esc(p)}" placeholder="${esc(ph)}">${esc((getPath(p) ?? []).join('\n'))}</textarea></label>`;
// A choice that may be left to something else (a track's field left to the job's): `*` is "as the job", '' a value.
const inherit = (label: string, p: string, opts: [string, string][], from: string) => { const v = getPath(p); const on = v === undefined ? '*' : String(v);
    return `<label class="mu-field"><span>${label}</span><select data-input="cw" data-type="inherit" data-path="${esc(p)}">${[['*', from] as [string, string], ...opts].map(([x, l]) => `<option value="${esc(x)}" ${on === x ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`; };
// (dress) A dress code on a place, an action or a street story: the kind of outfit people put on (empty: none) and
// while what; scripted, the level it sets whatever their comfort, and only for whom. `what`: who it covers there.
export function dressBox(p: string, kind: string | undefined, what: string) {
    return `<details class="mu-cw-kept" ${kind ? 'open' : ''}><summary>What people wear (dress code)</summary><small class="mu-muted">${what}</small>
        <div class="mu-row2">${optTxt('Kind of outfit (empty: none)', `${p}.dress.kind`, 'swim', 'Whoever has outfits of this kind puts one on, as bold as they go here: swim, yukata…')}${cond('While (optional)', `${p}.dress.when`, 'season: summer; period: day')}</div>
        <div class="mu-row2">${bounded('Scripted level (1–4; empty: each as bold as they go)', `${p}.dress.level`, 1, 4)}${words('Only for (names; empty: everyone it covers)', `${p}.dress.who`, 'The level is for them; the others as bold as they go.', 'Kaede')}</div></details>`;
}
// A condition in the grammar of sim/when.ts, checked as it is typed: what can't be read shows under it (such a condition
// never holds in a game). `ok`: a value the reader of this field takes besides the grammar.
export const cond = (label: string, p: string, ph = '', hint = '', ok = '') => {
    const v = getPath(p); const err = typeof v === 'string' && v !== ok ? whenError(v) : '';
    return `<label class="mu-field"><span>${label}</span><input data-input="cw-when" data-path="${esc(p)}" data-focus="${esc(p)}" ${ok ? `data-ok="${esc(ok)}"` : ''} value="${typeof v === 'string' ? esc(v) : ''}" placeholder="${esc(ph)}">
        <small class="mu-cw-err" ${err ? '' : 'hidden'}>${esc(err)}</small>${hint ? `<small class="mu-muted">${hint}</small>` : ''}</label>`;
};
// The header's "•" once something changed, without drawing the screen again (typing keeps its place).
function dirtyMark() {
    if (typeof document === 'undefined') return;
    const top = document.querySelector('.mu-creator-ed .mu-subhead small'); if (top && !top.textContent?.endsWith('•')) top.textContent = `${W().name} •`;
}
// Every skill of the world (its skills, then its hobbies), as the engine counts them.
const skillOpts = (w: WorldDef): [string, string][] => skillsOf(w).map(s => [s.id, s.name] as [string, string]);
const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
const own = <T>(o: Record<string, T> | undefined, k: string): T | undefined => (o && !BAD_KEYS.includes(k) && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

// A list on the left (pick, add, remove) and the picked item's form on the right. `show`: only the rows it keeps are
// listed (the shop's list by category); the picked one is always one of them, still counted in the whole list.
function master(key: string, path: string, label: (x: any, i: number) => string, form: (i: number) => string, add: string, empty = 'Nothing here yet.', show?: (x: any, i: number) => boolean) {
    const list: any[] = getPath(path) ?? [];
    const rows = list.map((_x, k) => k).filter(k => !show || show(list[k], k));
    let i = Math.min(CW.sel[key] ?? 0, Math.max(0, list.length - 1));
    if (!rows.includes(i) && rows.length) i = rows[0];
    CW.sel[key] = i;
    return `<div class="mu-cw-master">
        <aside class="mu-cw-list" data-keep="cw-${key}">${rows.map(k => `<button class="mu-cw-row ${k === i ? 'is-on' : ''}" data-act="cw-pick" data-k="${esc(key)}" data-i="${esc(k)}">${label(list[k], k)}</button>`).join('') || `<p class="mu-muted">${empty}</p>`}
            <button class="mu-primary" data-act="cw-add" data-what="${esc(add)}">${icon('plus')}<span>Add</span></button></aside>
        <section class="mu-cw-form">${rows.length ? `${form(i)}<button class="mu-danger mu-cw-del" data-act="cw-del" data-path="${path}.${i}">${icon('trash')}<span>Remove</span></button>` : ''}</section></div>`;
}
const placeOpts = (w: WorldDef, none = ''): [string, string][] => [...(none ? [['', none] as [string, string]] : []), ...w.places.filter(p => !p.link).map(p => [p.id, p.name] as [string, string])];
const statusOpts = (w: WorldDef): [string, string][] => w.statuses.map(s => [s.id, `${s.icon} ${s.name}`]);
const zoneOpts = (w: WorldDef, none = ''): [string, string][] => [...(none ? [['', none] as [string, string]] : []), ...w.homes.zones.map(z => [z.id, z.name] as [string, string])];
// (adult options too: a job may like Shameless)
// The world's people by name (who a rumor is about, who comes along); `withCur` keeps a value the list doesn't have.
const peopleOpts = (w: WorldDef): [string, string][] => w.cast.examples.map(e => [e.name, e.name] as [string, string]);
export const withCur = (opts: [string, string][], cur: unknown): [string, string][] => (typeof cur === 'string' && cur && !opts.some(([v]) => v === cur) ? [...opts, [cur, cur]] : opts);
const traitOptions = (w: WorldDef) => (w.sheet.traits ?? []).flatMap(t => [...t.options, ...(t.adultOptions ?? [])]);

/* ---------- tabs ---------- */

function tabGeneral(w: WorldDef) {
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec"><h4>About this ${isScenario(w) ? 'Home' : 'world'}</h4>${txt('Name', 'name')}${sel('Made for (the tag on its card)', 'madeFor', RPG_LOCKED ? [['lifesim', 'Life-Sim']] : [['lifesim', 'Life-Sim'], ['rpg', 'RPG']])}<label class="mu-field"><span>Short description (shown when choosing a world)</span><textarea rows="3" maxlength="${WORLD_DESC_MAX}" data-input="cw" data-path="description" data-focus="description">${val('description')}</textarea><small class="mu-muted">Up to ${WORLD_DESC_MAX} characters. Only you see it: it is not sent to the AI (the setting below is).</small></label>
            ${area('Setting (what the AI always knows about this world)', 'setting', 5)}
            ${isScenario(w) ? `${area('Premise (how the story starts: shown when the game begins, and told to the AI)', 'scenario.premise', 5)}
                <label class="mu-check"><input type="checkbox" data-input="cw-alltabs" ${CW.allTabs ? 'checked' : ''}><span>Show every tab<small>A Home hides Realm, Economy, RPG and Goals & rewards (a Home is always Life-Sim, with life goals off). Jobs and courses happen off-screen.</small></span></label>` : ''}</section>
        <section class="mu-cw-sec"><h4>Cover</h4><div class="mu-cw-cover" style="${w.cover ? `background-image:url('${safeUrl(worldFile(w, w.cover))}')` : ''}">${w.cover ? '' : '<span>No cover</span>'}</div>
            <div class="mu-row"><button data-act="cw-cover">${icon('upload')}<span>Choose a picture</span></button>${!isScenario(w) && w.maps[0] ? `<button class="mu-ghost" data-act="cw-cover-map">Use the first map</button>` : ''}${w.cover ? `<button class="mu-ghost" data-act="cw-cover-clear">${icon('x')}<span>Remove</span></button>` : ''}</div>
            <small class="mu-muted">The picture on the ${isScenario(w) ? 'Home' : 'world'}'s card. Best at 16:9 (1400 × 782).</small>
            ${isScenario(w) ? (() => { const pics = [...new Set(w.places.filter(p => !p.link && p.bg).map(p => p.bg!))]; return pics.length ? `<span class="mu-cw-sub">Or use a room's picture</span><div class="mu-cw-coverpick">${pics.map(f => `<button class="${w.cover === f ? 'is-on' : ''}" data-act="cw-cover-room" data-file="${esc(f)}" title="${esc(w.places.find(p => p.bg === f)?.name ?? '')}" style="background-image:url('${safeUrl(worldFile(w, f))}')"></button>`).join('')}</div>` : ''; })() : ''}</section>
        <section class="mu-cw-sec"><h4>Look: style and skin</h4>
            ${sel('Style (the words of the game and the device)', 'style', STYLES.filter(x => x.ready).map(x => [x.id, x.name] as [string, string]))}
            ${sel('Skin (colors of the HUD)', 'skin', (SKINS[styleOf(w)] ?? []).map(k => [k.id, k.name] as [string, string]))}
            <small class="mu-muted">Mix them as you like: the rules and the people stay the same. Players can still pick another skin in their settings.</small></section>
        <section class="mu-cw-sec"><h4>Money</h4><div class="mu-row2">${txt('Currency name', 'currency.name', 'Gold')}${txt('Symbol', 'currency.symbol', 'g')}</div>${chk('The symbol goes after the amount ("40 g")', 'currency.after')}</section>
        <section class="mu-cw-sec"><h4>Time</h4><div class="mu-row2">
            ${sel('The game starts on', 'time.startDay', WEEKDAYS.map((d, k) => [String(k + 1), d] as [string, string]), 'num')}${time('at', 'time.startMinutes')}</div>
            ${sel('Clock speed', 'time.speed', [['0', 'Paused'], ['30', '×0.5'], ['60', '×1 (1 real second = 1 game minute)'], ['120', '×2']], 'num')}
            <div class="mu-row2">${time('Sleeping ends at', 'sleep.until')}<p class="mu-muted">Travel: 30 minutes inside a town, 2 hours between towns.</p></div>
            ${chk('Sleep only at home', 'sleep.homeOnly')}
            <h4>Periods of the day</h4>
            ${w.time.periods.map((_p, k) => `<div class="mu-row mu-cw-inline">${txt('Name', `time.periods.${k}.name`)}${time('From', `time.periods.${k}.from`)}${num('Prices ×', `time.periods.${k}.prices`, 0.1, 0.05)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="time.periods.${k}" title="Remove">${icon('x')}</button></div>`).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="period">${icon('plus')}<span>Add a period</span></button>
            <small class="mu-muted">Each part of the day can change what is open (Maps: a place's "Closed at"), what things cost out and about (Prices ×, empty = as listed) and how places, homes and maps look (a picture for each part of the day).</small></section>
        ${isScenario(w) ? '' : transitEditor()}${soundsEditor(w)}
    </div>`;
}

function tabFeatures(w: WorldDef) {
    const apps = appsOf(w);
    w.features ??= {}; w.features.apps = apps;
    w.tags = [...allTags(w)];   // the RPG tag stays in the world while the RPG mode is locked
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec mu-cw-wide"><h4>What kind of world</h4><p class="mu-muted">${RPG_LOCKED ? `Realistic or fantasy: what it holds (magic, gods, familiars and weapons with a soul only in fantasy). ${RPG_NOTE}` : 'Life-Sim and RPG: the ways it can be played (with both, the player chooses when starting). Realistic or fantasy: what it holds (magic, gods, familiars and weapons with a soul only in fantasy).'}</p>
            ${pairChips(WORLD_TAGS.filter(t => !RPG_LOCKED || t.id !== 'rpg').map(t => [t.id, `${t.name}: ${t.desc}`] as [string, string]), 'tags')}</section>
        ${isScenario(w) ? '' : `<section class="mu-cw-sec mu-cw-wide"><h4>Game mode</h4><p class="mu-muted">How a new game starts (the player can pick another way the tags allow).</p>${modeCards(gameMode(w), 'cw-mode')}
            ${gameMode(w) === 'custom' ? '<small class="mu-muted">Custom: turn each need on or off in the Needs tab, and the systems below here.</small>' : ''}</section>`}
        <section class="mu-cw-sec"><h4>Phone</h4>${chk('The player has a phone', 'features.phone')}${txt('What it is called', 'features.device', 'Phone')}
            <div class="mu-cw-apps">${apps.map((a, k) => `<div class="mu-cw-app ${a.on && (!appSystem(a.id) || systemOn(w, appSystem(a.id)!)) ? '' : 'is-off'}" ${appSystem(a.id) && !systemOn(w, appSystem(a.id)!) ? `title="Its system is off (Systems, below)"` : ''}><i style="--c:${esc(a.color)}">${icon(a.icon)}</i>
                <input type="checkbox" data-input="cw" data-type="bool" data-path="features.apps.${k}.on" ${a.on ? 'checked' : ''} title="On">
                <input data-input="cw" data-path="features.apps.${k}.name" data-focus="app${k}" value="${esc(a.name)}">
                <select data-input="cw" data-path="features.apps.${k}.icon">${ICON_NAMES().map(n => `<option ${n === a.icon ? 'selected' : ''}>${n}</option>`).join('')}</select>
                <input type="color" data-input="cw" data-path="features.apps.${k}.color" value="${esc(a.color)}"></div>`).join('')}</div>
            <small class="mu-muted">Rename an app, change its icon and color, or turn it off.</small></section>
        <section class="mu-cw-sec"><h4>How things work here</h4>
            ${sel('The device looks like', 'features.deviceLook', [['phone', 'A phone (apps on a screen)'], ['book', 'A journal (an open book with pages)']])}
            ${sel('People\'s posts in the news are', 'features.socialKind', [['feed', 'Posts, like on a social network'], ['board', 'Notices pinned on a board']])}
            ${sel('Messages are', 'features.messageKind', [['texts', 'Text messages'], ['letters', 'Letters carried by a courier']])}
            ${txt('How people write (what the AI is told for messages and posts)', 'ai.voice', 'casual; emoji and hashtags are fine')}
            ${flag('Background people everywhere', 'scene.background', 'The AI may describe unnamed staff, regulars and passers-by at every place, not only where a place says who is around.')}
            ${flag('Things to do play out in the scene', 'scene.actions', 'When someone you have met is here, one of 20 minutes or more becomes the focus of the scene while the clock runs.')}
            ${num('Conditional lore rows in a scene, at most (empty: no limit)', 'scene.lore', 0)}</section>
        <section class="mu-cw-sec"><h4>Systems</h4>
            <small class="mu-muted">A system turned off is gone from the HUD, the ${esc(w.features?.device ?? 'phone').toLowerCase()} and what the AI is told, and the game stops running it. Saves keep its data: turn it back on and it picks up where it was.</small>
            <div class="mu-cw-systems">${SYSTEMS.map(sy => {
                const named = sy.apps.map(id => apps.find(a => a.id === id)?.name).filter(n => n && n !== sy.name);   // the world's name for its app
                const blocked = sy.needs && !systemOn(w, sy.needs) ? SYSTEMS.find(x => x.id === sy.needs)!.name : '';
                const label = `${esc(sy.name)}${named.length ? ` <em class="mu-muted">(${esc(named.join(', '))})</em>` : ''}`;
                const hint = blocked ? `Needs ${esc(blocked)} on.` : `Off: ${esc(sy.desc)}`;
                // a system made for another kind of world (fantasy, RPG) starts off here, but any world can turn it on
                if (sy.tag) { const tagName = WORLD_TAGS.find(t => t.id === sy.tag)?.name ?? sy.tag;
                    return `<div class="${blocked ? 'is-off' : ''}"><label class="mu-check"><input type="checkbox" data-input="cw" data-type="bool" data-path="features.${sy.id}" ${systemOn(w, sy.id) ? 'checked' : ''}><span>${label}<small>${hint}${worldTags(w).includes(sy.tag) ? '' : ` Made for ${esc(tagName)} worlds: off unless you turn it on.`}</small></span></label></div>`; }
                return `<div class="${blocked ? 'is-off' : ''}">${chk(label, `features.${sy.id}`, hint, true)}</div>`;
            }).join('')}</div>
            ${systemOn(w, 'bills') ? chk('Rent', 'rent', 'Off: homes are free (the other bills stay).') : ''}
            ${w.rent && systemOn(w, 'bills') ? `<div class="mu-row2">${num('Rent is paid every … days', 'rent.everyDays', 1)}${txt('Message when it is paid', 'rent.text')}</div>` : ''}</section>
    </div>`;
}

function tabNeeds(w: WorldDef) {
    return master('needs', 'statuses', s => `<b>${esc(s.icon)} ${esc(s.name)}</b><small>${s.hud ? 'On the HUD' : ''}${s.adult ? ' · adult' : ''}</small>`, i => {
        const p = `statuses.${i}`; const s = w.statuses[i];
        return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji)', `${p}.icon`)}</div>
            <div class="mu-row2">${color('Color', `${p}.color`)}${chk('Show on the HUD', `${p}.hud`)}</div>
            <div class="mu-row2">${RPG_LOCKED ? '' : chk('Only in the RPG mode', `${p}.rpg`, 'Like health: out of Life-Sim worlds.')}${gameMode(w) === 'custom' ? chk('Turned off in this world', `${p}.off`) : ''}</div>
            ${flag('Only with adult content on', `${p}.adult`, 'Like Desire: out of play otherwise, and nothing changes it.', true)}
            <div class="mu-row2">${num('Starts at', `${p}.start`)}${num('Maximum', `${p}.max`, 1)}</div>
            <h4>Drops over time</h4>${chk('It drops by itself', `${p}.decay`)}
            ${s.decay ? `<div class="mu-row2">${num('By', `${p}.decay.amount`, 0, 0.5)}${num('Every … game minutes', `${p}.decay.everyMinutes`, 1)}</div>${chk('Only while awake', `${p}.decay.awakeOnly`)}` : ''}
            ${num('Sleeping restores', `sleep.restore.${s.id}`)}
            <h4>At zero</h4>${chk('Something happens at zero', `${p}.zero`)}
            ${s.zero ? `${area('Message', `${p}.zero.text`, 2, 'You pass out… The bill is {cost}.')}
                <div class="mu-row2">${sel('You wake up at', `${p}.zero.place`, [['', '(stay where you are)'], ['home', 'Your home'], ...placeOpts(w)])}${num('It costs', `${p}.zero.cost`)}</div>
                <div class="mu-row2">${num('Comes back to', `${p}.zero.restore`)}${sel('While at zero, it drains', `${p}.zero.drain.status`, [['', '(nothing)'], ...statusOpts(w)])}</div>
                ${s.zero.drain?.status ? `<div class="mu-row2">${num('By', `${p}.zero.drain.amount`)}${num('Every … minutes', `${p}.zero.drain.everyMinutes`, 1)}</div>` : ''}
                ${chk('A crisis after a while at zero', `${p}.zero.crisis`, 'Once each time it hits zero: you faint, you break down… People who see it remember it.')}
                ${s.zero.crisis ? `<div class="mu-row2">${num('After … minutes at zero', `${p}.zero.crisis.after`)}${sel('You end up at', `${p}.zero.crisis.place`, [['', '(stay where you are)'], ['home', 'Your home'], ...placeOpts(w)])}</div>
                    ${s.zero.crisis.place && s.zero.crisis.place !== 'home' ? flag('Kept there for the night', `${p}.zero.crisis.stay`, 'A bed until the morning (a hospital after a collapse); shifts until then are sick days.') : ''}
                    ${area('What happens (message)', `${p}.zero.crisis.text`, 2, 'You feel faint and nearly collapse…')}
                    <div class="mu-row2">${num('It costs', `${p}.zero.crisis.cost`)}${num('Comes back to', `${p}.zero.crisis.restore`)}</div>
                    <div class="mu-row2">${num('Your mood changes by', `${p}.zero.crisis.mood`, -100)}${num('People who saw it think less of you by', `${p}.zero.crisis.shame`)}</div>
                    ${txt('What the people who saw it remember ({u} = you, {0} = the place)', `${p}.zero.crisis.seen`, '{u} nearly fainted at {0}.')}` : ''}` : ''}`;
    }, 'need');
}

const WHERE: [string, string][] = [['tags', 'At places with a tag'], ['place', 'At one place'], ['home', 'At home'], ['anywhere', 'Anywhere']];
function tabActions(w: WorldDef) {
    const tags = [...new Set(w.places.flatMap(p => p.tags ?? []))];
    return `${master('actions', 'actions', a => `<b>${esc(a.icon ?? '')} ${esc(a.label || a.name)}</b><small>${a.cost ? `${esc(money(w, a.cost))} · ` : ''}${a.minutes} min</small>`, i => {
        const p = `actions.${i}`; const a = w.actions[i];
        const where = a.anywhere ? 'anywhere' : a.home ? 'home' : a.place ? 'place' : 'tags';
        return `<div class="mu-row2">${txt('Button text', `${p}.label`, 'Have a coffee')}${txt('Short name', `${p}.name`, 'Coffee')}</div>
            <div class="mu-row2">${txt('Icon (an emoji)', `${p}.icon`)}${num('Takes … minutes', `${p}.minutes`, 0)}</div>
            ${num(`Costs (${esc(w.currency.symbol)})`, `${p}.cost`)}
            <label class="mu-field"><span>Where</span><select data-act-input="cw-where" data-input="cw-where" data-i="${esc(i)}">${WHERE.map(([v, l]) => `<option value="${v}" ${where === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            ${where === 'tags' ? chips(tags, `${p}.tags`) : where === 'place' ? sel('Place', `${p}.place`, placeOpts(w)) : ''}
            ${where === 'tags' ? `<h4>But not in places tagged</h4>${chips(tags, `${p}.notTags`)}` : ''}
            ${chk('An outing (off-screen)', `${p}.outing`, 'You leave for a while (work, errands, a night out) and come back: offered even when needs are off. Made for Homes.')}
            ${sel('Only if the player owns', `${p}.needsItem`, [['', 'Nothing (always offered)'] as [string, string], ...(((w.catalogs as any).shop ?? []) as any[]).map(it => [it.id, `${it.icon ?? ''} ${it.name}`] as [string, string])])}
            <h4>Effects</h4><div class="mu-cw-effects">${w.statuses.map(s => num(esc(`${s.icon} ${s.name}`), `${p}.effects.${s.id}`, -1000)).join('')}</div>
            ${actionMore(w, p, a)}${actionPics(w, p, a)}${dressBox(p, a.dress?.kind, 'The people doing it with you put it on while it plays out; in a private moment, instead of undressing.')}${privateBox(w, p, a)}${rollEditor(w, p, a)}${outcomesEditor(w, `${p}.outcomes`, a.outcomes ?? [], 'outcome')}${wordsEditor(w, p, a)}`;
    }, 'action')}${tablesEditor(w)}${storiesEditor(w)}`;
}
// (E-5) An action's own background, for a room inside a place that isn't a place (a back room, a themed hotel room): a
// picture and its other times of the day, a picture by place (an action played at several places), with an upload for
// each, and whether it keeps the room a scene is in. Folded when it has none of it.
function actionPics(w: WorldDef, p: string, a: WorldDef['actions'][number]) {
    const up = (q: string, n: string) => `<button class="mu-ghost mu-ibtn" data-act="cw-room-img" data-path="${esc(q)}" data-name="${esc(n)}" title="Upload">${icon('upload')}</button>`;
    const name = `act-${a.id || 'action'}`, q = `${p}.bgAt`;
    // (places by the id the player stands at: a home as `home:player`, `home:second`; a key from the file that isn't one
    // of them is kept, shown as it's written)
    const all: [string, string][] = [...placeOpts(w), ['home:player', 'Your home'], ['home:second', 'Your second home']];
    const has = Object.keys(a.bgAt ?? {}).filter(k => !BAD_KEYS.includes(k)), free = all.filter(([id]) => !has.includes(id));
    const row = (k: string) => `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Place</span><select data-input="cw-rekey" data-path="${esc(q)}" data-from="${esc(k)}">${[...all.filter(([id]) => id === k || free.some(([f]) => f === id)), ...(all.some(([id]) => id === k) ? [] : [[k, k] as [string, string]])].map(([id, n]) => `<option value="${esc(id)}" ${id === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        ${txt('Picture', `${q}.${k}`, 'bg/hotel-jungle.avif')}${up(`${q}.${k}`, `${name}-${k.replace(/^home:/, 'home-')}`)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${q}.${k}`)}" title="Remove">${icon('x')}</button></div>`;
    return `<details class="mu-me-times" ${a.bg || Object.keys(a.bgs ?? {}).length || has.length || a.keepBg ? 'open' : ''}><summary>Its own background</summary>
        <small class="mu-muted">While it plays, the scene shows this instead of the place's or the room's picture, until the scene moves on.</small>
        <div class="mu-row mu-cw-inline">${optTxt("Picture (a file in the world's folder or a /user/files/ address; empty: the place's)", `${p}.bg`, 'bg/hotel-jungle.avif')}${up(`${p}.bg`, name)}</div>
        ${TIME_SLOTS.map(per => `<div class="mu-row mu-cw-inline">${optTxt(esc(per.name), `${p}.bgs.${per.id}`)}${up(`${p}.bgs.${per.id}`, `${name}-${per.id}`)}</div>`).join('')}
        <span class="mu-cw-sub">A picture by place (shown there instead of the ones above)</span>${has.map(row).join('') || '<small class="mu-muted">None.</small>'}
        ${free.length ? `<button class="mu-ghost" data-act="cw-add" data-what="mapkey" data-keys="places" data-path="${esc(q)}">${icon('plus')}<span>Add a place's picture</span></button>` : ''}
        ${flag("Keeps the room it's in", `${p}.keepBg`, "If an action's own background is showing when it starts, it stays, as though this were part of it: tea after a back-room scene, aftercare.")}</details>`;
}
// (adult) A private moment: done in private, only with adult content on, how hard it is (the private roll), the words it
// matches against someone's likes and hard limits, and the chance of being caught where it's done (with what that costs).
// Folded in a world whose action has none of it.
function privateBox(w: WorldDef, p: string, a: WorldDef['actions'][number]) {
    const set = a.private || a.adult || a.risk !== undefined || a.fee !== undefined || a.dc !== undefined || !!a.matches?.length;
    return `<details class="mu-cw-adultbox" ${set ? 'open' : ''}><summary>Private moments ${ADULT}</summary>
        <div class="mu-row2">${flag('Done in private', `${p}.private`, 'A room of its own, a private bath: a private scene, where intimate profiles count.')}${flag('Only with adult content on', `${p}.adult`, '', true)}</div>
        <div class="mu-row2">${bounded('How hard it is (the private roll: 1–30)', `${p}.dc`, 1, 30)}${words('Words it matches (likes and hard limits)', `${p}.matches`, 'Matched against what someone likes, and their hard limits (a limit stops it).', 'massage, bath together')}</div>
        <div class="mu-row2">${bounded('Chance of being caught (0 … 1)', `${p}.risk`, 0, 1, 0.05)}${num(`Getting caught costs (${esc(w.currency.symbol)})`, `${p}.fee`)}</div>
        <small class="mu-muted">Empty: the roll is the game's (10, 13 with a chance of being caught); no chance of being caught. Caught, it doesn't happen: a fee, a week's ban there, and maybe a rumor.</small></details>`;
}
// An action's other parts: when it's offered, more places that offer it, done with the people with you, the skill it
// trains, a keepsake it leaves, what's remembered, and whether it plays out in the scene.
function actionMore(w: WorldDef, p: string, a: WorldDef['actions'][number]) {
    const ks = keepsakeOpts(w);
    return `<h4>When, where and with whom</h4>
        ${cond('Only offered while (optional)', `${p}.when`, 'period: afternoon; daily: yes')}
        <details class="mu-cw-kept" ${a.places?.length ? 'open' : ''}><summary>More places that offer it · ${a.places?.length ?? 0}</summary>${pairChips(placeOpts(w), `${p}.places`, true)}</details>
        <label class="mu-check"><input type="checkbox" data-input="cw-from" data-path="${esc(`${p}.together`)}" ${a.together ? 'checked' : ''}><span>Done with the people with you<small>It counts as time together with whoever came along (and the one you talk to alone).</small></span></label>
        ${a.together ? `<div class="mu-row2">${flag('Not alone', `${p}.together.needed`, 'Only offered with someone.')}${optTxt('What it means for you two (for the AI)', `${p}.together.text`, 'eating side by side at the counter')}</div>` : ''}
        <div class="mu-row2">${skillOpts(w).length ? sel('A skill it trains a little', `${p}.trains`, withCur([['', '(none)'], ...skillOpts(w)], a.trains), 'opt') : '<span></span>'}${keepsakeOpts(w).length ? sel('A keepsake it always leaves', `${p}.keepsake`, withCur([['', '(none)'], ...ks], a.keepsake), 'opt') : '<span></span>'}</div>
        <div class="mu-row2">${optTxt('Remembered (a fact; {u}: you, {0}: the place)', `${p}.fact`, '{u} ate ramen at {0}')}${sel('Played out in the scene', `${p}.scene`, [['', 'As the world says'], ['true', 'Yes'], ['false', 'Never']], 'tri')}</div>
        ${systemOn(w, 'photography') || a.photo ? flag('Records a photo', `${p}.photo`, 'Kept in the Lens app: the place as it was, whoever is with you in the frame (none when its roll fails).') : ''}`;
}
const keepsakeOpts = (w: WorldDef): [string, string][] => (w.keepsakes ?? []).map(k => [k.id, `${k.icon ?? ''} ${k.name}`] as [string, string]);
// What a roll's result, an outcome or a table's row does: what happens, needs, money, a keepsake, how some of the world's
// people feel about you (once a day or every time), what's remembered and a rumor it starts.
function outcomeForm(w: WorldDef, q: string, daily = true) {
    const o = getPath(q) ?? {}; const ks = keepsakeOpts(w);
    return `${area('What happens (told to the AI)', `${q}.text`, 2)}
        <div class="mu-cw-effects">${w.statuses.map(s => num(esc(`${s.icon} ${s.name}`), `${q}.effects.${s.id}`, -1000)).join('')}</div>
        <div class="mu-row2">${num(`Money (${esc(w.currency.symbol)}; below 0: it costs)`, `${q}.money`, -1000000)}${ks.length ? sel('A keepsake', `${q}.keepsake`, withCur([['', '(none)'], ...ks], o.keepsake), 'opt') : '<span></span>'}</div>
        ${feelsRows(w, `${q}.feels`, false)}${o.feels && daily ? flag('Those feelings count once a game day', `${q}.feelsDaily`, 'Per person and action; the text is still told after that.') : ''}
        <div class="mu-row2">${optTxt('Remembered (a fact; {u}: you, {0}: the place)', `${q}.fact`)}${optTxt('A rumor it starts among the people here', `${q}.rumor`)}</div>`;
}
// A one-click roll: its skill (none: the skill the action trains), how hard, the traits that help, and what success and
// failure add.
function rollEditor(w: WorldDef, p: string, a: WorldDef['actions'][number]) {
    const r = a.roll; const roll = r ? (r.skill ?? ROLL_PLAIN) : ROLL_NONE;
    const rolls: Opt[] = [[ROLL_NONE, 'No roll'], [ROLL_PLAIN, 'A roll (the skill it trains)'], ...skillOpts(w)];
    if (!rolls.some(([v]) => v === roll)) rolls.push([roll, roll]);
    return `<h4>A roll</h4><div class="mu-row2"><label class="mu-field"><span>A d20 roll, with the level of</span><select data-input="cw-aroll" data-path="${esc(p)}">${rolls.map(([v, l]) => `<option value="${esc(v)}" ${v === roll ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            ${r ? bounded('Against (1–30)', `${p}.roll.dc`, 1, 30) : '<span></span>'}</div>
        ${r ? `<div class="mu-field"><span>Traits that help (+2 each)</span>${chips(traitOptions(w), `${p}.roll.traits`, true)}</div>
            <div class="mu-cw-path"><span class="mu-cw-sub">When it works</span>${outcomeForm(w, `${p}.roll.success`)}</div>
            <div class="mu-cw-path"><span class="mu-cw-sub">When it doesn't</span>${outcomeForm(w, `${p}.roll.fail`)}</div>` : ''}`;
}
// Weighted outcomes (an action's, or a shared table's rows), one drawn each time. Their ids (a name a private overlay
// rewrites them by) are shown, never changed or renumbered; a new one gets an id when the others have them (a table's
// rows always have one: the actions' words name them).
function outcomesEditor(w: WorldDef, p: string, list: any[], kind: 'outcome' | 'row') {
    return `<h4>${kind === 'row' ? 'Rows' : 'Outcomes'} · ${list.length}</h4><p class="mu-muted">${kind === 'row' ? 'One is drawn by weight each time an action uses this table.' : 'Optional: one is drawn by weight (among those whose condition holds) after the roll, if there is one.'}</p>
        ${list.map((_o, k) => `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">${k + 1}</b>${idTag(list[k]?.id)}<span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.${k}`)}" title="Remove">${icon('x')}</button></div>
            <div class="mu-row2">${num('Weight (how often, against the others)', `${p}.${k}.weight`, 0)}${cond('Only while (optional)', `${p}.${k}.when`, 'present: Kaito')}</div>
            ${outcomeForm(w, `${p}.${k}`)}</div>`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="${kind}" data-path="${esc(p)}">${icon('plus')}<span>${kind === 'row' ? 'Add a row' : 'Add an outcome'}</span></button>`;
}
// An action drawing from a shared table (an omikuji) tells each result in its own words: a text, or what it changes
// here too. A result without words keeps the table's.
function wordsEditor(w: WorldDef, p: string, a: WorldDef['actions'][number]) {
    const tables = Object.keys(w.tables ?? {}).filter(k => !BAD_KEYS.includes(k));
    if (!tables.length && !a.table) return '';
    const rows: any[] = (a.table && own(w.tables, a.table)) || [];
    return `<h4>A shared table</h4>${sel('Draws its outcome from', `${p}.table`, withCur([['', '(its own outcomes)'], ...tables.map(t => [t, t] as [string, string])], a.table), 'opt')}
        ${a.table ? `<p class="mu-muted">Each result in this action's words (empty: the table's).</p>${rows.map(r => {
            const id = String(r.id ?? ''); if (!id || BAD_KEYS.includes(id)) return '';
            const q = `${p}.words.${id}`; const v = own(a.words, id);
            return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${idTag(id)}<small class="mu-muted" data-notr>${clip(r.text, 60)}</small></div>
                ${v && typeof v === 'object' ? `${area('Told instead', `${q}.text`, 2)}<div class="mu-cw-effects">${w.statuses.map(s => num(esc(`${s.icon} ${s.name}`), `${q}.effects.${s.id}`, -1000)).join('')}</div>${optTxt('Remembered (a fact; {u}: you, {0}: the place)', `${q}.fact`)}
                    <button class="mu-ghost" data-act="cw-word" data-path="${esc(q)}" data-v="text">${icon('x')}<span>Only the words (what it does is the table's)</span></button>`
                : `<label class="mu-field"><span>Told instead</span><textarea rows="2" data-input="cw" data-type="opt" data-path="${esc(q)}" data-focus="${esc(q)}">${esc(typeof v === 'string' ? v : '')}</textarea></label>
                    <button class="mu-ghost" data-act="cw-word" data-path="${esc(q)}" data-v="obj">${icon('plus')}<span>What it does here too (needs, a fact)</span></button>`}</div>`;
        }).join('')}` : ''}`;
}
// `p`: the id's path, shown (never typed: what names it, saves included, would lose it)
const idTag = (id: unknown, p = '') => (typeof id === 'string' && id ? `<code data-notr${p ? ` data-path="${esc(p)}"` : ''}>${esc(id)}</code>` : '<small class="mu-muted">(no id)</small>');
const clip = (t: unknown, n = 70) => { const x = String(t ?? ''); return esc(x.length > n ? `${x.slice(0, n - 1)}…` : x); };
// Outcome tables shared by several actions (one omikuji for every shrine): each action tells the rows in its own words.
// A table's name is what actions point at, so it's set once and never renamed here.
function tablesEditor(w: WorldDef) {
    const names = Object.keys(w.tables ?? {}).filter(k => !BAD_KEYS.includes(k));
    if (!names.includes(CW.sel.table)) CW.sel.table = names[0] ?? '';
    const t: string = CW.sel.table; const users = w.actions.filter(a => a.table && a.table === t).map(a => a.label || a.name);
    return `<section class="mu-cw-sec mu-cw-wide"><h4>Shared tables</h4><p class="mu-muted">Outcomes several things to do draw from (one omikuji for every shrine), each told in that action's own words (Things to do › A shared table).</p>
        <div class="mu-row mu-cw-inline mu-cw-tracks">${names.map(n => `<button class="mu-chip ${n === t ? 'is-on' : ''}" data-act="cw-table" data-id="${esc(n)}"><span data-notr>${esc(n)}</span> <small>${(own(w.tables, n) ?? []).length}</small></button>`).join('') || '<small class="mu-muted">No shared tables.</small>'}
            <button class="mu-ghost" data-act="cw-add" data-what="table">${icon('plus')}<span>Add a table</span></button></div>
        ${t ? `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><code data-notr>${esc(t)}</code><small class="mu-muted">${users.length ? `Used by: ${esc(users.join(', '))}` : 'No action uses it yet.'}</small><span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(`tables.${t}`)}">${icon('trash')}<span>Remove this table</span></button></div>
            ${outcomesEditor(w, `tables.${t}`, own(w.tables, t) ?? [], 'row')}</div>` : ''}</section>`;
}
// Street stories: seen once at a place (or every year), a setup told to the AI and two to four choices. Their ids, and
// their choices' ids and order (`seen: story:2` counts by position), are what a private overlay and conditions name:
// shown, never changed or renumbered; a new choice gets an id when the others have them.
function storiesEditor(w: WorldDef) {
    const placeName = (id: string) => w.places.find(p => p.id === id)?.name ?? id;
    return `<section class="mu-cw-sec mu-cw-wide"><h4>Street stories</h4><p class="mu-muted">Short one-off stories that happen at a place: a setup told to the AI (unnamed people, or one of the world's people by name) and two or three choices.</p>
        ${master('story', 'stories', (x, k) => `<b data-notr>${clip(x.setup, 48) || `#${k + 1}`}</b><small><span data-notr>${esc(placeName(x.place))}</span> · ${esc(x.id)}${x.adult ? ' · adult' : ''}</small>`, i => {
            const p = `stories.${i}`; const x = (w.stories ?? [])[i];
            const others = (w.stories ?? []).filter((_s, k) => k !== i).map(s => [s.id, `${s.id}: ${String(s.setup ?? '').slice(0, 40)}`] as [string, string]);
            return `<div class="mu-row mu-cw-inline">${idTag(x.id)}</div>
                <div class="mu-row2">${sel('Where', `${p}.place`, withCur([...placeOpts(w), ...venturePlaceOpts(w)], x.place))}${cond('When (optional)', `${p}.when`, 'period: evening; weather: rain')}</div>
                ${area('What happens (the setup, told to the AI)', `${p}.setup`, 3)}
                ${optTxt('What a condition that asks for it calls it (optional)', `${p}.title`, 'the master\'s offer', 'How a gate with “seen:” and its id names it in words.')}
                <div class="mu-row2">${sel('Someone placed there while it lasts', `${p}.brings`, withCur([['', '(nobody)'], ...peopleOpts(w)], x.brings), 'opt')}${sel('Only after this story', `${p}.after`, withCur([['', '(any time)'], ...others], x.after), 'opt')}</div>
                <div class="mu-row2">${flag('It comes back every year', `${p}.yearly`)}${flag('Only with adult content on', `${p}.adult`, '', true)}</div>
                ${dressBox(p, x.dress?.kind, 'The people it names (the one it brings, those it needs present) put it on while it goes on.')}
                ${(x.choices ?? []).map((c, k) => storyChoice(w, `${p}.choices.${k}`, k, c)).join('')}
                ${(x.choices ?? []).length < 4 ? `<button class="mu-ghost" data-act="cw-add" data-what="schoice" data-path="${esc(`${p}.choices`)}">${icon('plus')}<span>Add a choice</span></button>` : ''}`;
        }, 'story', 'No street stories yet.')}</section>`;
}
function storyChoice(w: WorldDef, q: string, k: number, c: any) {
    const roll: string = c.roll ? (c.roll.skill ?? ROLL_PLAIN) : ROLL_NONE;
    const rolls: Opt[] = [[ROLL_NONE, 'No roll'], [ROLL_PLAIN, 'A roll (no skill)'], ...skillOpts(w)];
    if (!rolls.some(([v]) => v === roll)) rolls.push([roll, roll]);
    return `<div class="mu-cw-path mu-cw-choice"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">Choice ${k + 1}</b>${idTag(c.id)}<span class="mu-cw-spacer"></span>
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove this choice">${icon('x')}</button></div>
        <div class="mu-row2">${txt('What you choose (the button)', `${q}.label`, 'Help them')}${cond('Only offered while (optional)', `${q}.when`, 'feels: Rina friend')}</div>
        <div class="mu-row2"><label class="mu-field"><span>A roll</span><select data-input="cw-roll" data-path="${esc(q)}">${rolls.map(([v, l]) => `<option value="${esc(v)}" ${v === roll ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            ${c.roll ? bounded('Against (1–30)', `${q}.roll.dc`, 1, 30) : num('Takes … minutes (empty: 15)', `${q}.minutes`, 1)}</div>
        ${c.roll ? num('Takes … minutes (empty: 15)', `${q}.minutes`, 1) : ''}
        ${storyResult(w, q)}
        ${c.roll ? (c.fail ? `<div class="mu-cw-path"><span class="mu-cw-sub">When the roll fails, instead</span>${storyResult(w, `${q}.fail`)}
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(`${q}.fail`)}">${icon('x')}<span>Remove: a failed roll only “did not work out”</span></button></div>`
            : `<button class="mu-ghost" data-act="cw-add" data-what="wfail" data-path="${esc(`${q}.fail`)}">${icon('plus')}<span>What happens when the roll fails</span></button>`) : ''}</div>`;
}
// What a story's choice leads to: besides what any outcome does, a favor someone now owes you (or one it calls in), a
// thread the player learns, and a skill it trains a little.
function storyResult(w: WorldDef, q: string) {
    const o = getPath(q) ?? {};
    const threads = w.cast.examples.flatMap(e => (e.threads ?? []).map(t => [t.id, `${e.name}: ${t.id}`] as [string, string]));
    return `${outcomeForm(w, q, false)}
        ${romanceRows(w, `${q}.romance`)}
        <div class="mu-row2">${optTxt('Someone now owes you a favor (a name, or a stranger\'s id)', `${q}.favor`, 'Rina')}${optTxt('A favor it calls in', `${q}.spend`)}</div>
        <div class="mu-row2">${threads.length || o.reveal ? sel('A secret the player learns', `${q}.reveal`, withCur([['', '(none)'], ...threads], o.reveal), 'opt') : '<span></span>'}${skillOpts(w).length ? sel('A skill it trains a little', `${q}.trains`, withCur([['', '(none)'], ...skillOpts(w)], o.trains), 'opt') : '<span></span>'}</div>
        ${upgradeOpts(w).length || o.finds ? sel('An upgrade of a venture it turns up (it waits in the Business app until bought)', `${q}.finds`, withCur([['', '(none)'], ...upgradeOpts(w)], o.finds), 'opt') : ''}
        ${museumOf(w) || o.renown !== undefined || o.damage ? `<div class="mu-row2">${num('Renown for the museum (a milestone story)', `${q}.renown`)}${flag('The dearest piece on show needs restoring', `${q}.damage`, 'Never taken: it waits for the workshop.')}</div>` : ''}`;
}

// Weather by climate (a map's climate picks one): each season's odds of each kind of weather, stretches of a season with
// odds of their own (the rainy season), weather a region has on its own (a view of a far mountain, volcanic gas), and
// the climate's own word for a kind (a storm is a typhoon). A climate's name, and a regional kind's, are what maps,
// places and conditions name: set once (a regional kind can be renamed while nothing names it yet).
const SEASON_OPTS: [string, string][] = [['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']];
const oddsRow = (p: string) => `<div class="mu-cw-effects">${WEATHER_KINDS.map(k => num(esc(`${k.icon} ${k.name}`), `${p}.${k.id}`, 0)).join('')}</div>`;
function climatesEditor(w: WorldDef) {
    const names = Object.keys(w.climates ?? {}).filter(k => !BAD_KEYS.includes(k));
    if (!names.includes(CW.sel.climate)) CW.sel.climate = names[0] ?? '';
    const c: string = CW.sel.climate; const q = `climates.${c}`; const cl = c ? own(w.climates, c) : undefined;
    const regional = Object.keys(cl?.regional ?? {}).filter(k => !BAD_KEYS.includes(k));
    return `<section class="mu-cw-sec mu-cw-wide"><h4>Weather by climate</h4><p class="mu-muted">Each season's odds of each kind of weather (weights: 30 against 10 is three times as likely). A map's climate (Maps & places) picks one; with none, one table all year.</p>
        <div class="mu-row mu-cw-inline mu-cw-tracks">${names.map(n => `<button class="mu-chip ${n === c ? 'is-on' : ''}" data-act="cw-climate" data-id="${esc(n)}"><span data-notr>${esc(n)}</span></button>`).join('') || '<small class="mu-muted">No climates.</small>'}
            <button class="mu-ghost" data-act="cw-add" data-what="climate">${icon('plus')}<span>Add a climate</span></button></div>
        ${cl ? `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><code data-notr>${esc(c)}</code><small class="mu-muted">Maps with it: ${esc(w.maps.filter(m => m.climate === c).map(m => m.name).join(', ') || 'none yet')}</small><span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('trash')}<span>Remove this climate</span></button></div>
            ${SEASON_OPTS.map(([s, l]) => `<span class="mu-cw-sub">${l}</span>${oddsRow(`${q}.seasons.${s}`)}`).join('')}
            <span class="mu-cw-sub">Stretches of a season with odds of their own (the rainy season)</span>
            ${(cl.days ?? []).map((_d, k) => `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${sel('Season', `${q}.days.${k}.season`, SEASON_OPTS)}${bounded('From day', `${q}.days.${k}.from`, 1, SEASON_DAYS)}${bounded('To day', `${q}.days.${k}.to`, 1, SEASON_DAYS)}
                <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${q}.days.${k}`)}" title="Remove">${icon('x')}</button></div>${oddsRow(`${q}.days.${k}.odds`)}</div>`).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="cdays" data-path="${esc(`${q}.days`)}">${icon('plus')}<span>Add a stretch</span></button>
            <span class="mu-cw-sub">Weather a region has on its own (a kind ending in “view” is a view, seen only on a clear day)</span>
            ${regional.map(r => `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Kind of weather</span><input data-input="cw-mkey" data-path="${esc(`${q}.regional`)}" data-from="${esc(r)}" value="${esc(r)}"></label>
                ${SEASON_OPTS.map(([s, l]) => bounded(`${l} (0 … 1)`, `${q}.regional.${r}.${s}`, 0, 1, 0.05)).join('')}
                <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${q}.regional.${r}`)}" title="Remove">${icon('x')}</button></div>`).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="cregion" data-path="${esc(`${q}.regional`)}">${icon('plus')}<span>Add regional weather</span></button>
            <details class="mu-cw-kept" ${Object.keys(cl.names ?? {}).length ? 'open' : ''}><summary>Its own words for a kind (a storm is a typhoon)</summary>
                <div class="mu-cw-effects">${WEATHER_KINDS.map(k => optTxt(esc(k.name), `${q}.names.${k.id}`)).join('')}</div></details></div>` : ''}</section>`;
}
// Small settings of the whole world: trains and taxis, how people address you, the languages spoken, what the AI is told
// in a scene, and your own sound files for places' sounds.
function transitEditor() {
    return `<section class="mu-cw-sec"><h4>Trains and taxis</h4><p class="mu-muted">Between the last and the first train, a trip between two maps is a taxi or a wait. Empty: no last train.</p>
        <div class="mu-row2">${bounded('Last trains leave at (hour; 0.5 = 0:30)', 'transit.last', 0, 24, 0.25)}${bounded('First trains at (hour)', 'transit.first', 0, 24, 0.25)}</div>
        <div class="mu-row2">${num('A taxi costs (base)', 'transit.taxi.base', 0)}${num('… and per minute', 'transit.taxi.perMinute', 0)}</div>
        ${num('The walk to the station (minutes, added to trips between districts)', 'transit.walk', 0)}</section>`;
}
function soundsEditor(w: WorldDef) {
    const tags = [...new Set([...Object.keys(w.sounds ?? {}), ...w.places.flatMap(p => p.sound ?? [])])].filter(t => t && !BAD_KEYS.includes(t)).sort();
    if (!tags.length) return '';
    return `<section class="mu-cw-sec"><h4>Sounds of places</h4><p class="mu-muted">Your own sound file for a place's sound (a looped file in the world's folder). Empty: the game's own sound.</p>
        <div class="mu-cw-effects">${tags.map(t => txt(esc(t), `sounds.${t}`, 'sounds/station.mp3')).join('')}</div></section>`;
}
function addressEditor(w: WorldDef) {
    const love = systemOn(w, 'romance');
    return `<section class="mu-cw-sec"><h4>How people address you</h4><p class="mu-muted">A few words per level, told to the AI ("first name + -san, casual speech"). Empty: as the AI likes.</p>
        <div class="mu-cw-effects">${[...FRIEND_TIERS].reverse().map(t => optTxt(esc(t.name), `address.friend.${t.id}`)).join('')}</div>
        ${love ? `<span class="mu-cw-sub">A partner</span><div class="mu-cw-effects">${[['casual', 'Something casual'], ['dating', 'Dating'], ['engaged', 'Engaged'], ['married', 'Married']].map(([id, l]) => optTxt(l, `address.romance.${id}`)).join('')}</div>` : ''}
        <div class="mu-row2">${optTxt('A senior at work', 'address.senior')}${optTxt('A junior at work', 'address.junior')}</div></section>`;
}
function languageEditor(w: WorldDef) {
    const sk = skillOpts(w); const l = w.language;
    if (!sk.length && !l) return '';
    return `<section class="mu-cw-sec"><h4>Languages</h4><p class="mu-muted">The language everyone here speaks, for a newcomer who doesn't: the player's level in it shapes what the AI is told, and time with people who speak only it trains it.</p>
        ${sel('Spoken here (a skill)', 'language.local', withCur([['', '(no barrier)'], ...sk], l?.local), 'opt')}
        ${l?.local ? `<div class="mu-field"><span>Other languages people may share with you</span>${pairChips(sk.filter(([id]) => id !== l.local), 'language.others', true)}</div>
            ${bounded('How well the world\'s people speak those (0–10; empty: 2)', 'language.level', 0, 10)}` : ''}</section>`;
}
// Who a festival or event draws, and who has a part in it (they're there instead of their routine).
function audienceRows(w: WorldDef, p: string) {
    const opts: [string, string][] = [['everyone', 'Everyone'], ['couples', 'Couples'], ['friends', 'Friends of those taking part'], ['fans', 'Fans (free time there)'], ['colleagues', 'Colleagues (work there)'], ['neighbors', 'Neighbors (live on its map)'], ['students', 'Students'],
        ...(w.hobbies ?? []).map(h => [`hobby:${h.id}`, `Hobby: ${h.name}`] as [string, string]), ...w.occupations.map(o => [`job:${o.id}`, `Job: ${o.name}`] as [string, string])];
    const roles: any[] = getPath(`${p}.roles`) ?? [];
    return `<details class="mu-cw-kept" ${(getPath(`${p}.audience`) ?? []).length ? 'open' : ''}><summary>Who it draws · ${(getPath(`${p}.audience`) ?? []).length}</summary>${pairChips(withCurAll(opts, getPath(`${p}.audience`)), `${p}.audience`, true)}</details>
        <span class="mu-cw-sub">Who has a part in it</span>
        ${roles.map((_r, k) => `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${sel('Who', `${p}.roles.${k}.who`, withCur(peopleOpts(w), roles[k]?.who))}${sel('Where', `${p}.roles.${k}.place`, withCur([['', '(its place)'], ...placeOpts(w)], roles[k]?.place), 'opt')}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.roles.${k}`)}" title="Remove">${icon('x')}</button></div>
            <div class="mu-row2">${bounded('From (hour; empty: its own)', `${p}.roles.${k}.from`, 0, 30, 0.5)}${bounded('To (hour)', `${p}.roles.${k}.to`, 0, 30, 0.5)}</div>
            ${txt('What they do (for the AI)', `${p}.roles.${k}.text`, 'behind her convention table')}</div>`).join('')}
        ${w.cast.examples.length ? `<button class="mu-ghost" data-act="cw-add" data-what="erole" data-path="${esc(`${p}.roles`)}">${icon('plus')}<span>Someone with a part in it</span></button>` : ''}`;
}
const withCurAll = (opts: [string, string][], cur: unknown): [string, string][] => [...opts, ...(Array.isArray(cur) ? cur.filter((x): x is string => typeof x === 'string' && !opts.some(([v]) => v === x)).map(x => [x, x] as [string, string]) : [])];

function tabJobs(w: WorldDef) {
    return `<div class="mu-row2">${num('Career speed (×; 2: twice as fast)', 'careerSpeed', 0.25, 0.25)}${sel('Work rules a new game starts with', 'workPreset', [['', 'Realistic (Relaxed in a Home)'], ['realistic', 'Realistic'], ['reduced', 'Reduced'], ['relaxed', 'Relaxed']], 'opt')}</div>
        ${master('jobs', 'occupations', o => `<b>${esc(o.name)}</b><small>${esc(w.places.find(p => p.id === o.place)?.name ?? '—')}</small>`, i => {
        const p = `occupations.${i}`; const o = w.occupations[i];
        return `${txt('Name', `${p}.name`)}<button class="mu-ghost" data-act="cw-rnd-job" data-i="${esc(i)}">${icon('redo')}<span>Randomize hours, pay and promotions</span></button>
            ${sel('Works at', `${p}.place`, placeOpts(w, '(choose a place)'))}
            <div class="mu-row2">${num('Shift length (hours)', `${p}.shift`, 1)}${num('Energy per shift', `${p}.cost.energy`)}</div>
            <div class="mu-row2">${num('Opens at (hour)', `${p}.hours.0`, 0)}${num('Closes at (hour)', `${p}.hours.1`, 0)}</div>
            <div class="mu-row2">${num('Days a week (empty: five)', `${p}.schedule.days`, 0)}${num('Career length (1: about a game year)', `${p}.length`, 0.1, 0.1)}</div>
            <div class="mu-row2">${num('Shift from (hour; empty: when it opens)', `${p}.schedule.from`, 0)}${num('Shift to (hour)', `${p}.schedule.to`, 0)}</div>
            ${shiftRows(p, o)}
            <details class="mu-cw-kept" ${o.drinks?.length ? 'open' : ''}><summary>Where colleagues go for drinks after work · ${o.drinks?.length ?? 0}</summary>${pairChips(placeOpts(w), `${p}.drinks`, true)}<small class="mu-muted">None: only to a team's standing appointment right after work.</small></details>
            <div class="mu-row2">${num('Extra pay at night (0.25: +25%)', `${p}.nightPay`, 0, 0.05)}${chk('The boss asks for overtime', `${p}.overtime`)}</div>
            <div class="mu-row2">${chk('Worked off-screen', `${p}.offScreen`, 'Away from every map during the shift')}${chk('Open to the player', `${p}.hireable`, '', true)}</div>
            <div class="mu-row2">${flag('Only with adult content on', `${p}.adult`, '', true)}${bounded('Months before the first shift (0–12; empty: from the next shift)', `${p}.startAfter`, 0, 12, 0.5)}</div>
            ${bounded(INTERVIEW_LABEL, `${p}.interview`, -10, 10, 1)}
            ${degreeOpts(w).length || o.degree?.length ? `<div class="mu-field"><span>Wants a degree (one of these; none: no degree)</span>${pairChips(degreeOpts(w), `${p}.degree`)}</div>` : ''}
            <span class="mu-cw-sub">Hired only with (one of these is enough; none: anyone)</span>
            ${hireRows(p, o)}
            ${words('Kinds of job (tags, comma separated)', `${p}.tags`, 'Effects can aim at them: pay and performance in every job of a kind (adult-stage, nightwork).', 'nightwork')}
            ${industryJobBox(w, p, o, o, false)}
            ${nightJobBox(w, p, o, o, false)}
            <h4>Ranks and pay per hour</h4>
            ${rankRows(w, p, o)}
            ${csv('New bottom ranks added (ids)', `${p}.shifted`, 'Added a rank below the first one after people played this job? Add a new id here once: saved games holding this job move up one rank, so they keep the rank they had.')}
            ${branchEditor(w, o, p)}
            <h4>Traits that help (faster promotions)</h4>${chips(traitOptions(w), `${p}.likes`)}
            <h4>Required traits (one of them)</h4>${chips(traitOptions(w), `${p}.needs`)}
            ${(w.hobbies ?? []).length ? `<div class="mu-row2">${sel('Hobby it asks for', `${p}.hobby.id`, [['', '(none)'], ...(w.hobbies ?? []).map(h => [h.id, h.name] as [string, string])])}${num('Level', `${p}.hobby.level`, 0)}</div>` : ''}
            ${skillOpts(w).length || o.skills || o.trains ? `<h4>Skills</h4>${skillLevels(w, `${p}.skills`, 'Skill levels it asks to be hired')}
                <div class="mu-field"><span>Skills it trains a little each shift</span>${pairChips(skillOpts(w), `${p}.trains`, true)}</div>` : ''}
            ${eventsEditor(w, `${p}.events`, o.events ?? [], 'Things that happen on a shift now and then: a setup and two or three choices.', divisionOn(w, o.id))}
            ${trackEditor(w, o, p)}`;
    }, 'job')}`;
}

// Named shifts a job is worked in (a konbini's day, evening and night), each from and to an hour (past midnight: to is
// below from); a worker keeps one. Their ids are what saves remember: set once, never changed here.
function shiftRows(p: string, o: WorldDef['occupations'][number]) {
    const l = o.schedule?.shifts ?? [];
    return `<span class="mu-cw-sub">Shifts (optional: instead of one shift from … to)</span>
        ${l.map((_x, k) => `<div class="mu-row mu-cw-inline">${idTag(l[k].id)}${txt('Name', `${p}.schedule.shifts.${k}.name`, 'Night')}${bounded('From (hour)', `${p}.schedule.shifts.${k}.from`, 0, 24, 0.5)}${bounded('To (hour)', `${p}.schedule.shifts.${k}.to`, 0, 24, 0.5)}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.schedule.shifts.${k}`)}" title="Remove">${icon('x')}</button></div>`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="shift" data-path="${esc(`${p}.schedule.shifts`)}">${icon('plus')}<span>Add a shift</span></button>`;
}
// A job's (or a track's) ranks: name, pay per hour, time to the next, days a week at that rank (an extra called once a
// week), and the student rank when it asks for a course.
function rankRows(w: WorldDef, p: string, o: { ranks?: Rank[]; courses?: string[] }, courses = o.courses) {
    const ranks = o.ranks ?? [];
    return `${ranks.map((_r, k) => `<div class="mu-row mu-cw-inline">${txt('Rank', `${p}.ranks.${k}.name`)}${num(`Pay (${esc(w.currency.symbol)}/h)`, `${p}.ranks.${k}.pay`)}
            ${k < ranks.length - 1 ? num('Time to the next rank (relative)', `${p}.promote.${k}`, 1) : '<span class="mu-cw-spacer"></span>'}
            ${bounded('Days a week (empty: the schedule\'s)', `${p}.ranks.${k}.days`, 1, 7)}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${p}.ranks.${k}" title="Remove">${icon('x')}</button></div>${rankMore(w, `${p}.ranks.${k}`, ranks[k])}`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="rank" data-path="${p}.ranks">${icon('plus')}<span>Add a rank</span></button>
        ${ranks.map((r, k) => (k === 0 && (courses ?? []).length) || r.student ? chk(k ? `${esc(r.name)} is a student rank` : 'The first rank is a student rank', `${p}.ranks.${k}.student`, 'You can be hired at it while you take the course this job asks for; the next rank needs the course finished.') : '').join('')}`;
}
// What a rank asks before you're promoted to it (skill levels, a course, traits, a condition such as the performance it
// wants: `perf: 80`), and where it works when not at the job's place (an idol's top ranks at the TV studio).
function rankMore(w: WorldDef, q: string, r: Rank | undefined) {
    if (!r) return '';
    const n = Object.keys(r.needs ?? {}).length + (r.course ? 1 : 0) + (r.traits?.length ? 1 : 0) + (r.when ? 1 : 0) + (r.place ? 1 : 0) + (r.beyond ? 1 : 0);
    const courses = (((w.catalogs as any).courses ?? []) as any[]).map(c => [c.id, c.name] as [string, string]);
    return `<details class="mu-cw-kept" ${n ? 'open' : ''}><summary>What ${esc(r.name)} asks · ${n}</summary>
        ${skillOpts(w).length || r.needs ? skillLevels(w, `${q}.needs`, 'Skill levels') : ''}
        <div class="mu-row2">${courses.length || r.course ? sel('A course finished', `${q}.course`, withCur([['', '(none)'], ...courses], r.course), 'opt') : '<span></span>'}${cond('Also (a condition; perf: 80 is the performance it wants)', `${q}.when`, 'perf: 60')}</div>
        <div class="mu-field"><span>Traits (one of them)</span>${chips(traitOptions(w), `${q}.traits`, true)}</div>
        ${sel('Works at (empty: the job\'s place)', `${q}.place`, withCur([['', '(the job\'s place)'], ...placeOpts(w)], r.place), 'opt')}
        ${flag('Above the career\'s top: its time is its own gate', `${q}.beyond`, 'An executive\'s rank: its condition, course or story says when, not the career\'s length; "rank: top" stops below it, and the world\'s people never rise into it.')}</details>`;
}
// Skill levels by skill (a job's or a track's levels to be hired): a row each, the skill changed in place (its level
// kept, never two of one skill), "Add a skill" adding the next one of the world at level 3.
function skillLevels(w: WorldDef, p: string, label: string, lo = 1) {
    const map = (getPath(p) ?? {}) as Record<string, number>; const all = skillOpts(w);
    const has = Object.keys(map).filter(s => !BAD_KEYS.includes(s)); const free = all.filter(([id]) => !has.includes(id));
    return `<span class="mu-cw-sub">${label}</span>${has.map(s => `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Skill</span><select data-input="cw-rekey" data-path="${esc(p)}" data-from="${esc(s)}">${[...all.filter(([id]) => id === s || free.some(([f]) => f === id)), ...(all.some(([id]) => id === s) ? [] : [[s, s] as [string, string]])].map(([id, n]) => `<option value="${esc(id)}" ${id === s ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            ${bounded(`Level (${lo}–10)`, `${p}.${s}`, lo, 10)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.${s}`)}" title="Remove">${icon('x')}</button></div>`).join('') || '<small class="mu-muted">None.</small>'}
        ${free.length ? `<button class="mu-ghost" data-act="cw-add" data-what="mapkey" data-keys="skills" data-v="3" data-path="${esc(p)}">${icon('plus')}<span>Add a skill</span></button>` : ''}`;
}
// How some of the world's people feel about you after a choice (a name → friendship points, 2–5 "a little"); in an event
// from a colleague, "{who}" is them.
function feelsRows(w: WorldDef, p: string, who: boolean) {
    const map = (getPath(p) ?? {}) as Record<string, number>; const names = [...(who ? ['{who}'] : []), ...w.cast.examples.map(e => e.name)];
    const has = Object.keys(map).filter(n => !BAD_KEYS.includes(n)); const free = names.filter(n => !has.includes(n));
    const label = (n: string) => (n === '{who}' ? 'The colleague ({who})' : n);
    return `<span class="mu-cw-sub">How people feel about you after it</span>${has.map(n => `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Who</span><select data-input="cw-rekey" data-path="${esc(p)}" data-from="${esc(n)}">${[...names.filter(x => x === n || free.includes(x)), ...(names.includes(n) ? [] : [n])].map(x => `<option value="${esc(x)}" ${x === n ? 'selected' : ''}>${esc(label(x))}</option>`).join('')}</select></label>
            ${num('Friendship (points; 2–5: a little)', `${p}.${n}`, -100)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.${n}`)}" title="Remove">${icon('x')}</button></div>`).join('')}
        ${free.length ? `<button class="mu-ghost" data-act="cw-add" data-what="mapkey" data-keys="${who ? 'who' : 'people'}" data-v="3" data-path="${esc(p)}">${icon('plus')}<span>Add someone</span></button>` : ''}`;
}

// (C-7) A story choice's heat: how some of the world's people's romance toward you changes (as feelsRows, for romance).
function romanceRows(w: WorldDef, p: string) {
    const map = (getPath(p) ?? {}) as Record<string, number>, names = w.cast.examples.map(e => e.name);
    const has = Object.keys(map).filter(n => !BAD_KEYS.includes(n)), free = names.filter(n => !has.includes(n));
    return `<span class="mu-cw-sub">How people's romance toward you changes after it</span>${has.map(n => `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Who</span><select data-input="cw-rekey" data-path="${esc(p)}" data-from="${esc(n)}">${[...names.filter(x => x === n || free.includes(x)), ...(names.includes(n) ? [] : [n])].map(x => `<option value="${esc(x)}" ${x === n ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
            ${num('Romance (points; 2–5: a little)', `${p}.${n}`, -20)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.${n}`)}" title="Remove">${icon('x')}</button></div>`).join('')}
        ${free.length ? `<button class="mu-ghost" data-act="cw-add" data-what="mapkey" data-keys="people" data-v="3" data-path="${esc(p)}">${icon('plus')}<span>Add someone's romance</span></button>` : ''}`;
}

/* ---------- work events and job tracks ---------- */

// Who an event may come from (`WorkEvent.from.level`): a friendship level, a romance level or a couple's.
const FROM_LEVELS = (): Opt[] => [...FRIEND_TIERS.filter(t => t.lo >= 10).map(t => [t.id, t.name] as Opt), ...ROMANCE_TIERS.filter(t => t.lo > 0).map(t => [t.id, `${t.name} (romance)`] as Opt),
    ['casual', 'Something casual'], ['dating', 'Dating'], ['engaged', 'Engaged'], ['married', 'Married']];
// What a choice (or its failed roll) does: what happens, performance (−2 … 2), money, needs, how people feel, a fact, a
// rumor, a skill it trains, (adult) a chance of a raid, and a boost for some days held inside the boost limits.
function resultForm(w: WorldDef, q: string, who: boolean, v?: VentureDef) {
    const boost = getPath(`${q}.boost`);
    return `${area('What happens (told to the AI)', `${q}.text`, 2)}
        <div class="mu-row2">${bounded('Performance (−2 … 2)', `${q}.perf`, -2, 2)}${num(`Money (${esc(w.currency.symbol)}; below 0: it costs)`, `${q}.money`, -1000000)}</div>
        <div class="mu-cw-effects">${w.statuses.map(s => num(esc(`${s.icon} ${s.name}`), `${q}.effects.${s.id}`, -100)).join('')}</div>
        ${feelsRows(w, `${q}.feels`, who)}
        <div class="mu-row2">${optTxt('Remembered (a fact; {u}: you)', `${q}.fact`, '{u} covered a shift for a colleague')}${optTxt('A rumor it starts at work', `${q}.rumor`)}</div>
        <div class="mu-row2">${skillOpts(w).length ? sel('A skill it trains a little', `${q}.trains`, [['', '(none)'], ...skillOpts(w)], 'opt') : '<span></span>'}${bounded(`Chance of a raid over it (0 … 1) ${ADULT}`, `${q}.risk`, 0, 1, 0.05)}</div>
        ${ventureResult(w, q, v)}
        ${boost ? `<div class="mu-cw-path"><span class="mu-cw-sub">A boost for some days</span>${bounded(`For how many days (${BOOST_DAYS.min}–${BOOST_DAYS.max})`, `${q}.boost.days`, BOOST_DAYS.min, BOOST_DAYS.max)}
            <p class="mu-muted">One or two effects, each within ±${BOOST_LIMITS.pct * 100}% (a flat amount within ±${BOOST_LIMITS.flat}) and the range the game allows for its kind (a ranking's +15% pay for a week).</p>
            ${fxEditor(w, `${q}.boost.effects`, 'boost', 2)}<button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(`${q}.boost`)}">${icon('x')}<span>No boost</span></button></div>`
        : `<button class="mu-ghost" data-act="cw-add" data-what="wboost" data-path="${esc(`${q}.boost`)}">${icon('plus')}<span>A boost for some days</span></button>`}`;
}
const ROLL_NONE = '-', ROLL_PLAIN = '*';
// `v`: the venture an event or a card is for (its choices add to its numbers); `card`: a calendar card's choice, which
// can take time.
function choiceForm(w: WorldDef, q: string, k: number, c: any, who: boolean, v?: VentureDef, card = false) {
    const roll: string = c.roll ? (c.roll.skill ?? ROLL_PLAIN) : ROLL_NONE;
    const rolls: Opt[] = [[ROLL_NONE, 'No roll'], [ROLL_PLAIN, 'A roll (no skill)'], ...skillOpts(w)];
    if (!rolls.some(([v]) => v === roll)) rolls.push([roll, roll]);
    return `<div class="mu-cw-path mu-cw-choice"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">Choice ${k + 1}</b>${idTag(c.id)}<span class="mu-cw-spacer"></span>
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove this choice">${icon('x')}</button></div>
        <div class="mu-row2">${txt('What you choose (the button)', `${q}.label`, 'Cover for them')}${cond('Only offered while (optional)', `${q}.when`, 'present: Mio')}</div>
        <div class="mu-row2"><label class="mu-field"><span>A roll</span><select data-input="cw-roll" data-path="${esc(q)}">${rolls.map(([v, l]) => `<option value="${esc(v)}" ${v === roll ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            ${c.roll ? bounded('Against (1–30)', `${q}.roll.dc`, 1, 30) : card ? num('Takes … minutes (empty: no time)', `${q}.minutes`, 1) : '<span></span>'}</div>
        ${card && c.roll ? num('Takes … minutes (empty: no time)', `${q}.minutes`, 1) : ''}
        ${!card && (systemOn(w, 'photography') || c.photo) ? flag('Records a photo (when it works)', `${q}.photo`, 'Kept in the Lens app as a photo of the moment, when its roll works or it has none.') : ''}
        ${resultForm(w, q, who, v)}
        ${c.roll ? (c.fail ? `<div class="mu-cw-path"><span class="mu-cw-sub">When the roll fails, instead</span>${resultForm(w, `${q}.fail`, who, v)}
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(`${q}.fail`)}">${icon('x')}<span>Remove: a failed roll only “did not work out”</span></button></div>`
            : `<button class="mu-ghost" data-act="cw-add" data-what="wfail" data-path="${esc(`${q}.fail`)}">${icon('plus')}<span>What happens when the roll fails</span></button>`) : ''}</div>`;
}
// A job's (or a track's) work events: a list, the one picked open below it. Choices keep their order and their ids (a
// private overlay rewrites them by id): ids are shown, never changed; a new choice gets one when the others have them.
// `v`: the venture whose numbers its choices add to (a venture's own events, or a job's that a division rides on).
function eventsEditor(w: WorldDef, p: string, list: any[], intro: string, v?: VentureDef, head = 'Work events') {
    const open = list.findIndex((_e, k) => CW.sel.wev === `${p}.${k}`);
    const e = open >= 0 ? list[open] : undefined, q = `${p}.${open}`, who = !!e?.from;
    return `<h4>${esc(head)}</h4><p class="mu-muted">${esc(intro)}</p>
        <div class="mu-cw-evs">${list.map((x, k) => `<button class="mu-cw-row ${k === open ? 'is-on' : ''}" data-act="cw-wev" data-k="${esc(`${p}.${k}`)}"><b data-notr>${clip(x.setup, 60)}</b><small>${esc(x.id)} · ${(x.choices ?? []).length} choices${x.from ? ' · from a colleague' : ''}${x.adult ? ' · adult' : ''}</small></button>`).join('') || '<small class="mu-muted">No work events.</small>'}
            <button class="mu-ghost" data-act="cw-add" data-what="wevent" data-path="${esc(p)}">${icon('plus')}<span>Add a work event</span></button></div>
        ${e ? `<div class="mu-cw-path mu-cw-event"><div class="mu-row mu-cw-inline">${idTag(e.id)}<span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('trash')}<span>Remove this event</span></button></div>
            ${area('What happens (the setup)', `${q}.setup`, 2, 'A colleague asks you to cover their shift.')}
            <div class="mu-row2">${cond('Only while (optional)', `${q}.when`, 'track: woman')}${flag('Only with adult content on', `${q}.adult`, '', true)}</div>
            ${optTxt('What a condition that asks for it calls it (optional)', `${q}.title`, 'the nomination', 'How a gate with “seen:” and its id names it in words.')}
            <label class="mu-check"><input type="checkbox" data-input="cw-from" data-path="${esc(`${q}.from`)}" ${e.from ? 'checked' : ''}><span>It comes from a colleague<small>One of the world's people in this job whom you know well enough: {who} in its texts is their name.</small></span></label>
            ${e.from ? `<div class="mu-row2">${sel('Known at least as', `${q}.from.level`, [['', 'Friend (as usual)'], ...FROM_LEVELS().filter(([v]) => v !== 'friend')], 'opt')}${optTxt('With nobody like that, someone unnamed', `${q}.from.fallback`, 'another actress', 'Empty: the event waits for such a colleague.')}</div>
                ${bounded('…at this share of the usual chance (0 … 1; empty: 0.5)', `${q}.from.odds`, 0, 1, 0.05)}` : ''}
            ${(e.choices ?? []).map((c: any, k: number) => choiceForm(w, `${q}.choices.${k}`, k, c, who, v)).join('')}
            ${(e.choices ?? []).length < 4 ? `<button class="mu-ghost" data-act="cw-add" data-what="wchoice" data-path="${esc(`${q}.choices`)}">${icon('plus')}<span>Add a choice</span></button>` : ''}</div>` : ''}`;
}
// A job's tracks by gender (`Occupation.tracks`): one job, one listing, with its own ranks, pay, hours and gates for a
// gender. What a track leaves empty is the job's own; its work events come on top of the job's.
// A job's (or a track's) conditions to be hired, one of which is enough (an introduction, a gender, a top skill).
function hireRows(q: string, x: { hire?: unknown } | undefined) {
    const hire = x?.hire === undefined ? [] : Array.isArray(x.hire) ? x.hire : [x.hire];
    return `${hire.map((_h, k) => `<div class="mu-row mu-cw-inline">${wayField(`Condition ${k + 1}`, Array.isArray(x!.hire) ? `${q}.hire.${k}` : `${q}.hire`, 'holds: av_director_card')}<button class="mu-ghost mu-ibtn" data-act="cw-hire-del" data-path="${esc(q)}" data-k="${k}" title="Remove">${icon('x')}</button></div>`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="hire" data-path="${esc(q)}">${icon('plus')}<span>Add a condition</span></button>`;
}
const INTERVIEW_LABEL = 'Interview harder by (−10–10; 3 is about 15% less likely)';
function trackEditor(w: WorldDef, o: WorldDef['occupations'][number], p: string) {
    const tracks = o.tracks ?? {}; const gs = gendersOf(w);
    const ids = Object.keys(tracks).filter(k => !BAD_KEYS.includes(k));
    if (!ids.includes(CW.sel.track)) CW.sel.track = ids[0] ?? '';
    const g: string = CW.sel.track; const t = g ? tracks[g] : undefined; const q = `${p}.tracks.${g}`;
    const gname = (id: string) => gs.find(x => x.id === id)?.name ?? id;
    const free = gs.filter(x => !ids.includes(x.id));
    const yes = (b: boolean | undefined, d: boolean) => ((b ?? d) ? 'yes' : 'no');
    const courses = (((w.catalogs as any).courses ?? []) as any[]).map(c => [c.id, c.name] as Opt);
    const placeName = o.place ? (w.places.find(x => x.id === o.place)?.name ?? o.place) : '(none)';
    return `<h4>Tracks by gender</h4><p class="mu-muted">One job and one listing, with its own ranks, pay, hours and gates for a gender (the AV actor's track beside the actresses'). What a track leaves empty is the job's own; its work events come on top of the job's. A player whose gender has no track picks one of the open tracks once, when hired. Write a track for every gender that has one, even when it is the job as written.</p>
        <div class="mu-row mu-cw-inline mu-cw-tracks">${ids.map(id => `<button class="mu-chip ${id === g ? 'is-on' : ''}" data-act="cw-track" data-id="${esc(id)}">${esc(tracks[id]?.name || o.name)} <small>${esc(gname(id))}</small></button>`).join('') || '<small class="mu-muted">No tracks: the job is the same for everyone.</small>'}
            ${free.length ? `<label class="mu-field"><span>Add a track for</span><select data-input="cw-track-add" data-path="${esc(`${p}.tracks`)}"><option value="">(choose)</option>${free.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>` : ''}</div>
        ${t ? `<div class="mu-cw-path mu-cw-track">
            <div class="mu-row mu-cw-inline">${optTxt(`Name of this track (${esc(gname(g))}; empty: the job's)`, `${q}.name`, o.name)}<button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('trash')}<span>Remove this track</span></button></div>
            ${optTxt('What the job is called on this track (empty: its name)', `${q}.title`, o.name)}
            <span class="mu-cw-sub">Being hired</span>
            <div class="mu-row2">${sel('Open to the player', `${q}.hireable`, [['', `As the job (${yes(o.hireable, true)})`], ['true', 'Yes'], ['false', 'No']], 'tri')}${num(`A fee when hired (${esc(w.currency.symbol)}; waived by one of its courses)`, `${q}.fee`)}</div>
            <span class="mu-cw-sub">Hired only with (one of these is enough; none: as the job)</span>
            ${hireRows(q, t)}
            ${bounded(`${INTERVIEW_LABEL}; empty: the job's`, `${q}.interview`, -10, 10, 1)}
            ${courses.length ? `<div class="mu-field"><span>Courses it asks for (none picked: the job's)</span>${pairChips(courses, `${q}.courses`, true)}</div>` : ''}
            ${bounded('Months before the first shift (0–12; empty: the job\'s)', `${q}.startAfter`, 0, 12, 0.5)}
            ${industryJobBox(w, q, t, o, true)}
            ${nightJobBox(w, q, t, o, true)}
            <span class="mu-cw-sub">The work (empty: as the job)</span>
            ${inherit('Works at', `${q}.place`, [['', '(no place: off-screen)'], ...placeOpts(w)], `As the job (${placeName})`)}
            <div class="mu-row2">${num('Shift length (hours)', `${q}.shift`, 1)}${num('Energy per shift', `${q}.cost.energy`)}</div>
            <div class="mu-row2">${num('Opens at (hour)', `${q}.hours.0`, 0)}${num('Closes at (hour)', `${q}.hours.1`, 0)}</div>
            <div class="mu-row2">${num('Days a week', `${q}.schedule.days`, 0)}${num('Career length (1: about a game year)', `${q}.length`, 0.1, 0.1)}</div>
            <div class="mu-row2">${num('Shift from (hour)', `${q}.schedule.from`, 0)}${num('Shift to (hour)', `${q}.schedule.to`, 0)}</div>
            <div class="mu-row2">${num('Extra pay at night (0.25: +25%)', `${q}.nightPay`, 0, 0.05)}${bounded('Pace (its ranks take this many times as long: 0.1–4)', `${q}.pace`, 0.1, 4, 0.1)}</div>
            <div class="mu-row2">${sel('Worked off-screen', `${q}.offScreen`, [['', `As the job (${yes(o.offScreen, false)})`], ['true', 'Yes'], ['false', 'No']], 'tri')}${sel('The boss asks for overtime', `${q}.overtime`, [['', `As the job (${yes(o.overtime, false)})`], ['true', 'Yes'], ['false', 'No']], 'tri')}</div>
            <span class="mu-cw-sub">Ranks and pay per hour</span>
            <label class="mu-check"><input type="checkbox" data-input="cw-track-ranks" data-path="${esc(q)}" data-job="${esc(p)}" ${t.ranks ? 'checked' : ''}><span>Ranks of its own<small>${t.ranks ? 'Off: the job\'s ranks, paths and promotions again.' : 'Starts from a copy of the job\'s ranks, paths and promotions.'}</small></span></label>
            ${t.ranks ? `${rankRows(w, q, t, t.courses ?? o.courses)}${branchEditor(w, t as any, q)}` : ''}
            <span class="mu-cw-sub">What it likes, asks and trains</span>
            <div class="mu-field"><span>Traits that help (none picked: the job's)</span>${chips(traitOptions(w), `${q}.likes`, true)}</div>
            ${skillOpts(w).length || t.skills || t.trains ? `${skillLevels(w, `${q}.skills`, 'Skill levels it asks to be hired (none: the job\'s)')}
                <div class="mu-field"><span>Skills it trains (none picked: the job's)</span>${pairChips(skillOpts(w), `${q}.trains`, true)}</div>` : ''}
            ${eventsEditor(w, `${q}.events`, t.events ?? [], 'On top of the job\'s (one with the id of one of the job\'s takes its place).', divisionOn(w, o.id))}
            </div>` : ''}`;
}

/* ---------- (business) ventures: a café, an executive's division ---------- */

// What a result does for a venture: points added to its numbers (`v`: the venture whose they are; a job's event adds to
// the division that rides on that job) and an upgrade it turns up (any venture's: it waits for whoever owns that one).
function ventureResult(w: WorldDef, q: string, v?: VentureDef) {
    const add = (getPath(`${q}.add`) ?? {}) as Record<string, number>; const finds = getPath(`${q}.finds`);
    const stats = [...(v ? statsOf(v) : []), ...Object.keys(add).filter(k => !BAD_KEYS.includes(k) && !(v && statsOf(v).includes(k)))];
    const ups = upgradeOpts(w);
    return `${stats.length ? `<span class="mu-cw-sub">Points added to ${esc(v?.name ?? 'the venture')}'s numbers (inside its tier's ceiling)</span><div class="mu-cw-effects">${stats.map(s => num(esc(statName(v, s)), `${q}.add.${s}`, -100)).join('')}</div>` : ''}
        ${ups.length || finds ? sel('An upgrade it turns up (it waits in the Business app until bought)', `${q}.finds`, withCur([['', '(none)'], ...ups], finds), 'opt') : ''}`;
}
export const divisionOn = (w: WorldDef, job: string) => (w.ventures ?? []).find(v => v.job === job);
export const ventureOpts = (w: WorldDef): Opt[] => (w.ventures ?? []).map(v => [v.id, v.name || v.id] as Opt);
const jobOpts = (w: WorldDef): Opt[] => w.occupations.map(o => [o.id, o.name] as Opt);
const storyOpts = (w: WorldDef): Opt[] => (w.stories ?? []).map(s => [s.id, `${s.title ?? s.id}: ${String(s.setup ?? '').slice(0, 40)}`] as Opt);
// Every venture's upgrades (a street story or a job's event can turn up any of them), named by venture when there are several.
const upgradeOpts = (w: WorldDef, only?: VentureDef): Opt[] => { const l = only ? [only] : w.ventures ?? [];
    return l.flatMap(d => (d.upgrades ?? []).map(u => [u.id, l.length > 1 ? `${d.name}: ${u.name}` : u.name] as Opt)); };
const TRACK_NAMES: Record<string, string> = { cafe: 'café', exec: 'executive\'s division', hotel: 'hotel', capsule: 'capsule hotel', ryokan: 'ryokan', lovehotel: 'love hotel', label: 'label' };
// Where a street story may happen besides a place: at whichever place of a venture (or of a track or kind of venture) you own.
const venturePlaceOpts = (w: WorldDef): Opt[] => [...(w.ventures ?? []).map(v => [`venture:${v.id}`, `At your ${v.name || v.id}, wherever it runs`] as Opt),
    ...[...new Set((w.ventures ?? []).flatMap(v => [v.track, ...(v.kind ? [v.kind] : [])]))].map(t => [`venture:${t}`, `At any ${TRACK_NAMES[t] ?? t} of yours`] as Opt)];
// (hospitality) A venture with rooms: its tiers' rooms and prices, its tenants, the night desk's notebook and sightings
// are shown for it (a café's form stays as it was).
const hotelish = (v: VentureDef) => v.track === 'hotel' || !!v.kind || v.tiers.some(t => t.rooms != null || t.prices != null)
    || !!(v.tenancies?.length || v.notebook || v.sightings?.length);
// The world's storylines, for what a sighting shows (a thread's id, named by whose it is).
const threadOpts = (w: WorldDef): Opt[] => w.cast.examples.flatMap(e => (e.threads ?? []).filter(t => t.id).map(t => [t.id, `${e.name}: ${t.id}`] as Opt));
const HOW_OPTS: Opt[] = [['basic', 'Bought from the app (basic)'], ['found', 'Turned up somewhere in the city (found)'], ['earned', 'Opened by a condition (earned)']];
const tierPick = (label: string, p: string, v: VentureDef, none: string) => { const cur = getPath(p);
    return sel(label, p, withCur([['', none], ...v.tiers.map((t, k) => [String(k + 1), `${k + 1}: ${t.name}`] as Opt)], cur == null ? cur : String(cur)), 'num'); };
// A number for each of the venture's numbers (where it starts, a style's multipliers, a discovery's points), keys it has
// beyond them kept.
function statRow(v: VentureDef, p: string, min: number, step = 1) {
    const m = (getPath(p) ?? {}) as Record<string, number>;
    const keys = [...statsOf(v), ...Object.keys(m).filter(k => !BAD_KEYS.includes(k) && !statsOf(v).includes(k))];
    return `<div class="mu-cw-effects">${keys.map(s => num(esc(statName(v, s)), `${p}.${s}`, min, step)).join('')}</div>`;
}
// A folded part of a venture (a style, an upgrade, a card): open while you work on it, the rest out of the way. What's
// open is kept here, not in the world, so drawing the screen again keeps it open.
const OPEN = new Set<string>();
const fold = (p: string, head: string, body: string) => `<details class="mu-cw-kept mu-cw-vpart" ${OPEN.has(p) ? 'open' : ''}><summary data-act="cw-fold" data-k="${esc(p)}">${head}</summary>${body}</details>`;
const delRow = (id: unknown, p: string, what: string) => `<div class="mu-row mu-cw-inline">${idTag(id)}<span class="mu-cw-spacer"></span><button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(p)}">${icon('trash')}<span>Remove this ${what}</span></button></div>`;
const addBtn = (what: string, p: string, label: string) => `<button class="mu-ghost" data-act="cw-add" data-what="${esc(what)}" data-path="${esc(p)}">${icon('plus')}<span>${label}</span></button>`;
// Units to lease (a lease's, or the ones a later tier opens at): a place, what moving in costs and the weekly rent.
function unitRows(w: WorldDef, p: string, list: { place: string; cost: number; rent: number }[], none: string) {
    const sym = esc(w.currency.symbol);
    return `${list.map((u, k) => `<div class="mu-row mu-cw-inline">${sel('Unit (a place)', `${p}.${k}.place`, withCur(placeOpts(w), u.place))}${num(`Moving in costs (${sym})`, `${p}.${k}.cost`)}${num(`Rent a week (${sym})`, `${p}.${k}.rent`)}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.${k}`)}" title="Remove">${icon('x')}</button></div>`).join('') || `<small class="mu-muted">${none}</small>`}
        ${addBtn('vunit', p, 'Add a unit')}`;
}
// How a venture becomes yours: a takeover of a place you know, a purchase from outside, a partnership, a unit to
// lease, or none of them (an executive's division, opened by the job's rank). One of each at most.
const WAY_HEAD: Record<'takeover' | 'buy' | 'partner', [string, string, string, string, string]> = {
    takeover: ['A takeover: a place you already know becomes yours', 'No takeover', 'A takeover', 'Key money', 'Rent a week'],
    buy: ['A purchase: bought from its owner while it is for sale', 'No purchase', 'A purchase', 'The price', 'Upkeep a week'],
    partner: ['A partnership: a share of it, beside the family that owns it', 'No partnership', 'A partnership', 'The buy-in', 'Upkeep a week'],
};
// The owner's note (a takeover's or a purchase's): part of the price at once, the rest out of the weekly takings.
function noteRow(q: string, has: boolean) {
    return has ? `<span class="mu-cw-sub">Paid off over time: part of the price at once, the rest out of the weekly takings (never your own money)</span>
            <div class="mu-row mu-cw-inline">${bounded('Paid at once (a share of the price, 0 … 1)', `${q}.note.down`, 0, 1, 0.05)}${bounded('The rest over (weeks, 1–520)', `${q}.note.weeks`, 1, 520)}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${q}.note`)}" title="Remove">${icon('x')}</button></div>`
        : addBtn('vnote', `${q}.note`, 'Paid off over time');
}
function wayForm(w: WorldDef, p: string, v: VentureDef, k: 'takeover' | 'buy' | 'partner') {
    const q = `${p}.ways.${k}`, t = v.ways?.[k] as any, [head, none, add, cost, rent] = WAY_HEAD[k], sym = esc(w.currency.symbol);
    if (!t) return addBtn(`v${k}`, q, add);
    return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><span class="mu-cw-sub">${head}</span><span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('x')}<span>${none}</span></button></div>
            <div class="mu-row2">${sel('The place', `${q}.place`, withCur(placeOpts(w, '(the venture\'s place)'), t.place), 'opt')}${cond('Offered once this holds', `${q}.when`, k === 'takeover' ? 'job: kissaten; rank: top' : k === 'buy' ? 'seen: for_sale; job: not capsule' : 'seen: okami_offer; feels: Shizuka good')}</div>
            <div class="mu-row2">${num(`${cost} (${sym})`, `${q}.cost`)}${num(`${rent} (${sym})`, `${q}.rent`)}</div>
            <div class="mu-row2">${sel('The story that offers it', `${q}.story`, withCur([['', '(none)'], ...storyOpts(w)], t.story), 'opt')}${tierPick('It starts at tier', `${q}.tier`, v, '(the first)')}</div>
            ${k === 'partner' ? `<div class="mu-row2">${sel('The partner (your share of the takings is each tier\'s)', `${q}.with`, withCur(peopleOpts(w), t.with))}${sel('A job it ends', `${q}.endsJob`, withCur([['', '(none)'], ...jobOpts(w)], t.endsJob), 'opt')}</div>`
                : k === 'takeover' ? sel('A job it ends (the right hand becomes the master)', `${q}.endsJob`, withCur([['', '(none)'], ...jobOpts(w)], t.endsJob), 'opt') : ''}
            ${k !== 'partner' ? noteRow(q, !!t.note) : ''}
            <span class="mu-cw-sub">Its numbers when it becomes yours (empty: a third of the tier's ceiling)</span>${statRow(v, `${q}.start`, 0)}</div>`;
}
function waysEditor(w: WorldDef, p: string, v: VentureDef) {
    const l = v.ways?.lease, r = `${p}.ways.lease`;
    return `<h4>How it becomes yours</h4><p class="mu-muted">A takeover, a purchase, a partnership, a lease (one of each at most, any of them a way in), or none: an executive's division opens with the job's rank.</p>
        ${cond('None of them opens until this holds (optional)', `${p}.ways.when`, 'thread: naomi_story', 'Read before each way\'s own condition: a label can wait for a storyline to end.')}
        ${wayForm(w, p, v, 'takeover')}${wayForm(w, p, v, 'buy')}${wayForm(w, p, v, 'partner')}
        ${l ? `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><span class="mu-cw-sub">A lease: one of these units, chosen (mark each place as a unit of this venture in Maps &amp; places)</span><span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(r)}">${icon('x')}<span>No lease</span></button></div>
            ${unitRows(w, `${r}.units`, l.units ?? [], 'No units yet.')}
            <div class="mu-row2">${tierPick('It starts at tier', `${r}.tier`, v, '(the first)')}${sel('A job it ends (you run your own now, not shifts at the old one)', `${r}.endsJob`, withCur([['', '(none)'], ...jobOpts(w)], l.endsJob), 'opt')}</div>
            <span class="mu-cw-sub">Its numbers when it becomes yours (empty: a third of the tier's ceiling)</span>${statRow(v, `${r}.start`, 0)}</div>`
        : addBtn('vlease', r, 'A lease')}
        <span class="mu-cw-sub">Units a later tier (one that runs at more than one place) can open at (none: the lease's units)</span>
        ${unitRows(w, `${p}.more`, v.more ?? [], 'None: the lease\'s units.')}`;
}
// Its tiers: the ceiling its numbers can't pass, and the milestone that opens the next. Ids are what saves remember:
// shown, never changed.
function tierRows(w: WorldDef, p: string, v: VentureDef) {
    const job = v.job ? w.occupations.find(o => o.id === v.job) : undefined;
    const ranks = (job?.ranks ?? []).filter(r => r.beyond).map(r => [r.name, r.name] as Opt);
    const ups = upgradeOpts(w, v), stories = storyOpts(w), sym = esc(w.currency.symbol), hotel = hotelish(v);
    return `<h4>Tiers</h4><p class="mu-muted">Each tier holds its numbers under a ceiling; its milestone (an upgrade owned, a story seen, a condition: all that are set; a label's other way alone) opens the next.</p>
        ${v.tiers.map((t, k) => { const q = `${p}.tiers.${k}`, share = !!v.ways?.partner || t.share != null;
            return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">Tier ${k + 1}</b>${idTag(t.id)}<span class="mu-cw-spacer"></span>
                    ${v.tiers.length > 1 ? `<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove this tier">${icon('x')}</button>` : ''}</div>
                <div class="mu-row2">${txt('Name', `${q}.name`, 'Coffee stand')}${bounded('Ceiling of its numbers (1–1000)', `${q}.ceiling`, 1, 1000)}</div>
                <div class="mu-row2">${bounded('Share it earns on days you don\'t run it (0 … 1; 0: open only while you do)', `${q}.alone`, 0, 1, 0.05)}${bounded('Places it runs at (1–9; empty: 1)', `${q}.places`, 1, 9)}</div>
                <div class="mu-row2">${num(`A day's takings with every number at the ceiling (${sym})`, `${q}.base`)}${v.track === 'exec' || t.rank ? sel('The rank it is (exec)', `${q}.rank`, withCur([['', '(the next rank above the top)'], ...ranks], t.rank), 'opt') : '<span></span>'}</div>
                ${hotel ? `<div class="mu-row2">${bounded('Rooms at the ceiling (1–999; fewer while Capacity is short)', `${q}.rooms`, 1, 999)}${bounded('Running costs (a share of the takings, 0 … 0.95)', `${q}.costs`, 0, 0.95, 0.01)}</div>
                    <div class="mu-row2">${num(`A night's stay (${sym})`, `${q}.prices.stay`)}${num(`A rest of a few hours (${sym}; empty: none)`, `${q}.prices.rest`)}</div>` : ''}
                ${hotel || share ? `<div class="mu-row2">${hotel ? bounded('Rests a room turns in a day (0–12)', `${q}.rests`, 0, 12, 0.05) : '<span></span>'}${share ? bounded('Your share of the takings (a partnership, 0 … 1)', `${q}.share`, 0, 1, 0.01) : '<span></span>'}</div>` : ''}
                ${area('What it is (told to the AI)', `${q}.desc`, 2)}
                ${k < v.tiers.length - 1 || t.milestone ? `<span class="mu-cw-sub">The milestone to the next tier</span>
                    <div class="mu-row2">${sel('An upgrade owned', `${q}.milestone.upgrade`, withCur([['', '(none)'], ...ups], t.milestone?.upgrade), 'opt')}${sel('A story seen', `${q}.milestone.story`, withCur([['', '(none)'], ...stories], t.milestone?.story), 'opt')}</div>
                    ${cond('A condition', `${q}.milestone.when`, 'season: winter')}${(v.kind ?? v.track) === 'label' || t.milestone?.or ? cond('Or instead (optional): a condition that opens the next tier alone (a label: your own work for it)', `${q}.milestone.or`, 'titles: mine label 4; chart: mine label top 10') : ''}` : ''}</div>`; }).join('')}
        ${addBtn('vtier', `${p}.tiers`, 'Add a tier')}`;
}
function styleRows(w: WorldDef, p: string, v: VentureDef) {
    const ups = upgradeOpts(w, v), hotel = hotelish(v), sym = esc(w.currency.symbol);
    return `<h4>Styles</h4><p class="mu-muted">Chosen once at their tier: their words lay over the place's for the AI, their multipliers shift the numbers a little, and some upgrades are found only with them.</p>
        ${(v.styles ?? []).map((s, k) => { const q = `${p}.styles.${k}`;
            return fold(q, `<b data-notr>${esc(s.name || s.id)}</b> <small>tier ${esc(s.tier)}</small>`, `${delRow(s.id, q, 'style')}
                <div class="mu-row2">${txt('Name', `${q}.name`, 'Specialty coffee')}${tierPick('Chosen at tier', `${q}.tier`, v, '(the first)')}</div>
                ${area('What it is like (told to the AI)', `${q}.desc`, 2)}
                <span class="mu-cw-sub">Multipliers (1.1: a tenth more; empty: 1)</span>${statRow(v, `${q}.mul`, 0, 0.01)}
                <div class="mu-row2">${bounded('Its own hours: open from (hour; empty: the venture\'s)', `${q}.hours.0`, 0, 30, 0.5)}${bounded('to (26: two at night)', `${q}.hours.1`, 0, 30, 0.5)}</div>
                ${hotel || s.prices ? `<div class="mu-row2">${num(`Its own night's stay (${sym}; empty: the tier's)`, `${q}.prices.stay`)}${num(`Its own rest (${sym}; empty: the tier's)`, `${q}.prices.rest`)}</div>` : ''}
                ${ups.length || s.finds?.length ? `<div class="mu-field"><span>Upgrades found only with it</span>${pairChips(withCurAll(ups, s.finds), `${q}.finds`, true)}</div>` : ''}`); }).join('') || '<small class="mu-muted">No styles.</small>'}
        ${addBtn('vstyle', `${p}.styles`, 'Add a style')}`;
}
function upgradeRows(w: WorldDef, p: string, v: VentureDef) {
    const stats = statsOf(v).map(s => [s, statName(v, s)] as Opt), styles = (v.styles ?? []).map(s => [s.id, s.name] as Opt), sym = esc(w.currency.symbol);
    const units = [...new Set([...(v.ways?.lease?.units ?? []), ...(v.more ?? [])].map(u => u.place))].map(id => [id, w.places.find(x => x.id === id)?.name ?? id] as Opt), hotel = hotelish(v);
    return `<h4>Upgrades</h4><p class="mu-muted">Points added to one number for good, at a price, from a tier on: bought from the app, turned up in the city (what a street story's or an event's choice turns up), or opened by a condition.</p>
        ${(v.upgrades ?? []).map((u, k) => { const q = `${p}.upgrades.${k}`;
            return fold(q, `<b data-notr>${esc(u.name || u.id)}</b> <small>${esc(statName(v, u.stat))} ${Number(u.add) < 0 ? '' : '+'}${esc(u.add)} · ${esc(money(w, Number(u.cost) || 0))} · tier ${esc(u.tier)} · ${esc(u.how)}</small>`, `${delRow(u.id, q, 'upgrade')}
                <div class="mu-row2">${txt('Name', `${q}.name`, 'A proper hand grinder')}${sel('How you come by it', `${q}.how`, withCur(HOW_OPTS, u.how))}</div>
                ${area('What it is (optional)', `${q}.desc`, 2)}
                <div class="mu-row2">${sel('The number it raises', `${q}.stat`, withCur(stats, u.stat))}${num('Points (below 0: it takes away)', `${q}.add`, -100)}</div>
                <div class="mu-row2">${num(`Cost (${sym})`, `${q}.cost`)}${tierPick('From tier', `${q}.tier`, v, '(the first)')}</div>
                ${u.how === 'earned' || u.when ? cond('Opened once this holds', `${q}.when`, 'visited: 30 regular') : ''}
                ${u.how === 'found' || u.hint ? optTxt('Where it might be (shown while it\'s still to find)', `${q}.hint`, 'an import shop in Ameyoko') : ''}
                <div class="mu-row2">${sel('Only with this style', `${q}.style`, withCur([['', '(any style)'], ...styles], u.style), 'opt')}${sel('Only at this unit', `${q}.place`, withCur([['', '(any)'], ...units], u.place), 'opt')}</div>
                <div class="mu-row2">${optTxt('Comes with a hire from the staff pool (what they do)', `${q}.staff`, 'a second hand at the counter')}${flag('It is the manager', `${q}.manager`, 'A larger share on its own, and the small things dealt with.')}</div>
                ${hotel || u.opens ? sel('A place it opens once bought (mark that place as this venture\'s in Maps & places)', `${q}.opens`, withCur([['', '(none)'], ...placeOpts(w)], u.opens), 'opt') : ''}`); }).join('') || '<small class="mu-muted">No upgrades.</small>'}
        ${addBtn('vupgrade', `${p}.upgrades`, 'Add an upgrade')}`;
}
function discoveryRows(p: string, v: VentureDef) {
    return `<h4>Discoveries</h4><p class="mu-muted">Found while you run it yourself and the condition holds (iced coffee in summer): kept for good, points added and a short line.</p>
        ${(v.discoveries ?? []).map((d, k) => { const q = `${p}.discoveries.${k}`;
            return fold(q, `<b data-notr>${esc(d.name || d.id)}</b>${typeof d.when === 'string' ? ` <small data-notr>${esc(d.when)}</small>` : ''}`, `${delRow(d.id, q, 'discovery')}
                <div class="mu-row2">${txt('Name', `${q}.name`, 'Iced coffee in summer')}${cond('Found while this holds', `${q}.when`, 'season: summer')}</div>
                <span class="mu-cw-sub">Points added</span>${statRow(v, `${q}.add`, -100)}
                ${area('What you find (a short line)', `${q}.text`, 2)}`); }).join('') || '<small class="mu-muted">No discoveries.</small>'}
        ${addBtn('vdisc', `${p}.discoveries`, 'Add a discovery')}`;
}
function cardRows(w: WorldDef, p: string, v: VentureDef) {
    return `<h4>Calendar cards</h4><p class="mu-muted">One clear, optional choice now and then (a stall at a festival), at most one a week in all.</p>
        ${(v.cards ?? []).map((c, k) => { const q = `${p}.cards.${k}`;
            return fold(q, `<b data-notr>${clip(c.setup, 60) || `#${k + 1}`}</b> <small>${esc(c.id)}${c.adult ? ' · adult' : ''}</small>`, `${delRow(c.id, q, 'card')}
                ${area('What it offers (the setup)', `${q}.setup`, 2, 'The Awa Odori fills the streets this weekend.')}
                <div class="mu-row2">${cond('Only while (optional)', `${q}.when`, 'festival: awaodori')}${flag('Only with adult content on', `${q}.adult`, '', true)}</div>
                ${(c.choices ?? []).map((x, j) => choiceForm(w, `${q}.choices.${j}`, j, x, false, v, true)).join('')}
                ${(c.choices ?? []).length < 4 ? addBtn('schoice', `${q}.choices`, 'Add a choice') : ''}`); }).join('') || '<small class="mu-muted">No calendar cards.</small>'}
        ${addBtn('vcard', `${p}.cards`, 'Add a card')}`;
}
// (hospitality) Named festivals' own multipliers (Christmas Eve full): a row each, the festival changed in place.
function festivalMuls(w: WorldDef, p: string) {
    const map = (getPath(p) ?? {}) as Record<string, number>; const all = (w.festivals ?? []).map(f => [f.id, f.name || f.id] as Opt);
    const has = Object.keys(map).filter(k => !BAD_KEYS.includes(k)); const free = all.filter(([id]) => !has.includes(id));
    return `<span class="mu-cw-sub">Named festivals, wherever they are (×, over festivals nearby)</span>${has.map(f => `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Festival</span><select data-input="cw-rekey" data-path="${esc(p)}" data-from="${esc(f)}">${[...all.filter(([id]) => id === f || free.some(([x]) => x === id)), ...(all.some(([id]) => id === f) ? [] : [[f, f] as Opt])].map(([id, n]) => `<option value="${esc(id)}" ${id === f ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            ${num('×', `${p}.${f}`, 0, 0.05)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.${f}`)}" title="Remove">${icon('x')}</button></div>`).join('')}
        ${free.length ? `<button class="mu-ghost" data-act="cw-add" data-what="mapkey" data-keys="festivals" data-v="1.5" data-path="${esc(p)}">${icon('plus')}<span>Add a festival</span></button>` : ''}`;
}
// (hospitality) How busy the hours make it (rows from, to, ×; a row may run past midnight: 22 to 5).
function hourMuls(p: string, list: unknown[]) {
    return `<span class="mu-cw-sub">The hours (×, for tonight and now; 22 to 5 runs past midnight)</span>${list.map((_h, k) => `<div class="mu-row mu-cw-inline">${bounded('From (hour)', `${p}.${k}.0`, 0, 24, 0.5)}${bounded('to', `${p}.${k}.1`, 0, 24, 0.5)}${num('×', `${p}.${k}.2`, 0, 0.05)}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.${k}`)}" title="Remove">${icon('x')}</button></div>`).join('')}
        ${addBtn('vhour', p, 'Add hours')}`;
}
// (hospitality) People who rent a room of it for a business of their own: tenants, never staff.
function tenancyRows(w: WorldDef, p: string, v: VentureDef) {
    const sym = esc(w.currency.symbol);
    return `<h4>Tenants</h4><p class="mu-muted">Someone who rents a room of it for a business of their own (an aroma salon): they work here while it lasts, pay rent each week, and add to its numbers.</p>
        ${(v.tenancies ?? []).map((t, k) => { const q = `${p}.tenancies.${k}`;
            return fold(q, `<b data-notr>${esc(t.who || t.id)}</b> <small>${esc(money(w, Number(t.rent) || 0))}${t.adult ? ' · adult' : ''}</small>`, `${delRow(t.id, q, 'tenant')}
                <div class="mu-row2">${sel('Who rents it', `${q}.who`, withCur(peopleOpts(w), t.who))}${num(`Rent a week (${sym})`, `${q}.rent`)}</div>
                <div class="mu-row2">${sel('Their job there (they work here while they have it; none: any job)', `${q}.job`, withCur([['', '(none)'], ...jobOpts(w)], t.job), 'opt')}${sel('The story that offers it', `${q}.story`, withCur([['', '(none)'], ...storyOpts(w)], t.story), 'opt')}</div>
                ${cond('Offered once this holds', `${q}.when`, 'knows: tsubaki_salon; feels: Tsubaki friend')}
                <span class="mu-cw-sub">What it adds to the numbers once the room is let</span>${statRow(v, `${q}.add`, -100)}
                ${area('What it is (told to the AI)', `${q}.text`, 2)}
                ${flag('Only with adult content on', `${q}.adult`, '', true)}`); }).join('') || '<small class="mu-muted">No tenants.</small>'}
        ${addBtn('vtenant', `${p}.tenancies`, 'Add a tenant')}`;
}
// (love hotel) Who tells you what the night desk saw while you weren't at it.
function notebookForm(w: WorldDef, p: string, v: VentureDef) {
    const n = v.notebook, q = `${p}.notebook`;
    return `<h4>The night desk's notebook</h4><p class="mu-muted">Someone who tells you what the desk saw while you weren't at it, while this holds and they're on their shift here.</p>
        ${n ? `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><span class="mu-cw-sub">Kept by</span><span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('x')}<span>No notebook</span></button></div>
            <div class="mu-row2">${sel('Who keeps it', `${q}.who`, withCur(peopleOpts(w), n.who))}${cond('While this holds', `${q}.when`, 'venture: lovehotel')}</div></div>`
        : addBtn('vnotebook', q, 'A notebook')}`;
}
// (love hotel, adult) Guests you'd notice: one or two of the world's people, the line you'd hear, the secret it shows.
function sightingRows(w: WorldDef, p: string, v: VentureDef) {
    const people = peopleOpts(w), threads = threadOpts(w);
    return `<h4>Guests you'd notice</h4><p class="mu-muted">Written sightings at the desk, beside the world's couples: who comes in, when, the line you'd hear, and what keeping it or letting it slip means.</p>
        ${(v.sightings ?? []).map((s, k) => { const q = `${p}.sightings.${k}`; const who = Array.isArray(s.who) ? s.who : [];
            return fold(q, `<b data-notr>${esc(who.join(' & ') || s.id)}</b> <small><span data-notr>${clip(s.line, 50)}</span>${s.adult ? ' · adult' : ''}</small>`, `${delRow(s.id, q, 'sighting')}
                <div class="mu-row2">${sel('Who comes in', `${q}.who.0`, withCur(people, who[0]))}${sel('With (one of the world\'s people)', `${q}.who.1`, withCur([['', '(someone else: say who below)'], ...people], who[1]), 'tail')}</div>
                ${who.length < 2 || s.with ? optTxt('With whom, in words', `${q}.with`, 'a man she met on an app') : ''}
                ${cond('When it can happen', `${q}.when`, 'weekday: fri or sat; period: evening or night')}
                ${area('The line you hear ({0}: who comes in, {1}: with whom)', `${q}.line`, 2, '{0} came in with {1}, a night\'s stay')}
                ${sel('The storyline whose secret it shows', `${q}.learn`, withCur([['', '(none)'], ...threads], s.learn), 'opt')}
                ${area('The rumor if you let it slip', `${q}.slip`, 2)}${area('What keeping it means', `${q}.kept`, 2)}
                ${flag('Only with adult content on', `${q}.adult`, '', true)}`); }).join('') || '<small class="mu-muted">No sightings.</small>'}
        ${addBtn('vsight', `${p}.sightings`, 'Add a sighting')}`;
}
// Who may buy it from you, for more than selling it gives (a hotel chain).
function buyerRows(w: WorldDef, p: string, v: VentureDef) {
    return `<h4>Buyers</h4><p class="mu-muted">Someone who would buy it from you for more than selling it gives, once their story has been seen.</p>
        ${(v.buyers ?? []).map((b, k) => { const q = `${p}.buyers.${k}`;
            return fold(q, `<b data-notr>${esc(b.name || b.id)}</b> <small>× ${esc(b.mul)}</small>`, `${delRow(b.id, q, 'buyer')}
                <div class="mu-row2">${txt('Name', `${q}.name`, 'a hotel group')}${bounded('Times what selling gives (0–5)', `${q}.mul`, 0, 5, 0.05)}</div>
                <div class="mu-row2">${cond('Once this holds', `${q}.when`, 'seen: chain_offer')}${sel('The story that offers it', `${q}.story`, withCur([['', '(none)'], ...storyOpts(w)], b.story), 'opt')}</div>
                ${area('What they offer (told to the AI; optional)', `${q}.text`, 2)}`); }).join('') || '<small class="mu-muted">No buyers.</small>'}
        ${addBtn('vbuyer', `${p}.buyers`, 'Add a buyer')}`;
}
function ventureForm(w: WorldDef, i: number) {
    const p = `ventures.${i}`; const v = (w.ventures ?? [])[i]; const exec = v.track === 'exec' || !!v.job;
    return `${idTag(v.id)}
        <div class="mu-row2">${txt('Name', `${p}.name`, 'Your café')}<label class="mu-field"><span>What kind (Café: cafe; Executive: exec; or another word)</span><input data-input="cw" data-path="${esc(`${p}.track`)}" data-focus="${esc(`${p}.track`)}" value="${val(`${p}.track`)}" list="mu-cw-vtracks" placeholder="cafe"><datalist id="mu-cw-vtracks"><option value="cafe">Café</option><option value="exec">Executive</option><option value="hotel">Hotel</option><option value="label">Label (the adult industry)</option></datalist></label></div>
        <div class="mu-row2"><label class="mu-field"><span>What kind of its track (one of each kind at a time; empty: the track)</span><input data-input="cw" data-type="opt" data-path="${esc(`${p}.kind`)}" data-focus="${esc(`${p}.kind`)}" value="${val(`${p}.kind`)}" list="mu-cw-vkinds" placeholder="capsule"><datalist id="mu-cw-vkinds"><option value="capsule">Capsule hotel</option><option value="ryokan">Ryokan</option><option value="lovehotel">Love hotel</option></datalist></label>
            ${chk('Friends come here in their free time', `${p}.hangout`, 'Off: nobody spends their free time here (a love hotel).', true)}</div>
        <div class="mu-row2">${optTxt('Its button for running it yourself (empty: the café\'s)', `${p}.run.label`, 'Work the front desk')}${optTxt('The button\'s icon (an emoji)', `${p}.run.icon`, '🛎')}</div>
        ${v.kind === 'bar' || v.theme ? sel('Which kind of bar (its own takings: bottles, workshop fees or memberships)', `${p}.theme`, withCur([['', 'A girls\' bar (the default)'], ['girlsbar', 'A girls\' bar'], ['smbar', 'An SM bar'], ['happening', 'A happening bar']], v.theme), 'opt') : ''}
        ${area('What it is (told to the AI)', `${p}.desc`, 2)}
        <div class="mu-row2">${sel('Where it runs (exec: the company\'s office)', `${p}.place`, withCur(placeOpts(w, '(the unit chosen for a lease)'), v.place), 'opt')}${exec ? sel('The job whose ranks it rides on (exec)', `${p}.job`, withCur([['', '(none)'], ...jobOpts(w)], v.job), 'opt') : flag('Only with adult content on', `${p}.adult`, '', true)}</div>
        ${exec ? flag('Only with adult content on', `${p}.adult`, '', true) : ''}
        ${skillOpts(w).length || v.trains ? `<div class="mu-field"><span>Skills running it yourself trains a little</span>${pairChips(withCurAll(skillOpts(w), v.trains), `${p}.trains`, true)}</div>` : ''}
        <div class="mu-row2">${bounded('Hours a stint at it takes (1–12; empty: 4)', `${p}.stint`, 1, 12)}<span></span></div>
        <div class="mu-row2">${bounded('Open from (hour; empty: its place\'s hours)', `${p}.hours.0`, 0, 30, 0.5)}${bounded('to (26: two at night)', `${p}.hours.1`, 0, 30, 0.5)}</div>
        <span class="mu-cw-sub">How busy the calendar makes it (×; empty: 1)</span>
        <div class="mu-cw-effects">${num('Weekends', `${p}.demand.weekend`, 0, 0.05)}${num('Festivals nearby', `${p}.demand.festival`, 0, 0.05)}${SEASON_OPTS.map(([s, l]) => num(esc(l), `${p}.demand.season.${s}`, 0, 0.05)).join('')}</div>
        <span class="mu-cw-sub">Each day of the week (×; empty: the weekend's rule)</span>
        <div class="mu-cw-effects">${WEEKDAY_IDS.map((d, k) => num(esc(WEEKDAYS[k]), `${p}.demand.days.${d}`, 0, 0.05)).join('')}</div>
        ${festivalMuls(w, `${p}.demand.festivals`)}${hourMuls(`${p}.demand.hours`, v.demand?.hours ?? [])}
        <details class="mu-cw-kept" ${v.stats || v.statNames ? 'open' : ''}><summary>Its numbers: ${esc(statsOf(v).map(s => statName(v, s)).join(', '))}</summary>
            ${words('Their ids (comma separated)', `${p}.stats`, `Empty: ${esc((v.track === 'exec' ? EXEC_STATS : VENTURE_STATS).join(', '))}.`)}
            <div class="mu-cw-effects">${statsOf(v).map(s => optTxt(esc(`What ${s} is called`), `${p}.statNames.${s}`, STAT_NAMES[s] ?? s)).join('')}</div></details>
        ${waysEditor(w, p, v)}${tierRows(w, p, v)}${styleRows(w, p, v)}${upgradeRows(w, p, v)}${discoveryRows(p, v)}
        ${eventsEditor(w, `${p}.events`, v.events ?? [], 'Things that happen while you run it yourself: a setup and two or three choices (a choice can add to its numbers or turn up an upgrade).', v, 'Events at the counter')}
        ${cardRows(w, p, v)}
        ${hotelish(v) ? `${tenancyRows(w, p, v)}${notebookForm(w, p, v)}${sightingRows(w, p, v)}` : ''}${buyerRows(w, p, v)}`;
}
function tabBusiness(w: WorldDef) {
    return `${systemOn(w, 'business') ? '' : '<p class="mu-warn">Running a business is off in this world (Features › Systems): none of this plays until it is on.</p>'}
        <div class="mu-cw-grid"><section class="mu-cw-sec mu-cw-wide"><h4>Ventures</h4><p class="mu-muted">Something the player can own or run (a café, a hotel, an executive's division), growing like an incremental game: its numbers raised for good by upgrades, discoveries and events inside the ceiling of its tier.</p>
        ${master('venture', 'ventures', x => `<b>${esc(x.name || x.id)}</b><small>${esc(TRACK_NAMES[x.kind ?? x.track] ?? x.kind ?? x.track ?? '')}${x.place ? ` · <span data-notr>${esc(w.places.find(p => p.id === x.place)?.name ?? x.place)}</span>` : ''}${x.adult ? ' · adult' : ''}</small>`, i => ventureForm(w, i), 'venture', 'No ventures yet.')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Hired hands</h4><p class="mu-muted">Where a venture's hired hands come from: one name and one quirk drawn for each hire.</p>
            <div class="mu-row2">${lines('Names (one per line)', 'staffPool.names', 6, 'Satō')}${lines('Quirks (one per line)', 'staffPool.quirks', 6, 'hums old enka while polishing the cups')}</div></section></div>`;
}

const ELEMENTS: [string, string][] = [['', '(none)'], ['fire', 'Fire'], ['water', 'Water'], ['lightning', 'Lightning'], ['ice', 'Ice'], ['earth', 'Earth'], ['light', 'Light'], ['dark', 'Dark']];
// Goods and their markets, crops, businesses, celestial events and extreme weather.
function tabEconomy(w: WorldDef) {
    const goods = (w.goods ?? []).map(x => [x.id, x.name] as [string, string]);
    const where = [...w.maps.map(m => [m.id, `${m.name} (map)`] as [string, string]), ...[...new Set(w.places.flatMap(p => p.tags ?? []))].map(t => [t, `${t} (tag)`] as [string, string]), ...w.places.filter(p => !p.link).map(p => [p.id, p.name] as [string, string])];
    const tags = [...new Set(w.places.flatMap(p => p.tags ?? []))].map(t => [t, t] as [string, string]);
    const seasons: [string, string][] = [['', '(any season)'], ['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']];
    const climates: [string, string][] = [['temperate', 'Temperate'], ['cold', 'Cold'], ['hot', 'Hot'], ['coastal', 'Coastal']];
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec mu-cw-wide"><h4>Goods</h4><p class="mu-muted">Bought and sold at markets (places tagged shop). Cheap where they are made, dear where they are scarce; illegal ones can be found by guards. A good with id camping_gear lets you rest at camp in a storm.</p>
        ${master('good', 'goods', x => `<b>${esc(x.icon)} ${esc(x.name)}</b><small>${x.price}${x.illegal ? ' · illegal' : ''}</small>`, i => {
            const p = `goods.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon', `${p}.icon`, '🌾')}</div>
                <div class="mu-row2">${num('Price', `${p}.price`, 1)}${sel('Type', `${p}.kind`, [['food', 'Food'], ['drink', 'Drink'], ['meat', 'Meat (ecology)'], ['fur', 'Fur (ecology)'], ['ore', 'Ore'], ['cloth', 'Cloth'], ['spice', 'Spice'], ['herb', 'Herb'], ['potion', 'Potion (dearer in tense towns)'], ['arms', 'Arms (dearer in tense towns)'], ['goods', 'Goods'], ['gear', 'Gear'], ['contraband', 'Contraband'], ['relic', 'Relic (auctions)'], ['rare', 'Rare (auctions)'], ['sentient', 'A weapon with a will (wakes in your hands)']])}</div>
                <div class="mu-field"><span>Cheap at</span>${pairChips(where, `${p}.cheap`)}</div><div class="mu-field"><span>Dear at</span>${pairChips(where, `${p}.dear`)}</div>
                ${chk('Illegal (contraband)', `${p}.illegal`)}${chk('Cures afflictions when used (poison, curses…)', `${p}.cures`)}
                <div class="mu-row2">${sel('Set into gear (a gem, a mod)', `${p}.socket.slot`, [['', '(no)'], ['weapon', 'Weapon'], ['armor', 'Armor']])}${sel('Gives', `${p}.socket.kind`, [['attack', '+ to hit'], ['damage', '+ damage'], ['armor', '+ armor']])}</div>
                ${num('By (+)', `${p}.socket.amount`, 0)}`;
        }, 'good')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Crafting</h4><p class="mu-muted">Recipes turn goods into goods at the right place (an id, a tag, part of a name, or home). Legendary ones make a named artifact.</p>
        ${master('recipe', 'recipes', x => `<b>${esc(x.name)}</b><small>${esc(w.goods?.find(g => g.id === x.makes)?.name ?? '')}${x.legendary ? ' · legendary' : ''}</small>`, i => {
            const p = `recipes.${i}`; const skills = (w.rpg?.skills ?? []).map(k => [k.id, k.name] as [string, string]);
            return `${txt('Name', `${p}.name`)}<div class="mu-row2">${sel('Makes', `${p}.makes`, goods)}${num('How many', `${p}.count`, 1)}</div>
                <h4>Needs</h4><div class="mu-row2">${(w.goods ?? []).map(g => num(`${esc(g.icon)} ${esc(g.name)}`, `${p}.needs.${g.id}`, 0)).join('')}</div>
                ${csv('Made at (comma separated)', `${p}.at`)}
                <div class="mu-row2">${RPG_LOCKED ? '' : sel('Check (RPG)', `${p}.skill`, [['', '(none)'], ...skills])}${num('Difficulty', `${p}.dc`, 1)}</div>
                ${chk('Risky (a bad roll hurts)', `${p}.risky`)}${chk('Legendary (you name what you make)', `${p}.legendary`)}`;
        }, 'recipe')}</section>
        ${RPG_LOCKED ? '' : `<section class="mu-cw-sec"><h4>Towers</h4><p class="mu-muted">RPG: floor after floor of fights, a boss and a checkpoint every 10.</p>
        ${master('tower', 'towers', x => `<b>${esc(x.name)}</b><small>${x.floors} floors</small>`, i => {
            const p = `towers.${i}`;
            return `${txt('Name', `${p}.name`)}${txt('What it is like', `${p}.desc`)}<div class="mu-row2">${sel('At', `${p}.place`, placeOpts(w))}${num('Floors', `${p}.floors`, 1)}</div>
                ${csv('Foes with these tags (comma separated; empty: any)', `${p}.tags`)}`;
        }, 'tower')}</section>`}
        <section class="mu-cw-sec"><h4>Sentient weapons</h4><p class="mu-muted">Found deep in towers or won at auctions (a good of the kind "a weapon with a will").</p>
        ${master('blade', 'blades', x => `<b>${esc(x.name)}</b><small>likes ${esc(x.likes)}</small>`, i => {
            const p = `blades.${i}`;
            return `${txt('Name', `${p}.name`)}${txt('Personality (told to the AI)', `${p}.personality`)}${txt('What it is', `${p}.desc`)}
                <div class="mu-row2">${sel('It likes', `${p}.likes`, [['fights', 'Fights'], ['quests', 'Quests'], ['gold', 'Gold'], ['mercy', 'Mercy']])}${num('Bonus when content', `${p}.bonus`, 0)}</div>`;
        }, 'blade')}</section>
        <section class="mu-cw-sec"><h4>Crops</h4>${master('crop', 'crops', x => `<b>${esc(x.icon)} ${esc(x.name)}</b><small>${x.days} days</small>`, i => {
            const p = `crops.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon', `${p}.icon`)}</div><div class="mu-row2">${num('Days to grow', `${p}.days`, 1)}${num('Seed price', `${p}.seed`, 0)}</div>
                <div class="mu-row2">${sel('Gives', `${p}.good`, goods)}${num('How many', `${p}.yield`, 1)}</div>`;
        }, 'crop')}</section>
        <section class="mu-cw-sec"><h4>Businesses</h4>${master('biz', 'businesses', x => `<b>${esc(x.icon)} ${esc(x.name)}</b><small>${x.cost}</small>`, i => {
            const p = `businesses.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon', `${p}.icon`)}</div><div class="mu-row2">${num('Cost to open', `${p}.cost`, 0)}${num('Profit a day (about)', `${p}.profit`, 0)}</div>
                ${num('Staff (most)', `${p}.staff`, 0)}<div class="mu-field"><span>At places tagged</span>${pairChips(tags, `${p}.tags`)}</div>`;
        }, 'biz')}</section>
        <section class="mu-cw-sec"><h4>Celestial events</h4>${master('sky', 'skies.events', x => `<b>${esc(x.name)}</b><small>every ${x.every} days</small>`, i => {
            const p = `skies.events.${i}`;
            return `${txt('Name', `${p}.name`)}${txt('What it is like', `${p}.desc`)}<div class="mu-row2">${num('Comes back every (days)', `${p}.every`, 2)}${num('Lasts (days)', `${p}.days`, 1)}</div>
                <div class="mu-row2">${sel('Effect', `${p}.effect`, [['mana', 'Mana storm: focus back every morning'], ['monsters', 'Blood moon: roads twice as dangerous, shops shut'], ['omen', 'Omen: moods drop']])}${num('Amount (omen: mood)', `${p}.amount`, -50)}</div>`;
        }, 'sky')}</section>
        ${climatesEditor(w)}
        <section class="mu-cw-sec"><h4>Extreme weather</h4><p class="mu-muted">Each map has a climate (Maps & places → Life in this region).</p>${master('hazard', 'skies.hazards', x => `<b>${esc(x.name)}</b><small>${esc(x.climate)}</small>`, i => {
            const p = `skies.hazards.${i}`;
            return `${txt('Name', `${p}.name`)}${txt('What it is like', `${p}.desc`)}<div class="mu-row2">${sel('Climate', `${p}.climate`, withCur([...climates, ...Object.keys(w.climates ?? {}).map(c => [c, c] as [string, string])], w.skies?.hazards?.[i]?.climate))}${sel('Season', `${p}.season`, seasons)}</div>
                <div class="mu-field"><span>Only on days of this weather (none: any day)</span>${pairChips(WEATHER_KINDS.map(k => [k.id, `${k.icon} ${k.name}`] as [string, string]), `${p}.weather`, true)}</div>
                ${num('Chance on a day (0 … 1)', `${p}.chance`, 0, 0.01)}<h4>Needs drop faster (×)</h4><div class="mu-row2">${w.statuses.map(st => num(esc(st.name), `${p}.drain.${st.id}`, 0, 0.1)).join('')}</div>
                ${chk('No rest at camp without camping gear', `${p}.blocksCamp`)}${chk('Shuts the shops', `${p}.closes`)}`;
        }, 'hazard')}</section>
    </div>`;
}

// The realm (government, leadership, power, taxes, gods) and its factions.
function tabRealm(w: WorldDef) {
    const places = w.places.filter(p => !p.link).map(p => [p.id, p.name] as [string, string]);
    const maps = w.maps.map(m => [m.id, m.name] as [string, string]);
    const facs = (w.factions ?? []).map(f => [f.id, f.name] as [string, string]);
    const jobs = w.occupations.map(o => [o.id, o.name] as [string, string]);
    const ex = w.cast.examples.map(e => [e.name, e.name] as [string, string]);
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec mu-cw-wide"><h4>The realm</h4>
            ${txt('The country (or kingdom) its cities belong to', 'realm.name', 'Costa Serena')}
            <div class="mu-row2">${sel('Government', 'realm.government', GOVERNMENTS.map(([id, n]) => [id, n] as [string, string]))}${txt('Leadership', 'realm.leadership', 'A single emperor, regional kings, elected leaders…')}</div>
            <div class="mu-row2">${sel('Power affinity', 'realm.power', POWERS.map(([id, n, d]) => [id, `${n}: ${d}`] as [string, string]))}${num('Tax rate (0.1 = 10%; empty: by government)', 'realm.tax', 0, 0.01)}</div>
            <label class="mu-field"><span>What the AI is told about the realm (optional: instead of the sentences made from the above)</span><textarea rows="2" data-input="cw" data-type="opt" data-path="realm.line" data-focus="realm.line">${val('realm.line')}</textarea></label></section>
        <section class="mu-cw-sec"><h4>Pantheon</h4><p class="mu-muted">Optional. With no gods, altars are monuments, faith classes use their secular name and faith attributes are hidden.</p>
        ${master('god', 'realm.pantheon', x => `<b>${esc(x.symbol ?? '')} ${esc(x.name)}</b><small>${esc(x.domain)}</small>`, i => {
            const p = `realm.pantheon.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Symbol', `${p}.symbol`, '☀️')}</div>${txt('Domain', `${p}.domain`, 'war, the sun, the sea…')}
                ${sel('Played by (a character of the world)', `${p}.card`, [['', '(nobody: a distant god)'], ...ex])}`;
        }, 'god', 'No gods: the realm is secular.')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Factions</h4>${master('faction', 'factions', f => `<b>${esc(f.name)}</b><small>${esc(f.kind)}</small>`, i => {
            const p = `factions.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Type', `${p}.kind`, 'guild, order, house, gang, kingdom…')}</div>${area('What it is (told to the AI)', `${p}.desc`, 2)}
                <div class="mu-row2">${sel('Headquarters', `${p}.hq`, [['', '(none)'], ...places])}${sel('Region', `${p}.region`, [['', '(none)'], ...maps])}</div>
                ${csv('Ranks, lowest to highest (the last one leads it)', `${p}.ranks`)}
                <div class="mu-row2">${num('Weekly dues', `${p}.dues`, 0)}${num('Duties a week', `${p}.quota`, 0)}</div>
                <div class="mu-row2">${num('Standing needed to join', `${p}.joinRep`, -100)}${sel('Beats (gains ground on)', `${p}.beats`, [['', '(nobody)'], ...facs])}</div>
                <div class="mu-field"><span>Rivals</span>${pairChips(facs, `${p}.rivals`)}</div><div class="mu-field"><span>Allies</span>${pairChips(facs, `${p}.allies`)}</div>
                <div class="mu-field"><span>Its members (people with these jobs)</span>${pairChips(jobs, `${p}.jobs`)}</div>
                ${chk('Secret (only shown once you have dealings with it)', `${p}.secret`)}`;
        }, 'faction')}</section>
    </div>`;
}

const DAYS: [string, string][] = [['0', 'Monday'], ['1', 'Tuesday'], ['2', 'Wednesday'], ['3', 'Thursday'], ['4', 'Friday'], ['5', 'Saturday'], ['6', 'Sunday']];
// Festivals of the calendar, pets and familiars.
function tabCustoms(w: WorldDef) {
    const acts = w.actions.map(a => [a.id, a.name] as [string, string]);
    const seasons: [string, string][] = [['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']];
    const places = w.places.filter(p => !p.link).map(p => [p.id, p.name] as [string, string]);
    const skills = (w.rpg?.skills ?? []).map(k => [k.id, k.name] as [string, string]);
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec"><h4>Festivals</h4>${master('festival', 'festivals', f => `<b>${esc(f.name)}</b><small>${esc(f.season)} ${f.day}</small>`, i => {
            const p = `festivals.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon', `${p}.icon`, '🎊')}</div>${txt('What it is like (told to the AI)', `${p}.desc`)}
                <div class="mu-row2">${sel('Season', `${p}.season`, seasons)}${num('Day of the season', `${p}.day`, 1)}</div>
                <div class="mu-row2">${num('Lasts (days)', `${p}.days`, 1)}${sel('People gather at', `${p}.place`, [['', '(nowhere in particular)'], ...places])}</div>
                <div class="mu-row2">${num('Prices ×', `${p}.prices`, 0, 0.05)}${num('Mood when you celebrate', `${p}.mood`, 0)}</div>
                <div class="mu-row2">${bounded('Crowd (of 100 people with free time)', `${p}.crowd`, 0, 100)}${flag('Only with adult content on', `${p}.adult`, '', true)}</div>
                <details class="mu-cw-kept" ${(w.festivals ?? [])[i]?.places?.length ? 'open' : ''}><summary>More places it fills · ${(w.festivals ?? [])[i]?.places?.length ?? 0}</summary>${pairChips(placeOpts(w), `${p}.places`, true)}</details>
                ${sel('A custom between people', `${p}.custom.kind`, [['', '(none)'], ['gift', 'People who like you give you something'], ['return', 'The return gift'], ['couples', 'Partners expect a date'], ['family', 'Family and close friends go together'], ['group', 'Friends invite you along']], 'opt')}
                ${(w.festivals ?? [])[i]?.custom ? `<div class="mu-row2">${optTxt('The custom in a sentence (for the AI)', `${p}.custom.text`)}${bounded('Done at (hour; empty: soon after they ask)', `${p}.custom.at`, 0, 24, 0.5)}</div>` : ''}
                ${dressBox(p, (w.festivals ?? [])[i]?.dress?.kind, 'Everyone at its places puts it on during its days (yukata at a summer festival).')}
                ${audienceRows(w, p)}`;
        }, 'festival')}</section>
        <section class="mu-cw-sec"><h4>City events</h4><p class="mu-muted">Shows, matches, fairs: on a weekday, every few weeks, at a place. They are in the calendar and you go if you want.</p>
        ${master('cevent', 'cityEvents', e => `<b>${esc(e.icon ?? '')} ${esc(e.name)}</b><small>${esc(DAYS[e.weekday]?.[1] ?? '')} ${e.from}h</small>`, i => {
            const p = `cityEvents.${i}`;
            const hob: [string, string][] = [['', '(no stage)'], ...(w.hobbies ?? []).map(h => [h.id, h.name] as [string, string])];
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon', `${p}.icon`, '🎉')}</div>${txt('What it is like (told to the AI)', `${p}.desc`)}
                <div class="mu-row2">${sel('Place', `${p}.place`, places)}${sel('Weekday', `${p}.weekday`, DAYS, 'num')}</div>
                <div class="mu-row2">${num('Every (weeks)', `${p}.every`, 1)}${num('Starting on week (0 = the first)', `${p}.week`, 0)}</div>
                <div class="mu-row2">${num('Starts at (hour)', `${p}.from`, 0)}${num('Lasts (hours)', `${p}.hours`, 1)}</div>
                <div class="mu-row2">${num('Ticket (0: free)', `${p}.price`, 0)}${num('Mood when you go', `${p}.mood`, 0)}</div>
                <div class="mu-row2">${num('You stay (minutes)', `${p}.minutes`, 10)}${txt('Button', `${p}.action`, 'Watch the show')}</div>
                ${sel('Or going is a thing to do of its place', `${p}.via`, withCur([['', '(its own button)'], ...w.actions.filter(a => a.place && a.place === (w.cityEvents ?? [])[i]?.place).map(a => [a.id, a.label || a.name || a.id] as [string, string])], (w.cityEvents ?? [])[i]?.via), 'opt')}
                <div class="mu-row2">${num('Crowd (of 100 people with free time)', `${p}.crowd`, 0)}${chk('Outdoors (called off when it rains)', `${p}.outdoor`)}</div>
                <h4>Perform there (a hobby)</h4>
                <div class="mu-row2">${sel('Hobby', `${p}.stage.hobby`, hob)}${num('Level needed', `${p}.stage.level`, 0)}</div>
                <div class="mu-row2">${txt('Button', `${p}.stage.label`, 'Play at the open mic')}${num('Pay', `${p}.stage.pay`, 0)}</div>
                <h4>More of the calendar</h4>
                <div class="mu-field"><span>More weekdays it's on</span>${numChips(DAYS, `${p}.weekdays`)}</div>
                <div class="mu-field"><span>Only in these seasons (none: all year)</span>${pairChips(SEASON_OPTS, `${p}.seasons`, true)}</div>
                <div class="mu-row2">${bounded('Only from day of the season', `${p}.seasonDays.0`, 1, SEASON_DAYS)}${bounded('to day', `${p}.seasonDays.1`, 1, SEASON_DAYS)}</div>
                ${flag('Only with adult content on', `${p}.adult`, '', true)}
                ${audienceRows(w, p)}`;
        }, 'cevent')}</section>
        <section class="mu-cw-sec"><h4>Hobbies</h4><p class="mu-muted">Practice levels them up (to 10): +1 on their rolls every 2 levels, more money each level, and jobs can ask for a level.</p>
        ${master('hobby', 'hobbies', h => `<b>${esc(h.icon ?? '')} ${esc(h.name)}</b><small>${(h.actions ?? []).length} actions</small>`, i => {
            const p = `hobbies.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon', `${p}.icon`, '🎸')}</div>${txt('Description', `${p}.desc`)}
                <div class="mu-field"><span>Actions that train it</span>${pairChips(acts, `${p}.actions`)}</div>
                ${num('Extra pay per level (%)', `${p}.pay`, 0)}`;
        }, 'hobby')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Schools and academies</h4><p class="mu-muted">A ladder of ranks (students first, the head last), tuition, lessons, exams and clubs. Its staff (the people who work at the place) are its faculty.</p>
        ${master('inst', 'institutions', x => `<b>${esc(x.name)}</b><small>${esc(w.places.find(p => p.id === x.place)?.name ?? '')}</small>`, i => {
            const p = `institutions.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${sel('Place', `${p}.place`, places)}</div>${txt('What it is like', `${p}.desc`)}
                ${csv('Ranks, students first, the head last', `${p}.ranks`)}
                <div class="mu-row2">${num('Tuition a week', `${p}.tuition`, 0)}${num('An exam every (days)', `${p}.examEvery`, 1)}</div>
                <div class="mu-row2">${RPG_LOCKED ? '' : sel('Skill it teaches (RPG)', `${p}.skill`, [['', '(none)'], ...skills])}${txt('Trait it teaches (Life-Sim)', `${p}.trait`, 'Smart')}</div>
                ${csv('Clubs (comma separated)', `${p}.clubs`)}
                ${degreeRows(w, p, w.institutions![i])}`;
        }, 'inst')}</section>
        <section class="mu-cw-sec"><h4>Animals (pets and familiars)</h4>${master('pet', 'pets', a => `<b>${esc(a.icon)} ${esc(a.name)}</b><small>${a.price}${a.familiar ? ' · familiar' : ''}</small>`, i => {
            const p = `pets.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon', `${p}.icon`, '🐕')}</div>${txt('Description', `${p}.desc`)}
                <div class="mu-row2">${num('Price', `${p}.price`, 0)}${num('Mood each morning when happy', `${p}.mood`, 0)}</div>
                ${csv('Sold at places whose id, name or tag has (comma separated; empty: any shop)', `${p}.where`)}
                ${chk('Follows you everywhere (else waits at home)', `${p}.follows`)}${RPG_LOCKED ? '' : chk('Familiar (RPG only): helps a skill', `${p}.familiar`)}
                <div class="mu-row2">${sel('Skill it helps', `${p}.skill`, [['', '(none)'], ...skills])}${num('Bonus', `${p}.bonus`, 0)}</div>
                ${chk('A mount (you ride it)', `${p}.mount`)}<div class="mu-row2">${num('Trips take (× the time)', `${p}.speed`, 0.1, 0.05)}${num('Carries (more goods)', `${p}.carry`, 0)}</div>`;
        }, 'pet')}</section>
    </div>`;
}

// The world's RPG: attributes, skills, classes and subclasses, schools of magic, spells, titles.
function tabRpg(w: WorldDef) {
    const r = w.rpg;
    if (!r) return `<div class="mu-cw-grid"><section class="mu-cw-sec mu-cw-wide"><h4>RPG</h4>
        <p class="mu-muted">The RPG mode needs the world's RPG: attributes, skills, classes (with a subclass at level 3 or 5), magic and titles. Start from the medieval one and change what you like, or from nothing.</p>
        <div class="mu-row"><button class="mu-primary" data-act="cw-rpg-preset" data-v="medieval">${icon('sparkles')}<span>Use the medieval RPG</span></button><button class="mu-primary" data-act="cw-rpg-preset" data-v="modern">${icon('sparkles')}<span>Use the martial arts RPG (realistic)</span></button><button class="mu-primary" data-act="cw-rpg-preset" data-v="powers">${icon('sparkles')}<span>Use the superpowers RPG (fantasy)</span></button><button class="mu-ghost" data-act="cw-rpg-empty">${icon('plus')}<span>Start an empty one</span></button></div></section></div>`;
    const attrs = r.attributes.map(a => [a.id, `${a.short} · ${a.name}`] as [string, string]);
    const skills = r.skills.map(k => [k.id, k.name] as [string, string]);
    const schools = r.schools.map(s => [s.id, s.name] as [string, string]);
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec mu-cw-wide"><h4>Numbers</h4>
            <div class="mu-row2">${sel('Hit points grow with', 'rpg.hpAttr', attrs)}${txt(`The resource for ${esc(lexDefault(w, 'spellsNoun'))} is called`, 'rpg.focusName', 'Focus')}</div>
            <div class="mu-row2">${csv('Experience for level 2, 3, 4… (comma separated)', 'rpg.xp')}${num('Hours on the road before making camp', 'rpg.campEvery', 1)}</div></section>
        <section class="mu-cw-sec"><h4>Attributes</h4>${master('rattr', 'rpg.attributes', a => `<b>${esc(a.short)}</b><small>${esc(a.name)}</small>`, i => `<div class="mu-row2">${txt('Name', `rpg.attributes.${i}.name`)}${txt('Short', `rpg.attributes.${i}.short`)}</div>${txt('What it is for', `rpg.attributes.${i}.desc`)}${chk('Faith (hidden while the realm has no gods)', `rpg.attributes.${i}.faith`)}`, 'rattr')}</section>
        <section class="mu-cw-sec"><h4>Skills</h4>${master('rskill', 'rpg.skills', k => `<b>${esc(k.name)}</b><small>${esc(r.attributes.find(a => a.id === k.attr)?.short ?? '')}</small>`, i => `${txt('Name', `rpg.skills.${i}.name`)}${sel('Uses', `rpg.skills.${i}.attr`, attrs)}`, 'rskill')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Classes</h4>${master('rclass', 'rpg.classes', c => `<b>${esc(c.name)}</b><small>d${c.hit}${c.schools?.length ? ' · spells' : ''}</small>`, i => {
            const p = `rpg.classes.${i}`; const c = r.classes[i];
            return `${txt('Name', `${p}.name`)}${area('What it is', `${p}.desc`, 2)}
                <div class="mu-row2">${chk('Faith class', `${p}.faith`)}${txt('Its name with no gods in the realm', `${p}.secular`, 'Healer')}</div>
                <div class="mu-row2">${num('Hit points at level 1', `${p}.hit`, 1)}${sel('Key attribute', `${p}.key`, attrs)}</div>
                <div class="mu-field"><span>Skills to choose from (2 at the start)</span>${pairChips(skills, `${p}.skills`)}</div>
                <div class="mu-field"><span>${esc(lexDefault(w, 'schoolsWord'))} (none: no ${esc(lexDefault(w, 'spellsNoun'))})</span>${pairChips(schools, `${p}.schools`)}</div>
                ${sel('Subclass at level', `${p}.subAt`, [['3', '3'], ['5', '5']], 'num')}
                <h4>In a fight</h4>
                <div class="mu-row2">${num('Armor (added to 10; 5 or more: heavy, covers the back row)', `${p}.armor`, 0)}${txt('Weapon', `${p}.weapon.name`, 'longsword')}</div>
                <div class="mu-row2">${num('Damage dice', `${p}.weapon.dice`, 1)}${num('Sides of each die', `${p}.weapon.sides`, 2)}</div>
                <div class="mu-row2">${sel('Weapon uses', `${p}.weapon.attr`, attrs)}${chk('Ranged (bow, spell): fights from the back row', `${p}.weapon.ranged`)}</div>
                ${sel('Weapon element', `${p}.weapon.element`, ELEMENTS)}
                <div class="mu-row2">${txt('Ability (once a fight)', `${p}.ability.name`, 'Second wind')}${sel('What it does', `${p}.ability.kind`, [['heal', 'Heals (% of hit points)'], ['guard', 'Guards the back row'], ['shield', 'More armor until the next turn'], ['hide', 'Hides: next attack with advantage and extra damage'], ['mark', 'Marks a foe: more damage against it'], ['inspire', 'Inspires allies: bonus to hit (and +2 initiative for the party)'], ['rage', 'Rage: more damage, less armor']])}</div>
                <div class="mu-row2">${num('Amount', `${p}.ability.amount`, 0)}${txt('Ability description', `${p}.ability.desc`)}</div>
                <h4>Subclasses</h4>${c.subclasses.map((s, k) => `<div class="mu-cw-path"><div class="mu-row2">${txt('Name', `${p}.subclasses.${k}.name`)}${txt('What it is', `${p}.subclasses.${k}.desc`)}</div>
                    <div class="mu-row2">${sel('Trained in', `${p}.subclasses.${k}.skill`, [['', '(nothing more)'], ...skills])}${sel('Adds the school', `${p}.subclasses.${k}.school`, [['', '(none)'], ...schools])}</div>
                    <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${p}.subclasses.${k}">${icon('x')}<span>Remove</span></button></div>`).join('')}
                <button class="mu-ghost" data-act="cw-add" data-what="rsub" data-path="${p}.subclasses">${icon('plus')}<span>Add a subclass</span></button>`;
        }, 'rclass')}</section>
        <section class="mu-cw-sec"><h4>${esc(lexDefault(w, 'schoolsWord'))}</h4>${master('rschool', 'rpg.schools', s => `<b>${esc(s.name)}</b>`, i => `${txt('Name', `rpg.schools.${i}.name`)}${txt('What it is', `rpg.schools.${i}.desc`)}`, 'rschool')}</section>
        <section class="mu-cw-sec"><h4>${esc(lexDefault(w, 'spellsNoun').replace(/^./, c => c.toUpperCase()))}</h4>${master('rspell', 'rpg.spells', s => `<b>${esc(s.name)}</b><small>${esc(r.schools.find(x => x.id === s.school)?.name ?? '')} · ${s.level}</small>`, i => {
            const p = `rpg.spells.${i}`; const sp = r.spells[i];
            return `${txt('Name', `${p}.name`)}${area('What it does (told to the AI)', `${p}.desc`, 2)}
                <div class="mu-row2">${sel('School', `${p}.school`, schools)}${num('Level (1 at level 1-2, 2 at 3-4…)', `${p}.level`, 1)}</div>
                ${num(`Cost (${esc(r.focusName ?? 'focus')})`, `${p}.cost`, 0)}
                ${sel('Effect', `${p}.effect.kind`, [['heal', 'Heals (% of hit points)'], ['advantage', 'Advantage on the next check of…'], ['bonus', 'A bonus on the next check'], ['calm', 'Calms the town (tension down)'], ['rumor', 'Reveals a rumor'], ['weather', 'Changes the weather'], ['cleanse', 'Cures afflictions'], ['scene', 'Only told to the AI (or a fight move)']])}
                ${['heal', 'bonus', 'calm'].includes(sp.effect.kind) ? num('Amount', `${p}.effect.amount`, 0) : ''}
                ${['advantage', 'bonus'].includes(sp.effect.kind) ? `<div class="mu-field"><span>Skills (none: any, for a bonus)</span>${pairChips(skills, `${p}.effect.skills`)}</div>` : ''}
                ${sp.effect.kind === 'weather' ? sel('Weather', `${p}.effect.to`, [['rain', 'Rain'], ['clear', 'Clear skies']]) : ''}
                <div class="mu-row2">${sel('In a fight', `${p}.combat`, [['', '(by its school)'], ['damage', 'A blow (damage)'], ['shield', 'A guard (+3 armor)']])}${sel('Element', `${p}.element`, ELEMENTS)}</div>`;
        }, 'rspell')}</section>
        <section class="mu-cw-sec"><h4>Titles</h4>${master('rtitle', 'rpg.titles', t => `<b>${esc(t.name)}</b><small>${esc(t.desc)}</small>`, i => {
            const p = `rpg.titles.${i}`;
            return `${txt('Title', `${p}.name`, 'the Brave')}${txt('How to earn it', `${p}.desc`)}
                <div class="mu-row2">${num('At level', `${p}.when.level`, 1)}${num('With renown', `${p}.when.renown`, 0)}</div>
                <div class="mu-row2">${sel('Or after', `${p}.when.count`, [['', '(nothing)'], ['socialWins', 'social checks won'], ['quests', 'quests finished'], ['camps', 'nights at camp'], ['casts', 'spells cast']])}${num('How many', `${p}.when.n`, 1)}</div>`;
        }, 'rtitle')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Bestiary (foes in fights)</h4>${master('rfoe', 'rpg.bestiary', f => `<b>${esc(f.icon ?? '')} ${esc(f.name)}</b><small>level ${f.level} · ${f.hp} HP${f.ranged ? ' · ranged' : ''}</small>`, i => {
            const p = `rpg.bestiary.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji, shown in fights)', `${p}.icon`, '🐺')}</div>${num('Level (the party takes on foes up to its total level)', `${p}.level`, 1)}${txt('What it is (told to the AI)', `${p}.desc`)}
                <div class="mu-row2">${num('Hit points', `${p}.hp`, 1)}${num('Armor class', `${p}.ac`, 1)}</div>
                <div class="mu-row2">${num('To hit (+)', `${p}.atk`, 0)}${num('Damage bonus', `${p}.bonus`, 0)}</div>
                <div class="mu-row2">${num('Damage dice', `${p}.dice`, 1)}${num('Sides of each die', `${p}.sides`, 2)}</div>
                <div class="mu-row2">${sel('Row', `${p}.row`, [['front', 'Front'], ['back', 'Back']])}${chk('Ranged (reaches the back row)', `${p}.ranged`)}</div>
                ${csv('Where it is met (road, wild, town, tower; boss for bosses… comma separated)', `${p}.tags`)}
                <div class="mu-row2">${sel('Element', `${p}.element`, ELEMENTS)}${sel('Its blows can cause', `${p}.inflict.kind`, [['', '(nothing)'], ['poison', 'Poison'], ['burn', 'Burn'], ['blind', 'Blindness'], ['silence', 'Silence'], ['curse', 'Curse'], ['slow', 'Slow']])}</div>
                <div class="mu-row2">${num('Chance (0 … 1)', `${p}.inflict.chance`, 0, 0.05)}${num('For (turns)', `${p}.inflict.turns`, 1)}</div>`;
        }, 'rfoe')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Talent trees</h4><p class="mu-muted">A point per level after the first. A tier opens every 3 levels (tier 2 at level 4, tier 3 at 7…). Players can respec any time.</p>
        ${master('rtal', 'rpg.talents', t => `<b>${esc(t.name)}</b><small>tier ${t.tier}${t.cls ? ` · ${esc(r.classes.find(c => c.id === t.cls)?.name ?? '')}` : ''}</small>`, i => {
            const p = `rpg.talents.${i}`; const t = r.talents![i];
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('What it does', `${p}.desc`)}</div>
                <div class="mu-row2">${sel('Class', `${p}.cls`, [['', '(any class)'], ...r.classes.map(c => [c.id, c.name] as [string, string])])}${num('Tier', `${p}.tier`, 1)}</div>
                <div class="mu-field"><span>Needs first</span>${pairChips((r.talents ?? []).filter(x => x.id !== t.id).map(x => [x.id, x.name] as [string, string]), `${p}.requires`)}</div>
                <div class="mu-row2">${sel('Effect', `${p}.effect.kind`, [['hp', 'Hit points'], ['focus', 'Focus'], ['skill', 'A skill'], ['attack', 'To hit'], ['armor', 'Armor'], ['damage', 'Damage'], ['initiative', 'Initiative'], ['camp', 'Nights at camp']])}${num('Amount', `${p}.effect.amount`, 0)}</div>
                ${t.effect.kind === 'skill' ? sel('Skill', `${p}.effect.skill`, skills) : ''}`;
        }, 'rtal')}</section>
        <section class="mu-cw-sec"><h4>Sellswords</h4>${csv('Names (comma separated)', 'rpg.mercNames')}${num('Daily wage per level', 'rpg.mercWage', 0)}
            <small class="mu-muted">Hired at a tavern, an inn or barracks. Not people of the world (no card): paid daily, they leave unpaid and die if they fall.</small></section>
    </div>`;
}

// Career branches: at a rank (3, 6, 9…) the player chooses a path, and its ranks come next.
function branchEditor(w: WorldDef, o: WorldDef['occupations'][number], p: string) {
    const list = o.branches ?? [];
    const first = [...list].sort((a, b) => a.at - b.at)[0];
    const earlier = (at: number) => list.filter(b => b.at < at).flatMap(b => b.options.map(x => [x.id, x.name] as [string, string]));
    return `<h4>Career paths</h4>
        <p class="mu-muted">At some ranks (3, 6, 9 in the built-in careers) the player chooses a path; its ranks come next.${first && o.ranks.length > first.at ? ` Ranks after rank ${first.at} above are not used: the paths replace them.` : ''}</p>
        ${list.map((b, bi) => `<section class="mu-cw-branch"><div class="mu-row mu-cw-inline">${num('Choose at rank', `${p}.branches.${bi}.at`, 1)}<span class="mu-cw-spacer"></span>
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${p}.branches.${bi}" title="Remove these paths">${icon('trash')}</button></div>
            ${b.options.map((x, k) => { const q = `${p}.branches.${bi}.options.${k}`; return `<div class="mu-cw-path">
                <div class="mu-row2">${txt('Path', `${q}.name`)}${txt('What it is', `${q}.desc`)}</div>
                ${x.ranks.map((_r, ri) => `<div class="mu-row mu-cw-inline">${txt('Rank', `${q}.ranks.${ri}.name`)}${num(x.freelance ? `Retainer (${esc(w.currency.symbol)} a week)` : `Pay (${esc(w.currency.symbol)}/h)`, `${q}.ranks.${ri}.pay`)}${num('Time to reach it (relative)', `${q}.promote.${ri}`, 1)}
                    ${bounded('Days a week (empty: the schedule\'s)', `${q}.ranks.${ri}.days`, 1, 7)}
                    <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${q}.ranks.${ri}" title="Remove">${icon('x')}</button></div>${rankMore(w, `${q}.ranks.${ri}`, x.ranks[ri])}`).join('')}
                <button class="mu-ghost" data-act="cw-add" data-what="rank" data-path="${q}.ranks">${icon('plus')}<span>Add a rank</span></button>
                <div class="mu-field"><span>Traits that help on this path</span>${chips(traitOptions(w), `${q}.likes`)}</div>
                ${earlier(b.at).length ? `<div class="mu-field"><span>Only after (empty: after any)</span>${pairChips(earlier(b.at), `${q}.after`)}</div>` : ''}
                <div class="mu-row2">${flag('Only with adult content on', `${q}.adult`, '', true)}${bounded('Pace (its ranks take this many times as long: 0.1–4)', `${q}.pace`, 0.1, 4, 0.1)}</div>
                ${systemOn(w, 'photography') || x.freelance ? flag('Freelance (no shifts; rank pay is a weekly retainer)', `${q}.freelance`, 'Paid by the brief: a week with a delivery also pays its rank\'s retainer, and each delivery counts as a shift toward promotion.') : ''}
                ${words('Kinds of job on this path (tags, comma separated)', `${q}.tags`, 'On top of the job\'s own: effects aim at them (adult-stage).', 'adult-stage')}
                <span class="mu-cw-sub">Taken only with (one of these is enough; none: anyone)</span>
                ${hireRows(q, x)}
                ${x.hire !== undefined ? optTxt('Why it is closed, as the player reads it (empty: the game\'s line)', `${q}.closed`, 'Invite only: someone in the business has to bring you in.') : ''}
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('x')}<span>Remove this path</span></button></div>`; }).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="boption" data-path="${p}.branches.${bi}.options">${icon('plus')}<span>Add a path</span></button></section>`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="branch" data-path="${p}.branches">${icon('plus')}<span>Add a choice of paths</span></button>`;
}

// What a bill or a broken thing can stop at home: the world's home actions.
const homeActionOpts = (w: WorldDef): [string, string][] => w.actions.filter(a => a.home).map(a => [a.id, a.label || a.name] as [string, string]);
// Chips over numbers (weekdays 0–6): the picked ones are kept as numbers; none picked leaves nothing.
const numChips = (opts: [string, string][], p: string) => { const on: number[] = getPath(p) ?? []; return `<div class="mu-chips">${opts.map(([v, l]) => `<button class="mu-chip ${on.includes(Number(v)) ? 'is-on' : ''}" data-act="cw-chip" data-path="${esc(p)}" data-v="${esc(v)}" data-num="1" data-drop="1">${esc(l)}</button>`).join('')}</div>`; };
export const pairChips = (opts: [string, string][], p: string, drop = false) => { const on: string[] = getPath(p) ?? []; return `<div class="mu-chips">${opts.map(([v, l]) => `<button class="mu-chip ${on.includes(v) ? 'is-on' : ''}" data-act="cw-chip" data-path="${esc(p)}" data-v="${esc(v)}" ${drop ? 'data-drop="1"' : ''}>${esc(l)}</button>`).join('')}</div>`; };
// A world made before free expenses gets its water and power written out, so they can be edited like any other.
function ensureExpenses(w: WorldDef) {
    if (w.homes.expenses) return;
    w.homes.expenses = DEFAULT_EXPENSES.map(e => ({ ...e, blocks: [...(e.blocks ?? [])], name: lex(w, `bill_${e.id}`) }));
    for (const k of Object.values(w.homes.kinds)) { const b = k.bills as Record<string, number> | undefined; if (b && b.firewood !== undefined && b.power === undefined) { b.power = b.firewood; delete b.firewood; } }
}

// What a course's length means in days, as the game counts it (sim/courses.ts, spanOf): a share of a year of four
// seasons, 14 days each unless a game changes it (World → Rules), shortened by the work rules' career speed. Shown for
// Realistic and for this world's default work rules.
const SEASON_DAYS = 14;
const spanAt = (length: number, speed: number) => Math.max(1, Math.round((4 * SEASON_DAYS * length) / Math.max(0.05, speed)));
const defaultRules = (w: WorldDef) => WORK_PRESETS.find(x => x.id === worldPreset(w)) ?? WORK_PRESETS[0];
const courseDays = (w: WorldDef, c: any) => (Number(c?.length) > 0 ? spanAt(Number(c.length), defaultRules(w).rules.speed) : Math.max(1, Math.round(Number(c?.days) || 1)));
// Paid each season: when it says so, else when it lasts longer than a season (sim/courses.ts, perSeason).
const seasonal = (w: WorldDef, c: any) => (typeof c?.perSeason === 'boolean' ? c.perSeason : courseDays(w, c) > SEASON_DAYS);
function lengthNote(w: WorldDef, c: any): string {
    if (!c) return '';
    const len = Number(c.length);
    if (!(len > 0)) return esc(`No length: it lasts ${courseDays(w, c)} days. A length (a share of a year) follows the season length and the work rules, as careers do.`);
    const def = defaultRules(w); const real = spanAt(len, 1);
    const days = def.id === 'realistic' ? `About ${real} days with ${SEASON_DAYS}-day seasons (Realistic work rules, this world's default)`
        : `About ${real} days with ${SEASON_DAYS}-day seasons and Realistic work rules; ${spanAt(len, def.rules.speed)} with ${def.name} (this world's default)`;
    return esc(`${days}. Its classes: the days its schedule meets in that time; without a schedule, five a week (about ${Math.round(courseDays(w, c) * 5 / 7)}).`);
}
// Lines that say what a number means, drawn again as it is typed without drawing the form again.
const NOTES: Record<string, (i: number) => string> = { clen: i => lengthNote(W(), ((W().catalogs as any).courses ?? [])[i]) };
function refreshNotes() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll<HTMLElement>('.mu-creator-ed [data-cw-note]').forEach(el => { const f = NOTES[el.dataset.cwNote ?? '']; if (f) el.innerHTML = f(Number(el.dataset.i)); });
}
const AID_KINDS: [string, string][] = [['employer', 'An employer (sponsorship)'], ['merit', 'A school (merit scholarship)'], ['public', 'The government (public benefit)']];

// Courses: what each teaches (skill levels in a world with skills, traits in one without), how long it takes, where
// and when its classes are, what it asks first, what it costs and who may help pay. A course is also a credential:
// jobs that require it are linked here. Traits drive the bonuses of worlds without skills, so those links are written
// where the engine reads them: a job it favors (the course's traits in occupation.likes: faster promotions), a roll it
// improves (its traits in the action's roll).
// A school's degrees (sim/degrees.ts): terms of a season, modules (courses marked with the degree, in Courses) chosen
// each term, tuition a term and its aid, what the finals roll, the work cap while studying, the jobs a distinguished
// degree starts a rank up.
const degreeOpts = (w: WorldDef): [string, string][] => (w.institutions ?? []).flatMap(i => (i.degrees ?? []).map(d => [d.id, d.name] as [string, string]));
function degreeRows(w: WorldDef, p: string, inst: any): string {
    const jobs = w.occupations.map(o => [o.id, o.name] as [string, string]);
    const mods = (id: string) => (((w.catalogs as any).courses ?? []) as any[]).filter(c => c.degree === id);
    return `<h4>Degrees</h4><p class="mu-muted">A degree takes a few of its modules each term (a term is a season); each module is a course marked with the degree (in Courses). A school with degrees has no ladder to join.</p>
        ${((inst.degrees ?? []) as any[]).map((d, k) => { const q = `${p}.degrees.${k}`, m = mods(d.id); return `<div class="mu-cw-path">
            <div class="mu-row mu-cw-inline">${idTag(d.id)}<small class="mu-muted">${m.length} module${m.length === 1 ? '' : 's'}, ${m.filter(c => c.core).length} required</small></div>
            ${txt('Name', `${q}.name`, 'Economics')}${area('What it is', `${q}.desc`, 2)}
            <div class="mu-row2">${bounded('Terms (1–12; empty: 4)', `${q}.terms`, 1, 12)}${num('Modules to pass (empty: terms × the least a term)', `${q}.credits`, 1)}</div>
            <div class="mu-row2">${bounded('Modules a term, at least', `${q}.perTerm.0`, 1, 6)}${bounded('Modules a term, at most', `${q}.perTerm.1`, 1, 6)}</div>
            <div class="mu-row2">${bounded('Least GPA a term (0–4; empty: 2)', `${q}.minGpa`, 0, 4, 0.1)}${num(`Tuition a term (${esc(w.currency.symbol)})`, `${q}.tuition`)}</div>
            ${bounded('Shifts a week a student may work (1–7; empty: 3)', `${q}.workCap`, 1, 7)}
            <div class="mu-field"><span>Skills the finals use (a module's own skills first)</span>${pairChips(skillOpts(w), `${q}.skills`)}</div>
            <div class="mu-field"><span>With distinction (GPA 3.5+), a rank up in these jobs</span>${pairChips(jobs, `${q}.gives.jobs`)}</div>
            <span class="mu-cw-sub">Help with the tuition (the best one counts)</span>
            ${((d.aid ?? []) as any[]).map((ad, j) => { const a = `${q}.aid.${j}`; return `<div class="mu-cw-path">
                <div class="mu-row2">${txt('Name', `${a}.name`, 'Merit scholarship')}${sel('Who pays', `${a}.kind`, AID_KINDS)}</div>
                <div class="mu-row2">${bounded('Share (0.5: half)', `${a}.share`, 0, 1, 0.05)}${sel('When it pays', `${a}.pays`, [['', 'As usual (merit, employer: off the fee; public: back at the end)'], ['enroll', 'Off the fee'], ['finish', 'Back when you graduate']], 'opt')}</div>
                ${cond('Who qualifies (a condition)', `${a}.when`, 'skill: logic 4')}
                <div class="mu-row2">${ad.jobless ? '' : num('Only after holding a job for (seasons)', `${a}.held`, 0)}${ad.held ? '' : chk('Only while out of work', `${a}.jobless`)}</div>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(a)}">${icon('x')}<span>Remove this aid</span></button></div>`; }).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="aid" data-path="${esc(`${q}.aid`)}">${icon('plus')}<span>Add aid</span></button>
            <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('x')}<span>Remove this degree</span></button></div>`; }).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="degree" data-path="${esc(`${p}.degrees`)}">${icon('plus')}<span>Add a degree</span></button>`;
}
function tabCourses(w: WorldDef) {
    const list = ((w.catalogs as any).courses ?? []) as any[];
    const rolls = w.actions.filter(a => a.roll);
    const skilled = !!skillOpts(w).length;
    return `<section class="mu-cw-sec"><h4>Courses</h4>
        <p class="mu-muted">${skilled ? 'Players enroll, pay and go to its classes (at its place, or at home or where a place is tagged "study"). Each class teaches a little of its skills, and finishing it gives at least their levels. A finished course is a credential jobs and ranks can ask for.'
            : 'Players pay once, then study a little each day (at home or where a place is tagged "study"). When they finish, they learn the course\'s traits for good.'}</p>
        ${master('courses', 'catalogs.courses', c => `<b>${esc(c.icon ?? '')} ${esc(c.name)}</b><small>${esc(courseDays(w, c))} days · ${esc(money(w, c.cost ?? 0))}${seasonal(w, c) ? ' a season' : ''}${c.retired ? ' · retired' : ''}${c.adult ? ' · adult' : ''}</small>`, i => {
            const p = `catalogs.courses.${i}`; const c = list[i]; const g: string[] = c.grants ?? [];
            const has = (l: string[] | undefined) => g.length > 0 && g.every(t => (l ?? []).includes(t));
            const rel = (kind: string, id: string, on: boolean, label: string) => `<button class="mu-chip ${on ? 'is-on' : ''}" data-act="cw-crel" data-kind="${esc(kind)}" data-id="${esc(id)}" data-i="${esc(i)}" ${kind !== 'req' && !g.length ? 'aria-disabled="true" title="Give the course a trait to teach first"' : ''}>${esc(label)}</button>`;
            const taught = Object.entries((c.skills ?? {}) as Record<string, number>);
            const free = skillOpts(w).filter(([id]) => !taught.some(([s]) => s === id));
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji)', `${p}.icon`, '📚')}</div>
                <div class="mu-row2">${txt('Area', `${p}.area`, 'Health')}${num(`${seasonal(w, c) ? 'Fee each season' : 'Price'} (${esc(w.currency.symbol)})`, `${p}.cost`)}</div>
                ${area('Description', `${p}.desc`, 2)}
                ${skilled || taught.length ? `<h4>Skills it teaches</h4>
                    ${taught.map(([s]) => `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Skill</span><select data-input="cw-cskill" data-i="${esc(i)}" data-from="${esc(s)}">${[...skillOpts(w).filter(([id]) => id === s || free.some(([f]) => f === id)), ...(skillOpts(w).some(([id]) => id === s) ? [] : [[s, s] as [string, string]])].map(([id, n]) => `<option value="${esc(id)}" ${id === s ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
                        ${bounded('Level at the end (1–10)', `${p}.skills.${s}`, 1, 10)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.skills.${s}`)}" title="Remove">${icon('x')}</button></div>`).join('')}
                    ${free.length ? `<button class="mu-ghost" data-act="cw-add" data-what="cskill" data-i="${esc(i)}">${icon('plus')}<span>Add a skill</span></button>` : ''}` : ''}
                ${csv(skilled ? 'Also teaches these traits (optional)' : 'Teaches these traits', `${p}.grants`, 'Separated by commas. A trait can be new; it helps wherever it is asked for.')}
                ${traitOptions(w).length ? `<small class="mu-muted">Traits of this world: ${esc(traitOptions(w).join(', '))}</small>` : ''}
                <h4>How long</h4>
                <div class="mu-row2">${num('Length (a share of a game year: 0.25 is a season)', `${p}.length`, 0, 0.05)}${num('Days (when it has no length)', `${p}.days`, 1)}</div>
                <small class="mu-muted" data-cw-note="clen" data-i="${esc(i)}">${lengthNote(w, c)}</small>
                <h4>Where and when</h4>
                ${sel('Taught at', `${p}.at`, placeOpts(w, '(anywhere you can study: home or a place tagged "study")'), 'opt')}
                ${cond('Schedule (when its classes are)', `${p}.when`, 'weekday: tue or thu; clock: 19:00-21:00', 'Empty: any five days a week, one class a day at most. The words of conditions (weekday, clock…), as in Things to do.')}
                <h4>Enrolling and paying</h4>
                ${cond('It asks first (a condition)', `${p}.needs`, 'skill: japanese 4', 'Empty: anyone can enroll. A finished course: course: its id.')}
                ${sel('The fee is paid', `${p}.perSeason`, [['', 'By its length (each season when it lasts longer than one)'], ['true', 'Every season while you take it'], ['false', 'Once, when you enroll']], 'tri')}
                ${chk('Retired', `${p}.retired`, 'No longer offered. A game taking it can finish it, and jobs still accept it. A course is never removed once games may have taken it.')}
                ${flag('Only with adult content on', `${p}.adult`, "Otherwise not offered, no aid and no boss's message; one being taken waits.", true)}
                ${degreeOpts(w).length || c.degree ? `<h4>Part of a degree</h4>
                ${sel('A module of', `${p}.degree`, withCur([['', '(none: a course of its own)'], ...degreeOpts(w)], c.degree), 'opt')}
                ${c.degree ? `<small class="mu-muted">Taken only through the degree, for one term (its classes run to the term's end), graded A–F; no fee (the degree's tuition), not in the courses list.</small>
                <div class="mu-row2">${num('Offered from term', `${p}.term`, 1)}${bounded('Coursework a week (hours; empty: 3)', `${p}.study`, 0, 20)}</div>
                ${chk('Required to graduate', `${p}.core`)}` : ''}` : ''}
                <h4>Help paying (aid)</h4><p class="mu-muted">Only the best one a player qualifies for counts.</p>
                ${((c.aid ?? []) as any[]).map((ad, k) => { const q = `${p}.aid.${k}`; return `<div class="mu-cw-path">
                    <div class="mu-row2">${txt('Name', `${q}.name`, 'Hospital scholarship')}${sel('Who pays', `${q}.kind`, AID_KINDS)}</div>
                    <div class="mu-row2">${bounded('Share of the fee (0.5: half, 1: all)', `${q}.share`, 0, 1, 0.05)}${sel('When it pays', `${q}.pays`, [['', 'As usual (employer and merit: at enrollment; public: at the end)'], ['enroll', 'Off the fee when you enroll'], ['finish', 'Back when you finish']], 'opt')}</div>
                    ${cond('Who qualifies (a condition)', `${q}.when`, 'job: nurse; perf: 70')}
                    <div class="mu-row2">${ad.jobless ? '' : num('Only after holding a job for (seasons)', `${q}.held`, 0)}${ad.held ? '' : chk('Only while out of work', `${q}.jobless`)}</div>
                    ${chk('Stay a season after finishing', `${q}.stay`, 'Leaving that job before then pays back the share of the season left.')}
                    <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('x')}<span>Remove this aid</span></button></div>`; }).join('')}
                <button class="mu-ghost" data-act="cw-add" data-what="aid" data-path="${esc(`${p}.aid`)}">${icon('plus')}<span>Add aid</span></button>
                <h4>Required for these jobs</h4><div class="mu-chips">${w.occupations.map(o => rel('req', o.id, ((o as any).courses ?? []).includes(c.id), o.name)).join('') || '<small class="mu-muted">No jobs yet.</small>'}</div>
                ${skilled && !g.length ? '' : `<h4>Helps in these jobs (faster promotions)</h4><div class="mu-chips">${w.occupations.map(o => rel('job', o.id, has(o.likes), o.name)).join('') || '<small class="mu-muted">No jobs yet.</small>'}</div>
                <h4>Improves these skills (+2 on their roll)</h4><div class="mu-chips">${rolls.map(a => rel('act', a.id, has(a.roll?.traits), a.label || a.name)).join('') || '<small class="mu-muted">No things to do with a roll yet (Things to do → a roll).</small>'}</div>`}`;
        }, 'course', 'No courses yet.')}</section>`;
}

// The shop (sim/shop.ts): what the world sells, online or at its places, in the engine's fixed categories. A vehicle
// shortens trips (a car drives after the last train), a good bed lifts the mood each morning, a service lasts some days,
// stock holds some uses, a gift to give is a keepsake, small effects stay inside the shop's limits, and an item can
// unlock things to do (Things to do → "Only if the player owns", or an `owns:` condition). The list filters by category.
function tabShop(w: WorldDef) {
    const list = ((w.catalogs as any).shop ?? []) as ShopItem[];
    const f = SHOP_CATS.some(c => c.id === CW.sel.shopCat) ? String(CW.sel.shopCat) : '';
    const count = (c: string) => list.filter(it => catOf(it) === c).length;
    const filter = `<label class="mu-field"><span>Show</span><select data-input="cw-shopcat">${[['', `Every category · ${list.length}`] as Opt, ...SHOP_CATS.map(c => [c.id, `${c.name}${c.adult && c.id !== 'adult' ? ' (adult)' : ''} · ${count(c.id)}`] as Opt)]
        .map(([v, l]) => `<option value="${esc(v)}" ${v === f ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    return `<section class="mu-cw-sec"><h4>Shop</h4>
        <p class="mu-muted">What the world sells: online in the phone's Shop app, or at its places while they're open. Things are kept for good, or bought again (a service for some days, stock for some uses, a gift to give). Nothing is sold back, and nothing costs anything weekly.</p>${filter}
        ${master('shop', 'catalogs.shop', (it: ShopItem) => `<b>${esc(it.icon ?? '')} ${esc(it.name)}</b><small>${esc(money(w, Number(it.price) || 0))}${f ? '' : ` · ${esc(shopCat(it).name)}`}${isAdultItem(it) ? ' · adult' : ''}</small>`,
            i => itemForm(`catalogs.shop.${i}`, list[i]), 'item', f ? 'Nothing in this category.' : 'Nothing for sale.', f ? (it: ShopItem) => catOf(it) === f : undefined)}</section>${keepsakesEditor(w)}`;
}
/* ---------- photography: the photo gigs (plans/photographer.md, session E) ---------- */

// The words the forms use for the format's values (core/photo.ts holds the values themselves).
const CLIENT_KIND_NAMES: Record<string, string> = { magazine: 'A magazine', wedding: 'Weddings', event: 'Events', portrait: 'Portraits', small: 'Small jobs (the small board)' };
const PHOTO_KIND_NAMES: Record<string, string> = { magazine: 'Magazine', wedding: 'Wedding', event: 'Event', portrait: 'Portrait', stock: 'Stock' };
const GEAR_NAMES: Record<string, string> = { camera: 'A camera', lens: 'A lens', flash: 'A flash', drone: 'A drone', housing: 'An underwater housing', rig: 'A light rig (studio)', cyc: 'A cyclorama wall (studio)', dressing: 'A dressing room (studio)', desk: 'A retouching desk', darkroom: 'A darkroom' };
const CAMERA_NAMES: Record<string, string> = { '': 'Free: any photo', ask: 'Asks first: yes as a friend, half the time as an acquaintance', work: 'Work only: never an adult brief', noface: 'Not the face: only from behind', never: 'Never in a photo' };
const RUNG_NAMES = ['', 'a phone', 'a compact', 'film', 'mirrorless', 'full frame'];
const BOOK_KIND_NAMES: Record<string, string> = { city: 'The city (photos with nobody in them)', person: 'A person', season: 'A season' };
const STUDIO_NEEDS: Opt[] = [['', 'No studio'], ['true', 'A photo studio (any)'], ['cyc', 'A studio with a cyclorama wall'], ['dressing', 'A studio with a dressing room']];
const rungOpts = (none: string): Opt[] => [['', none], ...[1, 2, 3, 4, 5].map(n => [String(n), `${n} · ${RUNG_NAMES[n]}`] as Opt)];
const gearOpts = (): Opt[] => GEAR_KINDS.map(k => [k, GEAR_NAMES[k] ?? k] as Opt);
const clientOpts = (w: WorldDef): Opt[] => (w.photo?.clients ?? []).map(c => [c.id, `${c.icon ?? ''} ${c.name}`.trim()] as Opt);
const bookOpts = (w: WorldDef): Opt[] => (w.photo?.books ?? []).map(b => [b.id, b.name] as Opt);
const studioOpts = (w: WorldDef): Opt[] => (w.homes.studios ?? []).map(z => [z.id, z.name] as Opt);
// The paths a brief can be mostly offered in: every career path of the world (the photo job's first).
const pathOpts = (w: WorldDef): Opt[] => [...w.occupations].sort((a, b) => (a.id === w.photo?.job ? 0 : 1) - (b.id === w.photo?.job ? 0 : 1))
    .flatMap(o => (o.branches ?? []).flatMap(b => b.options.map(x => [x.id, `${o.name}: ${x.name}${x.freelance ? ' (freelance)' : ''}`] as Opt)));
// A select whose options are written here (the studio a brief needs, how a client becomes a contact): `act` handles it.
const selAct = (label: string, act: string, p: string, opts: Opt[], on: string) => `<label class="mu-field"><span>${label}</span><select data-input="${act}" data-path="${esc(p)}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === on ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
// Places as chips under their maps, with "any photo studio" first (a brief's places); one picked that isn't a place stays shown, to take off.
function shotAt(w: WorldDef, p: string) {
    const on: string[] = getPath(p) ?? []; const ok = realPlaces(w);
    const chip = (v: string, l: string, adult = false) => `<button class="mu-chip ${on.includes(v) ? 'is-on' : ''}" data-act="cw-chip" data-path="${esc(p)}" data-v="${esc(v)}" data-drop="1">${esc(l)}${adult ? ` ${ADULT}` : ''}</button>`;
    const groups = w.maps.map(m => [m.name, ok.filter(x => x.map === m.id)] as const).filter(([, l]) => l.length);
    const loose = ok.filter(x => !w.maps.some(m => m.id === x.map)), stray = on.filter(id => id !== ANY_STUDIO && !ok.some(x => x.id === id));
    return `<div class="mu-chips">${chip(ANY_STUDIO, 'Any photo studio (yours, or the hourly one)')}</div>
        ${groups.map(([name, l]) => `<span class="mu-cw-sub">${esc(name)}</span><div class="mu-chips">${l.map(x => chip(x.id, x.name, !!x.adult)).join('')}</div>`).join('')}
        ${loose.length ? `<div class="mu-chips">${loose.map(x => chip(x.id, x.name, !!x.adult)).join('')}</div>` : ''}
        ${stray.length ? `<span class="mu-cw-sub">Not a place of this world (dropped when it loads)</span><div class="mu-chips">${stray.map(id => chip(id, id)).join('')}</div>` : ''}`;
}
// The rules: reputation in words, the two boards, the job they belong to, its mentor, the publisher, photo keepsakes, where
// weddings are shot, and the studio rented by the hour (with the plain one used when it isn't open to you).
function photoRules(w: WorldDef) {
    const P = w.photo!, cur = esc(w.currency.symbol), r = P.rental;
    const places = (cur2: unknown) => withCur(placeOpts(w), cur2);
    return `<section class="mu-cw-sec mu-cw-wide"><div class="mu-row mu-cw-inline"><h4>Photography</h4><span class="mu-cw-spacer"></span><button class="mu-ghost mu-danger-text" data-act="cw-photo-off">${icon('trash')}<span>Remove the photo gigs</span></button></div>
        <p class="mu-muted">Anyone with a camera gets the small board of photo gigs in the Lens app; the job's studio ranks and its freelance paths get the full board. Briefs are shot, edited and delivered for stars, pay and reputation; a photographer with a name is offered photobooks.</p>
        ${systemOn(w, 'photography') ? '' : '<p class="mu-warn">The Photography system is off in this world (Features): none of this plays.</p>'}
        <span class="mu-cw-sub">Reputation in words (each from its number up)</span>
        ${(P.words ?? []).map((_x, k) => `<div class="mu-row mu-cw-inline">${bounded('From (0–100)', `photo.words.${k}.at`, 0, 100)}${txt('In words', `photo.words.${k}.text`, 'in demand')}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="photo.words.${k}" title="Remove">${icon('x')}</button></div>`).join('') || '<small class="mu-muted">None: the game\'s own (unknown, getting noticed, in demand, a name).</small>'}
        ${addBtn('pword', 'photo.words', 'Add a step')}
        <div class="mu-row2">${bounded(`The small board: gigs at once (1–8; empty: ${SMALL_BOARD.size})`, 'photo.small.size', 1, 8)}${bounded(`…a new one every (days, 1–28; empty: ${SMALL_BOARD.every})`, 'photo.small.every', 1, 28)}</div>
        <div class="mu-row2">${bounded(`…raising reputation up to (0–100; empty: ${SMALL_BOARD.cap})`, 'photo.small.cap', 0, 100)}<span></span></div>
        <div class="mu-row2">${bounded(`The full board: briefs at once, going freelance (1–8; empty: ${FULL_BOARD.min})`, 'photo.full.min', 1, 8)}${bounded(`…at the top freelance rank (1–8; empty: ${FULL_BOARD.max})`, 'photo.full.max', 1, 8)}</div>
        <div class="mu-row2">${sel('The job these rules belong to (its ranks give the full board)', 'photo.job', withCur([['', '(none: the small board only)'], ...jobOpts(w)], P.job), 'opt')}${sel('Photobooks published by', 'photo.publisher', withCur([['', '(none: from the third freelance rank only)'], ...clientOpts(w)], P.publisher), 'opt')}</div>
        <div class="mu-row2">${sel("The job's mentor", 'photo.mentor', withCur([['', '(none: going freelance always has the blessing)'], ...peopleOpts(w)], P.mentor), 'opt')}${cond('…going freelance has their blessing once this held (and they\'re a friend)', 'photo.leaving', 'knows: erika_mizu; job: photographer; rank: 3')}</div>
        <details class="mu-cw-kept" ${P.keepsakes?.length ? 'open' : ''}><summary>Keepsakes shown as photos · ${esc(P.keepsakes?.length ?? 0)}</summary><small class="mu-muted">Besides every keepsake of the kind photo.</small>${pickChips(keepsakeOpts(w), 'photo.keepsakes')}</details>
        <details class="mu-cw-kept" ${P.weddingAt?.length ? 'open' : ''}><summary>Where weddings are shot · ${esc(P.weddingAt?.length ?? 0)}</summary><small class="mu-muted">The first open on the day; none: no wedding offers.</small>${pickChips(placeOpts(w), 'photo.weddingAt')}</details>
        ${r ? `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><span class="mu-cw-sub">The studio rented by the hour (two hours at a time)</span><span class="mu-cw-spacer"></span><button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="photo.rental" title="Remove">${icon('x')}</button></div>
            <div class="mu-row2">${sel('At', 'photo.rental.at', places(r.at))}${num(`Price an hour (${cur})`, 'photo.rental.price')}</div>
            ${cond('Open to you while (empty: always)', 'photo.rental.when', 'freelance: not fallout')}
            ${r.fallback ? `<div class="mu-row2">${sel('Otherwise the plain one, at', 'photo.rental.fallback.at', places(r.fallback.at))}${num(`Its price an hour (${cur})`, 'photo.rental.fallback.price')}</div>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="photo.rental.fallback">${icon('x')}<span>No plain studio</span></button>`
            : addBtn('prentalfb', 'photo.rental.fallback', 'Add a plain studio for when it isn\'t open to you')}</div>`
        : addBtn('prental', 'photo.rental', 'Add a studio rented by the hour')}</section>`;
}
// A client: who a brief is for, the reputation it asks before offering anything, how it becomes a contact, its rate.
function clientForm(w: WorldDef, i: number) {
    const p = `photo.clients.${i}`, c = w.photo?.clients[i]; if (!c) return '';
    const mode = c.contact === undefined ? '' : c.contact === 'job' || c.contact === 'always' ? c.contact : 'when';
    const n = (w.photo?.briefs ?? []).filter(b => b.client === c.id).length;
    const warn: string[] = [];
    if (!n) warn.push('No brief is for this client yet.');
    if (c.kind === 'small' && mode !== 'always') warn.push('A small client is a contact from the start on the small board: pick "From the start".');
    return `<div class="mu-row mu-cw-inline">${idTag(c.id)}${w.photo?.publisher === c.id ? '<small class="mu-muted">Publishes the photobooks</small>' : ''}</div>
        <div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji)', `${p}.icon`, '📰')}</div>
        ${optArea('What it is (for the AI and the app)', `${p}.desc`, 2, 'a monthly city magazine, all back pages and long walks')}
        <div class="mu-row2">${sel('Kind', `${p}.kind`, withCur(CLIENT_KINDS.map(k => [k, CLIENT_KIND_NAMES[k] ?? k] as Opt), c.kind))}${bounded('Reputation it asks before offering anything (0–100)', `${p}.floor`, 0, 100)}</div>
        <div class="mu-row2">${selAct('It becomes a contact', 'cw-pcontact', `${p}.contact`, [['', 'Never'], ['job', 'The first delivery for it while you hold the job'], ['always', 'From the start'], ['when', 'Once a condition holds (then for good)']], mode)}${bounded('Its pay × (0.1–3; empty: 1)', `${p}.pay`, 0.1, 3, 0.05)}</div>
        ${mode === 'when' ? cond('A contact once this holds', `${p}.contact`, 'museum: open') : ''}
        ${flag('Only with adult content on', `${p}.adult`, '', true)}
        <p class="mu-muted">Briefs for it: ${esc(n)}.</p>
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// Who a brief is shot of: a person by name (their own rule in front of a camera shown beside), a wedding's couple, someone
// the board picks, the client's own; the expression wanted, what they wear, asked first, the scene's words for the AI.
function subjectForm(w: WorldDef, q: string, b: BriefDef) {
    const s = b.subject!, person = w.cast.examples.find(e => e.name === s.who), rule = person?.camera ?? '';
    const who: Opt[] = [['cast', 'Someone you know (the board picks)'], ['client', "The client's own (nobody named)"], ['couple', "A wedding's couple"], ...peopleOpts(w)];
    const exprs: Opt[] = [['', '(none: neutral)'], ['back', 'From behind (no face)'], ...DEFAULT_EXPRESSIONS.map(x => [x, x] as Opt)];
    const warn: string[] = [];
    if (person && !cameraAllows(rule || undefined, b)) warn.push(`${person.name}'s rule in front of a camera rules this brief out: it is dropped when the world loads.`);
    if (!person && !SUBJECT_KINDS.includes(s.who)) warn.push('Nobody of the world has that name: it is never offered.');
    if (s.outfit === 'naked' && !b.adult) warn.push('Wearing nothing only in an adult brief: mark it adult.');
    return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${sel('Who', `${q}.who`, withCur(who, s.who))}${person ? `<small class="mu-muted">In front of a camera: ${esc(CAMERA_NAMES[rule] ?? rule)}</small>` : ''}<span class="mu-cw-spacer"></span>
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Nobody in it">${icon('x')}</button></div>
        <div class="mu-row2">${sel('Their expression', `${q}.expr`, withCur(exprs, s.expr), 'opt')}${sel('Wearing', `${q}.outfit`, withCur([['', '(as they are)'], ['clothes', 'Clothes'], ['naked', 'Nothing (adult)']], s.outfit), 'opt')}</div>
        ${flag('Asked first', `${q}.consent`, 'Yes as a friend, half the time as an acquaintance; otherwise the offer goes.')}
        ${optArea('The scene, for the AI', `${q}.scene`, 2, 'the cover model on a white cyclorama, one light, the editor at the monitor')}
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}</div>`;
}
// What world-check and the loader say of a brief (a missing client or place, a studio brief not at a studio, a book gone).
function briefIssues(w: WorldDef, b: BriefDef): string[] {
    const out: string[] = [];
    if (!(w.photo?.clients ?? []).some(c => c.id === b.client)) out.push('No such client: it is dropped when the world loads.');
    const at = (b.places ?? []).filter(id => id === ANY_STUDIO || w.places.some(x => x.id === id));
    if (!at.length) out.push('It needs a place to be shot at: without one it is dropped when the world loads.');
    if (b.studio && !(b.places ?? []).includes(ANY_STUDIO)) out.push('A brief that needs a studio is shot at Any photo studio: pick it among the places.');
    if (b.book && !(w.photo?.books ?? []).some(x => x.id === b.book)) out.push('No such photobook: its part in one is dropped when the world loads.');
    if (b.gear?.some(g => !GEAR_KINDS.includes(g))) out.push('Gear of a kind the game doesn\'t know.');
    return out;
}
function briefForm(w: WorldDef, i: number) {
    const p = `photo.briefs.${i}`, b = w.photo?.briefs[i]; if (!b) return '';
    const c = (w.photo?.clients ?? []).find(x => x.id === b.client), cur = esc(w.currency.symbol), paths = pathOpts(w);
    return `<div class="mu-row mu-cw-inline">${idTag(b.id)}</div>
        <div class="mu-row2">${txt('Name', `${p}.name`, 'Yanaka, slowly')}${sel('For', `${p}.client`, withCur(clientOpts(w), b.client))}</div>
        ${area('The brief, as the client writes it', `${p}.text`, 3, 'The back pages want Yanaka at walking pace…')}
        <div class="mu-row2">${sel('On the board', `${p}.board`, [['small', 'The small board (anyone with a camera)'], ['full', "The full board (the job's)"]])}${sel('Kind of work', `${p}.kind`, withCur(PHOTO_KINDS.map(k => [k, PHOTO_KIND_NAMES[k] ?? k] as Opt), b.kind))}</div>
        ${paths.length || b.branches?.length ? `<details class="mu-cw-kept" ${b.branches?.length ? 'open' : ''}><summary>Mostly offered on these paths · ${esc(b.branches?.length ?? 0)}</summary><small class="mu-muted">Three times as often there; the other paths see it too.</small>${pickChips(paths, `${p}.branches`)}</details>` : ''}
        <h4>Where and when</h4>
        <details class="mu-cw-kept" ${(b.places ?? []).length < 6 ? 'open' : ''}><summary>Shot at (one of these, drawn when it's offered) · ${esc(b.places?.length ?? 0)}</summary>${shotAt(w, `${p}.places`)}</details>
        <div class="mu-row2">${cond('Shot only while (the light, the weather, a festival)', `${p}.window`, 'period: afternoon; weather: sunny or fair')}${cond('Offered only while (optional)', `${p}.when`, 'season: spring')}</div>
        <div class="mu-row2">${bounded(`Deadline in days (1–28; empty: ${BRIEF_DAYS})`, `${p}.days`, 1, 28)}${bounded(`Hours the shoot takes (1–3; empty: ${BRIEF_HOURS})`, `${p}.hours`, 1, 3)}</div>
        <small class="mu-muted">The deadline counts from the day it's offered; a window whose weather is rare in the season gets more days, and the client one extension when it never came.</small>
        <h4>Pay and reputation</h4>
        <div class="mu-row2">${bounded(`Pay at quality 50 (${cur}; before the client's rate and the difficulty)`, `${p}.pay`, 0, PHOTO_PAY_MAX)}${bounded(`Reputation at five stars (0–100; empty: ${b.board === 'small' ? BRIEF_REP.small : BRIEF_REP.full})`, `${p}.rep`, 0, 100)}</div>
        <h4>What it asks</h4>
        <div class="mu-row2">${bounded('Reputation at least (0–100)', `${p}.floor`, 0, 100)}${flag('Only once the client is a contact', `${p}.contact`, c ? `Offered only once ${esc(c.name)} is a contact of yours.` : '')}</div>
        ${skillOpts(w).length || b.needs ? skillLevels(w, `${p}.needs`, 'Skills (offered within two levels short; each level short costs quality)') : ''}
        <div class="mu-row2">${sel('A camera at least', `${p}.rung`, rungOpts('(any; counted against a compact)'), 'num')}${bounded(`How hard the shoot is (1–30; empty: ${BRIEF_DC})`, `${p}.dc`, 1, 30)}</div>
        <div class="mu-field"><span>Gear it needs (refused without it)</span>${pickChips(gearOpts(), `${p}.gear`)}</div>
        ${selAct('A studio', 'cw-pstudio', `${p}.studio`, STUDIO_NEEDS, b.studio === undefined ? '' : String(b.studio))}
        <h4>Who is in front of the camera</h4>
        ${b.subject ? subjectForm(w, `${p}.subject`, b) : `<p class="mu-muted">Nobody: a place, a dish, the city.</p>${addBtn('psubject', `${p}.subject`, 'Add who is in it')}`}
        <div class="mu-row2">${sel('Part of a photobook', `${p}.book`, withCur([['', '(none)'], ...bookOpts(w)], b.book), 'opt')}${flag('Only with adult content on', `${p}.adult`, '', true)}</div>
        ${briefIssues(w, b).map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// A photobook a publisher can offer: a city, a person or a season, the briefs it takes, its royalties fading over weeks.
function bookForm(w: WorldDef, i: number) {
    const p = `photo.books.${i}`, b = w.photo?.books?.[i]; if (!b) return '';
    const n = (w.photo?.briefs ?? []).filter(x => x.book === b.id).length, who = w.cast.examples.find(e => e.name === b.who);
    const warn: string[] = [];
    if (b.kind === 'person' && !who) warn.push('A book of a person needs one of the world\'s people.');
    if (who?.camera === 'never') warn.push(`${who.name} is never in a photo: this book can't be made.`);
    if (b.ai && !b.ai.includes('{{user}}')) warn.push("The AI's line should name {{user}} (the player).");
    return `<div class="mu-row mu-cw-inline">${idTag(b.id)}</div>
        <div class="mu-row2">${txt('Name', `${p}.name`, 'Tokyo After Rain')}${sel('Of', `${p}.kind`, withCur(Object.entries(BOOK_KIND_NAMES) as Opt[], b.kind))}</div>
        ${b.kind === 'person' || b.who ? sel('Who', `${p}.who`, withCur([['', '(nobody)'], ...peopleOpts(w)], b.who), 'opt') : ''}
        <div class="mu-row2">${bounded('Briefs to shoot (1–8)', `${p}.briefs`, 1, 8)}${bounded('Weeks its royalties fade over (1–520; empty: two seasons)', `${p}.weeks`, 1, 520)}</div>
        <div class="mu-row2">${bounded('Weekly royalties at the start (by how good its photos were; held to 5,000–20,000)', `${p}.pay`, 0, PHOTO_PAY_MAX)}${cond('Offered only while (optional)', `${p}.when`, 'season: autumn')}</div>
        ${optArea('Once out, the AI is told ({{user}} is the player)', `${p}.ai`, 2, "{{user}}'s photobook Tokyo After Rain is in the bookshops.")}
        ${flag('Only with adult content on', `${p}.adult`, '', true)}
        <p class="mu-muted">${n === 1 ? "One of the world's briefs is part of it." : n ? `${esc(n)} of the world's briefs are part of it.` : 'No brief is part of it: plain full-board briefs are drawn for it.'}</p>
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// Quick-add: a brief made from one of the world's festivals, city events or places (its window and place filled in).
const quickSources = (w: WorldDef): Opt[] => [...(w.festivals ?? []).map(f => [`festival:${f.id}`, `Festival: ${f.name}`] as Opt), ...(w.cityEvents ?? []).map(e => [`event:${e.id}`, `Event: ${e.name}`] as Opt),
    ...realPlaces(w).map(x => [`place:${x.id}`, `Place: ${x.name}`] as Opt)];
function quickBrief(w: WorldDef, src: string): BriefDef | null {
    const P = w.photo; if (!P?.clients.length) return null;
    const [k, id] = [src.slice(0, src.indexOf(':')), src.slice(src.indexOf(':') + 1)];
    const f = k === 'festival' ? (w.festivals ?? []).find(x => x.id === id) : undefined, e = k === 'event' ? (w.cityEvents ?? []).find(x => x.id === id) : undefined;
    const pl = k === 'place' ? w.places.find(x => x.id === id) : undefined;
    if (!f && !e && !pl) return null;
    const at = [f?.place, ...(f?.places ?? []), e?.place, pl?.id].filter((x): x is string => !!x && w.places.some(y => y.id === x));
    const first = realPlaces(w)[0]?.id; if (!at.length && !first) return null;
    const kind = f || e ? 'event' : 'stock';
    const client = P.clients.find(c => c.kind === kind) ?? P.clients.find(c => c.kind !== 'small') ?? P.clients[0];
    const pays = P.briefs.filter(b => b.board === 'full').map(b => b.pay), pay = pays.length ? Math.round(pays.reduce((a, b) => a + b, 0) / pays.length) : 100;
    return { id: newId('br'), client: client.id, name: (f ?? e ?? pl)!.name, text: '', board: 'full', kind, places: at.length ? [at[0]] : [first!], pay,
        ...(f ? { window: `festival: ${f.id}` } : e ? { window: `event: ${e.id}` } : {}) };
}
function tabPhoto(w: WorldDef) {
    const P = w.photo;
    if (!P) return `<section class="mu-cw-sec mu-cw-wide"><h4>Photography</h4><p class="mu-muted">No photo gigs in this world: no Lens app, no boards of briefs, no photobooks. Taking photos and the photography skill still play.</p>${addBtn('photo', 'photo', 'Add photo gigs to this world')}</section>`;
    const f = PHOTO_KINDS.includes(CW.sel.briefKind) || CW.sel.briefKind === 'small' ? String(CW.sel.briefKind) : '';
    const keep = (b: BriefDef) => !f || (f === 'small' ? b.board === 'small' : b.kind === f);
    const count = (k: string) => P.briefs.filter(b => (k === 'small' ? b.board === 'small' : b.kind === k)).length;
    const filter = `<label class="mu-field"><span>Show</span><select data-input="cw-briefkind">${[['', `Every brief · ${P.briefs.length}`] as Opt, ['small', `The small board · ${count('small')}`] as Opt, ...PHOTO_KINDS.map(k => [k, `${PHOTO_KIND_NAMES[k]} · ${count(k)}`] as Opt)]
        .map(([v, l]) => `<option value="${esc(v)}" ${v === f ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    const src = quickSources(w), on = src.some(([v]) => v === CW.sel.pquick) ? String(CW.sel.pquick) : src[0]?.[0] ?? '';
    const quick = src.length && P.clients.length ? `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Quick-add a brief for</span><select data-input="cw-pquick">${src.map(([v, l]) => `<option value="${esc(v)}" ${v === on ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <button class="mu-ghost" data-act="cw-pquick-go">${icon('plus')}<span>Add it</span></button></div>` : '';
    const clientName = (id: string) => P.clients.find(c => c.id === id)?.name ?? id;
    return `<div class="mu-cw-grid">${photoRules(w)}
        <section class="mu-cw-sec mu-cw-wide"><h4>Clients</h4><p class="mu-muted">Who the briefs are for: magazines, wedding planners, events, small jobs. A client offers nothing below its reputation; a contact keeps calling after you quit the job.</p>
            ${master('photo-clients', 'photo.clients', (c: PhotoClient) => `<b>${esc(c.icon ?? '')} <span data-notr>${esc(c.name)}</span></b><small>${esc(CLIENT_KIND_NAMES[c.kind] ?? c.kind)}${c.floor ? ` · from ${esc(c.floor)}` : ''}${c.adult ? ' · adult' : ''}</small>`, i => clientForm(w, i), 'pclient', 'No clients yet.')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Briefs</h4><p class="mu-muted">The jobs on the boards, as each client writes them: where and when they can be shot, what they pay, what they ask, and who is in front of the camera.</p>
            ${quick}${filter}
            ${master('photo-briefs', 'photo.briefs', (b: BriefDef) => `<b data-notr>${esc(b.name)}</b><small><span data-notr>${esc(clientName(b.client))}</span> · ${esc(PHOTO_KIND_NAMES[b.kind] ?? b.kind)}${b.board === 'small' ? ' · small board' : ''}${b.adult ? ' · adult' : ''}</small>`, i => briefForm(w, i), 'pbrief', f ? 'No briefs of this kind.' : 'No briefs yet.', f ? keep : undefined)}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Photobooks</h4><p class="mu-muted">What a publisher can offer a photographer with a name: a book of the city, a person or a season, shot brief by brief, then paying royalties that fade.</p>
            ${master('photo-books', 'photo.books', (b: PhotobookDef) => `<b data-notr>${esc(b.name)}</b><small>${esc(b.kind === 'person' && b.who ? b.who : BOOK_KIND_NAMES[b.kind] ?? b.kind)} · ${esc(b.briefs)} briefs${b.adult ? ' · adult' : ''}</small>`, i => bookForm(w, i), 'pbook', 'No photobooks yet.')}</section>
    </div>`;
}
// (photography) A shop item's or a fixture's photo gear: its kind, a camera's or lens's rung, what it adds to a shoot or
// an edit, the studio work it opens. Read by the engine itself, so a shoot's result names what added.
function gearBox(w: WorldDef, p: string, it: ShopItem) {
    const g = it.photo; if (!g && !systemOn(w, 'photography')) return '';
    const kind = g?.gear ?? '';
    return `<details class="mu-cw-kept" ${g ? 'open' : ''}><summary>Photo gear${g ? `: ${esc(GEAR_NAMES[kind] ?? kind)}` : ''}</summary>
        <small class="mu-muted">Read by the photo gigs themselves, so a shoot's result names what added to it.</small>
        ${selAct('It is', 'cw-gear', `${p}.photo`, [['', 'Not photo gear'], ...withCur(gearOpts(), kind)], kind)}
        ${g ? `<div class="mu-row2">${kind === 'camera' || kind === 'lens' || g.rung !== undefined ? sel(kind === 'lens' ? 'Its rung (1–5)' : 'Its rung (1 a phone … 5 full frame)', `${p}.photo.rung`, rungOpts('(none)'), 'num') : '<span></span>'}${bounded('Adds to a shoot (quality, −20–20)', `${p}.photo.shoot`, -20, 20)}</div>
            <div class="mu-row2">${bounded('Adds to an edit (quality, −20–20)', `${p}.photo.edit`, -20, 20)}${sel('Opens studio work', `${p}.photo.studio`, withCur([['', '(none)'], ['cyc', 'Briefs that need a cyclorama wall'], ['dressing', 'Briefs that need a dressing room']], g.studio), 'opt')}</div>` : ''}</details>`;
}
// (photography, housing) A photo studio's zone: one spot on a map (clicked on its picture, or typed), its rent, price and
// upkeep, its pictures, what it comes with, and `given` (only an ending gives it).
function studioForm(w: WorldDef, i: number) {
    const p = `homes.studios.${i}`, z = w.homes.studios?.[i]; if (!z) return '';
    const cur = esc(w.currency.symbol), m = w.maps.find(x => x.id === z.map), s = z.spots?.[0] ?? [50, 50];
    const at = (v: unknown) => Math.max(0, Math.min(100, Number(v) || 0));
    const kinds = Object.entries(w.homes.kinds).map(([id, k]) => [id, `${k.name}${k.work ? '' : ' (not work only)'}`] as Opt);
    const gives = w.cast.examples.some(e => (e.threads ?? []).some(t => (t.endings ?? []).some(en => en.studio === z.id)));
    const times = [...new Set(['afternoon', 'night', ...Object.keys(z.images ?? {})])].filter(k => !BAD_KEYS.includes(k));
    const warn: string[] = [];
    if (w.homes.zones.some(x => x.id === z.id)) warn.push('The same id as a housing area: it is dropped when the world loads.');
    if (!m) warn.push('On no map of the world: it is dropped when the world loads.');
    if (!w.homes.kinds[z.kind]?.work) warn.push('Its kind of home isn\'t marked Work only (Kinds of home).');
    if (!z.given && !(Number(z.rent) > 0) && !(Number(z.price) > 0)) warn.push('Neither rented nor for sale: give it a rent or a price, or mark it given by an ending.');
    if ((Number(z.price) > 0 || z.given) && !(Number(z.upkeep) > 0)) warn.push('A studio you own needs an upkeep a week.');
    if (z.given && !gives) warn.push('Given by an ending, but no storyline ending gives it (People → a storyline → an ending).');
    return `<div class="mu-row mu-cw-inline">${idTag(z.id)}</div>
        ${txt('Name', `${p}.name`, 'A basement in Ura-Harajuku')}${optArea('Description', `${p}.desc`, 2)}
        <div class="mu-row2">${sel('Kind', `${p}.kind`, withCur(kinds, z.kind))}${sel('On the map', `${p}.map`, withCur(w.maps.map(x => [x.id, x.name] as Opt), z.map))}</div>
        ${m?.image ? `<div class="mu-cw-pspot" data-act="cw-studio-spot" data-i="${esc(i)}" title="Click to put it here"><img src="${safeUrl(worldFile(w, m.image))}" alt=""><i style="left:${esc(at(s[0]))}%;top:${esc(at(s[1]))}%"></i></div>` : ''}
        <div class="mu-row2">${bounded('Across the map (0–100%)', `${p}.spots.0.0`, 0, 100, 0.1)}${bounded('Down the map (0–100%)', `${p}.spots.0.1`, 0, 100, 0.1)}</div>
        <div class="mu-row2">${num(`Rent a week (${cur}; 0: not rented)`, `${p}.rent`)}${num(`Price to buy (${cur}; empty: not for sale)`, `${p}.price`)}</div>
        <div class="mu-row2">${num(`Upkeep a week, once it's yours (${cur})`, `${p}.upkeep`)}${bounded(`Sold back for this share of what you paid (${RESALE.min}–${RESALE.max}; empty: ${RESALE.usual})`, `${p}.resale`, RESALE.min, RESALE.max, 0.05)}</div>
        <div class="mu-row2">${bounded(`Size (${SIZES.min}–${SIZES.max}; empty: its kind's)`, `${p}.size`, SIZES.min, SIZES.max)}${flag('Given by a storyline\'s ending only', `${p}.given`, 'Never offered to rent or buy.')}</div>
        <div class="mu-row2">${optTxt('Picture inside (in the world\'s folder; empty: its kind\'s)', `${p}.image`, 'bg/studio.avif')}<span></span></div>
        <details class="mu-cw-kept" ${Object.keys(z.images ?? {}).length ? 'open' : ''}><summary>Inside at other times of the day · ${esc(Object.keys(z.images ?? {}).length)}</summary><small class="mu-muted">None: the same picture at every hour (a basement has no windows).</small>
            <div class="mu-row2">${times.map(t => optTxt(esc(TIME_SLOTS.find(x => x.id === t)?.name ?? t), `${p}.images.${t}`, `bg/studio-${t}.avif`)).join('')}</div></details>
        <details class="mu-cw-kept" ${z.fixtures?.length ? 'open' : ''}><summary>Comes with these fixtures · ${esc(z.fixtures?.length ?? 0)}</summary><small class="mu-muted">Besides what its kind comes with.</small>${pickChips(fixtureOpts(w), `${p}.fixtures`)}</details>
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// (photography) What the photo forms can leave empty: lists with nothing picked, a skill map emptied, empty words, a gear
// bonus of 0, a rental with no place, a studio's pictures all cleared. Nothing else is touched.
function tidyPhoto(w: WorldDef) {
    const P = w.photo;
    if (P) {
        for (const k of ['keepsakes', 'weddingAt', 'books', 'words'] as const) if (Array.isArray(P[k]) && !P[k]!.length) delete P[k];
        if (P.rental?.fallback && !P.rental.fallback.at) delete P.rental.fallback;
        if (P.rental && !P.rental.at) delete P.rental;
        for (const c of P.clients ?? []) for (const k of ['icon', 'desc'] as const) if (typeof c[k] === 'string' && !c[k]!.trim()) delete c[k];
        for (const b of P.briefs ?? []) {
            for (const k of ['branches', 'gear'] as const) if (Array.isArray(b[k]) && !b[k]!.length) delete b[k];
            if (b.needs && typeof b.needs === 'object' && !Object.keys(b.needs).length) delete b.needs;
            if (b.subject && typeof b.subject.scene === 'string' && !b.subject.scene.trim()) delete b.subject.scene;
        }
    }
    for (const it of [...(((w.catalogs as any)?.shop ?? []) as ShopItem[]), ...(w.homes?.fixtures ?? [])]) {
        const g = it.photo; if (!g) continue;
        for (const k of ['shoot', 'edit'] as const) if (g[k] === 0) delete g[k];
    }
    // (the camera change) a step's or a tier's emptied lists and line; a tier's camera left "as before"; no steps left
    const tidyChange = (c: any) => { for (const k of ['lifts', 'adds'] as const) if (Array.isArray(c[k]) && !c[k].length) delete c[k]; if (typeof c.line === 'string' && !c.line.trim()) delete c.line; };
    for (const e of w.cast?.examples ?? []) {
        if (Array.isArray(e.cameraSteps)) { for (const c of e.cameraSteps) tidyChange(c); if (!e.cameraSteps.length) delete e.cameraSteps; }
        for (const t of e.tiers ?? []) if (t.camera) { tidyChange(t.camera); if (!t.camera.camera) delete t.camera; }
    }
    // a door left as usual, an emptied line; caught rows' empty parts, and a row with no words goes
    for (const e of w.cast?.examples ?? []) {
        if (typeof e.door === 'string' && !e.door.trim()) delete e.door;
        if (typeof e.doorLine === 'string' && !e.doorLine.trim()) delete e.doorLine;
        if (e.doorAdult !== true || !e.door) delete e.doorAdult;
        if (!Array.isArray(e.caught)) continue;
        e.caught = e.caught.filter(r => r && String(r.text ?? '').trim());
        for (const r of e.caught as any[]) { for (const k of ['where', 'action', 'rumor', 'when']) if (typeof r[k] === 'string' && !r[k].trim()) delete r[k]; for (const k of ['feels', 'romance']) if (r[k] === 0) delete r[k]; }
        if (!e.caught.length) delete e.caught;
    }
    const st = w.homes?.studios;
    for (const z of st ?? []) {
        if (z.images && !Object.keys(z.images).length) delete z.images;
        if (Array.isArray(z.fixtures) && !z.fixtures.length) delete z.fixtures;
    }
    if (Array.isArray(st) && !st.length) delete w.homes.studios;
}

/* ---------- (adult industry) the Industry tab, and its fields on jobs, people, storylines and ventures (plans/adult-industry.md, session E) ---------- */

// The tab is shown where the industry can play or is already written (the system on, or the block there); its fields on
// jobs, people and storylines only in a world that has the block (they do nothing without it), or where already set.
const industryHere = (w: WorldDef) => systemOn(w, 'industry') || !!w.industry;
const STANCE_NAMES: Record<Stance, string> = { fine: 'Fine with it', uneasy: 'Uneasy about it', no: 'A deal-breaker' };
const STIGMA_NAMES = ['Nobody minds', 'A warning when a coworker recognizes them', 'A warning, then they are let go'];
const genreOpts = (w: WorldDef): Opt[] => (w.industry?.genres ?? []).map(g => [g.id, g.name] as Opt);
const setOpts = (w: WorldDef): Opt[] => (w.industry?.sets ?? []).map(s => [s.id, s.name] as Opt);
const rosterOpts = (w: WorldDef): Opt[] => (w.industry?.roster ?? []).map(r => [r.id, r.name] as Opt);
// Every way in of the world's jobs and tracks, once each (a storyline stage's offer names one by id).
const entryOpts = (w: WorldDef): Opt[] => { const seen = new Set<string>();
    return w.occupations.flatMap(o => [o, ...Object.values(o.tracks ?? {})].flatMap(x => x?.entries ?? []).filter(e => !seen.has(e.id) && !!seen.add(e.id)).map(e => [e.id, `${o.name}: ${e.name}`] as Opt)); };
const placeTags = (w: WorldDef) => [...new Set(w.places.flatMap(p => p.tags ?? []))].filter(t => /^[^\s,;]+$/.test(t) && !BAD_KEYS.includes(t)).sort();
// The work events of the industry's job and its tracks (a performer's job stories are some of them).
const industryEvents = (w: WorldDef): Opt[] => { const o = w.occupations.find(x => x.id === w.industry?.job); if (!o) return [];
    return [...(o.events ?? []), ...Object.values(o.tracks ?? {}).flatMap(t => t?.events ?? [])].filter(e => e?.id).map(e => [e.id, e.id] as Opt); };
const rowDel = (p: string) => `<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(p)}" title="Remove">${icon('x')}</button>`;

// A job's or a track's industry fields: worked by bookings, its ways in straight onto a path, its contracts, and (a job's)
// the stigma when a coworker recognizes the player from adult video.
function industryJobBox(w: WorldDef, p: string, x: Occupation | JobTrack, o: Occupation, track: boolean) {
    const stigma = track ? undefined : (x as Occupation).stigma;
    const set = !!x.bookings || !!x.entries?.length || !!x.contracts?.length || stigma !== undefined;
    if (!w.industry && !set) return '';
    const paths: Opt[] = (x.branches ?? o.branches ?? []).flatMap(b => b.options.map(op => [op.id, op.name] as Opt));
    const sym = esc(w.currency.symbol);
    const entries = (x.entries ?? []).map((e, k) => { const q = `${p}.entries.${k}`;
        return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${idTag(e.id)}<span class="mu-cw-spacer"></span>${rowDel(q)}</div>
            <div class="mu-row2">${txt('Name', `${q}.name`, 'From the lens')}${sel('Hired straight onto the path', `${q}.path`, withCur(paths, e.path))}</div>
            ${cond('Offered while (empty: whenever a storyline offers it)', `${q}.when`, 'photorep: 75; skill: photography 7')}</div>`; }).join('');
    const contracts = (x.contracts ?? []).map((c, k) => { const q = `${p}.contracts.${k}`;
        return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${idTag(c.id)}<span class="mu-cw-spacer"></span>${rowDel(q)}</div>
            <div class="mu-row2">${txt('Name', `${q}.name`, 'Exclusive')}${flag('Exclusive', `${q}.exclusive`, 'With one label only, renewed each season by the titles\' sales.')}</div>
            <div class="mu-row2">${bounded('Titles a month (1–30; empty: the rank\'s days a week)', `${q}.titles`, 1, 30)}${bounded('Fee × (0.1–10; empty: 1)', `${q}.fee`, 0.1, 10, 0.1)}</div>
            <div class="mu-row2">${bounded('A title counts toward promotion as (0.5–5 shifts; empty: 1)', `${q}.counts`, 0.5, 5, 0.5)}${bounded('Fame × (0.1–5; empty: 1)', `${q}.fame`, 0.1, 5, 0.1)}</div>
            ${bounded(`Renewed when the season's sales reach (${sym}; empty: always)`, `${q}.renew`, 0, INDUSTRY_PAY_MAX * 13)}</div>`; }).join('');
    return `<details class="mu-cw-kept" ${set ? 'open' : ''}><summary>The adult industry ${ADULT}</summary>
        <small class="mu-muted">Only while the Industry system and adult content are on${w.industry ? '' : ', in a world with the adult industry (its own tab): this one has none'}.</small>
        ${flag('Bookings instead of shifts', `${p}.bookings`, `${track ? 'On this track' : 'From the first rank'}: offers of one title each in the Take app, no shifts. A title pays the rank's pay × the shift's hours and counts as a shift toward promotion; a rank's days a week are offers a week.${track ? '' : ' Only on the industry\'s own job.'}`)}
        ${track ? '' : sel('When a coworker recognizes the player from adult video', `${p}.stigma`, [...(stigma === 0 ? [['0', `${STIGMA_NAMES[0]} (written as 0)`] as Opt] : []), ['', STIGMA_NAMES[0]], ['1', STIGMA_NAMES[1]], ['2', STIGMA_NAMES[2]]], 'num')}
        <span class="mu-cw-sub">Ways in straight onto a path (an offer made when its condition holds: a photographer becoming a director)</span>
        ${entries || '<small class="mu-muted">None.</small>'}
        ${paths.length ? addBtn('jentry', `${p}.entries`, 'Add a way in') : '<small class="mu-muted">Add career paths first: a way in hires onto one.</small>'}
        <span class="mu-cw-sub">Contracts the player chooses between (exclusive or freelance)</span>
        ${contracts || '<small class="mu-muted">None: freelance, one title at a time.</small>'}
        ${addBtn('jcontract', `${p}.contracts`, 'Add a contract')}</details>`;
}
// A person's stance on the player's work in adult video: performing, and directing or running a label (each from their
// profile when not set: limits about cameras a deal-breaker, a free spirit fine, anyone else uneasy).
function stanceRows(w: WorldDef, p: string, e: WorldDef['cast']['examples'][number]) {
    const s = e.stance; if (!w.industry && !s?.perform && !s?.direct) return '';   // (a stance of the night bars' only is theirs: nightPersonRows)
    const opts = (none: string): Opt[] => [['', none], ...STANCES.map(x => [x, STANCE_NAMES[x]] as Opt)];
    return `<div class="mu-row2">${selAct(`Stance on adult work: performing ${ADULT}`, 'cw-stance', `${p}.stance.perform`, opts('From their profile'), s?.perform ?? '')}
        ${s?.perform ? selAct('…and directing or running a label', 'cw-stance', `${p}.stance.direct`, opts(s.perform === 'no' ? 'Uneasy (a step under performing)' : 'Fine'), s.direct ?? '') : '<span></span>'}</div>
        <small class="mu-muted">It counts once they know (a rumor, seeing it, being told). Directing is never more than uneasy.</small>`;
}
// A storyline stage's industry results: an offer of a job's way in, a title it cancels (a performer's right).
function stageIndustry(w: WorldDef, s: string, st: { offer?: string; cancel?: true | 'latest' }) {
    if (!w.industry && st.offer === undefined && st.cancel === undefined) return '';
    const cancel = st.cancel === undefined ? '' : String(st.cancel);
    return `<div class="mu-row2">${sel('An offer it brings (a job\'s way in)', `${s}.offer`, withCur([['', '(none)'], ...entryOpts(w)], st.offer), 'opt')}
        ${selAct('A title it cancels', 'cw-tcancel', `${s}.cancel`, [['', '(none)'], ['true', 'The latest title with them in it (within a year of its release)'], ...(cancel === 'latest' ? [['latest', 'The latest title with them in it (written as latest)'] as Opt] : [])], cancel)}</div>`;
}

// The rules: the job it books, the player's label, the cover's layout, pay, sales, fame and where people recognize you,
// the chart's made-up titles.
function industryRules(w: WorldDef) {
    const I = w.industry!, sym = esc(w.currency.symbol), D = INDUSTRY;
    const job = w.occupations.find(o => o.id === I.job), lv = I.label ? (w.ventures ?? []).find(v => v.id === I.label) : undefined;
    const warn: string[] = [];
    if (!job) warn.push(`The job it books (${I.job}) isn't a job of this world.`);
    else if (!job.bookings && !Object.values(job.tracks ?? {}).some(t => t?.bookings)) warn.push(`${job.name} is still worked in shifts: tick Bookings instead of shifts on it (Jobs).`);
    if (I.label && !lv) warn.push(`No venture has the id ${I.label}.`);
    else if (lv && lv.track !== 'label') warn.push(`${lv.name || lv.id} isn't a label: its kind (Business) should be label.`);
    if (!systemOn(w, 'industry')) warn.push('The Industry system is off in this world (Features): none of this plays.');
    const places = (I.fame?.places ?? {}) as Record<string, number>, has = Object.keys(places).filter(k => !BAD_KEYS.includes(k));
    const tags = placeTags(w), free = tags.filter(t => !has.includes(t));
    const tagRow = (k: string) => `<div class="mu-row mu-cw-inline"><label class="mu-field"><span>Places tagged</span><select data-input="cw-rekey" data-path="industry.fame.places" data-from="${esc(k)}">${[...tags.filter(t => t === k || free.includes(t)), ...(tags.includes(k) ? [] : [k])].map(t => `<option value="${esc(t)}" ${t === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        ${bounded('Recognized × (0–5)', `industry.fame.places.${k}`, 0, 5, 0.1)}${rowDel(`industry.fame.places.${k}`)}</div>`;
    return `<section class="mu-cw-sec mu-cw-wide"><div class="mu-row mu-cw-inline"><h4>The adult industry ${ADULT}</h4><span class="mu-cw-spacer"></span><button class="mu-ghost mu-danger-text" data-act="cw-industry-off">${icon('trash')}<span>Remove it</span></button></div>
        <p class="mu-muted">Adult video as a career of its own: offers of one title at a time instead of shifts, labels and their sets, performers who are only ever on set, sales and a weekly chart, fame, and what the people around the player think of it. Only with adult content on.</p>
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}
        <div class="mu-row2">${sel('The job it books', 'industry.job', withCur(jobOpts(w), I.job))}${sel('The player\'s own label (a venture of the kind label)', 'industry.label', withCur([['', '(none)'], ...ventureOpts(w)], I.label), 'opt')}</div>
        <div class="mu-row2">${optTxt('The cover\'s layout (a name the Take app knows; empty: the plain one)', 'industry.covers.layout', 'jacket')}<span></span></div>
        <span class="mu-cw-sub">Pay: a director's share of their titles' sales, by rank on the director's path (0–0.5; 0.05: 5%)</span>
        ${(I.pay?.share ?? []).map((_x, k) => `<div class="mu-row mu-cw-inline">${bounded(`Rank ${k + 1} of the path`, `industry.pay.share.${k}`, 0, 0.5, 0.01)}${rowDel(`industry.pay.share.${k}`)}</div>`).join('') || `<small class="mu-muted">None: the game's (${esc(D.share.join(' · '))}).</small>`}
        ${addBtn('ishare', 'industry.pay.share', 'Add a rank')}
        <span class="mu-cw-sub">Title sales</span>
        <div class="mu-row2">${bounded(`A title's weekly sales at quality 60 on a tier-2 label (${sym}; empty: ${esc(D.sales.base)})`, 'industry.sales.base', 0, INDUSTRY_PAY_MAX)}${bounded('The weeks they fade over (0–52; 0 or empty: a season)', 'industry.sales.weeks', 0, 52)}</div>
        <div class="mu-row2">${bounded(`The month's hot genres sell × (1–3; empty: ${esc(D.sales.hot)})`, 'industry.sales.hot', 1, 3, 0.05)}${bounded(`…its cold genre × (0.1–1; empty: ${esc(D.sales.cold)})`, 'industry.sales.cold', 0.1, 1, 0.05)}</div>
        <span class="mu-cw-sub">Fame (0–100)</span>
        <div class="mu-row2">${bounded(`Fame a release brings at quality 60 (0–50; empty: ${esc(D.fame.titles)})`, 'industry.fame.titles', 0, 50, 0.5)}${bounded(`Fame lost each week without one (0–20; empty: ${esc(D.fame.fade)})`, 'industry.fame.fade', 0, 20, 0.5)}</div>
        <span class="mu-cw-sub">Where the player is recognized more, or less, by place tag (× the chance)</span>
        ${has.map(tagRow).join('') || `<small class="mu-muted">None: the game's (${esc(Object.entries(D.fame.places).map(([k, v]) => `${k} ×${v}`).join(', '))}).</small>`}
        ${free.length ? addBtn('ifame', 'industry.fame.places', 'Add a kind of place') : ''}
        ${lines('Made-up titles for the rest of the chart (one per line)', 'industry.chart.names', 6, 'Summer Rain on Platform 4')}</section>`;
}
function genreForm(w: WorldDef, i: number) {
    const p = `industry.genres.${i}`, g = w.industry?.genres?.[i]; if (!g) return '';
    const I = w.industry!, labels = (I.labels ?? []).filter(l => l.genres?.includes(g.id)), sets = (I.sets ?? []).filter(s => s.genres?.includes(g.id)), cast = (I.roster ?? []).filter(r => r.genres?.includes(g.id));
    const warn: string[] = [];
    if (!sets.length) warn.push('No set suits it: its titles are shot at any set.');
    if (!cast.length) warn.push('Nobody on the roster is cast in it: only the world\'s people and the player can be.');
    return `${idTag(g.id)}
        <div class="mu-row2">${txt('Name', `${p}.name`, 'Drama')}${sel('The skill its scenes lean on', `${p}.skill`, withCur([['', '(none)'], ...skillOpts(w)], g.skill), 'opt')}</div>
        <div class="mu-row2">${bounded('Pay and sales × (0.1–5; empty: 1)', `${p}.pay`, 0.1, 5, 0.05)}${bounded('How hard its scenes are (1–30; empty: 12)', `${p}.dc`, 1, 30)}</div>
        ${words('Its words (comma separated)', `${p}.words`, 'Someone whose limits name one of these is never cast in it.', 'camera, acting')}
        ${lines('Its scenes, in order (one per line)', `${p}.scenes`, 4, 'the setup')}
        ${flag('Only with adult content on', `${p}.adult`, '', true)}
        <p class="mu-muted">Labels making it: ${esc(labels.map(l => l.name).join(', ') || 'none')}. Sets for it: ${esc(sets.map(s => s.name).join(', ') || 'none')}. On the roster: ${esc(cast.length)}.</p>
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
function labelForm(w: WorldDef, i: number) {
    const p = `industry.labels.${i}`, l = w.industry?.labels?.[i]; if (!l) return '';
    const warn: string[] = [];
    if (l.set && !(w.industry?.sets ?? []).some(s => s.id === l.set)) warn.push(`No set has the id ${l.set}.`);
    if (!l.genres?.length) warn.push('It makes no genre: it is never offered.');
    return `${idTag(l.id)}
        <div class="mu-row2">${txt('Name', `${p}.name`, 'Kurobara Visual')}${bounded('Tier (1 small, 2 mid-size, 3 major; empty: 2)', `${p}.tier`, 1, 3)}</div>
        ${optArea('What it is (for the AI and the app)', `${p}.desc`, 2, 'a mid-size label with its own set')}
        <div class="mu-row2">${bounded('Pay × (0.1–5; empty: 1)', `${p}.pay`, 0.1, 5, 0.05)}${sel('Its own set', `${p}.set`, withCur([['', '(none: any set for the genre)'], ...setOpts(w)], l.set), 'opt')}</div>
        ${sel('Its director (one of the world\'s people)', `${p}.director`, withCur([['', '(none: an anonymous director)'], ...peopleOpts(w)], l.director), 'opt')}
        <div class="mu-field"><span>The genres it makes</span>${pairChips(withCurAll(genreOpts(w), l.genres), `${p}.genres`, true)}</div>
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
function setForm(w: WorldDef, i: number) {
    const p = `industry.sets.${i}`, s = w.industry?.sets?.[i]; if (!s) return '';
    const warn: string[] = [];
    if (s.place && !realPlaces(w).some(x => x.id === s.place)) warn.push(`${s.place} isn't a place of this world.`);
    if (!s.place && !s.zone) warn.push('Neither a place nor a kind of home: it is dropped when the world loads.');
    return `${idTag(s.id)}
        ${txt('Name', `${p}.name`, 'A rented house in Setagaya')}
        <div class="mu-row2">${sel('At a place', `${p}.place`, withCur(placeOpts(w, '(none: a home)'), s.place), 'opt')}${sel('…or in a home', `${p}.zone`, withCur([['', '(none: the place)'], ['studio', 'Any studio of the player\'s'], ...zoneOpts(w)], s.zone), 'opt')}</div>
        <div class="mu-row2">${bounded(`Its fee a shoot (${esc(w.currency.symbol)})`, `${p}.fee`, 0, INDUSTRY_PAY_MAX)}${bounded('The risk of being caught there (0–1; 0.25: one in four)', `${p}.risk`, 0, 1, 0.05)}</div>
        <div class="mu-field"><span>The genres it suits</span>${pairChips(withCurAll(genreOpts(w), s.genres), `${p}.genres`, true)}</div>
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// A performer of the roster: the cast's card fields and ways (the same person panel), plus their rank, genres, the day they
// debut and the job stories about them. Never one of the world's people: only ever on a set.
function rosterForm(w: WorldDef, i: number) {
    const p = `industry.roster.${i}`, r = w.industry?.roster?.[i]; if (!r) return '';
    const job = w.occupations.find(o => o.id === w.industry?.job), ranks = (job?.ranks ?? []).slice(0, 5).map((x, k) => `${k} ${x.name}`).join(' · ');
    const warn: string[] = [];
    if (!r.avatar || !r.sprites) warn.push('No portrait or sprites yet: a performer is only interesting with their pictures.');
    if (!r.genres?.length) warn.push('Cast in no genre: never on a title.');
    return `${idTag(r.id)}
        <div class="mu-row2">${txt('Name (a stage name)', `${p}.name`)}${bounded('Age (18 and over)', `${p}.age`, 18, 99)}</div>
        ${personPanel('cwr', String(i), ['gender'])}
        <div class="mu-row2"><label class="mu-field"><span>Rank (0–4)</span><input type="number" min="0" max="4" step="1" data-input="cw" data-type="num" data-clamp="0,4" data-int="1" data-path="${esc(`${p}.rank`)}" data-focus="${esc(`${p}.rank`)}" value="${val(`${p}.rank`)}">${ranks ? `<small class="mu-muted">${esc(ranks)}</small>` : ''}</label>${bounded('Debuts on day (empty: from the start)', `${p}.debut`, 0, 100000)}</div>
        <div class="mu-field"><span>Genres they are cast in</span>${pairChips(withCurAll(genreOpts(w), r.genres), `${p}.genres`, true)}</div>
        <div class="mu-field"><span>Job stories about them (the industry job's work events)</span>${pairChips(withCurAll(industryEvents(w), r.stories), `${p}.stories`, true)}</div>
        ${sel('Job (on their card)', `${p}.occupation`, withCur([['', '(none)'], ...jobOpts(w)], r.occupation), 'opt')}
        ${area('Description (who they are; becomes the card\'s description)', `${p}.description`, 5)}
        ${area('Personality (optional)', `${p}.personality`, 2)}
        ${area('First message (optional; the card\'s greeting)', `${p}.first_mes`, 3)}
        <h4>Looks, voice and pictures</h4>
        <div class="mu-row2">${optTxt('Their looks in a line', `${p}.look`)}${optTxt('Their voice in a line', `${p}.voice`)}</div>
        <div class="mu-row2">${optTxt('Portrait (a picture in the world\'s folder)', `${p}.avatar`, 'cast/rs_new/portrait.webp')}${optTxt('Expression sprites (a folder in the world\'s folder)', `${p}.sprites`, 'cast/rs_new/sprites')}</div>
        ${Object.keys(r.outfits ?? {}).length ? `<div class="mu-row2">${Object.keys(r.outfits ?? {}).map(o => optTxt(`Outfit: ${esc(o)} (a folder of sprites; empty: no such outfit)`, `${p}.outfits.${o}`, 'cast/rs_new/robe')).join('')}</div>` : ''}
        ${Object.keys(r.outfits ?? {}).length || Object.keys(r.wear ?? {}).length ? wearBox(p, r) : ''}
        ${skillOpts(w).length || r.languages ? skillLevels(w, `${p}.languages`, 'Languages they speak (empty: the world\'s own fluently)', 0) : ''}
        <h4>Their ways</h4>${personPanel('cwr', String(i), ['attraction', 'pace', 'ways'])}
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// The drawn scene pictures: whose, for which genre or scene words, and the file (a private overlay's, usually).
function scenePics(w: WorldDef) {
    const l = w.industry?.pictures ?? [];
    return `<section class="mu-cw-sec mu-cw-wide"><h4>Scene pictures</h4><p class="mu-muted">Drawn pictures of a performer's scenes: a scene with them and a matching genre or words shows one, the least shown first. The player is never in one.</p>
        ${l.map((x, k) => { const q = `industry.pictures.${k}`;
            return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${sel('Whose', `${q}.who`, withCur(rosterOpts(w), x.who))}${sel('For the genre', `${q}.genre`, withCur([['', '(any)'], ...genreOpts(w)], x.genre), 'opt')}${rowDel(q)}</div>
                <div class="mu-row2">${words('…or for scenes with these words', `${q}.words`, '', 'a love scene')}${optTxt('The picture (a file in the world\'s folder)', `${q}.file`, 'industry/rs_new-1.webp')}</div>
                ${String(x.file ?? '').trim() ? '' : '<p class="mu-warn">No picture: it is dropped when the world loads.</p>'}</div>`; }).join('') || '<small class="mu-muted">None: scenes are told in words.</small>'}
        ${rosterOpts(w).length ? addBtn('ipic', 'industry.pictures', 'Add a picture') : ''}</section>`;
}
function tabIndustry(w: WorldDef) {
    const I = w.industry;
    if (!I) return `<section class="mu-cw-sec mu-cw-wide"><h4>The adult industry ${ADULT}</h4><p class="mu-muted">No adult industry in this world: no Take app, no bookings, titles, fame or stances; a job in adult video is worked in shifts like any other.</p>
        ${w.occupations.length ? addBtn('industry', 'industry', 'Add the adult industry') : '<p class="mu-muted">Add a job first: the industry books one.</p>'}</section>`;
    const count = (l: unknown[] | undefined) => (l ?? []).length;
    return `<div class="mu-cw-grid">${industryRules(w)}
        <section class="mu-cw-sec mu-cw-wide"><h4>Genres · ${esc(count(I.genres))}</h4><p class="mu-muted">The kinds of title: the skill their scenes lean on, their pay, their scenes in order, and the words checked against a performer's limits.</p>
            ${master('igenre', 'industry.genres', (g: GenreDef) => `<b data-notr>${esc(g.name)}</b><small>${esc(skillOpts(w).find(([id]) => id === g.skill)?.[1] ?? g.skill ?? '')}${g.pay ? ` · ×${esc(g.pay)}` : ''}</small>`, i => genreForm(w, i), 'igenre', 'No genres yet.')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Labels · ${esc(count(I.labels))}</h4><p class="mu-muted">Who makes the titles: a tier, a rate, the genres they make, their own set and director. A higher tier only offers to a higher rank.</p>
            ${master('ilabel', 'industry.labels', (l: LabelDef) => `<b data-notr>${esc(l.name)}</b><small>tier ${esc(l.tier ?? 2)}${l.genres?.length ? ` · ${esc(l.genres.length)} genres` : ''}</small>`, i => labelForm(w, i), 'ilabel', 'No labels yet.')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>Sets · ${esc(count(I.sets))}</h4><p class="mu-muted">Where titles are shot: a place, or a home (a studio of the player's), the genres it suits, a fee and the risk of being caught.</p>
            ${master('iset', 'industry.sets', (s: SetDef) => `<b data-notr>${esc(s.name)}</b><small data-notr>${esc(s.place ? (w.places.find(x => x.id === s.place)?.name ?? s.place) : s.zone === 'studio' ? 'a studio' : s.zone ?? '')}</small>`, i => setForm(w, i), 'iset', 'No sets yet.')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>The roster · ${esc(count(I.roster))}</h4><p class="mu-muted">Performers who only work in the industry: their cards are made the first time they are on a set, and they are never among the world's people (no routine, no home, never in Messages).</p>
            ${master('iroster', 'industry.roster', (r: RosterPerson) => `<b data-notr>${esc(r.name)}</b><small>rank ${esc(r.rank ?? 0)}${r.age ? ` · ${esc(r.age)}` : ''}${r.debut ? ` · from day ${esc(r.debut)}` : ''}</small>`, i => rosterForm(w, i), 'iperson', 'Nobody on the roster yet.')}</section>
        ${scenePics(w)}</div>`;
}
// What the industry's forms can leave that the loader would drop anyway: emptied lists, a picture with no file, a share
// emptied, the chart or the cover with nothing left, a venture's emptied ways; a job's emptied ways in and contracts.
// Nothing else is touched (Tokyo saves as its file).
function tidyIndustry(w: WorldDef) {
    const I: any = w.industry;
    if (I) {
        if (Array.isArray(I.pictures)) I.pictures = I.pictures.filter((x: any) => x?.who && String(x.file ?? '').trim());
        for (const k of ['genres', 'labels', 'sets', 'roster', 'pictures']) if (Array.isArray(I[k]) && !I[k].length) delete I[k];
        if (I.pay) { const s = (Array.isArray(I.pay.share) ? I.pay.share : []).filter((x: unknown) => typeof x === 'number'); if (s.length) I.pay.share = s; else delete I.pay; }
        if (I.chart && !(Array.isArray(I.chart.names) && I.chart.names.length)) delete I.chart;
        if (I.covers && !String(I.covers.layout ?? '').trim()) delete I.covers;
        if (I.fame?.places && typeof I.fame.places === 'object' && !Object.keys(I.fame.places).length) delete I.fame.places;
        for (const k of ['sales', 'fame']) if (I[k] && typeof I[k] === 'object' && !Object.keys(I[k]).length) delete I[k];
    }
    for (const o of w.occupations ?? []) for (const x of [o, ...Object.values(o.tracks ?? {})] as any[]) if (x) for (const k of ['entries', 'contracts']) if (Array.isArray(x[k]) && !x[k].length) delete x[k];
    for (const v of w.ventures ?? []) if (v.ways && typeof v.ways === 'object' && !Object.keys(v.ways).length) delete v.ways;
}

/* ---------- (night bars) a bar job's night, and a person's visits and stance on it (plans/night-bars.md, session E) ---------- */

// Shown where the bars can play or a night is already written (the system on, or a job or a track with a night), as the
// industry's box is; a person's visits and stance only there too, or where already set.
const anyNight = (w: WorldDef) => w.occupations.some(o => !!o.night || Object.values(o.tracks ?? {}).some(t => !!t?.night));
const nightHere = (w: WorldDef) => systemOn(w, 'nightwork') || anyNight(w);
// The jobs a person can come to as a customer: a bar's (its own night or a track's).
const barJobOpts = (w: WorldDef): Opt[] => w.occupations.filter(o => !!o.night || Object.values(o.tracks ?? {}).some(t => !!t?.night)).map(o => [o.id, o.name] as Opt);
const dayOpts = (): Opt[] => WEEKDAY_IDS.map((d, k) => [d, WEEKDAYS[k]] as Opt);
const nightTakes = (cur: unknown): Opt[] => [['', 'Part of a shift (the default)'], ...(cur === 'night' ? [['night', 'Part of a shift (written as night)'] as Opt] : []), ['event', 'A scene of an event night'], ['after', 'An hour after closing'], ['day', 'A day off']];
const NIGHT_STANCE_NAMES: Record<Stance, string> = { fine: 'Fine with it', uneasy: 'Uneasy about it', no: 'A deal-breaker' };
// When someone comes: weekdays or a number of days a week (one or the other, as the file has it), the hours, the odds.
function visitRows(q: string, v: { days?: unknown } | undefined, odds: string, hours = 'the bar\'s hours') {
    const d = v?.days;
    return `<div class="mu-field"><span>On these weekdays</span>${typeof d === 'number' ? '<small class="mu-muted">Written as a number of days a week (below): empty it to pick weekdays.</small>' : pairChips(dayOpts(), `${q}.days`, true)}</div>
        <div class="mu-row2">${Array.isArray(d) ? '<small class="mu-muted">…or a number of days a week, once no weekday is picked.</small>' : bounded('…or this many days a week (1–7; the game picks which)', `${q}.days`, 1, 7)}${bounded(`The chance they come on such a day (0–1; empty: ${odds})`, `${q}.odds`, 0, 1, 0.05)}</div>
        <div class="mu-row2">${bounded(`Coming in from (hour, 0–23; empty: ${hours})`, `${q}.from`, 0, 23)}${bounded('…until (hour, 0–24; below from: past midnight)', `${q}.to`, 0, 24)}</div>`;
}
const countOf = (l: unknown[] | undefined) => (l ?? []).length;
const atMost = (l: unknown[] | undefined, max: number, what: string, add: string) => (countOf(l) >= max ? `<small class="mu-muted">At most ${esc(max)} ${what}.</small>` : add);
// A bar job's night (or a track's own, which replaces the job's): what a night earns, who comes, the drawn people, the
// roster's performers who come, event nights, requests, the monthly ranking's names, the bar's rules and the law's risks.
function nightJobBox(w: WorldDef, p: string, x: Occupation | JobTrack, o: Occupation, track: boolean) {
    const n = x.night;
    if (!n && !nightHere(w)) return '';
    const off = !systemOn(w, 'nightwork');
    const head = `The night bars ${ADULT}`;
    const note = `<small class="mu-muted">Only while the Night bars system and adult content are on; otherwise the job is worked in shifts as written.</small>${off && n ? '<p class="mu-warn">The Night bars system is off in this world (Features): none of this plays.</p>' : ''}`;
    if (!n) return `<details class="mu-cw-kept"><summary>${head}</summary>${note}
        <p class="mu-muted">${track ? 'No night of its own: the job\'s, if it has one.' : 'Not a bar\'s job: no patrons, nights, event nights, requests or ranking.'}</p>
        ${addBtn('night', `${p}.night`, track ? 'Give this track a night of its own' : 'Make it a bar\'s job')}</details>`;
    const q = `${p}.night`, sym = esc(w.currency.symbol), M = NIGHT_MAX;
    const tracks: Opt[] = [['', '(every track)'], ...Object.keys(o.tracks ?? {}).filter(k => !BAD_KEYS.includes(k)).map(k => [k, o.tracks?.[k]?.name || k] as Opt)];
    const skills: Opt[] = [['', '(none)'], ...skillOpts(w)];
    const types: Opt[] = (n.patrons ?? []).map(t => [t.id, t.name] as Opt);
    const events = [...(o.events ?? []), ...Object.values(o.tracks ?? {}).flatMap(t => t?.events ?? [])].filter(e => e?.id).map(e => [e.id, e.id] as Opt);
    // who can ask: the bar's drawn people (its own and its tracks'), the roster's guests, a patron type, the manager, a mentor
    const drawn = nightPeopleOf(w, o.id);
    const who: Opt[] = [['', '(nobody in particular)'], ['manager', 'The manager'], ['mentor', 'A mentor of the player\'s'], ...drawn.map(d => [d.id, `${d.name} (drawn)`] as Opt),
        ...(n.roster ?? []).map(g => [g.id, `${rosterOpts(w).find(([id]) => id === g.id)?.[1] ?? g.id} (the roster)`] as Opt), ...types.map(([id, l]) => [id, `${l} (a patron type)`] as Opt)];
    const reqs: Opt[] = (n.requests ?? []).map(r => [r.id, r.name] as Opt);
    const lineRows = (n.lines ?? []).map((l, k) => { const r = `${q}.lines.${k}`;
        return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${idTag(l.id, `${r}.id`)}<span class="mu-cw-spacer"></span>${rowDel(r)}</div>
            <div class="mu-row2">${txt('Name', `${r}.name`, 'Drink backs')}${bounded(`Pays each (${sym}, 0–${esc(NIGHT_PAY_MAX)})`, `${r}.per`, 0, NIGHT_PAY_MAX)}</div>
            <div class="mu-row2">${sel('The skill that makes more of them', `${r}.skill`, withCur(skills, l.skill), 'opt')}${sel('Only on the track', `${r}.track`, withCur(tracks, l.track), 'opt')}</div></div>`; }).join('');
    const patronRows = (n.patrons ?? []).map((t, k) => { const r = `${q}.patrons.${k}`;
        return fold(r, `<b data-notr>${esc(t.name)}</b> <small>${idTag(t.id, `${r}.id`)}${t.spend ? ` · ${sym}${esc(t.spend)}` : ''}</small>`, `<div class="mu-row mu-cw-inline"><span class="mu-cw-spacer"></span>${rowDel(r)}</div>
            <div class="mu-row2">${txt('Name', `${r}.name`, 'Salaryman regular')}${optTxt('Their look in a line (for the AI)', `${r}.look`, 'a loosened tie, a corner seat')}</div>
            <div class="mu-row2">${bounded(`What they spend a visit (${sym})`, `${r}.spend`, 0, NIGHT_PAY_MAX)}${bounded('The loyalty they start at (0–100; empty: the game\'s)', `${r}.loyalty`, 0, 100)}</div>
            ${words('What they want (comma separated)', `${r}.wants`, '', 'to be listened to, a song')}
            <div class="mu-field"><span>Their story beats (stories)</span>${pairChips(withCurAll(storyOpts(w), t.beats), `${r}.beats`, true)}</div>
            <div class="mu-row2">${bounded('The odds a week one turns bad (0–1: obsessive, a complainer)', `${r}.bad`, 0, 1, 0.01)}${sel('Only on the track', `${r}.track`, withCur(tracks, t.track), 'opt')}</div>
            ${flag('Only with adult content on', `${r}.adult`, '', true)}`); }).join('');
    const personRows = (n.people ?? []).map((d, k) => { const r = `${q}.people.${k}`;
        const warn: string[] = [];
        if (!d.avatar || !d.sprites) warn.push('No portrait or sprites yet: a person is only interesting with their pictures.');
        if (d.type && !types.some(([id]) => id === d.type)) warn.push(`No patron type has the id ${d.type}.`);
        return fold(r, `<b data-notr>${esc(d.name)}</b> <small>${idTag(d.id, `${r}.id`)}${d.age ? ` · ${esc(d.age)}` : ''}</small>`, `<div class="mu-row mu-cw-inline"><span class="mu-cw-spacer"></span>${rowDel(r)}</div>
            <div class="mu-row2">${txt('Name', `${r}.name`)}${bounded('Age (18 and over)', `${r}.age`, 18, 99)}</div>
            ${personPanel('cwn', r, ['gender'])}
            <div class="mu-row2">${sel('The patron type they are', `${r}.type`, withCur([['', '(none)'], ...types], d.type), 'opt')}${sel('The track they matter most to', `${r}.track`, withCur(tracks, d.track), 'opt')}</div>
            <span class="mu-cw-sub">When they come</span>${visitRows(`${r}.comes`, d.comes, '0.35')}
            <div class="mu-field"><span>Job stories about them (the job's work events)</span>${pairChips(withCurAll(events, d.stories), `${r}.stories`, true)}</div>
            ${sel('Job (on their card)', `${r}.occupation`, withCur([['', '(none)'], ...jobOpts(w)], d.occupation), 'opt')}
            ${area('Description (who they are; becomes the card\'s description)', `${r}.description`, 5)}
            ${area('Personality (optional)', `${r}.personality`, 2)}
            ${area('First message (optional; the card\'s greeting)', `${r}.first_mes`, 3)}
            <h4>Looks, voice and pictures</h4>
            <div class="mu-row2">${optTxt('Their looks in a line', `${r}.look`)}${optTxt('Their voice in a line', `${r}.voice`)}</div>
            <div class="mu-row2">${optTxt('Portrait (a picture in the world\'s folder)', `${r}.avatar`, 'cast/nb_new/portrait.webp')}${optTxt('Expression sprites (a folder in the world\'s folder)', `${r}.sprites`, 'cast/nb_new/sprites')}</div>
            ${Object.keys(d.outfits ?? {}).length ? `<div class="mu-row2">${Object.keys(d.outfits ?? {}).filter(f => !BAD_KEYS.includes(f)).map(f => optTxt(`Outfit: ${esc(f)} (a folder of sprites; empty: no such outfit)`, `${r}.outfits.${f}`, 'cast/nb_new/dress')).join('')}</div>` : ''}
            ${Object.keys(d.outfits ?? {}).length || Object.keys(d.wear ?? {}).length ? wearBox(r, d) : ''}
            ${skillOpts(w).length || d.skills ? skillLevels(w, `${r}.skills`, 'Their skills', 0) : ''}
            ${skillOpts(w).length || d.languages ? skillLevels(w, `${r}.languages`, 'Languages they speak (empty: the world\'s own fluently)', 0) : ''}
            <h4>Their ways</h4>${personPanel('cwn', r, ['attraction', 'pace', 'ways'])}
            ${warn.map(m => `<p class="mu-warn">${esc(m)}</p>`).join('')}`); }).join('');
    const guestRows = (n.roster ?? []).map((g, k) => { const r = `${q}.roster.${k}`;
        return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${sel('Who (a performer of the roster)', `${r}.id`, withCur(rosterOpts(w), g.id))}<span class="mu-cw-spacer"></span>${rowDel(r)}</div>
            ${rosterOpts(w).some(([id]) => id === g.id) ? '' : `<p class="mu-warn">${esc(`Nobody on the roster has the id ${g.id}.`)}</p>`}
            ${visitRows(`${r}.comes`, g.comes, '0.25')}</div>`; }).join('');
    const freeGuest = rosterOpts(w).some(([id]) => !(n.roster ?? []).some(g => g.id === id));
    const eventRows = (n.events ?? []).map((e, k) => { const r = `${q}.events.${k}`;
        const scenes = (e.scenes ?? []).map((s, j) => { const c = `${r}.scenes.${j}`;
            return `<div class="mu-cw-feel"><div class="mu-row mu-cw-inline">${txt('Its kind', `${c}.kind`, 'a stage show')}${rowDel(c)}</div>
                <div class="mu-row2">${sel('The skill rolled', `${c}.skill`, withCur(skills, s.skill), 'opt')}${bounded('How hard (1–30; empty: the game\'s)', `${c}.dc`, 1, 30)}</div>
                ${words('Its words (comma separated)', `${c}.words`, 'Checked against the limits of everyone in it.', 'stage, costume')}</div>`; }).join('');
        return fold(r, `<b data-notr>${esc(e.name)}</b> <small>${idTag(e.id, `${r}.id`)}${e.days?.length ? ` · ${esc(e.days.join(', '))}` : ''}</small>`, `<div class="mu-row mu-cw-inline"><span class="mu-cw-spacer"></span>${rowDel(r)}</div>
            ${txt('Name', `${r}.name`, 'Cosplay night')}
            <div class="mu-field"><span>On these weekdays</span>${pairChips(dayOpts(), `${r}.days`, true)}</div>
            <div class="mu-row2">${bounded('Every this many weeks (1–52; empty: each week)', `${r}.every`, 1, 52)}${bounded('…starting on week (0–52)', `${r}.week`, 0, 52)}</div>
            ${cond('…or while (a condition; a city event\'s days)', `${r}.when`, 'event: halloween')}
            <div class="mu-row2">${optTxt('The kind of outfit its staff wear (empty: their own)', `${r}.wear`, 'bunny', 'Whoever has an outfit of this kind puts it on.')}${flag('Only with adult content on', `${r}.adult`, '', true)}</div>
            <span class="mu-cw-sub">Its scenes, in order (at most ${esc(M.scenes)})</span>
            ${scenes || '<small class="mu-muted">None.</small>'}
            ${atMost(e.scenes, M.scenes, 'scenes', addBtn('nscene', `${r}.scenes`, 'Add a scene'))}`); }).join('');
    const requestRows = (n.requests ?? []).map((x, k) => { const r = `${q}.requests.${k}`;
        const warn: string[] = [];
        if (x.who && !who.some(([id]) => id === x.who)) warn.push(`Nobody here has the id ${x.who}: it is never offered.`);
        if (x.again && !reqs.some(([id]) => id === x.again)) warn.push(`No request has the id ${x.again}.`);
        return fold(r, `<b data-notr>${esc(x.name)}</b> <small>${idTag(x.id, `${r}.id`)}${x.takes ? ` · ${esc(x.takes)}` : ''}</small>`, `<div class="mu-row mu-cw-inline"><span class="mu-cw-spacer"></span>${rowDel(r)}</div>
            <div class="mu-row2">${txt('Name', `${r}.name`, 'A song for a regular')}${sel('Who asks', `${r}.who`, withCur(who, x.who), 'opt')}</div>
            ${optArea('What they ask (the card\'s text)', `${r}.text`, 2, 'Could you sing the one from last week?')}
            <div class="mu-row2">${cond('Offered while (empty: whenever)', `${r}.when`, 'feels: Hannah friend')}${sel('Only on the track', `${r}.track`, withCur(tracks, x.track), 'opt')}</div>
            <div class="mu-row2">${sel('What it takes', `${r}.takes`, withCur(nightTakes(x.takes), x.takes), 'opt')}${sel('The skill rolled', `${r}.skill`, withCur(skills, x.skill), 'opt')}</div>
            <div class="mu-row2">${bounded('How hard (1–30; empty: the game\'s)', `${r}.dc`, 1, 30)}${bounded(`It pays (${sym})`, `${r}.pays.money`, 0, NIGHT_PAY_MAX)}</div>
            <div class="mu-row2">${bounded('Loyalty (−100–100)', `${r}.pays.loyalty`, -100, 100)}${bounded('Performance (−5–5)', `${r}.pays.perf`, -5, 5)}</div>
            ${bounded('Ranking points (0–100)', `${r}.pays.board`, 0, 100)}
            ${words('Its words (comma separated)', `${r}.words`, 'Checked against the limits of everyone in it.', 'song, duet')}
            <div class="mu-row2">${optTxt('The kind of outfit it puts on (empty: none)', `${r}.wear`, 'bunny')}${sel('Brings this one after it, done well', `${r}.again`, withCur([['', '(none)'], ...reqs.filter(([id]) => id !== x.id)], x.again), 'opt')}</div>
            ${flag('Only with adult content on', `${r}.adult`, '', true)}
            ${warn.map(m => `<p class="mu-warn">${esc(m)}</p>`).join('')}`); }).join('');
    return `<details class="mu-cw-kept" open><summary>${head}</summary>${note}
        <div class="mu-row mu-cw-inline"><small class="mu-muted">${track ? 'This track\'s night replaces the job\'s.' : 'Its nights, patrons, event nights and requests.'}</small><span class="mu-cw-spacer"></span><button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('trash')}<span>Remove the night</span></button></div>
        <span class="mu-cw-sub">What a night earns besides the hourly pay · ${esc(countOf(n.lines))}</span>
        ${lineRows || '<small class="mu-muted">None: the hourly pay only.</small>'}
        ${atMost(n.lines, M.lines, 'lines', addBtn('nline', `${q}.lines`, 'Add an earning line'))}
        <span class="mu-cw-sub">The kinds of customer who come (told in words) · ${esc(countOf(n.patrons))}</span>
        ${patronRows || '<small class="mu-muted">None.</small>'}
        ${atMost(n.patrons, M.patrons, 'kinds', addBtn('npatron', `${q}.patrons`, 'Add a kind of customer'))}
        <span class="mu-cw-sub">Drawn people who only exist at this bar · ${esc(countOf(n.people))}</span>
        <small class="mu-muted">Their cards are made the first time they come in; never among the world's people.</small>
        ${personRows || '<small class="mu-muted">None.</small>'}
        ${atMost(n.people, M.people, 'people', addBtn('nperson', `${q}.people`, 'Add a person'))}
        <span class="mu-cw-sub">Performers of the industry's roster who come as customers · ${esc(countOf(n.roster))}</span>
        ${guestRows || '<small class="mu-muted">None.</small>'}
        ${freeGuest ? atMost(n.roster, M.roster, 'guests', addBtn('nguest', `${q}.roster`, 'Add a performer')) : ''}
        <span class="mu-cw-sub">Event nights on the Calendar · ${esc(countOf(n.events))}</span>
        ${eventRows || '<small class="mu-muted">None.</small>'}
        ${atMost(n.events, M.events, 'event nights', addBtn('nevent', `${q}.events`, 'Add an event night'))}
        <span class="mu-cw-sub">Requests: small jobs with a story, offered a few at a time · ${esc(countOf(n.requests))}</span>
        ${requestRows || '<small class="mu-muted">None.</small>'}
        ${atMost(n.requests, M.requests, 'requests', addBtn('nrequest', `${q}.requests`, 'Add a request'))}
        ${lines(`The monthly ranking's made-up colleagues (one per line, at most ${esc(M.names)})`, `${q}.board.names`, 5, 'Hikari')}
        ${lines(`The bar's rules, for the AI and its events (one per line, at most ${esc(M.rules)})`, `${q}.rules`, 4, 'No dating the staff')}
        <span class="mu-cw-sub">The law's risks a week (0–1)</span>
        <div class="mu-row2">${bounded('An inspection', `${q}.risks.inspect`, 0, 1, 0.01)}${bounded('A raid', `${q}.risks.raid`, 0, 1, 0.01)}</div></details>`;
}
// A person's visits to the bars as a customer (by the bar job) and their stance on the player's work there. (The
// stance's records are kept apart from the industry's: sim/stance.ts, the seat `night`.)
function nightPersonRows(w: WorldDef, p: string, e: WorldDef['cast']['examples'][number]) {
    const v = e.visits, s = e.stance;
    // (only once a job is a bar's: before that there's no bar to come to, nor work there to think of)
    if (!anyNight(w) && !v && !s?.night) return '';
    const bars = barJobOpts(w), has = Object.keys(v ?? {}).filter(k => !BAD_KEYS.includes(k)), free = bars.filter(([id]) => !has.includes(id));
    const rows = has.map(k => `<div class="mu-cw-feel"><div class="mu-row mu-cw-inline"><label class="mu-field"><span>Comes to</span><select data-input="cw-rekey" data-path="${esc(`${p}.visits`)}" data-from="${esc(k)}">${[...bars.filter(([id]) => id === k || free.some(([f]) => f === id)), ...(bars.some(([id]) => id === k) ? [] : [[k, k] as Opt])].map(([id, l]) => `<option value="${esc(id)}" ${id === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${rowDel(`${p}.visits.${k}`)}</div>
        ${bars.some(([id]) => id === k) ? '' : `<p class="mu-warn">${esc(`${k} isn't a bar's job of this world.`)}</p>`}
        ${visitRows(`${p}.visits.${k}`, v?.[k], '0.3', '20:00 to 23:00')}</div>`).join('');
    const opts: Opt[] = [['', 'From their profile'], ...STANCES.map(x => [x, NIGHT_STANCE_NAMES[x]] as Opt)];
    return `<details class="mu-cw-kept" ${has.length || s?.night ? 'open' : ''}><summary>The night bars ${ADULT}</summary>
        <small class="mu-muted">Only while the Night bars system and adult content are on.</small>
        <span class="mu-cw-sub">The bars they come to as customers</span>
        ${rows || '<small class="mu-muted">None.</small>'}
        ${free.length ? addBtn('nvisit', `${p}.visits`, 'Add a bar they come to') : bars.length ? '' : '<small class="mu-muted">No job is a bar\'s yet (Jobs › The night bars).</small>'}
        ${selAct('Stance on the player\'s work at the night bars', 'cw-stance', `${p}.stance.night`, opts, s?.night ?? '')}
        <small class="mu-muted">It counts once they know (a rumor, seeing it, being told).</small></details>`;
}
// What the night's forms can leave that the loader would drop anyway: emptied lists, a request's emptied pay, an emptied
// ranking or risks, a night with nothing left; a person's emptied visits. Nothing else is touched (Tokyo saves as its file).
function tidyNight(w: WorldDef) {
    for (const o of w.occupations ?? []) for (const x of [o, ...Object.values(o.tracks ?? {})] as any[]) {
        const n = x?.night; if (!n || typeof n !== 'object') continue;
        for (const r of Array.isArray(n.requests) ? n.requests : []) if (r?.pays && typeof r.pays === 'object' && !Object.keys(r.pays).length) delete r.pays;
        for (const e of Array.isArray(n.events) ? n.events : []) if (Array.isArray(e?.scenes) && !e.scenes.length) delete e.scenes;
        for (const k of ['lines', 'patrons', 'people', 'roster', 'events', 'requests', 'rules']) if (Array.isArray(n[k]) && !n[k].length) delete n[k];
        if (n.board && !(Array.isArray(n.board.names) && n.board.names.length)) delete n.board;
        if (n.risks && typeof n.risks === 'object' && !Object.keys(n.risks).length) delete n.risks;
        if (!Object.keys(n).length) delete x.night;
    }
    for (const e of w.cast?.examples ?? []) if (e.visits && typeof e.visits === 'object' && !Object.keys(e.visits).length) delete e.visits;
}

/* ---------- the collection: halls, their groups, and slots (plans/collection.md, session E) ---------- */

// The systems a hall or a slot can need (its slot shown only with them on), as chips.
const systemOpts = (): [string, string][] => SYSTEMS.map(s => [s.id, s.name] as [string, string]);
const hallOptsOf = (w: WorldDef): [string, string][] => (w.collection?.halls ?? []).map(h => [h.id, `${h.icon ?? ''} ${h.name}`.trim()] as [string, string]);
// The storyline a slot is about (`thread: <id>`), for its plaques by ending.
const slotThread = (w: WorldDef, when: unknown) => {
    const c = typeof when === 'string' ? parseWhen(when).conds : [];
    const id = c.length === 1 && c[0].key === 'thread' && !c[0].not && c[0].values.length === 1 ? c[0].values[0].split(/\s+/)[0] : '';
    return id ? w.cast.examples.flatMap(e => e.threads ?? []).find(t => t.id === id) ?? null : null;
};
function tabCollection(w: WorldDef) {
    const c = w.collection, halls = c?.halls ?? [], slots = c?.slots ?? [];
    const missing = missingFromRecord(w);
    const f = halls.some(h => h.id === CW.sel.cslotHall) ? String(CW.sel.cslotHall) : '';
    const filter = `<label class="mu-field"><span>Show</span><select data-input="cw-cslothall">${[['', `Every hall · ${slots.length}`] as Opt, ...halls.map(h => [h.id, `${h.name} · ${slots.filter(s => s.hall === h.id).length}`] as Opt)]
        .map(([v, l]) => `<option value="${esc(v)}" ${v === f ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    const quick = missing.halls.length + missing.slots.length
        ? `<button data-act="cw-coll-quick">${icon('plus')}<span>${esc(`Add the record's missing slots · ${missing.slots.length}`)}</span></button><small class="mu-muted">A slot for every storyline, festival, city event, district, keepsake kind, your start's life goal, five, ten and twenty goals, and each kind of business at its top, from this world's own data. What's here already stays as it is.</small>`
        : '<small class="mu-muted">The record has a slot for everything this world has.</small>';
    return `${systemOn(w, 'collection') ? '' : '<p class="mu-warn">The collection is off in this world (Features › Systems): none of this plays until it is on.</p>'}
        <section class="mu-cw-sec"><h4>Collection</h4>
        <p class="mu-muted">Halls of slots. A record hall (the memories) fills by itself: a slot fills for good the first time its condition holds, and a game shows only the slots it can have (its start, its people, adult content, the systems on). Other halls hold the museum's pieces.</p>
        <div class="mu-row">${quick}</div></section>
        <section class="mu-cw-sec"><h4>Halls</h4>${master('chall', 'collection.halls', (h: HallDef) => `<b>${esc(h.icon ?? '')} ${esc(h.name)}</b><small>${h.record ? 'record · ' : ''}${esc(String(slots.filter(s => s.hall === h.id).length))} slots${h.adult ? ' · adult' : ''}</small>`,
            i => hallForm(w, i), 'chall', 'No halls yet.')}</section>
        <section class="mu-cw-sec"><h4>Slots</h4>${filter}${master('cslot', 'collection.slots', (s: SlotDef) => `<b>${esc(s.icon ?? '')} ${esc(s.name)}</b><small>${esc(halls.find(h => h.id === s.hall)?.groups.find(g => g.id === s.group)?.name ?? s.group)}${s.adult ? ' · adult' : ''}</small>`,
            i => slotForm(w, i), 'cslot', halls.length ? 'No slots yet.' : 'Add a hall first.', f ? (s: SlotDef) => s.hall === f : undefined)}</section>
        ${digsEditor(w)}
        ${museumEditor(w)}`;
}
function hallForm(w: WorldDef, i: number) {
    const p = `collection.halls.${i}`, h = (w.collection?.halls ?? [])[i]; if (!h) return '';
    const used = (id: string) => (w.collection?.slots ?? []).filter(s => s.hall === h.id && s.group === id).length;
    return `<div class="mu-row mu-cw-inline">${idTag(h.id)}</div>
        <div class="mu-row2">${txt('Name', `${p}.name`)}${optTxt('Icon (an emoji)', `${p}.icon`, '🗾')}</div>
        ${optTxt('A line under its name (optional)', `${p}.desc`, 'What you have lived here.')}
        <div class="mu-row2">${flag('The record (fills by itself; its own percentage)', `${p}.record`)}${flag('Only with adult content on', `${p}.adult`, '', true)}</div>
        ${h.record ? flag('A hall of its own (counted in neither percentage)', `${p}.apart`, 'Its own share is shown instead, and what fills in it is told only while it\'s open: a person\'s cabinet.') : ''}
        <span class="mu-cw-sub">Only with these systems on</span>${pairChips(systemOpts(), `${p}.needs`, true)}
        ${cond('Open when (a condition; empty: always)', `${p}.open`, 'goal: 3', 'A museum wing opens when this holds; its slots fill meanwhile.')}
        <span class="mu-cw-sub">Groups</span>
        ${(h.groups ?? []).map((g, k) => `<div class="mu-row2 mu-cw-inline">${idTag(g.id)}${txt('Name', `${p}.groups.${k}.name`)}${optTxt('Icon', `${p}.groups.${k}.icon`, '📖')}<small class="mu-muted">${esc(String(used(g.id)))} slots</small>${(h.groups ?? []).length > 1 && !used(g.id) ? `<button class="mu-ghost" data-act="cw-del" data-path="${p}.groups.${k}">${icon('trash')}</button>` : ''}</div>`).join('')}
        <button data-act="cw-add" data-what="cgroup" data-path="${p}.groups">${icon('plus')}<span>Add a group</span></button>
        <small class="mu-muted">A group with slots in it can't be removed: move them first. Taking a hall away takes its slots with it when the world loads.</small>`;
}
function slotForm(w: WorldDef, i: number) {
    const p = `collection.slots.${i}`, s = (w.collection?.slots ?? [])[i]; if (!s) return '';
    const h = (w.collection?.halls ?? []).find(x => x.id === s.hall);
    const groups: Opt[] = (h?.groups ?? []).map(g => [g.id, g.name] as Opt);
    const t = slotThread(w, s.when);
    const warn: string[] = [];
    if (!h) warn.push('Its hall is gone: pick one.');
    else if (!h.groups.some(g => g.id === s.group)) warn.push("Its group isn't one of this hall's: pick one.");
    if (h?.record && !s.when) warn.push('A record slot with no condition never fills.');
    if (s.who && !w.cast.examples.some(e => e.name === s.who || e.name.split(/\s+/)[0] === s.who)) warn.push(`Nobody called ${s.who} among the world's people.`);
    return `<div class="mu-row mu-cw-inline">${idTag(s.id)}</div>
        <div class="mu-row2">${sel('Hall', `${p}.hall`, withCur(hallOptsOf(w), s.hall))}${sel('Group', `${p}.group`, withCur(groups, s.group))}</div>
        <div class="mu-row2">${txt('Name', `${p}.name`)}${optTxt('Icon (an emoji)', `${p}.icon`, '🌸')}</div>
        ${sel('A person (their portrait on the tile)', `${p}.who`, withCur([['', '(nobody)'], ...peopleOpts(w).map(([v]) => [v.split(/\s+/)[0], v] as Opt)], s.who), 'opt')}
        ${cond(h?.record === false ? 'Filled when (a condition; a museum piece comes from its sources instead)' : 'Filled when (a condition)', `${p}.when`, 'attended: hanami', 'It fills for good the first time this holds: thread: mio_grades, attended: hanami, seen: all in shibuya, visited: all in shibuya, had: all charm, goal: 5, venture: cafe tier 4.')}
        ${optTxt('Hint on the empty slot (optional; empty: the condition in words)', `${p}.hint`, 'Be there on day 4 of spring.')}
        ${h && !h.record ? optTxt('Plaque (one line about the piece, shown once it\'s yours; optional)', `${p}.plaque`, 'Hokusai\'s great wave off Kanagawa.', '{{user}} is the player\'s name on the plaque.') : ''}
        ${h?.record && !t ? optTxt('Plaque (one line, shown once it fills; optional)', `${p}.plaque`, 'No. 7, the roof, at night.', '{{user}} is the player\'s name on the plaque.') : ''}
        ${t ?`<span class="mu-cw-sub">Plaques by ending (optional; empty: the ending's first sentence)</span>${(t.endings ?? []).map(e => optTxt(`${esc(e.id)}${e.good ? ' (good)' : ''}`, `${p}.plaques.${e.id}`, (e.text ?? '').slice(0, 80), '{{user}} is the player\'s name on the plaque.')).join('')}` : ''}
        <span class="mu-cw-sub">Only for these starts (none: every start)</span>${pairChips((w.starts ?? []).map(x => [x.id, x.name] as Opt), `${p}.starts`, true)}
        <span class="mu-cw-sub">Only with these systems on</span>${pairChips(systemOpts(), `${p}.needs`, true)}
        ${flag('Only with adult content on', `${p}.adult`, '', true)}
        ${s.pic ? `<p class="mu-muted">Picture: <code data-notr>${esc(s.pic)}</code> (set by the pictures' wiring)</p>` : ''}
        ${!h?.record || s.sources?.length || s.price !== undefined || s.needsUpgrade || s.bonus ? pieceRows(w, p, s) : ''}
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
/* ---------- (museum) a display piece's ways, price and upgrade (plans/collection.md, track 5, session M-E) ---------- */

// Each kind of source and the fields it reads (sim/museum.ts, sim/market.ts); a field the kind doesn't read is still
// shown while the file has it, so nothing in a world is out of reach.
const SOURCE_KINDS: [PieceSource['kind'], string][] = [['find', 'Found after a thing to do (or any at some places)'], ['sold', 'Sold at places'], ['festival', "A festival's stall, every year"],
    ['dealer', 'The dealer brings it'], ['auction', 'A lot at the sales'], ['ending', "A storyline's end (any ending)"], ['milestone', 'A milestone (free, once a condition holds)'],
    ['story', 'A street story'], ['replica', "A replica from the curator's workshop"], ['dig', 'A dig']];
const SOURCE_USES: Record<string, (keyof PieceSource)[]> = { find: ['action', 'at', 'when', 'chance', 'damaged'], sold: ['at', 'price', 'when'], festival: ['id', 'price'],
    dealer: ['price', 'chance', 'when'], auction: ['price', 'chance', 'when'], ending: ['id'], milestone: ['when'], story: ['id', 'when'], replica: ['when', 'price'], dig: ['id', 'chance', 'when'] };
const museumOf = (w: WorldDef) => w.collection?.museum;
const upgradeOptsOf = (w: WorldDef): Opt[] => (museumOf(w)?.upgrades ?? []).map(u => [u.id, `${u.icon ?? ''} ${u.name || u.id}`.trim()] as Opt);
// What world-check says of a source (its errors), said under it as it is edited.
function sourceIssues(w: WorldDef, x: PieceSource): string[] {
    const out: string[] = [], M = museumOf(w);
    const has = (l: { id: string }[] | undefined, id: unknown) => (l ?? []).some(y => y.id === id);
    const n01 = (v: unknown) => v === undefined || (typeof v === 'number' && v >= 0 && v <= 1);
    if (!SOURCE_USES[x.kind]) return ['Pick a kind of source.'];
    if (!n01(x.chance)) out.push('Its chance is 0 … 1.');
    if (x.damaged !== undefined && x.kind !== 'find') out.push('Only a find can come damaged.');
    const priced = () => { if (!(Number(x.price) > 0)) out.push('It needs a price.'); };
    if (x.kind === 'find') {
        if (!x.action && !x.at?.length) out.push('A find needs a thing to do or places.');
        if (x.action && !has(w.actions, x.action)) out.push(`No thing to do called ${x.action}.`);
        if (!(Number(x.chance) > 0)) out.push('A find with no chance never comes.');
    }
    if (x.kind === 'sold') { if (!x.at?.length) out.push('Sold nowhere: pick places.'); priced(); }
    if (x.kind === 'festival') { if (!x.id) out.push('Pick a festival.'); else if (!has(w.festivals, x.id)) out.push(`No festival called ${x.id}.`); priced(); }
    if (x.kind === 'dealer' || x.kind === 'auction') {
        priced();
        if (!M) out.push('The world has no museum: nobody brings it.');
        else if (x.kind === 'dealer' && !M.dealer) out.push('The museum has no dealer.');
        else if (x.kind === 'auction' && !M.auctions) out.push('The museum has no sales.');
    }
    if (x.kind === 'ending') { if (!x.id) out.push('Pick a storyline.'); else if (!w.cast.examples.some(e => (e.threads ?? []).some(t => t.id === x.id))) out.push(`No storyline called ${x.id}.`); }
    if (x.kind === 'milestone' && x.when == null) out.push('A milestone needs a condition.');
    if (x.kind === 'story') { if (!x.id && x.when == null) out.push('Pick a street story or write a condition (seen: x:n).'); else if (x.id && !has(w.stories, x.id)) out.push(`No street story called ${x.id}.`); }
    if (x.kind === 'replica') {
        if (x.when == null) out.push('A replica needs a condition: when its one-time way has passed.');
        priced();
        if (M && !M.upgrades.some(u => u.does === 'workshop')) out.push('No upgrade of the museum is a workshop, so no one makes it.');
    }
    if (x.kind === 'dig') { if (!x.id) out.push('Pick a dig.'); else if (!has(w.collection?.digs, x.id)) out.push(`No dig called ${x.id}.`); }
    return out;
}
function sourceRows(w: WorldDef, q: string, x: PieceSource) {
    const shows = (k: keyof PieceSource) => (SOURCE_USES[x.kind] ?? []).includes(k) || x[k] !== undefined;
    const sym = esc(w.currency.symbol);
    const idOpts: Opt[] = x.kind === 'festival' ? (w.festivals ?? []).map(f => [f.id, f.name || f.id] as Opt) : x.kind === 'ending' ? threadOpts(w) : x.kind === 'story' ? storyOpts(w) : x.kind === 'dig' ? digOptsOf(w) : [];
    const idLabel = x.kind === 'festival' ? 'Festival' : x.kind === 'ending' ? 'Storyline' : x.kind === 'story' ? 'Street story' : x.kind === 'dig' ? 'Dig' : 'Id';
    const whenPh = x.kind === 'milestone' ? 'venture: cafe tier 4' : x.kind === 'story' ? 'seen: ot_yanaka_st_enso:1' : x.kind === 'replica' ? 'seen: ot_yanaka_st_enso' : x.kind === 'sold' ? 'event: antique' : x.kind === 'dig' ? 'seen: ak_university_st_naumann' : 'knows: tamaki_puppies';
    const chanceLabel = x.kind === 'find' ? 'Chance after it (0 … 1)' : x.kind === 'dig' ? "How likely among the dig's pieces (0 … 1; empty: 1, as likely as any)" : 'How rare (0 … 1; empty: 1, as likely as any)';
    const at = x.at ?? [];
    return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><label class="mu-field"><span>Comes from</span><select data-input="cw-src-kind" data-path="${esc(`${q}.kind`)}">${withCur(SOURCE_KINDS, x.kind).map(([v, l]) => `<option value="${esc(v)}" ${v === x.kind ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label><span class="mu-cw-spacer"></span>
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button></div>
        ${shows('action') ? sel('After this thing to do', `${q}.action`, withCur([['', '(none: any thing to do at its places)'], ...w.actions.map(a => [a.id, a.label || a.name || a.id] as Opt)], x.action), 'opt') : ''}
        ${shows('id') ? sel(idLabel, `${q}.id`, withCur([['', '(pick one)'], ...idOpts], x.id), 'opt') : ''}
        ${shows('at') ? `<details class="mu-cw-kept" ${at.length ? '' : 'open'}><summary>${esc(x.kind === 'find' ? `Or any thing to do at these places · ${at.length}` : `Sold at · ${at.length}`)}</summary>${placeChecklist(w, `${q}.at`)}</details>` : ''}
        ${shows('price') || shows('chance') ? `<div class="mu-row2">${shows('price') ? num(x.kind === 'auction' ? `Estimate (${sym})` : `Price (${sym})`, `${q}.price`) : ''}${shows('chance') ? bounded(chanceLabel, `${q}.chance`, 0, 1, 0.05) : ''}</div>` : ''}
        ${shows('damaged') ? bounded('Odds it comes damaged (0 … 1; it counts once the workshop restores it)', `${q}.damaged`, 0, 1, 0.05) : ''}
        ${shows('when') ? cond(x.kind === 'milestone' ? 'When it comes (a condition)' : x.kind === 'replica' ? 'Offered once (a condition: its one-time way has passed)' : 'Only while (a condition; optional)', `${q}.when`, whenPh) : ''}
        ${sourceIssues(w, x).map(m => `<small class="mu-cw-err">${esc(m)}</small>`).join('')}</div>`;
}
// A display piece's part of the slot form: its ways (sources), the price shown on its empty tile, an upgrade it needs,
// and whether it's a bonus; with world-check's warnings.
function pieceRows(w: WorldDef, p: string, s: SlotDef) {
    const src = s.sources ?? [], M = museumOf(w), warn: string[] = [];
    if (!src.length && !s.when && !s.bonus) warn.push('A display piece with no source and no condition can never be had.');
    if (s.needsUpgrade && !M) warn.push(`It needs the upgrade ${s.needsUpgrade}, but the world has no museum: ignored.`);
    else if (s.needsUpgrade && !M!.upgrades.some(u => u.id === s.needsUpgrade)) warn.push(`The museum has no upgrade called ${s.needsUpgrade}.`);
    if (src.length && src.every(x => x.kind === 'milestone' || x.kind === 'story')) warn.push('Its only ways can pass (a milestone, a story): give it a second one (the dealer, a shop, a replica).');
    if (s.bonus && s.when) warn.push('A bonus piece with a condition fills like a record slot.');
    return `<span class="mu-cw-sub">Where the piece comes from (any one way)</span>
        ${src.map((x, k) => sourceRows(w, `${p}.sources.${k}`, x)).join('') || '<small class="mu-muted">No ways yet: a piece needs at least one (or a condition, as a memento).</small>'}
        <button class="mu-ghost" data-act="cw-add" data-what="csrc" data-path="${esc(`${p}.sources`)}">${icon('plus')}<span>Add a way to have it</span></button>
        <div class="mu-row2">${num(`Price on the empty tile (${esc(w.currency.symbol)}; optional)`, `${p}.price`)}${sel('Needs an upgrade of the museum', `${p}.needsUpgrade`, withCur([['', '(none)'], ...upgradeOptsOf(w)], s.needsUpgrade), 'opt')}</div>
        ${flag('A bonus piece', `${p}.bonus`, 'Shown in a gold frame and never counted in a percentage, so it can come after 100%.')}
        ${partsRows(w, p, s)}
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
/* ---------- (nature) a piece of parts, and the digs (plans/collection.md, track 6, session N-E) ---------- */

const PART_ID = /^[a-z0-9_]+$/;
const digOptsOf = (w: WorldDef): Opt[] => (w.collection?.digs ?? []).map(d => [d.id, d.name || d.id] as Opt);
const hasWorkshop = (M: MuseumDef | undefined) => !!M?.upgrades?.some(u => u.does === 'workshop');
// What world-check says of a piece of parts (its parts and mounting), said under them as they're edited.
export function partsIssues(w: WorldDef, s: SlotDef): string[] {
    const out: string[] = [], M = museumOf(w), parts = Array.isArray(s.parts) ? s.parts : [];
    for (const x of parts) if (!PART_ID.test(String(x))) out.push(`${x}: a part's id is lowercase letters, digits and _ only (dropped when the world loads).`);
    if (parts.length && !(s.sources ?? []).some(x => x.kind === 'dig')) out.push('Its parts come from a dig: give it a way from one (A dig).');
    if (s.mount) {
        if (!parts.length) out.push('Mounting is for a piece of parts: without parts it is dropped when the world loads.');
        if (!(Number.isFinite(s.mount.price) && Number.isFinite(s.mount.days))) out.push('Mounting needs a price and days, or it is dropped when the world loads.');
        if (!M) out.push('The world has no museum: the piece fills the moment its last part comes, mounting is ignored.');
        else if (!hasWorkshop(M)) out.push('No upgrade of the museum is a workshop, so no one mounts it.');
    }
    return out;
}
// A display piece's parts (a fossil found bone by bone), a picture per part, and the workshop's mounting.
function partsRows(w: WorldDef, p: string, s: SlotDef) {
    const parts = Array.isArray(s.parts) ? s.parts : [], pics = s.partPics ?? {}, sym = esc(w.currency.symbol);
    const pic = (x: string) => { const f = typeof own(pics, x) === 'string' ? own(pics, x)! : '', url = f ? worldFile(w, f) : '';
        return `<div class="mu-row mu-cw-inline">${url ? `<img src="${esc(url)}" alt="" loading="lazy" style="width:40px;height:40px;object-fit:cover;border-radius:4px">` : ''}<code data-notr>${esc(x)}</code>
            <small class="mu-muted">${f ? `<code data-notr>${esc(f)}</code> (set by the pictures' wiring)` : "No picture yet: the slot's icon"}</small></div>`; };
    return `<span class="mu-cw-sub">Its parts (a piece found part by part; optional)</span>
        ${words('Parts (ids, separated by commas)', `${p}.parts`, 'Each part comes on its own from its ways (a dig); the slot fills once they are all in and, with a museum, mounted.', 'skull, tusk, leg')}
        ${parts.length ? `<span class="mu-cw-sub">A picture per part</span>${parts.map(x => pic(String(x))).join('')}` : ''}
        ${s.mount ? `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><span class="mu-cw-sub">Mounted by the workshop once every part is in</span><span class="mu-cw-spacer"></span><button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${p}.mount`)}" title="Remove">${icon('x')}</button></div>
            <div class="mu-row2">${bounded(`Its price (${sym})`, `${p}.mount.price`, 0, MUSEUM_PRICE_MAX)}${bounded('Days it takes', `${p}.mount.days`, 1, 60)}</div></div>`
            : parts.length ? `<button class="mu-ghost" data-act="cw-add" data-what="cmount" data-path="${esc(`${p}.mount`)}">${icon('plus')}<span>Add mounting by the workshop</span></button><small class="mu-muted">Without mounting it fills the moment its last part comes.</small>` : ''}
        ${partsIssues(w, s).map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// The places a thing to do is done at by its own data (a pin, a list of places, the place's own list); tags bring
// generic ones to many places, which a dig's things to do shouldn't be.
const actsAt = (w: WorldDef, pid: string) => { const pl = w.places.find(x => x.id === pid);
    return w.actions.filter(a => !!pid && (a.place === pid || !!a.places?.includes(pid) || !!pl?.actions?.includes(a.id))); };
// What world-check says of a dig, at the top of its form.
export function digIssues(w: WorldDef, d: DigDef): string[] {
    const out: string[] = [], pl = w.places.find(x => x.id === d.place), M = museumOf(w), acts = Array.isArray(d.actions) ? d.actions : [];
    if (!String(d.name ?? '').trim()) out.push('No name: it shows as its id.');
    if (!d.place) out.push('Pick its place: without one the dig is dropped when the world loads.');
    else if (!pl) out.push(`No place called ${d.place}.`);
    if (!acts.length) out.push('It needs at least one thing to do that digs: without one it is dropped when the world loads.');
    const here = new Set(actsAt(w, d.place).map(a => a.id));
    for (const id of acts) { const a = w.actions.find(x => x.id === id); if (!a) out.push(`No thing to do called ${id}.`); else if (pl && !here.has(id)) out.push(`${a.label || a.name || id} isn't done at ${pl.name}.`); }
    if (d.season == null || (typeof d.season === 'string' && !d.season.trim())) out.push('It needs a season (a condition): without one it is dropped when the world loads.');
    if (typeof d.sure === 'number' && typeof d.most === 'number' && d.sure > d.most) out.push(`Days that make sure of a find (${d.sure}) should be no more than the finds a season at most (${d.most}).`);
    if (d.lend && !M) out.push('Lent to a museum, but the world has none: its finds come straight to the collection.');
    else if (d.lend) {
        const asks = (v: unknown) => typeof v === 'string' && parseWhen(v).conds.some(c => c.key === 'museum' && !c.not);
        if (!asks(d.season) && !acts.some(id => asks(w.actions.find(a => a.id === id)?.when))) out.push('Its finds come only once the museum is open: ask museum: open in its season or its things to do, or days dug before then find nothing.');
    }
    if (!(w.collection?.slots ?? []).some(s => (s.sources ?? []).some(x => x.kind === 'dig' && x.id === d.id))) out.push('No piece comes from this dig yet (a piece\'s way: A dig).');
    return out;
}
function digForm(w: WorldDef, i: number) {
    const p = `collection.digs.${i}`, d = w.collection?.digs?.[i]; if (!d) return '';
    const here: Opt[] = actsAt(w, d.place).map(a => [a.id, a.label || a.name || a.id] as Opt);
    const pieces = (w.collection?.slots ?? []).filter(s => (s.sources ?? []).some(x => x.kind === 'dig' && x.id === d.id));
    return `<div class="mu-row mu-cw-inline">${idTag(d.id)}</div>
        ${digIssues(w, d).map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}
        <div class="mu-row2">${txt('Name', `${p}.name`, "Hijiri University's autumn dig")}${sel('Its place', `${p}.place`, withCur(placeOpts(w, '(pick one)'), d.place))}</div>
        <span class="mu-cw-sub">The things to do that dig there</span>${here.length || d.actions?.length ? pairChips(withCurAll(here, d.actions), `${p}.actions`, true) : '<small class="mu-muted">This place has no things to do of its own yet (Things to do › Where).</small>'}
        ${cond('Its season (a condition; each time it holds again is a season of its own)', `${p}.season`, 'season: autumn; museum: open')}
        <div class="mu-row2">${bounded('A day\'s odds of a find (0 … 1; optional)', `${p}.chance`, 0, 1, 0.05)}${bounded('Days in a season that make sure of a find (optional)', `${p}.sure`, 0, 60)}</div>
        <div class="mu-row2">${bounded('Finds in a season at most (optional)', `${p}.most`, 1, 50)}${flag('Its finds are lent to the museum', `${p}.lend`, 'They come only to an open museum, on loan.')}</div>
        <span class="mu-cw-sub">${esc(`Pieces from this dig · ${pieces.length}`)}</span>
        ${pieces.length ? `<div class="mu-chips">${pieces.map(s => `<span class="mu-chip">${esc(`${s.icon ?? ''} ${s.name}`.trim())}${s.parts?.length ? ` <small>${esc(`· ${s.parts.length} parts`)}</small>` : ''}</span>`).join('')}</div>` : '<small class="mu-muted">None yet: a piece gets a way from it in its slot (Where the piece comes from › A dig).</small>'}`;
}
function digsEditor(w: WorldDef) {
    const c = w.collection; if (!c?.halls?.length) return '';
    return `<section class="mu-cw-sec"><h4>Digs</h4>
        <p class="mu-muted">A dig at one of the world's places: its things to do dig while its season holds, each season counted apart. A day dug rolls for one of the pieces whose way is this dig; some days in a season make sure of a find, and a season gives so many at most. A piece of parts (a fossil) comes part by part.</p>
        ${master('cdig', 'collection.digs', (d: DigDef) => `<b>${esc(d.name || d.id)}</b><small>${esc(w.places.find(x => x.id === d.place)?.name ?? d.place ?? '')}${esc(` · ${(c.slots ?? []).filter(s => (s.sources ?? []).some(x => x.kind === 'dig' && x.id === d.id)).length} pieces`)}${d.lend ? ' · lent' : ''}</small>`,
            i => digForm(w, i), 'cdig', 'No digs yet.')}</section>`;
}
/* ---------- (museum) the museum itself: place, offer, upgrades, renown, the dealer, the sales, shows ---------- */

const UPGRADE_DOES: Opt[] = [['', '(nothing more: renown, or a wing)'], ['climate', 'A climate room (pieces that need it)'], ['security', 'Security (pieces that need it)'], ['guard', 'A night guard (pieces that need it; stops a theft)'],
    ['workshop', 'A workshop (restores damaged pieces, makes replicas)'], ['reading', 'A reading room (finds come more often)'], ['exhibition', 'An exhibition hall (shows)']];
// (storylines, M-K) the couple an ending starts between its person and the player (held to what their tier allows)
const ENDING_COUPLE: Opt[] = [['', '(no change)'], ['dating', 'Dating'], ['engaged', 'Engaged'], ['married', 'Married']];
const RUNG_LABELS =['Free', 'R1', 'R2', 'R3', 'R4', 'R5'];
// What world-check says of the museum (its errors and the notes that matter), said at the top of its form.
function museumIssues(w: WorldDef, M: MuseumDef): string[] {
    const out: string[] = [], halls = w.collection?.halls ?? [], ups = M.upgrades ?? [];
    if (!w.places.some(x => x.id === M.place)) out.push(M.place ? `No place called ${M.place}.` : 'Pick its place.');
    if (!String(M.name ?? '').trim()) out.push('It needs a name.');
    const ow = M.offer?.when;
    if (ow == null || (typeof ow === 'string' && !ow.trim())) out.push('The offer needs a condition: without one the museum is dropped when the world loads.');
    else if (typeof ow === 'string') for (const c of parseWhen(ow).conds) if (c.key === 'seen' && !c.not) for (const v of c.values) if (!/^all\s/i.test(v) && !(w.stories ?? []).some(s => s.id === v.split(':')[0])) out.push(`The offer names the street story ${v.split(':')[0]}, which the world doesn't have.`);
    if (M.curator && !w.cast.examples.some(e => e.name === M.curator || e.name.split(/\s+/)[0] === M.curator)) out.push(`Nobody called ${M.curator} among the world's people.`);
    if (M.curatorJob && !w.occupations.some(o => o.id === M.curatorJob)) out.push(`No job called ${M.curatorJob}.`);
    const lv = M.renown?.levels ?? [];
    lv.forEach((l, i) => { if (!String(l.name ?? '').trim()) out.push(`Renown level ${i + 1} needs a name.`); if (i && !(Number(l.at) > Number(lv[i - 1].at))) out.push(`Renown level ${i + 1} should be above the one before it.`); });
    if (M.renown?.rung && M.renown.rung.length !== 6) out.push('Renown by rung needs six numbers (free, R1 … R5).');
    if (M.auctions) {
        if (!w.places.some(x => x.id === M.auctions!.place)) out.push('Pick the place of the sales.');
        if (!(M.auctions.days ?? []).length) out.push('The sales need at least one day of the season.');
    }
    if (M.shows && !ups.some(u => u.does === 'exhibition')) out.push('No upgrade is an exhibition hall, so no show can be held.');
    // (R-b) royalties
    const rc = M.royalties?.curve ?? [];
    if (M.royalties) {
        if (!rc.some(x => Number(x.pay) > 0)) out.push('Royalties need a point that pays something: without one they are dropped when the world loads.');
        rc.forEach((x, i) => { if (i && !(Number(x.at) > Number(rc[i - 1].at))) out.push(`Royalty point ${i + 1} should be at a higher percentage than the one before it.`); });
        (M.royalties.steps ?? []).forEach((x, i) => { if (!String(x.line ?? '').trim()) out.push(`Royalty line ${i + 1} needs its words: without them it is dropped when the world loads.`); });
    }
    for (const h of halls) if (!h.record && (w.collection?.slots ?? []).some(s => s.hall === h.id && s.sources?.length) && !ups.some(u => u.opens === h.id)) out.push(`No wing opens ${h.name}: its pieces show only in the first room.`);
    return out;
}
function upgradeIssues(w: WorldDef, u: MuseumUpgrade): string[] {
    const out: string[] = [], h = (w.collection?.halls ?? []).find(x => x.id === u.opens);
    if (!String(u.name ?? '').trim()) out.push('It needs a name: without one it is dropped when the world loads.');
    if (!(Number(u.price) > 0)) out.push('It needs a price.');
    if (u.opens && !h) out.push(`No hall called ${u.opens}.`);
    if (h?.adult && !u.adult) out.push(`It opens ${h.name}, an adult hall: mark it adult too.`);
    for (const n of u.needs ?? []) if (!(museumOf(w)?.upgrades ?? []).some(x => x.id === n)) out.push(`It needs ${n}, which isn't an upgrade.`);
    return out;
}
function upgradeForm(w: WorldDef, i: number) {
    const p = `collection.museum.upgrades.${i}`, u = museumOf(w)?.upgrades?.[i]; if (!u) return '';
    const others: Opt[] = upgradeOptsOf(w).filter(([id]) => id !== u.id);
    const halls: Opt[] = (w.collection?.halls ?? []).filter(h => !h.record).map(h => [h.id, `${h.icon ?? ''} ${h.name}`.trim()] as Opt);
    return `<div class="mu-row mu-cw-inline">${idTag(u.id)}</div>
        <div class="mu-row2">${txt('Name', `${p}.name`, 'The Art wing')}${optTxt('Icon (an emoji)', `${p}.icon`, '🖼️')}</div>${picField(`${p}.pic`, `item-${u.id}`)}
        ${optTxt('What it does, in a line (optional)', `${p}.desc`, 'Puts the whole Art hall on show.')}
        <div class="mu-row2">${num(`Price (${esc(w.currency.symbol)})`, `${p}.price`)}${num('Renown it adds (optional)', `${p}.renown`)}</div>
        <div class="mu-row2">${sel('A wing: puts this hall on show', `${p}.opens`, withCur([['', '(not a wing)'], ...halls], u.opens), 'opt')}${sel('What else it does', `${p}.does`, withCur(UPGRADE_DOES, u.does), 'opt')}</div>
        ${others.length || u.needs?.length ? `<span class="mu-cw-sub">Needs these upgrades first</span>${pairChips(withCurAll(others, u.needs), `${p}.needs`, true)}` : ''}
        <div class="mu-row2">${cond('Offered when (optional)', `${p}.when`, 'museum: renown 2')}${flag('Only with adult content on', `${p}.adult`, '', true)}</div>
        ${upgradeIssues(w, u).map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// A pair of numbers ([renown level, stock], a bid's lowest and highest share) as two fields, or a button to add it.
function pairRows(p: string, v: unknown, labels: [string, string], add: string, lo: number, hi: number, step = 1) {
    if (!Array.isArray(v)) return `<button class="mu-ghost" data-act="cw-add" data-what="mpair" data-path="${esc(p)}" data-v="${esc(`${lo},${step === 1 ? lo + 1 : lo + step}`)}">${icon('plus')}<span>${esc(add)}</span></button>`;
    return `<div class="mu-row mu-cw-inline">${bounded(labels[0], `${p}.0`, lo, hi, step)}${bounded(labels[1], `${p}.1`, lo, hi, step)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(p)}" title="Remove">${icon('x')}</button></div>`;
}
// A part of the museum that is there whole or not at all (the dealer, the sales, shows): its fields, or a button.
const mpart = (p: string, on: boolean, head: string, add: string, body: () => string) => on
    ? `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><span class="mu-cw-sub">${esc(head)}</span><span class="mu-cw-spacer"></span><button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(p)}" title="Remove">${icon('x')}</button></div>${body()}</div>`
    : `<button class="mu-ghost" data-act="cw-add" data-what="mpart" data-path="${esc(p)}">${icon('plus')}<span>${esc(add)}</span></button>`;
function museumEditor(w: WorldDef) {
    const c = w.collection; if (!c?.halls?.length) return '';
    const M = c.museum, q = 'collection.museum', sym = esc(w.currency.symbol);
    if (!M) return `<section class="mu-cw-sec"><h4>Museum</h4><p class="mu-muted">A museum of your own: a place hidden until it's yours, an offer to take it on, upgrades and wings, renown and visitors, a dealer and sales. Without one, display halls are a plain collection (finds, shops, festivals, endings, stories, milestones).</p>
        <button data-act="cw-add" data-what="museum">${icon('plus')}<span>Add a museum</span></button></section>`;
    const lv = M.renown?.levels ?? [], d = M.dealer, a = M.auctions, sh = M.shows;
    const people: Opt[] = [['', '(nobody)'], ...peopleOpts(w).map(([v]) => [v.split(/\s+/)[0], v] as Opt)];
    return `<section class="mu-cw-sec"><div class="mu-row mu-cw-inline"><h4>Museum</h4><span class="mu-cw-spacer"></span><button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${q}">${icon('trash')}<span>Remove the museum</span></button></div>
        <p class="mu-muted">Pieces you own sit in cases at home until the museum is taken on; its first room shows some of any hall, and each wing puts a whole hall on show. Upgrades raise its renown, renown brings visitors and their money each week.</p>
        ${museumIssues(w, M).map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}
        <div class="mu-row2">${txt('Name', `${q}.name`, 'The Kurahashi kura')}${sel('Its place (hidden until it is yours)', `${q}.place`, withCur(placeOpts(w, '(pick one)'), M.place))}</div>
        <div class="mu-row2">${cond('It can be taken on once (a condition)', `${q}.offer.when`, 'seen: ot_yanaka_st_kura')}${num(`Its price (${sym})`, `${q}.offer.price`)}</div>
        <div class="mu-row2">${num('Pieces on show at home before it opens (cases)', `${q}.cases`)}${num('Pieces its first room shows (any hall, before wings)', `${q}.room`)}</div>
        <div class="mu-row2">${sel('Its curator', `${q}.curator`, withCur(people, M.curator), 'opt')}${sel('The job the opening gives them', `${q}.curatorJob`, withCur([['', '(their own)'], ...jobOpts(w)], M.curatorJob), 'opt')}</div>
        <h4>Upgrades</h4>${master('mup', `${q}.upgrades`, (u: MuseumUpgrade) => `<b>${esc(u.icon ?? '')} ${esc(u.name || u.id)}</b><small>${esc(money(w, Number(u.price) || 0))}${u.opens ? ' · a wing' : ''}${u.adult ? ' · adult' : ''}</small>`, i => upgradeForm(w, i), 'mup', 'No upgrades yet.')}
        <h4>Renown</h4>
        ${M.renown ? `<span class="mu-cw-sub">Levels (renown points it takes, and how it's known)</span>
            ${lv.map((_l, k) => `<div class="mu-row mu-cw-inline">${num('At', `${q}.renown.levels.${k}.at`)}${txt('Known as', `${q}.renown.levels.${k}.name`, 'a local secret')}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${q}.renown.levels.${k}" title="Remove">${icon('x')}</button></div>`).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="mlevel" data-path="${q}.renown.levels">${icon('plus')}<span>Add a level</span></button>
            <span class="mu-cw-sub">Renown per piece on show, by its price's rung (a replica counts half)</span>
            <div class="mu-cw-effects">${RUNG_LABELS.map((l, k) => bounded(l, `${q}.renown.rung.${k}`, 0, 100)).join('')}</div>
            ${num(`Visitors' money a week per renown point (${sym})`, `${q}.renown.income`)}`
            : `<button class="mu-ghost" data-act="cw-add" data-what="mpart" data-path="${q}.renown">${icon('plus')}<span>Add renown</span></button>`}
        <h4>The dealer, the sales and shows</h4>
        ${mpart(`${q}.dealer`, !!d, 'The dealer: a visit with pieces to sell', 'Add a dealer', () => `<div class="mu-row2">${bounded('Comes every (days)', `${q}.dealer.every`, 1, 112)}${bounded('Pieces each visit', `${q}.dealer.stock`, 1, 12)}</div>
            <div class="mu-row2">${bounded('Brings a missing piece within (visits)', `${q}.dealer.pity`, 1, 100)}${bounded('More for asking for a piece (0.1: +10%)', `${q}.dealer.ask`, 0, 5, 0.05)}</div>
            ${bounded('More for a piece whose one-time way has passed (0.5: +50%)', `${q}.dealer.late`, 0, 5, 0.05)}
            ${pairRows(`${q}.dealer.more`, d?.more, ['From renown level', 'Pieces each visit'], 'More pieces from a renown level', 0, 100)}
            ${rivalDealer(w, q, d)}`)}
        ${mpart(`${q}.auctions`, !!a, 'The sales: lots to bid on, a rival collector', 'Add sales', () => `<div class="mu-row2">${sel('Where', `${q}.auctions.place`, withCur(placeOpts(w, '(pick one)'), a?.place))}${bounded('From (hour)', `${q}.auctions.from`, 0, 23.5, 0.5)}</div>
            <span class="mu-cw-sub">On these days of each season</span>${numChips(Array.from({ length: 14 }, (_x, k) => [String(k + 1), String(k + 1)] as Opt), `${q}.auctions.days`)}
            <div class="mu-row2">${bounded('Lots each sale', `${q}.auctions.lots`, 1, 20)}${bounded('A lost lot comes back within (sales)', `${q}.auctions.back`, 1, 20)}</div>
            ${bounded('A lot that comes back costs more by (0.2: +20%)', `${q}.auctions.again`, 0, 5, 0.05)}
            ${pairRows(`${q}.auctions.more`, a?.more, ['From renown level', 'Lots each sale'], 'More lots from a renown level', 0, 100)}
            ${a?.rival ? `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><span class="mu-cw-sub">The rival who bids against you</span><span class="mu-cw-spacer"></span><button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${q}.auctions.rival" title="Remove">${icon('x')}</button></div>
                <div class="mu-row2">${bounded('Odds she wants a lot (0 … 1)', `${q}.auctions.rival.wants`, 0, 1, 0.05)}${bounded('More per renown level (0.05: +5%)', `${q}.auctions.rival.perLevel`, 0, 1, 0.01)}</div>
                ${pairRows(`${q}.auctions.rival.top`, a.rival.top, ['Her top bid, lowest (× the estimate)', 'Highest'], 'Her top bid', 1, 10, 0.05)}
                ${sel("She is (one of the world's people; empty: a collector in words only)", `${q}.auctions.rival.who`, withCur([['', '(nobody: words only)'], ...peopleOpts(w)], a.rival.who), 'opt')}</div>`
                : `<button class="mu-ghost" data-act="cw-add" data-what="mpart" data-path="${q}.auctions.rival">${icon('plus')}<span>Add a rival</span></button>`}`)}
        ${mpart(`${q}.shows`, !!sh, 'Shows in the exhibition hall', 'Add shows', () => `<div class="mu-row2">${num(`A show's price (${sym})`, `${q}.shows.price`)}${num('Renown while it is on', `${q}.shows.renown`)}</div>
            <div class="mu-row2">${num('Lasting renown per theme shown', `${q}.shows.lasting`)}${num('Lasting renown from shows at most', `${q}.shows.most`)}</div>
            ${num('Pieces on show a theme needs', `${q}.shows.min`)}`)}
        ${loansEditor(w, q, M)}
        ${royaltiesEditor(w, q, M)}
        ${mpart(`${q}.eye`, !!(M as any).eye, "The curator's eye: finds come damaged less often, for good", "Add the curator's eye", () => `<div class="mu-row2">${cond('Once (a condition)', `${q}.eye.when`, 'did: ot_kura_lesson 5')}${bounded('Damaged odds × (0 … 1)', `${q}.eye.damaged`, 0, 1, 0.05)}</div>`)}</section>`;
}
// (C-7) The dealer as one of the world's people, and the pieces her tier adds to a visit.
function rivalDealer(w: WorldDef, q: string, d: NonNullable<MuseumDef['dealer']> | undefined) {
    return `<div class="mu-row2">${sel("She is (one of the world's people; empty: a dealer in words only)", `${q}.dealer.who`, withCur([['', '(nobody: words only)'], ...peopleOpts(w)], d?.who), 'opt')}<span></span></div>
        ${pairRows(`${q}.dealer.extra`, d?.extra, ['From her tier (0 = the first)', 'More pieces each visit'], 'More pieces from one of her tiers', 0, 20)}`;
}
// (C-7) Someone's foundation borrowing your pieces for a season (RR-1): who, from when, the fee by rung, the rules.
function loansEditor(w: WorldDef, q: string, M: MuseumDef) {
    const L = M.loans, sym = esc(w.currency.symbol);
    return mpart(`${q}.loans`, !!L, 'Loans: someone borrows a piece of yours for a season, for a fee', 'Add loans', () => `<p class="mu-muted">At the start of each season she asks for one piece of yours on show that you took from her at a sale (or one named below), of the lowest rung or more; lent, it brings the fee and is away until the season's last day: no renown from it, still counted as yours.</p>
        <div class="mu-row2">${sel('Who borrows', `${q}.loans.who`, withCur([['', '(pick one)'], ...peopleOpts(w)], L?.who))}${cond('From when (a condition)', `${q}.loans.when`, 'tier: Ayame 1')}</div>
        <span class="mu-cw-sub">The fee a season by the piece's rung (${sym}; 0: never asked for)</span>
        <div class="mu-cw-effects">${RUNG_LABELS.slice(1).map((l, k) => num(l, `${q}.loans.fees.${k}`)).join('')}</div>
        <div class="mu-row2">${bounded('The lowest rung she asks for (1–5)', `${q}.loans.min`, 1, 5)}${bounded('Days to answer', `${q}.loans.wait`, 1, 56)}</div>
        <div class="mu-row2">${bounded('Days before the same piece is asked for again', `${q}.loans.again`, 0, 999)}${sel("Where it's shown (the AI is told there)", `${q}.loans.place`, withCur([['', '(nowhere in particular)'], ...placeOpts(w, '(pick one)').filter(o => o[0])], L?.place), 'opt')}</div>
        <div class="mu-row2">${optTxt("What it's lent for", `${q}.loans.label`, "the Mikage Foundation's season exhibition")}${words('Pieces she asks for however they came (slot ids, comma-separated)', `${q}.loans.also`, "Her grandmother's screen, for one.", 'art_korin_irises')}</div>`);
}
// (R-b) The museum's name on things: what a week of royalties pays by the museum's percentage, and the lines said as it
// grows (and what the AI is told from then on).
function royaltiesEditor(w: WorldDef, q: string, M: MuseumDef) {
    const R = M.royalties, sym = esc(w.currency.symbol);
    return mpart(`${q}.royalties`, !!R, "Royalties: the museum's name on books, prints and television, paid each Monday", 'Add royalties', () => `<p class="mu-muted">Once the museum is yours, each Monday it earns by its percentage (the display halls, not a record): nothing below the first point, a straight line between two points, the last one's above it. Lent pieces count; renown and shows don't change it.</p>
        <span class="mu-cw-sub">What a week pays (${sym}) at a percentage</span>
        ${(R?.curve ?? []).map((_p, k) => `<div class="mu-row mu-cw-inline">${bounded('At (%)', `${q}.royalties.curve.${k}.at`, 0, 100)}${num(`A week (${sym})`, `${q}.royalties.curve.${k}.pay`)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${q}.royalties.curve.${k}" title="Remove">${icon('x')}</button></div>`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="mroypt" data-path="${q}.royalties.curve">${icon('plus')}<span>Add a point</span></button>
        <span class="mu-cw-sub">Lines as it grows (said once, the first time the museum reaches the percentage)</span>
        ${(R?.steps ?? []).map((_s, k) => `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${bounded('At (%)', `${q}.royalties.steps.${k}.at`, 1, 100)}<span class="mu-cw-spacer"></span><button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${q}.royalties.steps.${k}" title="Remove">${icon('x')}</button></div>
            ${txt('The line (in the news)', `${q}.royalties.steps.${k}.line`, "A Jinbōchō publisher wants a book of the kura's prints.")}
            ${optTxt('What the AI is told from then on', `${q}.royalties.steps.${k}.ai`, "A book of the kura's prints is in the shops.")}</div>`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="mroystep" data-path="${q}.royalties.steps">${icon('plus')}<span>Add a line</span></button>`);
}
// (C-7) What the loans and the women's names can leave empty: an unpicked person, an empty label, place or list; a
// tier's unset opening feelings and an emptied line about the others.
function tidyRival(w: WorldDef) {
    for (const e of w.cast?.examples ?? []) for (const t of e.tiers ?? []) {
        if (t.sets) { for (const k of ['f', 'r'] as const) if (!t.sets[k]) delete t.sets[k]; if (!Object.keys(t.sets).length) delete t.sets; }
        if (Array.isArray(t.about)) { t.about = t.about.filter(a => a && String(a.ai ?? '').trim() && (typeof a.when !== 'string' || a.when.trim())); if (!t.about.length) delete t.about; }
    }
    const M = w.collection?.museum; if (!M) return;
    if (M.dealer && typeof M.dealer.who === 'string' && !M.dealer.who.trim()) delete M.dealer.who;
    if (M.dealer?.extra && (!Array.isArray(M.dealer.extra) || M.dealer.extra.length !== 2 || Array.from(M.dealer.extra).some(x => typeof x !== 'number' || !isFinite(x)))) delete M.dealer.extra;
    if (M.auctions?.rival && typeof M.auctions.rival.who === 'string' && !M.auctions.rival.who.trim()) delete M.auctions.rival.who;
    const L = M.loans; if (!L) return;
    for (const k of ['label', 'place'] as const) if (typeof L[k] === 'string' && !L[k]!.trim()) delete L[k];
    if (Array.isArray(L.also) && !L.also.length) delete L.also;
    if (Array.isArray(L.fees)) L.fees = Array.from({ length: 5 }, (_x, k) => (typeof L.fees[k] === 'number' && isFinite(L.fees[k]) ? L.fees[k] : 0));
}
// (the collection) What the forms can leave empty: optional texts, chips, plaques; a block with no hall left goes.
function tidyCollection(w: WorldDef) {
    const c = w.collection; if (!c) return;
    for (const h of c.halls ?? []) {
        for (const k of ['icon', 'desc', 'open'] as const) if (typeof h[k] === 'string' && !(h[k] as string).trim()) delete h[k];
        if (Array.isArray(h.needs) && !h.needs.length) delete h.needs;
        for (const g of h.groups ?? []) if (typeof g.icon === 'string' && !g.icon.trim()) delete g.icon;
    }
    for (const s of c.slots ?? []) {
        for (const k of ['icon', 'hint', 'who', 'when'] as const) if (typeof s[k] === 'string' && !(s[k] as string).trim()) delete s[k];
        for (const k of ['needs', 'starts'] as const) if (Array.isArray(s[k]) && !s[k]!.length) delete s[k];
        if (s.plaques) { for (const [k, v] of Object.entries(s.plaques)) if (typeof v !== 'string' || !v.trim()) delete s.plaques[k]; if (!Object.keys(s.plaques).length) delete s.plaques; }
        // (museum) an emptied list of ways or of places, an empty condition, an upgrade unpicked
        for (const x of s.sources ?? []) { if (Array.isArray(x.at) && !x.at.length) delete x.at; for (const k of ['action', 'id', 'when'] as const) if (typeof x[k] === 'string' && !(x[k] as string).trim()) delete x[k]; }
        if (Array.isArray(s.sources) && !s.sources.length) delete s.sources;
        if (typeof s.needsUpgrade === 'string' && !s.needsUpgrade.trim()) delete s.needsUpgrade;
        // (nature) an emptied list of parts; pictures of parts it no longer has; mounting with a number emptied (as the loader drops them)
        if (Array.isArray(s.parts) && !s.parts.length) delete s.parts;
        if (s.partPics && typeof s.partPics === 'object') { for (const [k, v] of Object.entries(s.partPics)) if (!(s.parts ?? []).includes(k) || typeof v !== 'string' || !v.trim()) delete s.partPics[k]; if (!Object.keys(s.partPics).length) delete s.partPics; }
        if (s.mount && !(Number.isFinite(s.mount.price) && Number.isFinite(s.mount.days))) delete s.mount;
    }
    // (nature) a dig's empty texts and emptied list of things to do; an emptied list of digs
    for (const d of c.digs ?? []) {
        for (const k of ['name', 'place'] as const) if (typeof d[k] === 'string' && !d[k].trim()) delete (d as any)[k];
        if (typeof d.season === 'string' && !d.season.trim()) delete (d as any).season;
        if (Array.isArray(d.actions) && !d.actions.length) delete (d as any).actions;
    }
    if (Array.isArray(c.digs) && !c.digs.length) delete c.digs;
    const M = c.museum;
    if (M) {
        for (const u of M.upgrades ?? []) {
            for (const k of ['icon', 'desc', 'opens', 'when'] as const) if (typeof u[k] === 'string' && !(u[k] as string).trim()) delete u[k];
            if (Array.isArray(u.needs) && !u.needs.length) delete u.needs;
        }
        for (const k of ['curator', 'curatorJob'] as const) if (typeof M[k] === 'string' && !(M[k] as string).trim()) delete M[k];
        // a number emptied inside a list: a renown rung counts nothing, a pair with a hole goes (as the loader would drop it)
        if (Array.isArray(M.renown?.rung)) M.renown!.rung = Array.from(M.renown!.rung, v => (typeof v === 'number' && isFinite(v) ? v : 0));   // (Array.from: an emptied field leaves a hole map would skip)
        const holed = (v: unknown) => Array.isArray(v) && (v.length !== 2 || Array.from(v).some(x => typeof x !== 'number' || !isFinite(x)));
        if (M.dealer && holed(M.dealer.more)) delete M.dealer.more;
        if (M.auctions && holed(M.auctions.more)) delete M.auctions.more;
        if (M.auctions?.rival && holed(M.auctions.rival.top)) delete M.auctions.rival;
    }
    if (!c.halls?.length) delete w.collection;
}
// (museum) What a person's tier form can leave empty: caps, holds, an AI line, profile lines, outfits all unset; an
// emptied list of tiers. Nothing else is touched.
function tidyTiers(w: WorldDef) {
    for (const e of w.cast?.examples ?? []) {
        if (!Array.isArray(e.tiers)) continue;
        for (const t of e.tiers) {
            for (const k of ['caps', 'hold', 'intimate'] as const) { const o = t[k] as Record<string, unknown> | undefined; if (!o || typeof o !== 'object') continue; for (const [f, v] of Object.entries(o)) if (v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length)) delete o[f]; if (!Object.keys(o).length) delete t[k]; }
            if (typeof t.ai === 'string' && !t.ai.trim()) delete t.ai;
            if (Array.isArray(t.outfits) && !t.outfits.length) delete t.outfits;
        }
        if (!e.tiers.length) delete e.tiers;
    }
}
// Places that may sell things: not a pin to another map, a home or a venture's own unit (world-check's rule).
const sellingPlaces = (w: WorldDef) => w.places.filter(p => !p.link && !(p as any).home && !String(p.id).startsWith('home:') && !p.venture);
// Places as chips under their maps; one picked that can't sell (a home, a unit, a place gone) stays shown, to take off.
function placeChecklist(w: WorldDef, p: string) {
    const on: string[] = getPath(p) ?? []; const ok = sellingPlaces(w);
    const chip = (v: string, l: string, adult = false) => `<button class="mu-chip ${on.includes(v) ? 'is-on' : ''}" data-act="cw-chip" data-path="${esc(p)}" data-v="${esc(v)}" data-drop="1">${esc(l)}${adult ? ` ${ADULT}` : ''}</button>`;
    const groups = w.maps.map(m => [m.name, ok.filter(x => x.map === m.id)] as const).filter(([, l]) => l.length);
    const loose = ok.filter(x => !w.maps.some(m => m.id === x.map));
    const stray = on.filter(id => !ok.some(x => x.id === id));
    return `${groups.map(([name, l]) => `<span class="mu-cw-sub">${esc(name)}</span><div class="mu-chips">${l.map(x => chip(x.id, x.name, !!x.adult)).join('')}</div>`).join('')}
        ${loose.length ? `<div class="mu-chips">${loose.map(x => chip(x.id, x.name, !!x.adult)).join('')}</div>` : ''}
        ${stray.length ? `<span class="mu-cw-sub">Can't sell (a home, a business's own unit, or not a place)</span><div class="mu-chips">${stray.map(id => chip(id, w.places.find(x => x.id === id)?.name ?? id)).join('')}</div>` : ''}
        ${ok.length ? '' : '<small class="mu-muted">No places that can sell yet.</small>'}`;
}
// What an item unlocks: things to do that need it, or name it in an `owns:` condition.
const unlocksOf = (w: WorldDef, id: string) => w.actions.filter(a => a.needsItem === id || (typeof a.when === 'string' && parseWhen(a.when).conds.some(c => c.key === 'owns' && !c.not && c.values.includes(id))));
const REPEAT_OPTS: Opt[] = [['kept', 'Kept for good (bought once)'], ['days', 'A service: it lasts some days'], ['stock', 'Stock: some uses of what it unlocks']];
// (housing) A fixture's words are listed in the home's line ("It has a walnut home bar and …"): world-check's rule.
const FIXTURE_AI = /^(a|an|the|two|three|four|five|six|seven|eight|nine|ten|twelve|some)\s/i;
/** A shop item's form (`p`: its path, `it`: the item). Written for any list of things in the item's shape, so another
 *  tab can show it too. Every field the world doesn't set is left out of the file and read with the engine's default
 *  (catOf, onlineOf, toldOf in sim/shop.ts). `as.fixture`: a home's room or fixture (bought in the Homes app for a home
 *  you own), so what only the shop reads (category, where it's sold, buying again, at once, a keepsake, trips, driving
 *  late) isn't shown, and `as.fits` (where it fits) comes after its price. */
export function itemForm(p: string, it: ShopItem, as: { fixture?: boolean; fits?: string } = {}): string {
    const w = W(); if (!it) return '';
    const fx = !!as.fixture;
    const adult = isAdultItem(it); const cat = shopCat(it);
    const autoCat = Number(it.travel) > 0 ? 'Vehicles' : 'Home & furniture';
    const rep = it.repeat; const hasDays = rep?.days !== undefined, hasStock = rep?.stock !== undefined;
    const mode = hasDays && hasStock ? 'both' : hasDays ? 'days' : hasStock ? 'stock' : 'kept';
    const unlocks = unlocksOf(w, it.id);
    const gifts = (w.keepsakes ?? []).filter(k => k.gift !== false).map(k => [k.id, `${k.icon ?? ''} ${k.name}${k.adult ? ' (adult)' : ''}`.trim()] as Opt);
    const needs = w.statuses.filter(s => !s.rpg || own(it.now, s.id) !== undefined);
    const others = Object.keys(it.now ?? {}).filter(k => !BAD_KEYS.includes(k) && !w.statuses.some(s => s.id === k));
    const placeOf = (id: string) => w.places.find(x => x.id === id);
    const warn: string[] = [];
    if (!fx && it.online === false && !it.at?.length) warn.push('Sold nowhere: not online, and at no place.');
    if (hasStock && !w.actions.some(a => a.needsItem === it.id)) warn.push('Stock that nothing uses: no thing to do needs this item (Things to do → "Only if the player owns").');
    if (!fx && typeof it.ai === 'string' && it.ai.trim() && !it.ai.includes('{{user}}')) warn.push("The AI's line should name {{user}} (the player).");
    if (fx && typeof it.ai === 'string' && it.ai.trim() && (!FIXTURE_AI.test(it.ai.trim()) || /[.!?]$/.test(it.ai.trim()) || it.ai.includes('{{user}}'))) warn.push('Its words should be a short phrase with its article ("a black grand piano by the window"): no {{user}}, no full stop.');
    if (!adult && (it.at ?? []).some(id => placeOf(id)?.adult)) warn.push('Sold at an adult place: mark it adult.');
    if (!adult && it.keepsake && (w.keepsakes ?? []).find(k => k.id === it.keepsake)?.adult) warn.push('It gives an adult keepsake: mark it adult.');
    if (!adult && unlocks.length && unlocks.every(a => a.adult)) warn.push('It only unlocks adult things to do: mark it adult.');
    const price = num(`Price (${esc(w.currency.symbol)})`, `${p}.price`);
    const head = `<div class="mu-row mu-cw-inline">${idTag(it.id, `${p}.id`)}</div>
        <div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji)', `${p}.icon`, '🛏️')}</div>${picField(`${p}.pic`, `item-${it.id}`)}
        ${area('Description', `${p}.desc`, 2)}`;
    if (fx) return `${head}<div class="mu-row2">${price}</div>${as.fits ?? ''}
        ${cond('Offered when (a condition; empty: always)', `${p}.when`, 'money: 1000000', 'The Homes app offers it only while it holds; kept once bought.')}
        <h4>What having it does</h4>
        <div class="mu-row2">${num('Mood when you wake up at home (+; the best bed counts)', `${p}.sleepMood`)}</div>
        <span class="mu-cw-sub">Small effects</span>
        <p class="mu-muted">Up to three, each within ±${SHOP_LIMITS.mul * 100}% (a flat amount within ±${SHOP_LIMITS.add}), counted with the shop's things: only the best one of each kind counts. They work in the home it's in: the one you live in, or your second home while you're there.</p>
        ${fxEditor(w, `${p}.effects`, 'shop', 3)}
        ${gearBox(w, p, it)}
        <p class="mu-muted">${unlocks.length ? `Unlocks: ${esc([...new Set(unlocks.map(a => a.label || a.name))].join(', '))}.` : 'Unlocks nothing to do yet: in Things to do, pick this item under "Only if the player owns".'}</p>
        <h4>What the AI is told</h4>
        ${optTxt('Its words (optional; empty: its name)', `${p}.ai`, 'a black grand piano by the window', 'At a home you own: "It has …", the dearest five.')}
        <div class="mu-row2">${sel('When', `${p}.told`, [['', 'As usual'], ['always', 'Always'], ['home', 'At home'], ['no', 'Never']], 'opt')}
            ${sel('At home', `${p}.seen`, [['', 'As usual: put away'], ['away', 'Put away: named only to those who know of it'], ['out', 'In plain sight (sheets, candles)']], 'opt')}</div>
        <small class="mu-muted">These two matter for an adult one, told under the shop's rules; the others are named in the home's own line.</small>
        ${flag('Only with adult content on', `${p}.adult`, '', true)}
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
    return `${head}
        <div class="mu-row2">${sel('Category', `${p}.cat`, withCur([['', `Automatic (${autoCat})`], ...SHOP_CATS.map(c => [c.id, `${c.name}${c.adult && c.id !== 'adult' ? ' (adult)' : ''}`] as Opt)], it.cat), 'opt')}${price}</div>
        ${it.cat && !SHOP_CATS.some(c => c.id === it.cat) ? '<p class="mu-warn">Not one of the categories: it shows under Home &amp; furniture.</p>' : ''}
        <h4>Where it's sold</h4>
        ${sel('In the phone\'s Shop app', `${p}.online`, [['', 'As usual: online when it isn\'t sold at places'], ['true', 'Online'], ['false', 'Not online']], 'tri')}
        ${onlineOf(it) ? `<div class="mu-row2">${bounded(`Delivered in (days, 0–${SHOP_SHIP_MAX}; empty: ${shipOf({ ...it, ship: undefined }) ? 'the next day' : 'at once, a service'})`, `${p}.ship`, 0, SHOP_SHIP_MAX)}</div>
        <small class="mu-muted">Ordered on the phone it arrives that many days later, in the morning; bought at a store it's yours at once.</small>` : ''}
        <details class="mu-cw-kept" ${it.at?.length ? 'open' : ''}><summary>Sold at · ${esc(it.at?.length ?? 0)}</summary><small class="mu-muted">While the place is open, when you're there (its Shop here row).</small>${placeChecklist(w, `${p}.at`)}</details>
        ${cond('Shown when (a condition; empty: always)', `${p}.when`, 'seen: sh_salon', 'Hidden until it holds ("More by invitation." says something is); kept once bought.')}
        <h4>Buying it again</h4>
        <div class="mu-row2"><label class="mu-field"><span>Bought</span><select data-input="cw-repeat" data-path="${esc(`${p}.repeat`)}">${[...REPEAT_OPTS, ...(mode === 'both' ? [['both', 'Both: some days and some uses'] as Opt] : [])].map(([v, l]) => `<option value="${esc(v)}" ${v === mode ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            ${hasDays ? bounded('Lasts (days, 1–28)', `${p}.repeat.days`, 1, 28) : ''}${hasStock ? bounded('Uses', `${p}.repeat.stock`, 1, 99) : ''}</div>
        <small class="mu-muted">${it.keepsake ? 'It gives a keepsake, so it can always be bought again.' : mode === 'days' ? 'Bought again, its days add on, up to two lengths ahead.' : mode === 'stock' ? 'Each time the thing to do it unlocks is done, one use goes.' : 'Bought once and kept.'}</small>
        <details class="mu-cw-kept" ${Object.keys(it.now ?? {}).length ? 'open' : ''}><summary>At once, when bought · ${esc(Object.keys(it.now ?? {}).length)}</summary><small class="mu-muted">Needs changed the moment it's bought (a massage at home), each −${SHOP_NOW_MAX} … +${SHOP_NOW_MAX}.</small>
            <div class="mu-row2">${needs.map(s => bounded(`${esc(s.icon ?? '')} ${esc(s.name)}${s.adult ? ` ${ADULT}` : ''}`, `${p}.now.${s.id}`, -SHOP_NOW_MAX, SHOP_NOW_MAX)).join('')}${others.map(k => bounded(esc(k), `${p}.now.${k}`, -SHOP_NOW_MAX, SHOP_NOW_MAX)).join('')}</div></details>
        <h4>What having it does</h4>
        <div class="mu-row2">${num('Mood when you wake up at home (+; the best bed counts)', `${p}.sleepMood`)}${num('Trips take this share of the time (0.5 = half; empty = not a vehicle)', `${p}.travel`, 0, 0.05)}</div>
        ${flag('Drive after the last train', `${p}.late`, 'A car: no taxi and no wait. For a vehicle that shortens trips.')}
        <span class="mu-cw-sub">Small effects</span>
        <p class="mu-muted">Up to three, each within ±${SHOP_LIMITS.mul * 100}% (a flat amount within ±${SHOP_LIMITS.add}); of the things you own, only the best one of each kind counts. A good thing +5%, a fine one +8%, luxury +10%: the top pays in status and words, not bigger numbers.</p>
        ${fxEditor(w, `${p}.effects`, 'shop', 3)}
        ${gearBox(w, p, it)}
        ${sel('Gives a keepsake (a gift to give)', `${p}.keepsake`, withCur([['', '(none)'], ...gifts], it.keepsake), 'opt')}
        <p class="mu-muted">${unlocks.length ? `Unlocks: ${esc([...new Set(unlocks.map(a => a.label || a.name))].join(', '))}.` : 'Unlocks nothing to do yet: in Things to do, pick this item under "Only if the player owns".'}</p>
        <h4>What the AI is told</h4>
        ${optTxt('While you have it (optional; empty: its name)', `${p}.ai`, '{{user}} drives a red sports car.', '{{user}} is the player. A line of its own, told whole.')}
        <div class="mu-row2">${sel('When', `${p}.told`, [['', `As its category (${cat.told === 'always' ? 'always' : cat.told === 'home' ? 'at home' : 'never'})`], ['always', 'Always: worn or driven, seen out and about'], ['home', 'At home'], ['no', 'Never']], 'opt')}
            ${adult || it.seen !== undefined ? sel('At home', `${p}.seen`, [['', 'As usual: put away'], ['away', 'Put away: named only to those who know of it'], ['out', 'In plain sight (sheets, candles)']], 'opt') : ''}</div>
        ${adult ? '<small class="mu-muted">Adult things are told only at your home, with a partner or someone drawn to you there.</small>' : ''}
        ${flag('Only with adult content on', `${p}.adult`, cat.adult ? 'Its category is adult already.' : '', true)}
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// Keepsakes: things you keep from actions and street stories (a goshuin stamp, a plush), and gifts. Their ids are what
// actions, stories and goals name: set once, never changed here.
function keepsakesEditor(w: WorldDef) {
    return `<section class="mu-cw-sec"><h4>Keepsakes and gifts</h4><p class="mu-muted">Things you keep from things to do and street stories; most can be given. Some are sold at places, for gifts.</p>
        ${master('keep', 'keepsakes', k => `<b>${esc(k.icon ?? '')} ${esc(k.name)}</b><small>${esc(k.kind ?? '')}${k.adult ? ' · adult' : ''}</small>`, i => {
            const p = `keepsakes.${i}`; const k = (w.keepsakes ?? [])[i];
            return `<div class="mu-row mu-cw-inline">${idTag(k.id)}</div>
                <div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji)', `${p}.icon`, '🎁')}</div>${picField(`${p}.pic`, `item-${k.id}`)}
                <div class="mu-row2">${optTxt('Kind (a gift of each kind counts once per person)', `${p}.kind`, 'charm')}${chk('It can be given', `${p}.gift`, '', true)}</div>
                ${area('Description', `${p}.desc`, 2)}
                ${words('Who would love it (names, or words matched against their job and where they spend free time)', `${p}.loves`, '', 'Mio, music, shrine')}
                ${words("Who can't stand it (names: thanked for politely, a little friendship lost)", `${p}.hates`, '', 'Tamaki')}
                <div class="mu-row2">${flag('A romantic gift', `${p}.romantic`, 'With someone drawn to you, romance grows too.')}${flag('An intimate gift', `${p}.intimate`, 'Welcome only from a partner or someone with a crush on you.', true)}</div>
                ${flag('Only with adult content on', `${p}.adult`, '', true)}
                <details class="mu-cw-kept" ${k.at?.length ? 'open' : ''}><summary>Sold at · ${k.at?.length ?? 0}</summary>${pairChips(placeOpts(w), `${p}.at`, true)}</details>
                ${k.at?.length ? num(`Price (${esc(w.currency.symbol)})`, `${p}.price`) : ''}`;
        }, 'keepsake', 'No keepsakes yet.')}</section>`;
}
// The world's ready-made starts: who you are when a game begins (the new game's cards). Made from an origin, a start
// keeps the origin's id, and the origin still gives what only it has (RPG skills, "people you know").
function startsEditor(w: WorldDef) {
    const love = systemOn(w, 'romance');
    const jobs: [string, string][] = [['', '(none)'], ...w.occupations.map(o => [o.id, o.name] as [string, string])];
    const households = [...new Set(w.cast.examples.map(e => e.household).filter((h): h is string => !!h))].map(h => [h, h] as [string, string]);
    return `<section class="mu-cw-sec mu-cw-wide"><h4>Starts (who you are when the game begins)</h4><p class="mu-muted">The cards a new game offers: where you live, what you have, who you already know, and what the AI is told. The player can still write a custom one.</p>
        ${master('start', 'starts', s => `<b>${esc(s.name)}</b><small>${s.money !== undefined ? esc(money(w, s.money)) : ''}${s.default ? ' · picked first' : ''}${s.adult ? ' · adult' : ''}</small>`, i => {
            const p = `starts.${i}`; const s = (w.starts ?? [])[i];
            const names = (k: { name: string }) => withCur(peopleOpts(w), k.name);
            return `<div class="mu-row mu-cw-inline">${idTag(s.id)}</div>
                ${txt('Name', `${p}.name`)}${optTxt('Short description (on its card)', `${p}.desc`)}
                ${area('Premise (how the story starts; the AI is told this. {{user}}: the player)', `${p}.premise`, 5, 'Who you are, why you\'re here, and what\'s going on as the story begins.')}
                <div class="mu-row2">${sel('Where you live', `${p}.home`, withCur(zoneOpts(w, '(the first area)'), s.home), 'opt')}${num(`Money (${esc(w.currency.symbol)})`, `${p}.money`)}</div>
                <div class="mu-row2">${num(`Rent you pay there, a week (${esc(w.currency.symbol)}; empty: the home's own, until you move)`, `${p}.rent`)}${sel('A job to start with', `${p}.job`, withCur(jobs, s.job), 'opt')}</div>
                ${households.length || s.household ? sel('You live with this household', `${p}.household`, withCur([['', '(nobody)'], ...households], s.household), 'opt') : ''}
                ${degreeOpts(w).length || s.degree ? `<div class="mu-row2">${sel('Enrolled from day one in', `${p}.degree`, withCur([['', '(no degree)'], ...degreeOpts(w)], s.degree), 'opt')}${s.degree ? chk('A scholarship pays the tuition', `${p}.scholarship`, "While each term's GPA holds.") : ''}</div>` : ''}
                ${w.homes.zones.some(z => z.student) || s.anyHome ? chk('Family money: as a student, any home', `${p}.anyHome`, 'Otherwise a student rents only student homes.') : ''}
                <div class="mu-row2"><label class="mu-check"><input type="checkbox" data-input="cw-sdefault" data-path="${esc(`${p}.default`)}" data-i="${esc(i)}" ${s.default ? 'checked' : ''}><span>Picked first<small>The card chosen when a new game opens.</small></span></label>${flag('Only with adult content on', `${p}.adult`, '', true)}</div>
                <h4>Whom you already know</h4>
                ${(s.knows ?? []).map((k, j) => { const q = `${p}.knows.${j}`; const together = k.status ?? (k.was ? 'ex' : '');
                    return `<div class="mu-cw-feel"><div class="mu-row mu-cw-inline">${sel('Who', `${q}.name`, names(k))}${sel('Family', `${q}.family`, [['', 'Not family'], ...TIE_TYPES.map(([id, l]) => [id, l.replace(/ of$/, '')] as [string, string])], 'opt')}
                        <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button></div>
                        <div class="mu-row2">${sel('Friendship', `${q}.f`, LEVELS('As usual'), 'opt')}${love ? sel('Romance', `${q}.r`, ROMANCE('No romance').filter(([v]) => v !== 'none'), 'opt') : ''}</div>
                        ${love ? `<label class="mu-field"><span>Together</span><select data-input="cw-together" data-path="${esc(q)}">${TOGETHER.map(([v, l]) => `<option value="${v}" ${together === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}</div>`; }).join('') || '<p class="mu-muted">Nobody yet.</p>'}
                ${w.cast.examples.length ? `<button class="mu-ghost" data-act="cw-add" data-what="sknown" data-i="${esc(i)}">${icon('plus')}<span>Someone you know</span></button>` : ''}
                <h4>What you begin with</h4>
                <div class="mu-field"><span>Traits</span>${chips(traitOptions(w), `${p}.traits`, true)}</div>
                ${skillOpts(w).length || s.skills ? skillLevels(w, `${p}.skills`, 'Skill levels') : ''}`;
        }, 'start', 'No starts: the origins are the starts.')}</section>`;
}

// The words of the game: every term with the style's word as a hint; what you write replaces it in this world.
const WORDS = { q: '' };
function tabWords(w: WorldDef) {
    const own = ((w as any).lexicon ?? {}) as Record<string, string>;
    const q = WORDS.q.trim().toLowerCase();
    const groups = lexGroups().map(g => ({ ...g, keys: g.keys.filter(k => !q || lexDefault(w, k).toLowerCase().includes(q) || String(own[k] ?? '').toLowerCase().includes(q)) })).filter(g => g.keys.length);
    const changed = Object.values(own).filter(Boolean).length;
    return `<section class="mu-cw-sec"><h4>Words of the game</h4>
        <p class="mu-muted">Every term the game shows or tells the AI, as the ${esc(styleOf(w))} style says it. Write your world's own word to replace it (a phone can be a "Den Den Mushi", a course "training"…); leave it empty to keep the style's. {0}, {1}… are filled in by the game (a name, a price…). Apps, places, jobs and needs are named in their own tabs.</p>
        <div class="mu-row2"><label class="mu-field"><span>Search</span><input data-input="cw-words-q" data-focus="cw-words-q" value="${esc(WORDS.q)}" placeholder="phone, rent, course…"></label><p class="mu-muted">${changed} term${changed === 1 ? '' : 's'} changed in this world.</p></div>
        ${groups.map(g => `<h4>${esc(g.title)}</h4><div class="mu-cw-words">${g.keys.map(k => `<label class="mu-field"><span>${esc(lexDefault(w, k))}</span><input data-input="cw" data-path="lexicon.${k}" data-focus="lexicon.${k}" value="${esc(own[k] ?? '')}" placeholder="${esc(lexDefault(w, k))}"></label>`).join('')}</div>`).join('') || '<p class="mu-muted">Nothing matches.</p>'}
    </section>`;
}

// (housing) Chips of what can be picked, and any picked that isn't there any more (to take off); none picked, none in the file.
const pickChips = (opts: Opt[], p: string) => { const cur = getPath(p); const on: string[] = Array.isArray(cur) ? cur : []; return pairChips([...opts, ...on.filter(v => !opts.some(([x]) => x === v)).map(v => [v, v] as Opt)], p, true); };
export const fixtureOpts = (w: WorldDef): Opt[] => fixturesOf(w).map(f => [f.id, `${f.icon ?? ''} ${f.name}`.trim()] as Opt);
type Zone = WorldDef['homes']['zones'][number];
// (housing) Buying a home in an area: its price, upkeep, what selling gives back, its size, a second home, the rent
// before a version raised it, and (letting) whether homes here can be let and on what terms. Read with their defaults (sim/housing.ts), so only what's typed is in the file.
function zoneBuying(w: WorldDef, p: string, z: Zone) {
    const cur = esc(w.currency.symbol);
    const warn: string[] = [];
    if (buyable(z) && !(Number(z.upkeep) > 0)) warn.push('A home for sale needs an upkeep a week.');
    if (!buyable(z) && (z.upkeep !== undefined || z.resale !== undefined || z.second !== undefined)) warn.push('Upkeep, resale and second home are read only for a home with a price.');
    const living = w.cast.examples.filter(e => e.home === z.id).length;
    if (buyOnly(z) && living) warn.push(`Only for sale, but ${living} of the world's people live here.`);
    // (letting) homes here you own can be let: the rent a tenant pays, how often there is one, the agent's share
    const lets = !!z.letting && typeof z.letting === 'object';
    if (lets && !buyable(z)) warn.push('Only a home for sale can be let: give it a price.');
    else if (lets && !lettable(z)) warn.push('A home to let needs a rent: the rent here, or a rent when let.');
    return `<h4>Buying a home here</h4>
        <div class="mu-row2">${num(`Price to buy (${cur}; empty: not for sale)`, `${p}.price`)}${num(`Upkeep a week, once it's yours (${cur})`, `${p}.upkeep`)}</div>
        <div class="mu-row2">${bounded(`Sold back for this share of what you paid (${RESALE.min}–${RESALE.max}; empty: ${RESALE.usual})`, `${p}.resale`, RESALE.min, RESALE.max, 0.05)}${bounded(`Size (${SIZES.min}–${SIZES.max}; empty: its kind's, else 1)`, `${p}.size`, SIZES.min, SIZES.max)}</div>
        <div class="mu-row2">${sel('It can be a second home', `${p}.second`, [['', 'As usual: yes when it is for sale'], ['true', 'Yes'], ['false', 'No']], 'tri')}${num(`Rent before it went up (${cur}; tells old saves)`, `${p}.was`)}</div>
        <small class="mu-muted">${buyOnly(z) ? 'No rent and a price: for sale only. Nobody is placed here by chance.' : buyable(z) ? 'Rented or bought. A home you own pays its upkeep instead of the rent.' : 'Empty rent and a price: for sale only.'}</small>
        ${chk('Homes here you own can be let', `${p}.letting`, 'An agent finds a tenant most weeks and pays you the rent less a share; the upkeep is still yours. Three homes let at most.')}
        ${lets ? `<div class="mu-row2">${num(`Rent when let, a week (${cur}; empty: the rent here)`, `${p}.letting.rent`)}${bounded(`A tenant most weeks (${LETTING.chanceMin}–${LETTING.chanceMax}; empty: ${LETTING.chance})`, `${p}.letting.chance`, LETTING.chanceMin, LETTING.chanceMax, 0.05)}</div>
        <div class="mu-row2">${bounded(`The agent's share of the rent (0–${LETTING.feeMax}; empty: ${LETTING.fee})`, `${p}.letting.fee`, 0, LETTING.feeMax, 0.05)}</div>` : ''}
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
}
// (housing) A home's rooms and fixtures (`homes.fixtures`): the shop item's form without what only the shop reads, and
// where it fits (the home's size, its kind and area, another fixture first) and the place it opens as a room.
function fixtureForm(w: WorldDef, i: number) {
    const list = w.homes.fixtures ?? []; const p = `homes.fixtures.${i}`; const f = list[i]; if (!f) return '';
    const others = fixtureOpts(w).filter(([id]) => id !== f.id);
    const rooms = w.places.filter(x => x.room === f.id).map(x => [x.id, x.name] as Opt);
    const fits = (z: Zone) => (!f.size || (Number(z.size) || Number(w.homes.kinds[z.kind]?.size) || 1) >= f.size) && (!f.kinds?.length || f.kinds.includes(z.kind)) && (!f.zones?.length || f.zones.includes(z.id));
    const warn: string[] = [];
    // (photography) a fixture with photo gear, or of a studio's kind, fits a photo studio (sim/fixtures.ts fitsStudio)
    const fitsStudio = (z: Zone) => (!!f.photo || !!f.kinds?.includes(z.kind)) && (!f.zones?.length || f.zones.includes(z.id)) && (!f.size || (Number(z.size) || Number(w.homes.kinds[z.kind]?.size) || 1) >= f.size);
    if (!w.homes.zones.some(z => buyable(z) && fits(z)) && !(w.homes.studios ?? []).some(fitsStudio)) warn.push('It fits no home for sale (its size, kinds and areas).');
    if (f.needs && f.needs === f.id) warn.push('It needs itself.');
    if (f.room && !rooms.some(([id]) => id === f.room)) warn.push("That place isn't a room of this fixture: in Maps & places, make it one.");
    if (((w.catalogs as any).shop ?? []).some((x: ShopItem) => x.id === f.id)) warn.push('The same id as a shop item.');
    const move = (d: number) => `<button class="mu-ghost mu-ibtn" data-act="cw-move" data-path="homes.fixtures" data-i="${esc(i)}" data-d="${d}" data-k="fixtures" title="${d < 0 ? 'Move up' : 'Move down'}">${icon(d < 0 ? 'up' : 'down')}</button>`;
    const where = `<h4>Where it fits</h4>
        <div class="mu-row2">${bounded(`The home's size at least (${SIZES.min}–${SIZES.max}; empty: any)`, `${p}.size`, SIZES.min, SIZES.max)}${sel('Another first (in the same house)', `${p}.needs`, withCur([['', '(nothing)'], ...others], f.needs), 'opt')}</div>
        <details class="mu-cw-kept" ${f.kinds?.length ? 'open' : ''}><summary>Only in these kinds of home · ${esc(f.kinds?.length ?? 0)}</summary><small class="mu-muted">None picked: any kind.</small>${pickChips(Object.entries(w.homes.kinds).map(([id, k]) => [id, k.name] as Opt), `${p}.kinds`)}</details>
        <details class="mu-cw-kept" ${f.zones?.length ? 'open' : ''}><summary>Only in these areas · ${esc(f.zones?.length ?? 0)}</summary><small class="mu-muted">None picked: any area.</small>${pickChips(zoneOpts(w), `${p}.zones`)}</details>
        ${sel('A room of its own (a place on the map)', `${p}.room`, withCur([['', '(none)'], ...rooms], f.room), 'opt')}
        <small class="mu-muted">${rooms.length ? 'On the map only while a home of yours has it.' : 'No place is a room of this yet: in Maps & places, a place can be one (a terrace, a bath).'}</small>
        ${warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}`;
    return `${list.length > 1 ? `<div class="mu-row mu-cw-inline">${i > 0 ? move(-1) : ''}${i < list.length - 1 ? move(1) : ''}</div>` : ''}${itemForm(p, f, { fixture: true, fits: where })}`;
}
// (homerooms) A picture and its other times of the day, as paths in the world's folder, with an upload for each.
function roomPics(p: string, name: string) {
    const up = (q: string, n: string) => `<button class="mu-ghost mu-ibtn" data-act="cw-room-img" data-path="${esc(q)}" data-name="${esc(n)}" title="Upload">${icon('upload')}</button>`;
    return `<div class="mu-row mu-cw-inline">${optTxt("Picture (a file in the world's folder; empty: the kind of home's)", `${p}.image`, 'bg/home-kitchen.avif')}${up(`${p}.image`, name)}</div>
        <details class="mu-me-times" ${Object.keys(getPath(`${p}.images`) ?? {}).length ? 'open' : ''}><summary>At other times of the day</summary>
        ${TIME_SLOTS.map(per => `<div class="mu-row mu-cw-inline">${optTxt(esc(per.name), `${p}.images.${per.id}`)}${up(`${p}.images.${per.id}`, `${name}-${per.id}`)}</div>`).join('')}</details>`;
}
// (homerooms) The rooms inside a kind of home or an area: each written room's form (bedrooms are made from who lives
// there, so they're never listed).
function roomsInside(w: WorldDef, p: string, whose: string) {
    const list: any[] = getPath(p) ?? [];
    const tags: [string, string][] = [['kitchen', 'Kitchen'], ['living', 'Living room'], ['bath', 'Bathroom'], ['gym', 'Gym'], ['food', 'Food'], ['leisure', 'Leisure'], ['study', 'Study'], ['work', 'Work']];
    const acts = homeActionOpts(w);
    return `<details class="mu-cw-kept" ${list.length ? 'open' : ''}><summary>Rooms inside · ${esc(list.length)}</summary>
        <small class="mu-muted"><span>${esc(whose)}</span> <span>The first is where you come in. Walking between them takes no time and keeps the scene; everyone who lives there also gets a bedroom of their own.</span></small>
        ${list.map((_r, k) => { const q = `${p}.${k}`; return `<div class="mu-cw-feel"><div class="mu-row mu-cw-inline">${txt('Name', `${q}.name`)}${k > 0 ? `<button class="mu-ghost mu-ibtn" data-act="cw-move" data-path="${esc(p)}" data-i="${esc(k)}" data-d="-1" title="Move up">${icon('up')}</button>` : ''}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button></div>
            ${area('Description (told to the AI)', `${q}.desc`, 2)}
            <div class="mu-field"><span>What it is</span>${pairChips(tags, `${q}.tags`)}</div>
            ${chk('Where a friend staying over sleeps', `${q}.sofa`, 'Else the first living room.')}
            ${acts.length ? `<div class="mu-field"><span>Things to do only here</span>${pickChips(acts, `${q}.actions`)}</div>` : ''}
            ${roomPics(q, `room-${String(getPath(`${q}.id`) ?? k)}`)}</div>`; }).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="hroom" data-path="${esc(p)}">${icon('plus')}<span>Add a room</span></button></details>`;
}
function tabHomes(w: WorldDef) {
    ensureExpenses(w);
    const kinds = Object.entries(w.homes.kinds);
    const exps = w.homes.expenses ?? [];
    const housing = housingOn(w) || !!w.homes.fixtures?.length;
    const fixtures = fixtureOpts(w);
    // (photography) photo studios: with housing on and photo gigs in the world, or any already there
    const studios = (housing && !!w.photo) || !!w.homes.studios?.length;
    const priced = (z: Zone) => (buyOnly(z) ? 'for sale only' : esc(money(w, Number(z.rent) || 0))) + (buyable(z) ? ` · ${esc(money(w, Number(z.price)))} to buy` : '');
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec"><h4>Housing areas</h4>
            ${master('zones', 'homes.zones', z => `<b>${esc(z.name)}</b><small>${z.spots.length} homes · ${priced(z)}</small>`, i => {
                const p = `homes.zones.${i}`; const z = w.homes.zones[i];
                return `${txt('Name', `${p}.name`)}${area('Description', `${p}.desc`, 2)}
                    <div class="mu-row2">${sel('Kind of home', `${p}.kind`, kinds.map(([id, k]) => [id, k.name] as [string, string]))}${num(`Rent (${esc(w.currency.symbol)})`, `${p}.rent`)}</div>
                    ${sel('On the map', `${p}.map`, w.maps.map(m => [m.id, m.name] as [string, string]))}
                    ${chk('A student home', `${p}.student`, 'While you study for a degree, only these can be rented.')}
                    ${roomsInside(w, `${p}.rooms`, "This area's own rooms: when it has any, they replace the kind of home's.")}
                    ${housing || z.price !== undefined ? zoneBuying(w, p, z) : ''}
                    <p class="mu-muted">${z.spots.length} homes placed. They are numbered (House 1, House 2…).</p>
                    <button data-act="cw-homes-map" data-i="${esc(i)}">${icon('map')}<span>Place the homes on the map</span></button>`;
            }, 'zone', 'No housing areas yet.')}</section>
        <section class="mu-cw-sec"><h4>Kinds of home</h4>
            ${kinds.map(([id, k]) => `<div class="mu-cw-kind"><div class="mu-cw-cover is-small" style="${k.image ? `background-image:url('${safeUrl(worldFile(w, k.image))}')` : ''}"></div>
                <div>${txt('Name', `homes.kinds.${id}.name`)}${area('Description', `homes.kinds.${id}.desc`, 2)}
                ${exps.length ? `<div class="mu-row2">${exps.map(e => num(`${esc(e.name)} a week (${esc(w.currency.symbol)})`, `homes.kinds.${id}.bills.${e.id}`)).join('')}</div>` : ''}
                ${housing || k.size !== undefined || k.guests !== undefined ? `<div class="mu-row2">${bounded(`Size (${SIZES.min}–${SIZES.max}; for areas that don't give one)`, `homes.kinds.${id}.size`, SIZES.min, SIZES.max)}${bounded('Guests at a party, at most (empty: no limit)', `homes.kinds.${id}.guests`, 1, 999)}</div>` : ''}
                ${studios || k.work ? flag('Work only', `homes.kinds.${id}.work`, 'Never lived in, let or anybody\'s home: a photo studio\'s kind (Photo studios, below).') : ''}
                ${fixtures.length || k.fixtures?.length ? `<details class="mu-cw-kept" ${k.fixtures?.length ? 'open' : ''}><summary>Comes with these rooms and fixtures · ${esc(k.fixtures?.length ?? 0)}</summary><small class="mu-muted">A home of this kind you buy has them already.</small>${pickChips(fixtures, `homes.kinds.${id}.fixtures`)}</details>` : ''}
                ${roomsInside(w, `homes.kinds.${id}.rooms`, 'Every home of this kind has them, unless its area has its own.')}
                <details class="mu-me-times" ${Object.keys(k.images ?? {}).length ? 'open' : ''}><summary>Inside at other times of the day</summary>
                    ${TIME_SLOTS.map(per => { const b = k.images?.[per.id] ? worldFile(w, k.images[per.id]) : ''; return `<div class="mu-me-time"><div class="mu-cw-cover is-mini" style="${b ? `background-image:url('${safeUrl(b)}')` : ''}">${b ? '' : '<span>usual</span>'}</div><b>${esc(per.name)}</b>
                        <button class="mu-ghost mu-ibtn" data-act="cw-kind-img" data-id="${esc(id)}" data-period="${esc(per.id)}" title="Upload">${icon('upload')}</button>${b ? `<button class="mu-ghost mu-ibtn" data-act="cw-kind-img-clear" data-id="${esc(id)}" data-period="${esc(per.id)}" title="Use the usual one">${icon('x')}</button>` : ''}</div>`; }).join('')}</details>
                <div class="mu-row"><button class="mu-ghost" data-act="cw-kind-img" data-id="${esc(id)}">${icon('image')}<span>Inside picture (scene)</span></button>
                ${kinds.length > 1 ? `<button class="mu-ghost" data-act="cw-del" data-path="homes.kinds.${id}">${icon('trash')}</button>` : ''}</div></div></div>`).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="kind">${icon('plus')}<span>Add a kind of home</span></button></section>
        ${housing ? `<section class="mu-cw-sec"><h4>Rooms and fixtures</h4>
            <p class="mu-muted">What can be added to a home you own, in the phone's Homes app: a sauna, a grand piano, a rooftop terrace. Each is bought once for one house and stays with it, sold with it; it works as the shop's things do while you're there, and one can open a room of its own on the map.</p>
            ${master('fixtures', 'homes.fixtures', (f: ShopItem & { size?: number; room?: string }) => `<b>${esc(f.icon ?? '')} ${esc(f.name)}</b><small>${esc(money(w, Number(f.price) || 0))}${f.size ? ` · size ${esc(f.size)}+` : ''}${f.room ? ' · a room' : ''}${isAdultItem(f) ? ' · adult' : ''}</small>`,
                i => fixtureForm(w, i), 'fixture', 'No rooms or fixtures yet.')}</section>` : ''}
        ${studios ? `<section class="mu-cw-sec"><h4>Photo studios</h4>
            <p class="mu-muted">A studio the player can rent by the week or buy, one at a time, in the Homes app: a place of its own to shoot and edit in, with fixtures bought for it. Never lived in, let or anybody's home; housing areas never list it.</p>
            ${master('studios', 'homes.studios', z => `<b data-notr>${esc(z.name)}</b><small>${z.given ? 'given by an ending' : [Number(z.rent) > 0 ? `${esc(money(w, Number(z.rent)))}/wk` : '', Number(z.price) > 0 ? `${esc(money(w, Number(z.price)))} to buy` : ''].filter(Boolean).join(' · ') || 'not offered'}</small>`,
                i => studioForm(w, i), 'studio', 'No photo studios yet.')}</section>` : ''}
        <section class="mu-cw-sec"><h4>Expenses (besides the rent)</h4>
            <p class="mu-muted">Bills every home pays each week with the rent: water, power, firewood, servants, taxes… as many as you like, or none. Each kind of home sets its own amount above. One left unpaid for a week stops the things you pick here.</p>
            ${master('expenses', 'homes.expenses', e => `<b>${esc(e.name || lexDefault(w, `bill_${e.id}`))}${e.rpg ? ' <small>(RPG)</small>' : ''}</b><small>${(e.blocks ?? []).length ? `stops ${(e.blocks ?? []).length} thing${(e.blocks ?? []).length === 1 ? '' : 's'}` : 'stops nothing'}</small>`, i => {
                const p = `homes.expenses.${i}`; const e = exps[i];
                return `${RPG_LOCKED ? '' : chk('Only in the RPG mode', `${p}.rpg`, 'Like the upkeep of arms and gear: not billed in Life-Sim.')}<div class="mu-row2">${txt('Name (empty: the Words tab\'s word)', `${p}.name`, lexDefault(w, `bill_${e.id}`))}<label class="mu-field"><span>Icon</span><select data-input="cw" data-path="${p}.icon">${ICON_NAMES().map(n => `<option ${n === (e.icon ?? 'wallet') ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
                    <h4>When it is a week unpaid, it stops</h4>${pairChips(homeActionOpts(w), `${p}.blocks`)}
                    ${area('Message when it stops (optional; {app} = where to pay)', `${p}.cut`, 2, `${e.name} was not paid for a week: it stopped until you pay it.`)}
                    ${txt('Message when it is paid again (optional)', `${p}.back`, `${e.name} is back.`)}`;
            }, 'expense', 'No expenses: homes only pay the rent.')}</section>
        <section class="mu-cw-sec"><h4>Things that break at home</h4>
            <p class="mu-muted">Now and then one of these breaks and stops some things until it is fixed (by the player, or paying someone).</p>
            ${num(`Paying someone to fix it costs (${esc(w.currency.symbol)})`, 'homes.repairCost')}
            ${master('breakables', 'homes.breakables', b => `<b>${esc(b.name)}</b><small>stops ${(b.blocks ?? []).length}</small>`, i => {
                const p = `homes.breakables.${i}`;
                return `${txt('Name (as in "Oh no: … broke at home")', `${p}.name`, 'the stove')}<h4>While broken, it stops</h4>${pairChips(homeActionOpts(w), `${p}.blocks`)}`;
            }, 'breakable', 'Nothing breaks.')}</section>
    </div>`;
}

// A strengths group (`TraitGroup.skills`): each option starts a skill at a level, so a pick becomes skill levels
// instead of a trait. Options no longer offered can keep theirs (`formerly`), so old saves and persona sheets that
// picked them still convert. Fields name the trait in data-path for the parity check but are bound by name (a trait's
// name may hold a dot).
function strengthsEditor(w: WorldDef, k: number) {
    const t = w.sheet.traits?.[k]; if (!t) return '';
    if (!t.skills) return skillOpts(w).length ? `<label class="mu-check"><input type="checkbox" data-input="cw-strengths" data-k="${esc(k)}"><span>Strengths: each option starts a skill<small>A pick becomes skill levels instead of a trait (Good cook: Cooking 3).</small></span></label>` : '';
    const p = `sheet.traits.${k}`; const map = t.skills;
    const names = [...new Set([...t.options, ...(t.adultOptions ?? []), ...(t.formerly ?? []), ...Object.keys(map)])].filter(n => !BAD_KEYS.includes(n));
    const row = (n: string) => {
        const has = Object.entries(own(map, n) ?? {}); const status = t.options.includes(n) ? '' : (t.adultOptions ?? []).includes(n) ? 'adult option' : (t.formerly ?? []).includes(n) ? 'former option' : 'no longer offered: kept as a former option when saved';
        const pick = (s: string) => `<label class="mu-field"><span>Skill</span><select data-input="cw-strength" data-k="${esc(k)}" data-name="${esc(n)}" data-from="${esc(s)}">${[['', '(none: stays a trait)'] as [string, string], ...skillOpts(w).filter(([id]) => id === s || !has.some(([x]) => x === id)), ...(s && !skillOpts(w).some(([id]) => id === s) ? [[s, s] as [string, string]] : [])].map(([id, l]) => `<option value="${esc(id)}" ${id === s ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
        const level = (s: string, lv: number) => `<label class="mu-field"><span>Level</span><input type="number" min="1" max="10" step="1" data-input="cw-strength-lv" data-k="${esc(k)}" data-name="${esc(n)}" data-skill="${esc(s)}" data-path="${esc(`${p}.skills.${n}.${s}`)}" value="${esc(lv)}"></label>`;
        return (has.length ? has : [['', 0] as [string, number]]).map(([s, lv], j) => `<div class="mu-row mu-cw-inline mu-cw-strength"><span class="mu-cw-sname">${j ? '' : `${esc(n)}${status ? ` <small class="mu-muted">${esc(status)}</small>` : ''}`}</span>${pick(s)}${s ? level(s, lv) : '<span class="mu-cw-spacer"></span>'}</div>`).join('');
    };
    return `<div class="mu-cw-strengths"><span class="mu-cw-sub">Skill each option starts</span>${names.map(row).join('')}
        ${csv('Former options (no longer offered; old saves and persona sheets still convert)', `${p}.formerly`)}
        ${csv('Options that raise only the lowest of their skills (Bilingual: English or Japanese, whichever the start gives less of)', `${p}.lowest`)}
        <label class="mu-check"><input type="checkbox" data-input="cw-strengths" data-k="${esc(k)}" checked><span>Strengths: each option starts a skill<small>Off: the options are traits again, and their skills are forgotten.</small></span></label></div>`;
}

// What each trait does in this world (`traitInfo`): a line for the creation screen and the profile, small effects
// from the engine's fixed list, held inside a trait's bounds (±15%, flat ±1), and for an interest, what it covers.
// The standard names (Calm, Shy, Music…) come with the engine's own; a world keeps only what it changed (ownTraitInfo).
// Strengths groups are skills, not effects, so they are left out.
// The kinds a trait may use: the rest of `EFFECT_KINDS` (prices, pay, trips, rest, rerolls, life points, interviews, and
// whatever the engine adds later) are for life goals' perks and the shop's boosts.
// (adult) `jealousy` and `risk` too: a Flirtatious trait minds a partner's other dates less, Shameless takes more chances.
const TRAIT_KINDS: EffectKind[] = ['drain', 'learn', 'roll', 'perf', 'career', 'warm', 'gain', 'fade', 'morning', 'party', 'study', 'jealousy', 'risk'];
const KIND_NAMES: Record<string, string> = { drain: 'A need drops faster or slower', learn: 'Skills train faster or slower', roll: 'A bonus on rolls', perf: 'Performance gains at work', career: 'Time a rank takes', warm: 'First impressions', gain: 'Friendship or romance gains', fade: 'How fast love fades', morning: 'Mood each morning', party: 'Mood at parties', study: 'What a class is worth',
    price: 'Prices', pay: 'Pay at work', travel: 'How long trips take', rest: 'What a night, a bath or food gives back', reroll: 'Failed rolls rolled again (each day)', points: 'Life points', interview: 'Job interviews', hint: 'Friends\' secrets show in small signs (1: on)', royalty: "The museum's royalties",
    jealousy: 'How much jealousy hurts (adult)', risk: 'The chance of being caught (adult)', letting: 'Rent from your tenants',
    venture: 'Your businesses\' takings', find: 'The odds of a find (the museum\'s, the dig\'s)', renown: 'The museum\'s renown (not royalties)' };
// The targets each kind's hook asks for. `wide`: also those only life goals' hooks know (a skill's group, a roll at work,
// first meetings on a map or at a kind of place, a partner's romance, a new job's head start, lessons you give).
function targetOpts(w: WorldDef, kind: EffectKind, cur = '', wide = false): [string, string][] {
    const placeTags = [...new Set(w.places.flatMap(p => p.tags ?? []))], actTags = [...new Set(w.actions.flatMap(a => a.tags ?? []))];
    const tags = [...new Set([...placeTags, ...actTags])];
    const groups = wide ? Object.keys(SKILL_GROUPS).map(g => [g, `Group: ${g}`] as [string, string]) : [];
    const maps = w.maps.map(m => [m.id, `Map: ${m.name}`] as [string, string]);
    const areas = [...new Set(w.maps.map(m => m.area).filter((a): a is string => !!a && !w.maps.some(m => m.id === a)))].map(a => [a, `Area: ${a}`] as [string, string]);
    const places = placeOpts(w).map(([id, n]) => [id, `Place: ${n}`] as [string, string]);
    const tagged = (l: string[]) => l.map(t => [t, `Tag: ${t}`] as [string, string]);
    const jobs = w.occupations.map(o => [o.id, `Job: ${o.name}`] as [string, string]);
    const jobTags = [...new Set(w.occupations.flatMap(o => o.tags ?? []))].map(t => [t, `Kind of job: ${t}`] as [string, string]);
    const list: [string, string][] = kind === 'drain' ? [['', 'Every need'], ...w.statuses.map(s => [s.id, `${s.icon} ${s.name}`] as [string, string])]
        : kind === 'learn' ? [['all', 'Every skill'], ['upto:3', 'Every skill, up to level 3'], ['upto:5', 'Every skill, up to level 5'], ...skillOpts(w), ...groups]
        // (a work choice rolls with its job's tags too: a tag both an action and a job have is listed once)
        : kind === 'roll' ? [['', 'Every roll'], ...(wide ? [['work', 'Any roll at work'] as [string, string]] : []), ...skillOpts(w), ...groups, ...tagged(tags), ...jobTags.filter(([t]) => !tags.includes(t))]
        : kind === 'perf' ? [['gain', 'Performance gains'], ...jobs, ...jobTags] : kind === 'career' ? [['rank', 'Days a rank takes'], ...(wide ? [['hire', 'A new job starts on the way to the next rank (−50%: halfway)'] as [string, string]] : [])]
        : kind === 'warm' ? [['new', 'Someone you first meet (points)'], ...(wide ? [...maps, ...areas, ...tagged(placeTags), ...places] : [])]
        : kind === 'gain' ? [['friend', 'Friendship'], ['romance', 'Romance'], ['dates', 'Romance from dates'], ['gifts', 'Gifts'], ['good friends', 'Friendship with good friends'], ['romance:early', 'Romance until a Crush'],
            ['intimate', 'Romance from private moments (adult)'], ['intimate:lead', 'Romance from private moments with someone who leads (adult)'],
            ['intimate:follow', 'Romance from private moments with someone who follows (adult)'], ['intimate:switch', 'Romance from private moments with someone who switches (adult)']]
        : kind === 'fade' ? [['romance', 'Romance'], ...(wide ? [['partner', 'Your partner\'s romance'] as [string, string]] : []), ['friend', 'Friendship']] : kind === 'morning' || kind === 'party' ? [['mood', 'Mood']]
        : kind === 'study' ? (wide ? [['', 'Every class and lesson'], ['class', 'A course\'s classes'], ['teach', 'Lessons you give an apprentice']] : [['', 'Every class']])
        : kind === 'price' ? [['prices', 'What places and actions charge'], ['regular', 'Where you\'re a regular'], ['rent', 'Rent'], ['bills', 'Bills'], ['entry', 'Entry fees'],
            ...placeTags.map(t => [`entry:${t}`, `Entry fees at places tagged ${t}`] as [string, string]), ...tagged(placeTags), ...maps, ...areas, ...places]
        : kind === 'pay' ? [['', 'All pay'], ['wage', 'Wages'], ['bonus', 'Seasonal bonuses'], ['tips', 'Money from choices at work'], ...jobs, ...jobTags, ...tagged(placeTags)]
        : kind === 'rest' ? [['sleep', 'A night\'s sleep'], ['sleep home', 'A night at home'], ['sleep away', 'A night away'], ['sleep together', 'A night spent together'], ['bath', 'Baths'], ['food', 'Food and drink'], ...tagged(actTags)]
        : kind === 'points' ? [['', 'All life points'], ['active', 'From goals (steps and finishing)'], ['passive', 'From everything else'],
            ...[...Object.keys(GOAL_POINTS), ...Object.keys(SECOND_POINTS)].map(s => [s, s === 'learned' ? 'From likes and limits you learn of someone (adult)' : `From: ${s}`] as [string, string]),
            ['festivals', 'From festivals and city events'], ['secrets', 'From secrets, street stories and storylines']]
        : kind === 'interview' ? [['', 'Every job'], ...jobs]
        : kind === 'risk' ? [['', 'Every risky action'], ...w.actions.filter(a => a.risk !== undefined).map(a => [a.id, `Action: ${a.label || a.name}`] as [string, string]), ...tagged(actTags)]
        : kind === 'jealousy' ? [['', 'Every partner']] : kind === 'royalty' ? [['', 'All royalties']]
        : kind === 'letting' ? [['', 'Every home you let'], ...w.homes.zones.filter(lettable).map(z => [z.id, `Homes at ${z.name}`] as [string, string])]
        // (track 7) a venture, its track or its kind; finds and renown have none
        : kind === 'venture' ? [['', 'Every business'], ...[...new Set((w.ventures ?? []).map(v => v.track).filter((t): t is string => !!t))].map(t => [t, `Kind of business: ${t}`] as [string, string]),
            ...[...new Set((w.ventures ?? []).map(v => v.kind).filter((k): k is string => !!k))].map(k => [k, `Kind: ${k}`] as [string, string]), ...(w.ventures ?? []).map(v => [v.id, `Business: ${v.name}`] as [string, string])]
        : kind === 'find' ? [['', 'Every find']] : kind === 'renown' ? [['', 'The museum\'s renown']]
        : kind === 'travel' ? [['', 'Every trip']] : kind === 'reroll' ? [['', 'Any failed roll']] : [['', 'Everything']];
    return cur && !list.some(([v]) => v === cur) ? [...list, [cur, cur]] : list;
}
const hasStd = (n: string) => !!own(STANDARD_TRAIT_INFO, n);
// Same content, whatever the order of its keys (an entry edited back to what the engine says is not the world's own).
const canon = (x: unknown) => JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v));
const isStd = (n: string, info: TraitInfo | undefined) => hasStd(n) && (!info || canon(info) === canon(STANDARD_TRAIT_INFO[n]));
/** The trait info a world file keeps: its own entries, without the standard names' entries that still say what the
 *  engine says (upgradeWorld gives those to every world as it loads, so later tuning of the standard names reaches it). */
export function ownTraitInfo(all: Record<string, TraitInfo> | undefined): Record<string, TraitInfo> | undefined {
    const out: Record<string, TraitInfo> = {};
    for (const [n, info] of Object.entries(all ?? {})) if (!BAD_KEYS.includes(n) && !isStd(n, info)) out[n] = structuredClone(info);
    return Object.keys(out).length ? out : undefined;
}
/** The world as its file is written: everything, with only its own trait info. An entry taken over from a standard
 *  name may name skills this world doesn't have (Music covers singing): they could never match, so they go. An option
 *  taken out of a strengths group that still has its skill becomes a former option, so old saves still convert. */
export function forSaving(w: WorldDef): WorldDef {
    const out = structuredClone(w); const mine = ownTraitInfo(w.traitInfo);
    const known = new Set([...(w.skills ?? []), ...(w.hobbies ?? [])].map(s => s.id));
    for (const info of Object.values(mine ?? {})) {
        if (info.covers?.skills) info.covers.skills = info.covers.skills.filter(s => known.has(s));
        if (info.effects) info.effects = info.effects.filter(e => e.kind !== 'learn' || !e.target || e.target === 'all' || e.target.startsWith('upto:') || known.has(e.target));
        tidyInfo(info);
    }
    if (mine) out.traitInfo = mine; else delete out.traitInfo;
    tidyGoals(out); tidyAdult(out); tidyThreads(out); tidyShop(out); tidyFixtures(out); tidyCollection(out); tidyTiers(out); tidyRival(out); tidyPhoto(out); tidyIndustry(out); tidyNight(out);
    for (const g of out.sheet?.traits ?? []) {
        const left = Object.keys(g.skills ?? {}).filter(n => !g.options.includes(n) && !(g.adultOptions ?? []).includes(n) && !(g.formerly ?? []).includes(n));
        if (left.length) g.formerly = [...(g.formerly ?? []), ...left];
    }
    return out;
}
// (the shop) What the item form can leave that the engine would refuse or ignore: a `repeat` with neither days nor stock
// (a number emptied), an emptied `now`, effects all removed, an empty `ai`. Nothing else is touched.
function tidyShop(w: WorldDef) {
    for (const it of ((w.catalogs as any)?.shop ?? []) as ShopItem[]) {
        if (it.repeat !== undefined && (!it.repeat || typeof it.repeat !== 'object' || (it.repeat.days === undefined && it.repeat.stock === undefined))) delete it.repeat;
        if (it.now !== undefined && (!it.now || typeof it.now !== 'object' || !Object.keys(it.now).length)) delete it.now;
        if (Array.isArray(it.effects) && !it.effects.length) delete it.effects;
        if (Array.isArray(it.at) && !it.at.length) delete it.at;
        if (typeof it.ai === 'string' && !it.ai.trim()) delete it.ai;
    }
}
// (housing) What the fixture and kind forms can leave empty: effects all removed, no kind, area or fixture picked (any
// kind, any area, nothing comes with it), empty words. Nothing else is touched.
function tidyFixtures(w: WorldDef) {
    for (const f of w.homes?.fixtures ?? []) {
        for (const k of ['effects', 'kinds', 'zones'] as const) if (Array.isArray(f[k]) && !f[k]!.length) delete f[k];
        if (typeof f.ai === 'string' && !f.ai.trim()) delete f.ai;
    }
    for (const k of Object.values(w.homes?.kinds ?? {})) if (Array.isArray(k.fixtures) && !k.fixtures.length) delete k.fixtures;
}
// (storylines) What the form can leave that a game would drop anyway: empty earlier ways in, empty nudge boxes (three kept at
// most), a help with no label or a price outside its range. Nothing else is touched.
function tidyThreads(w: WorldDef) {
    for (const e of w.cast?.examples ?? []) for (const t of e.threads ?? []) {
        if (t.opens !== undefined) {
            if (Array.isArray(t.opens)) { const l = t.opens.filter(x => typeof x !== 'string' || x.trim()); if (l.length) t.opens = l; else delete t.opens; }
            else if (typeof t.opens === 'string' && !t.opens.trim()) delete t.opens;
        }
        if (t.nudges !== undefined) { const l = (Array.isArray(t.nudges) ? t.nudges : []).map(x => String(x).trim()).filter(Boolean).slice(0, 3); if (l.length) t.nudges = l; else delete t.nudges; }
        if (t.with !== undefined && !(Array.isArray(t.with) && t.with.length)) delete t.with;   // nobody else it needs: no key
        for (const en of t.endings ?? []) {
            const h = en.help; if (!h) continue;
            if (typeof h.label !== 'string' || !h.label.trim()) { delete en.help; continue; }
            if (h.money !== undefined) h.money = Math.max(0, Math.min(HELP_LIMITS.money, Number(h.money) || 0));
            if (h.hours !== undefined) h.hours = Math.max(0, Math.min(HELP_LIMITS.hours, Number(h.hours) || 0));
        }
    }
}
// What the newer editors can leave that the engine would refuse: a job's or a track's hiring condition left empty, a boost whose
// effects were all removed, an emptied pool of likes and limits. Nothing else is touched (an untouched world saves as it was).
function tidyAdult(w: WorldDef) {
    for (const o of w.occupations ?? []) {
        for (const t of [o, ...Object.values(o.tracks ?? {}), ...[o, ...Object.values(o.tracks ?? {})].flatMap(x => x?.branches ?? []).flatMap(b => b.options ?? [])]) {
            if (!t || t.hire === undefined) continue;
            if (Array.isArray(t.hire)) { const l = t.hire.filter(h => typeof h !== 'string' || h.trim()); if (l.length) t.hire = l; else delete t.hire; }
            else if (typeof t.hire === 'string' && !t.hire.trim()) delete t.hire;
        }
        for (const e of [...(o.events ?? []), ...Object.values(o.tracks ?? {}).flatMap(t => t?.events ?? [])])
            for (const c of e.choices ?? []) for (const r of [c, c.fail]) if (r?.boost && !r.boost.effects?.length) delete r.boost;
    }
    const pool = w.intimatePool;
    if (pool) { for (const k of ['prefs', 'limits'] as const) if (Array.isArray(pool[k]) && !pool[k]!.length) delete pool[k]; if (!Object.keys(pool).length) delete w.intimatePool; }
}
// The entry being edited: the world's own, made from the standard one the first time it changes.
function infoOf(name: string, make = false): TraitInfo | undefined {
    if (BAD_KEYS.includes(name)) return undefined;
    const w = W(); const mine = own(w.traitInfo, name);
    if (mine || !make) return mine ?? (hasStd(name) ? STANDARD_TRAIT_INFO[name] : undefined);
    return ((w.traitInfo ??= {})[name] = structuredClone(hasStd(name) ? STANDARD_TRAIT_INFO[name] : {}));
}
// Empty parts go, so a trait edited back to nothing says nothing (and one edited back to the standard is the standard).
function tidyInfo(info: TraitInfo) {
    if (!info.desc) delete info.desc;
    if (!info.ai) delete info.ai;
    if (!info.effects?.length) delete info.effects;
    if (!info.not?.length) delete info.not;
    if (info.covers) { if (!info.covers.skills?.length) delete info.covers.skills; if (!info.covers.tags?.length) delete info.covers.tags; if (!Object.keys(info.covers).length) delete info.covers; }
}
const pctOf = (k: EffectKind) => EFFECT_KINDS[k].mode === 'mul';
function traitInfoEditor(w: WorldDef) {
    const groups: [string, string[]][] = (w.sheet.traits ?? []).filter(t => !t.skills && (t.options.length || t.adultOptions?.length)).map(t => [t.label, [...t.options, ...(t.adultOptions ?? [])]]);
    const listed = new Set(groups.flatMap(g => g[1]));
    const others = Object.keys(w.traitInfo ?? {}).filter(n => !listed.has(n) && !BAD_KEYS.includes(n));
    if (others.length) groups.push(['Others with info', others]);
    const names = [...new Set(groups.flatMap(g => g[1]))].filter(n => !BAD_KEYS.includes(n));
    if (!names.includes(CW.sel.tinfo)) CW.sel.tinfo = names[0] ?? '';
    const n: string = CW.sel.tinfo; const info = n ? infoOf(n) : undefined; const p = `traitInfo.${n}`;
    const label = (x: string) => { const i = infoOf(x); const fx = i?.effects?.length ?? 0;
        return `${isStd(x, own(w.traitInfo, x)) ? 'standard' : hasStd(x) ? 'changed' : i ? 'this world' : 'nothing yet'}${fx ? ` · ${fx} effect${fx === 1 ? '' : 's'}` : ''}`; };
    const at = (f: string, extra = '') => `data-name="${esc(n)}" data-f="${esc(f)}" data-path="${esc(`${p}.${f}`)}" ${extra}`;
    const effect = (e: any, j: number) => {
        const kind: EffectKind = isEffectKind(e.kind) ? e.kind : 'drain'; const pct = pctOf(kind); const lim = pct ? TRAIT_LIMITS.pct * 100 : TRAIT_LIMITS.flat;
        const shown = pct ? Math.round(Number(e.value) * 1000) / 10 : Number(e.value);
        const kinds = TRAIT_KINDS.includes(kind) ? TRAIT_KINDS : [...TRAIT_KINDS, kind];
        const whenErr = typeof e.when === 'string' && e.when !== OUT_OF_WORK ? whenError(e.when) : '';
        return `<div class="mu-cw-path"><div class="mu-row2">
            <label class="mu-field"><span>What it changes</span><select data-input="cw-ti" ${at(`effects.${j}.kind`)}>${kinds.map(k => `<option value="${esc(k)}" ${k === kind ? 'selected' : ''}>${esc(KIND_NAMES[k] ?? k)}</option>`).join('')}</select></label>
            <label class="mu-field"><span>Of</span><select data-input="cw-ti" ${at(`effects.${j}.target`)}>${targetOpts(w, kind, e.target ?? '').map(([v, l]) => `<option value="${esc(v)}" ${v === (e.target ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
            <div class="mu-row2"><label class="mu-field"><span>${pct ? `By (%; −${lim} … +${lim})` : `By (−${lim} … +${lim})`}</span><input type="number" min="${-lim}" max="${lim}" step="${pct ? 1 : 0.5}" data-input="cw-ti" ${at(`effects.${j}.value`)} data-focus="${esc(`${p}.effects.${j}.value`)}" value="${esc(shown)}"></label>
            <label class="mu-field"><span>Only while (optional)</span><input data-input="cw-ti" ${at(`effects.${j}.when`)} data-focus="${esc(`${p}.effects.${j}.when`)}" value="${esc(typeof e.when === 'string' ? e.when : '')}" placeholder="period: night · out of work">
                <small class="mu-cw-err" ${whenErr ? '' : 'hidden'}>${esc(whenErr)}</small></label></div>
            <button class="mu-ghost mu-danger-text" data-act="cw-ti-del" data-name="${esc(n)}" data-j="${esc(j)}">${icon('x')}<span>Remove this effect</span></button></div>`;
    };
    const covered = info?.covers?.skills ?? [];
    return `<section class="mu-cw-sec mu-cw-wide"><h4>What traits do</h4>
        <p class="mu-muted">A line about each trait (shown when picking it and on the profile) and small effects from a fixed list, each within ±${TRAIT_LIMITS.pct * 100}% (a flat amount within ±${TRAIT_LIMITS.flat}). An interest also says what it covers: doing something that fits it lifts the mood a little more. Standard traits (Calm, Shy, Music…) come with the game's own; change them here, or leave them to get the game's later tuning.</p>
        ${names.length ? `<div class="mu-cw-master"><aside class="mu-cw-list" data-keep="cw-tinfo">${groups.map(([g, l]) => `<span class="mu-cw-sub">${esc(g)}</span>${l.filter(x => !BAD_KEYS.includes(x)).map(x => `<button class="mu-cw-row ${x === n ? 'is-on' : ''}" data-act="cw-tinfo" data-name="${esc(x)}"><b>${esc(x)}</b><small>${esc(label(x))}</small></button>`).join('')}`).join('')}</aside>
        <section class="mu-cw-form"><h4>${esc(n)}</h4>
            <label class="mu-field"><span>Description (when picking it, and on the profile)</span><input data-input="cw-ti" ${at('desc')} data-focus="${esc(`${p}.desc`)}" value="${esc(info?.desc ?? '')}"></label>
            <label class="mu-field"><span>What the AI is told while the player has it (optional)</span><input data-input="cw-ti" ${at('ai')} data-focus="${esc(`${p}.ai`)}" value="${esc(info?.ai ?? '')}" placeholder="{{user}} likes to take the lead.">
                <small class="mu-muted">{{user}} is the player. Empty: no line of its own (a drive keeps the game's). An adult trait's line only with adult content on.</small></label>
            <label class="mu-field"><span>Can't go with (traits, comma separated)</span><input data-input="cw-ti" ${at('not')} data-focus="${esc(`${p}.not`)}" value="${esc((info?.not ?? []).join(', '))}" placeholder="Shy">
                <small class="mu-muted">Picking one rules out the other, either way round (Outgoing and Shy).</small></label>
            <h4>Effects</h4>${(info?.effects ?? []).map(effect).join('') || '<p class="mu-muted">No effects: it only colors how the AI plays you (and job fit, when jobs like it).</p>'}
            <button class="mu-ghost" data-act="cw-ti-add" data-name="${esc(n)}">${icon('plus')}<span>Add an effect</span></button>
            <h4>An interest covers</h4>
            ${skillOpts(w).length || covered.length ? `<div class="mu-field"><span>Skills</span><div class="mu-chips">${[...skillOpts(w), ...covered.filter(s => !skillOpts(w).some(([id]) => id === s)).map(s => [s, s] as [string, string])].map(([id, l]) => `<button class="mu-chip ${covered.includes(id) ? 'is-on' : ''}" data-act="cw-ti-chip" data-name="${esc(n)}" data-v="${esc(id)}" data-path="${esc(`${p}.covers.skills`)}">${esc(l)}</button>`).join('')}</div></div>` : ''}
            <label class="mu-field"><span>Tags of actions and places (comma separated)</span><input data-input="cw-ti" ${at('covers.tags')} data-focus="${esc(`${p}.covers.tags`)}" value="${esc((info?.covers?.tags ?? []).join(', '))}" placeholder="bar, club"></label>
            ${hasStd(n) && !isStd(n, own(w.traitInfo, n)) ? `<button class="mu-ghost" data-act="cw-ti-reset" data-name="${esc(n)}">${icon('redo')}<span>Back to the standard</span></button>` : !hasStd(n) && own(w.traitInfo, n) ? `<button class="mu-ghost mu-danger-text" data-act="cw-ti-reset" data-name="${esc(n)}">${icon('x')}<span>Clear what it does</span></button>` : ''}
        </section></div>` : '<p class="mu-muted">No traits to describe yet: add a group above.</p>'}</section>`;
}

// The world's skills (what you can do: levels 1–10 that jobs, courses and rolls ask for). Only in a world on the skills
// model (one that has a list); an adult one (Sensuality) is out of the profile, the AI and conditions without adult content.
function skillsEditor(w: WorldDef) {
    if (!Array.isArray(w.skills)) return '';
    return `<section class="mu-cw-sec mu-cw-wide"><h4>Skills</h4><p class="mu-muted">What a character can do, in levels 1–10: jobs, ranks, courses and rolls ask for them, and strengths start them. Hobbies (Customs & calendar) count as skills too.</p>
        ${master('skill', 'skills', k => `<b>${esc(k.icon ?? '')} ${esc(k.name)}</b><small>${k.adult ? 'adult' : ''}</small>`, i => {
            const p = `skills.${i}`;
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji)', `${p}.icon`, '🎯')}</div>${txt('Description', `${p}.desc`)}
                ${flag('Only with adult content on', `${p}.adult`, 'Like Sensuality: hidden from the profile, the AI and conditions otherwise. Whatever asks for it or trains it must be adult too.', true)}`;
        }, 'skill', 'No skills yet.')}</section>`;
}

function tabCharacter(w: WorldDef) {
    const s = w.sheet;
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec mu-cw-wide"><h4>What the player chooses</h4><p class="mu-muted">The parts of making a character this world asks for (a new character or a persona). Turned off, it is not asked: the first origin is used, and no traits or words about you.</p>
            <div class="mu-cw-asks">${chk('A picture', 'sheet.ask.portrait', 'New characters only.', true)}${chk('Age', 'sheet.ask.age', '', true)}${chk('Appearance', 'sheet.ask.appearance', '', true)}${chk('Origin', 'sheet.ask.origin', 'Money, home and (RPG) skills.', true)}${chk('Traits', 'sheet.ask.traits', 'The groups below.', true)}${chk('About you', 'sheet.ask.bio', 'A few words of their own.', true)}</div></section>
        <section class="mu-cw-sec"><h4>Age</h4><div class="mu-row2">${num('From', 'sheet.age.min', 1)}${num('To', 'sheet.age.max', 1)}</div>${num('Default', 'sheet.age.default', 1)}
            <h4>Appearance</h4>
            ${(s.appearance ?? []).map((_a, k) => `<div class="mu-row mu-cw-inline">${txt('Trait', `sheet.appearance.${k}.label`)}${csv('Options (comma separated)', `sheet.appearance.${k}.options`)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="sheet.appearance.${k}">${icon('x')}</button></div>`).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="look">${icon('plus')}<span>Add</span></button></section>
        <section class="mu-cw-sec"><h4>Traits the player picks</h4>
            ${(s.traits ?? []).map((_t, k) => `<div class="mu-cw-trait"><div class="mu-row2">${txt('Group', `sheet.traits.${k}.label`)}${num('Pick up to', `sheet.traits.${k}.max`, 1)}</div>${csv('Options (comma separated)', `sheet.traits.${k}.options`)}
                ${words(`Adult options (comma separated) ${ADULT}`, `sheet.traits.${k}.adultOptions`, 'Offered after the others, only with adult content on (Good in bed, Shameless).')}
                ${flag('The whole group only with adult content on', `sheet.traits.${k}.adult`, 'Like In bed or Drive.', true)}${strengthsEditor(w, k)}<button class="mu-ghost" data-act="cw-del" data-path="sheet.traits.${k}">${icon('trash')}<span>Remove</span></button></div>`).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="trait">${icon('plus')}<span>Add a group</span></button></section>
        ${traitInfoEditor(w)}
        ${skillsEditor(w)}
        <section class="mu-cw-sec mu-cw-wide"><h4>Origins (how you start)</h4>
            ${master('origins', 'catalogs.origins', o => `<b>${esc(o.name)}</b><small>${esc(money(w, o.money))}</small>`, i => {
                const p = `catalogs.origins.${i}`;
                return `${txt('Name', `${p}.name`)}${area('Description', `${p}.desc`, 2)}
                    <div class="mu-row2">${num(`Money (${esc(w.currency.symbol)})`, `${p}.money`)}${num('People you already know', `${p}.knows`)}</div>
                    ${sel('You live in', `${p}.home`, zoneOpts(w, '(first area)'))}
                    ${w.rpg && !RPG_LOCKED ? `<h4>In the RPG</h4><div class="mu-field"><span>Trained skills</span>${pairChips(w.rpg.skills.map(k => [k.id, k.name] as [string, string]), `${p}.skills`)}</div>
                        ${txt('What it gives you', `${p}.feature`, 'Folk hero: common folk take you in.')}
                        <div class="mu-row2">${w.rpg.attributes.map(a => num(`+ ${esc(a.short)}`, `${p}.attributes.${a.id}`, 0)).join('')}</div>` : ''}`;
            }, 'origin')}</section>
        ${startsEditor(w)}
    </div>`;
}

/* ---------- life goals and the rewards shop (Goals & rewards) ---------- */

// Life goals (D-11): the engine's general goals on or off and renamed (a rename is kept apart, so the engine's later
// changes to the goal still reach the world), the world's own goals with their steps, step rewards and perk, the general
// rewards on or off, renamed and re-priced, and the world's own rewards. Perk and boost values are held inside the
// limits the engine sets (core/goals.ts) and each kind's own range (core/traits.ts), so a custom goal can't break the
// game. Steps are conditions (sim/when.ts), checked as they are typed; quick-add buttons write the common ones with the
// world's own ids. Kinds, targets, tiers and moments come from the engine's lists, so what it learns later shows here.
type Opt = [string, string];
const round4 = (x: number) => Math.round(x * 10000) / 10000;
const FX_LIMITS: Record<string, EffectLimits> = { perk: PERK_LIMITS, boost: BOOST_LIMITS, shop: { pct: SHOP_LIMITS.mul, flat: SHOP_LIMITS.add } };
// (the shop) Work's own kinds aren't a thing's: pay and performance stay with skills, traits, perks and the division
// (plans' decision); one a world already wrote stays listed.
const SHOP_FX_OFF: EffectKind[] = ['pay', 'perf', 'career'];
/** What one effect may be: its source's limits (a perk ±50%, a boost ±100%; flat ±3) and its kind's own range for the
 *  whole pile (a price no lower than ×0.5, pay no lower than ×0.75, rerolls 0 to 3…): one perk can't do it alone. */
export function fxRange(kind: EffectKind, lim: EffectLimits): [number, number] {
    const k = EFFECT_KINDS[kind], m = k.mode === 'mul' ? lim.pct : lim.flat;
    return [Math.max(-m, round4(k.mode === 'mul' ? k.min - 1 : k.min)), Math.min(m, round4(k.mode === 'mul' ? k.max - 1 : k.max))];
}
export function holdEffect(e: EffectDef, lim: EffectLimits): EffectDef { const [lo, hi] = fxRange(e.kind, lim); return { ...e, value: round4(Math.max(lo, Math.min(hi, Number(e.value) || 0))) }; }
const signed = (x: number) => (x > 0 ? `+${x}` : x < 0 ? `−${-x}` : '0');
// A perk's, a boost's or a shop item's effects (`p`: the list's path), edited as "what traits do" edits a trait's: every
// kind the engine has, the targets its hook asks for, a value held inside the limits as it is typed, and an optional condition.
function fxEditor(w: WorldDef, p: string, which: 'perk' | 'boost' | 'shop', max = 2) {
    const lim = FX_LIMITS[which]; const list: EffectDef[] = getPath(p) ?? [];
    const row = (e: EffectDef, j: number) => {
        const kind: EffectKind = isEffectKind(e.kind) ? e.kind : 'learn'; const pct = pctOf(kind); const [lo, hi] = fxRange(kind, lim);
        const sh = (x: number) => (pct ? Math.round(x * 1000) / 10 : x);
        const q = `${p}.${j}`; const at = (f: string) => `data-input="cw-fx" data-lim="${which}" data-path="${esc(`${q}.${f}`)}"`;
        const err = typeof e.when === 'string' ? whenError(e.when) : '';
        const kinds = (Object.keys(EFFECT_KINDS) as EffectKind[]).filter(k => which !== 'shop' || !SHOP_FX_OFF.includes(k) || k === kind);
        return `<div class="mu-cw-path"><div class="mu-row2">
            <label class="mu-field"><span>What it changes</span><select ${at('kind')}>${kinds.map(k => `<option value="${esc(k)}" ${k === kind ? 'selected' : ''}>${esc(KIND_NAMES[k] ?? k)}</option>`).join('')}</select></label>
            <label class="mu-field"><span>Of</span><select ${at('target')}>${targetOpts(w, kind, e.target ?? '', true).map(([v, l]) => `<option value="${esc(v)}" ${v === (e.target ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
            <div class="mu-row2"><label class="mu-field"><span>${pct ? `By (%; ${signed(sh(lo))} … ${signed(sh(hi))})` : `By (${signed(lo)} … ${signed(hi)})`}</span><input type="number" min="${esc(sh(lo))}" max="${esc(sh(hi))}" step="1" ${at('value')} data-focus="${esc(`${q}.value`)}" value="${esc(sh(Number(e.value) || 0))}"></label>
            <label class="mu-field"><span>Only while (optional)</span><input ${at('when')} data-focus="${esc(`${q}.when`)}" value="${esc(typeof e.when === 'string' ? e.when : '')}" placeholder="period: night">
                <small class="mu-cw-err" ${err ? '' : 'hidden'}>${esc(err)}</small></label></div>
            <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('x')}<span>Remove this effect</span></button></div>`;
    };
    return `${list.map(row).join('') || '<p class="mu-muted">No effects yet.</p>'}${list.length < max ? `<button class="mu-ghost" data-act="cw-fx-add" data-path="${esc(p)}" data-lim="${which}" data-max="${max}">${icon('plus')}<span>Add an effect</span></button>` : ''}`;
}

/** What keeps a step from working: a condition that can't be read (it never holds), no objectives (it would be done at
 *  once), or (D-4) every way of doing it names one of the world's people or a storyline (a game can leave them out, and
 *  then doesn't offer the goal). `bad`: it can't work as it is; `warn`: it may not be offered. */
export function stepIssues(st: GoalStep | undefined): { bad: string[]; warn: string[] } {
    const bad: string[] = [], warn: string[] = [];
    if (!st) return { bad, warn };
    const ways = [st.when, ...(st.or ?? [])].filter((x): x is string => typeof x === 'string' && !!x.trim());
    if (typeof st.when !== 'string' || !st.when.trim()) bad.push('No objectives: it would be done at once.');
    for (const x of ways) { const e = whenError(x); if (e) bad.push(`A condition can't be read (${e}): it never holds.`); }
    const named = ways.map(x => namedIn(x));
    if (named.length && named.every(n => n.people.length || n.threads.length))
        warn.push(`It names ${[...new Set(named.flatMap(n => [...n.people, ...n.threads]))].join(', ')} in every way: add another way that names nobody, or a game without them won't offer this goal.`);
    return { bad, warn };
}
export function goalIssues(goal: GoalDef): { bad: string[]; warn: string[] } {
    const steps = goal.steps ?? []; const bad: string[] = [], warn: string[] = [];
    if (!steps.length) bad.push('It has no steps.');
    if (steps.length > 6) bad.push('More than six steps.');
    steps.forEach((st, k) => { const r = stepIssues(st); bad.push(...r.bad.map(x => `Step ${k + 1}: ${x}`)); warn.push(...r.warn.map(x => `Step ${k + 1}: ${x}`)); });
    if ((goal.perk?.effects ?? []).length > 2) bad.push('A perk has one or two effects.');
    return { bad, warn };
}
/** The world's own goals that can't work as they are (shown in the tab, and said when the world is saved). */
export const goalsToFix = (w: WorldDef) => (w.goals?.add ?? []).filter(x => goalIssues(x).bad.length);
/** What Save says. A world is saved as it is; a goal of its own that can't work yet is named (in a game it would stay
 *  stuck at that step until it's fixed). */
export function savedNote(w: WorldDef): [string, 'success' | 'warn'] {
    const fix = goalsToFix(w);
    return fix.length ? [`World saved. Not working yet (Goals & rewards): ${fix.map(x => x.name).join(', ')}.`, 'warn'] : ['World saved.', 'success'];
}

// What a reward does, by kind (REWARD_KINDS in core/goals.ts; a kind the engine adds later shows by its id).
const REWARD_KIND_NAMES: Record<string, string> = { boost: 'A boost for a few days', refill: 'A need full now', nudge: 'Nudge: one person\'s feelings for you grow', clear: 'Clear the air: one person\'s feelings start over',
    fresh: 'A fresh start: one person forgets you', forgive: 'Forgive and forget: a grudge ends', invite: 'An invitation: someone asks you out soon', quiet: 'Quiet a rumor about you', insight: 'Insight: one true thing about someone',
    retrait: 'Change a trait', skip: 'Skip the current step of your goal', rentfree: 'Rent holiday: the next rent and bills a week later', cleanslate: 'Clean slate at work', double: 'Double the finishing points of your goal',
    // (track 7: the museum and homes you let; none lowers a price)
    dealer: 'A dealer\'s tip: a missing piece you pick comes with the next visit (at the asked price)', auction: 'An early catalogue: one more lot at the next sale, a missing piece you pick',
    restore: 'The workshop\'s priority: everything being restored or mounted ready tomorrow', tenant: 'A good tenant: every home you let has a tenant each week for a season',
    redo: "A second chance: one of someone's storylines that didn't end well begins again",
    // (for good: room, not numbers)
    traitslot: 'One more trait in a group, for good (picked when bought)', goalslot: 'A second life goal followed at once, for good' };
// What an Insight item can tell (sim/rewards.ts): `bed` stands for the three adult ones.
const INSIGHT_QUESTIONS: Opt[] = [['heart', 'Their heart'], ['view', 'How they see you'], ['secret', 'Their secret'], ['bed_like', 'Something they like (adult)'], ['bed_limit', "Something they won't do (adult)"], ['bed_drive', 'Their drive (adult)'], ['bed', 'Anything about them in bed (adult)']];
const LIMIT_PER: Opt[] = [['', 'No limit'], ['day', 'A day'], ['week', 'A week'], ['season', 'A season'], ['year', 'A year'], ['goal', 'For each goal you follow'], ['ever', 'Ever']];
// Systems and needs a goal or a reward can't do without (with one off, a game doesn't offer it): the world's systems that
// are on, its needs, and whatever the entry already names.
const needOpts = (w: WorldDef, cur: string[] = []): Opt[] => {
    const l: Opt[] = [...SYSTEMS.filter(s => systemOn(w, s.id)).map(s => [s.id, s.name] as Opt), ...w.statuses.filter(s => !s.rpg).map(s => [s.id, `${s.icon} ${s.name}`] as Opt)];
    return [...l, ...cur.filter(c => !l.some(([v]) => v === c)).map(c => [c, c] as Opt)];
};
// folded, since a world has many systems: its summary says what is picked
const needsBox = (w: WorldDef, cur: string[] | undefined, p: string, why: string) => `<details class="mu-cw-needs"><summary>It can't do without: ${esc((cur ?? []).map(id => SYSTEMS.find(s => s.id === id)?.name ?? w.statuses.find(s => s.id === id)?.name ?? id).join(', ') || 'nothing in particular')}</summary><small class="mu-muted">${esc(why)}.</small>${pairChips(needOpts(w, cur), p)}</details>`;
const roleOpts = (w: WorldDef, cur: string[] = []): Opt[] => {
    const l: Opt[] = [...PLACE_ROLES.map(r => [r.id, r.name] as Opt), ...[...new Set(w.places.flatMap(p => p.roles ?? []))].filter(r => !PLACE_ROLES.some(x => x.id === r)).map(r => [r, r] as Opt)];
    return [...l, ...cur.filter(c => !l.some(([v]) => v === c)).map(c => [c, c] as Opt)];
};

// Quick-add: the common objectives, written with the world's own ids so nobody has to remember them. Every kind lists its
// choices from the world and the engine (skills and their groups, jobs and ranks, the engine's moments, festivals and
// events, places, maps and areas, friendship and romance tiers, keepsakes, courses, partners); a form the condition
// grammar doesn't read yet is left out (a regular at one place: `visited: <place> regular`).
const MOMENT_NAMES: Record<string, string> = { meal: 'Cook a meal', workout: 'Work out', painting: 'Paint', shift: 'Work a shift', party: 'Throw a party', missed_shift: 'Miss a shift', missed_train: 'Miss the last train', date: 'Go on a date',
    overnight: 'Someone stays the night', night_away: 'A night away from home', crisis: 'A crisis (a need at zero)', collapse: 'Collapse from exhaustion', apprentice: 'Start teaching someone', lesson: 'A session where you teach', taught: 'Someone you teach learns all you can teach', taught_you: 'Someone teaches you all they can',
    baby: 'Have a baby', business: 'Open a business', big_party: 'A party with five guests', loved_party: 'A party everyone loved', night_together: 'A night together', trip: 'A day trip', late_night: 'Still up at 1:00',
    // (adult)
    intimate: 'A private moment with someone (adult)', learned: 'Learn something someone likes or won\'t do (adult)', risky: 'Get away with something risky (adult)', caught: 'Get caught (adult)',
    threesome: 'A night for three (adult)', jealous: 'Make a partner jealous', gift_loved: 'A gift someone loved',
    home_bought: 'Buy a home', home_sold: 'Sell a home', grand_party: 'A party at home 12 came to',
    // (photography)
    photo_delivered: 'Deliver a photo brief', photobook: 'Publish a photobook' };
const PARTNER_NAMES: Record<string, string> = { any: 'Any partner', none: 'No partner', home: 'A partner living with you', casual: 'Something casual', dating: 'Dating', engaged: 'Engaged', married: 'Married', open: 'A partner fine with more than one' };
interface Quick { name: string; ok: (w: WorldDef) => boolean; opts: (w: WorldDef) => Opt[]; n?: string; extra?: (w: WorldDef, what: string) => Opt[]; make: (what: string, n: number, extra: string) => string }
const realPlaces = (w: WorldDef) => w.places.filter(p => !p.link);
// (an area named with a space can't be written in a condition)
const areasOf = (w: WorldDef) => [...new Set(w.maps.map(m => m.area).filter((a): a is string => !!a && /^[^\s,;]+$/.test(a) && !w.maps.some(m => m.id === a)))];
function rankOpts(w: WorldDef, job: string): Opt[] {
    const o = w.occupations.find(x => x.id === job); const n = o ? o.ranks.length : Math.max(0, ...w.occupations.map(x => x.ranks.length));
    return [['', 'Any rank'], ...Array.from({ length: Math.max(0, n - 1) }, (_x, k) => [String(k + 2), o ? `Rank ${k + 2}: ${o.ranks[k + 1]?.name ?? ''}` : `Rank ${k + 2}`] as Opt), ['middle', 'The middle rank'], ['top-1', 'One below the top'], ['top', 'The top']];
}
// (forms the grammar reads only since D-19: a regular at one place, and regulars on a map or near home; asked, not assumed)
function visitOpts(w: WorldDef): Opt[] {
    const ps = realPlaces(w); const regular = !!ps[0] && !whenError(`visited: ${ps[0].id} regular`);
    const where = [...w.maps.map(m => [m.id, `on ${m.name}`] as Opt), ...areasOf(w).map(a => [a, `in ${a}`] as Opt)];
    const regIn = !!w.maps[0] && !whenError(`visited: 2 regular in ${w.maps[0].id}`);
    return [['n', 'A number of places'], ['regular', 'A regular at a number of places'], ...where.map(([id, l]) => [`in:${id}`, `A number of places ${l}`] as Opt),
        ...(regIn ? [['in:home', 'A number of places near home'] as Opt, ...where.map(([id, l]) => [`rin:${id}`, `A regular at a number of places ${l}`] as Opt), ['rin:home', 'A regular at a number of places near home'] as Opt] : []),
        ...w.maps.map(m => [`all:${m.id}`, `Every place on ${m.name}`] as Opt), ['map', 'Every place on one map'], ['maps', 'A place on every map'], ['all', 'Every place'],
        ...ps.map(p => [`at:${p.id}`, `Been to ${p.name}`] as Opt), ...(regular ? ps.map(p => [`reg:${p.id}`, `A regular at ${p.name}`] as Opt) : [])];
}
const visitMake = (x: string, n: number) => (x === 'n' ? `visited: ${n}` : x === 'regular' ? `visited: ${n} regular` : x.startsWith('in:') ? `visited: ${n} in ${x.slice(3)}` : x.startsWith('rin:') ? `visited: ${n} regular in ${x.slice(4)}`
    : x.startsWith('all:') ? `visited: all in ${x.slice(4)}` : x.startsWith('at:') ? `visited: ${x.slice(3)}` : x.startsWith('reg:') ? `visited: ${x.slice(4)} regular` : `visited: ${x}`);
const tierOpts = (): Opt[] => [...[...FRIEND_TIERS].reverse().filter(t => t.lo >= 10).map(t => [t.id, `${t.name} (friendship)`] as Opt), ...ROMANCE_TIERS.filter(t => t.lo > 0).map(t => [t.id, `${t.name} (romance)`] as Opt)];
const times = (n: number) => (n > 1 ? ` ${n}` : '');
export const QUICK: Record<string, Quick> = {
    skill: { name: 'A skill level', ok: w => skillOpts(w).length > 0, opts: w => [...skillOpts(w), ['any', 'Any skill'], ...Object.keys(SKILL_GROUPS).map(g => [g, `Any ${g} skill`] as Opt)], n: 'Level', make: (s, n) => `skill: ${s} ${Math.min(10, n)}` },
    job: { name: 'A job and rank', ok: w => w.occupations.length > 0, opts: w => [['any', 'Any job'], ...w.occupations.map(o => [o.id, o.name] as Opt)], extra: rankOpts, make: (j, _n, r) => `job: ${j}${r ? `; rank: ${r}` : ''}` },
    money: { name: 'Money saved', ok: () => true, opts: () => [['', 'An amount'], ['weeks', 'Weeks of the usual pay'], ['months', 'Months of the usual pay'], ['years', 'Years of the usual pay'], ['fortune', 'A fortune']], n: 'How much',
        make: (u, n) => (u === 'fortune' ? 'money: fortune' : `money: ${n}${u ? ` ${u}` : ''}`) },
    did: { name: 'Did something N times', ok: () => true, n: 'Times', make: (x, n) => `did: ${x}${times(n)}`,
        opts: w => [...TALLY_EVENTS.map(m => [m, MOMENT_NAMES[m] ?? m] as Opt), ['with:any', 'Anything, with someone'], ...w.actions.map(a => [a.id, a.label || a.name] as Opt),
            ...[...new Set(w.actions.flatMap(a => a.tags ?? []))].map(t => [`tag:${t}`, `Anything tagged ${t}`] as Opt), ...skillOpts(w).map(([id, n]) => [`roll:${id}`, `A ${n} roll that goes well`] as Opt)] },
    attended: { name: 'Went to a festival or event', ok: w => !!((w.festivals ?? []).length || (w.cityEvents ?? []).length), n: 'Times', make: (x, n) => `attended: ${x}${times(n)}`,
        opts: w => [['any', 'Any festival or event'], ...(w.festivals ?? []).map(f => [f.id, f.name] as Opt), ...(w.cityEvents ?? []).map(e => [e.id, e.name] as Opt)] },
    visited: { name: 'Visited places', ok: w => realPlaces(w).length > 0, opts: visitOpts, n: 'How many', make: visitMake },
    friends: { name: 'Friends at a tier', ok: () => true, opts: tierOpts, n: 'How many', extra: w => [['', 'Anywhere'], ...w.maps.map(m => [m.id, `Living on ${m.name}`] as Opt), ...areasOf(w).map(a => [a, `Living in ${a}`] as Opt), ['regular', 'Working where you\'re a regular']],
        make: (t, n, x) => `friends: ${n} ${t}${x === 'regular' ? ' at regular' : x ? ` in ${x}` : ''}` },
    holds: { name: 'A keepsake', ok: w => (w.keepsakes ?? []).length > 0, opts: w => [['#', 'A number of different keepsakes'], ...(w.keepsakes ?? []).map(k => [k.id, `${k.icon ?? ''} ${k.name}`.trim()] as Opt)], n: 'How many', make: (x, n) => (x === '#' ? `holds: ${n}` : `holds: ${x}`) },
    course: { name: 'A course finished', ok: w => ((w.catalogs as any).courses ?? []).length > 0, opts: w => [['#', 'A number of courses'], ...((w.catalogs as any).courses ?? []).map((c: any) => [c.id, c.name] as Opt)], n: 'How many', make: (x, n) => (x === '#' ? `course: ${n}` : `course: ${x}`) },
    degree: { name: 'A degree', ok: w => (w.institutions ?? []).some(i => (i.degrees ?? []).length > 0), n: 'Term',
        opts: () => [['any', 'Studying for a degree'], ['term', 'A term of the degree reached (the number)'], ...['2', '2.5', '3', '3.5'].map(x => [`gpa ${x}`, `A GPA of ${x} or better`] as Opt),
            ['scholarship', 'The scholarship still held'], ['club', 'A club at the university'], ['graduated', 'Graduated'], ['distinction', 'Graduated with distinction']],
        make: (x, n) => (x === 'term' ? `degree: term ${n}` : `degree: ${x}`) },
    partner: { name: 'A partner', ok: w => systemOn(w, 'romance'), opts: () => PARTNER_VALUES.map(v => [v, PARTNER_NAMES[v] ?? v] as Opt), make: x => `partner: ${x}` },
    partners: { name: 'Partners at once', ok: w => systemOn(w, 'romance'), opts: () => [['', 'Casual ones included']], n: 'How many', make: (_x, n) => `partner: ${Math.max(1, n)}` },
    known: { name: 'Likes and limits you know (adult)', ok: w => systemOn(w, 'romance'), opts: () => [['', 'Of your lovers, in all']], n: 'How many', make: (_x, n) => `known: ${Math.max(1, n)}` },
    track: { name: 'A job on a track', ok: w => w.occupations.some(o => Object.keys(o.tracks ?? {}).length), opts: w => trackOpts(w), make: x => { const [j, t] = x.split('|'); return `job: ${j}; track: ${t}`; } },
    seen: { name: 'A choice made at work', ok: w => workEvents(w).length > 0, opts: w => workEvents(w).map(([o, e]) => [e.id, `${o.name}: ${e.setup.length > 50 ? `${e.setup.slice(0, 49)}…` : e.setup}`] as Opt),
        extra: (w, id) => { const e = workEvents(w).find(([, x]) => x.id === id)?.[1]; return [['', 'Any choice'], ...(e?.choices ?? []).map((c, k) => [String(k + 1), c.label] as Opt)]; },
        make: (id, _n, c) => `seen: ${id}${c ? `:${c}` : ''}` },
    // (track 7) the end game's keys: homes, rooms and fixtures, letting, the record (a party at home is `did`'s grand_party)
    home: { name: 'A home of your own', ok: w => systemOn(w, 'housing'), opts: () => [['owned', 'A home of your own'], ['second', 'A second home']], make: x => `home: ${x}` },
    fixtures: { name: 'Rooms and fixtures bought', ok: w => systemOn(w, 'housing') && (w.homes?.fixtures ?? []).length > 0, opts: () => [['', 'In your homes, in all']], n: 'How many', make: (_x, n) => `fixtures: ${Math.max(1, n)}` },
    let: { name: 'Homes let', ok: lettingOn, opts: () => [['', 'At once']], n: 'How many', make: (_x, n) => `let: ${Math.max(1, n)}` },
    rent: { name: 'Rent from your tenants', ok: lettingOn, opts: () => [['', 'In all']], n: 'How much', make: (_x, n) => `rent: ${Math.max(1, n)}` },
    record: { name: 'The record filled', ok: w => systemOn(w, 'collection') && recordHalls(w).length > 0, n: 'How much',
        opts: w => [['%', 'A share of the record (percent)'], ...recordHalls(w).flatMap(h => [[`all:${h.id}`, `Every entry in ${h.name}`], [`in:${h.id}`, `A number of entries in ${h.name}`]] as Opt[])],
        make: (x, n) => (x.startsWith('all:') ? `record: all in ${x.slice(4)}` : x.startsWith('in:') ? `record: ${Math.max(1, n)} in ${x.slice(3)}` : `record: ${Math.min(100, Math.max(1, n))}%`) },
};
function lettingOn(w: WorldDef) { return systemOn(w, 'housing') && (w.homes?.zones ?? []).some(z => !!z?.letting); }
// (a record hall named with a space can't be written in a condition)
function recordHalls(w: WorldDef) { return (w.collection?.halls ?? []).filter(h => h.record && /^[^\s,;:]+$/.test(h.id)); }
// The world's work events (a job's and its tracks'), with their job, each once by id.
function workEvents(w: WorldDef): [WorldDef['occupations'][number], NonNullable<WorldDef['occupations'][number]['events']>[number]][] {
    const out: [any, any][] = []; const seen = new Set<string>();
    for (const o of w.occupations) for (const e of [...(o.events ?? []), ...Object.values(o.tracks ?? {}).flatMap(t => t?.events ?? [])]) if (e?.id && !seen.has(e.id) && /^[^\s,;:]+$/.test(e.id)) { seen.add(e.id); out.push([o, e]); }
    return out;
}
const trackOpts = (w: WorldDef): Opt[] => { const gs = gendersOf(w);
    return w.occupations.flatMap(o => Object.entries(o.tracks ?? {}).filter(([g]) => /^[^\s,;:]+$/.test(g) && /^[^\s,;:]+$/.test(o.id)).map(([g, t]) => [`${o.id}|${g}`, `${o.name}: ${t?.name || o.name} (${gs.find(x => x.id === g)?.name ?? g})`] as Opt)); };
// What each step's quick-add row has picked (by the step's path; kept while the form is drawn again).
const QA: Record<string, { kind: string; what: string; n: number; extra: string; to: string }> = {};
const qaOf = (k: string) => (QA[k] ??= { kind: '', what: '', n: 1, extra: '', to: 'when' });
const pickIn = (opts: Opt[], v: string) => (opts.some(([x]) => x === v) ? v : opts[0]?.[0] ?? '');
/** The condition a step's quick-add row writes now (or '' with nothing picked). */
export function quickMade(w: WorldDef, k: string): string {
    const q = qaOf(k), qk = QUICK[q.kind]; if (!qk || !qk.ok(w)) return '';
    const what = pickIn(qk.opts(w), q.what);
    return qk.make(what, Math.max(1, Math.round(Number(q.n) || 1)), qk.extra ? pickIn(qk.extra(w, what), q.extra) : '');
}
function quickAdd(w: WorldDef, sp: string, st: GoalStep) {
    const q = qaOf(sp), qk = QUICK[q.kind]; const at = (f: string) => `data-input="cw-qa" data-k="${esc(sp)}" data-f="${f}"`;
    const opt = (v: string, l: string, on: string) => `<option value="${esc(v)}" ${v === on ? 'selected' : ''}>${esc(l)}</option>`;
    const choose = (label: string, f: string, opts: Opt[], on: string) => `<label class="mu-field"><span>${label}</span><select ${at(f)}>${opts.map(([v, l]) => opt(v, l, on)).join('')}</select></label>`;
    const what = qk ? pickIn(qk.opts(w), q.what) : '';
    const ways: Opt[] = [['when', 'The objectives'], ...(st.or ?? []).map((_x, j) => [`or.${j}`, `Way ${j + 2}`] as Opt)];
    return `<div class="mu-cw-quick"><div class="mu-row mu-cw-inline">${choose('Quick add', 'kind', [['', '(choose)'], ...Object.entries(QUICK).filter(([, x]) => x.ok(w)).map(([id, x]) => [id, x.name] as Opt)], q.kind)}
        ${qk ? `${choose('Which', 'what', qk.opts(w), what)}${qk.extra ? choose('And', 'extra', qk.extra(w, what), pickIn(qk.extra(w, what), q.extra)) : ''}
            ${qk.n ? `<label class="mu-field mu-cw-qn"><span>${esc(qk.n)}</span><input type="number" min="1" step="1" ${at('n')} value="${esc(q.n)}"></label>` : ''}
            ${ways.length > 1 ? choose('Into', 'to', ways, pickIn(ways, q.to)) : ''}
            <button class="mu-ghost" data-act="cw-qa-add" data-k="${esc(sp)}">${icon('plus')}<span>Add</span></button>` : ''}</div>
        ${qk ? `<small class="mu-muted">Adds <code data-notr>${esc(quickMade(w, sp))}</code></small>` : ''}</div>`;
}
// A way of doing a step, kept as typed (an empty one stays until it is removed) and checked like any condition.
const wayField = (label: string, p: string, ph: string) => {
    const v = getPath(p); const err = typeof v === 'string' ? whenError(v) : '';
    return `<label class="mu-field"><span>${label}</span><input data-input="cw-way" data-path="${esc(p)}" data-focus="${esc(p)}" value="${typeof v === 'string' ? esc(v) : ''}" placeholder="${esc(ph)}">
        <small class="mu-cw-err" ${err ? '' : 'hidden'}>${esc(err)}</small></label>`;
};
function stepForm(w: WorldDef, p: string, k: number, st: GoalStep, n: number) {
    const sp = `${p}.steps.${k}`; const r = stepIssues(st); const hold = st.hold;
    const ks: Opt[] = (w.keepsakes ?? []).map(x => [x.id, `${x.icon ?? ''} ${x.name}`.trim()] as Opt);
    const kept = st.reward?.keepsake; if (kept && !ks.some(([v]) => v === kept)) ks.push([kept, kept]);
    return `<div class="mu-cw-path mu-cw-step"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">Step ${k + 1}</b><span class="mu-cw-spacer"></span>
            ${k > 0 ? `<button class="mu-ghost mu-ibtn" data-act="cw-move" data-path="${esc(`${p}.steps`)}" data-i="${k}" data-d="-1" title="Move up">${icon('up')}</button>` : ''}
            ${k < n - 1 ? `<button class="mu-ghost mu-ibtn" data-act="cw-move" data-path="${esc(`${p}.steps`)}" data-i="${k}" data-d="1" title="Move down">${icon('down')}</button>` : ''}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(sp)}" title="Remove this step">${icon('x')}</button></div>
        ${txt('What it says (in the Goals app)', `${sp}.name`, 'Cook 15 meals')}
        ${wayField('Objectives (all of them, separated by ;)', `${sp}.when`, 'did: meal 15; skill: cooking 3')}
        ${(st.or ?? []).map((_x, j) => `<div class="mu-row mu-cw-inline">${wayField(`Or instead (way ${j + 2})`, `${sp}.or.${j}`, 'skill: cooking 6')}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${sp}.or.${j}`)}" title="Remove this way">${icon('x')}</button></div>`).join('')}
        ${quickAdd(w, sp, st)}
        <button class="mu-ghost" data-act="cw-add" data-what="gor" data-path="${esc(`${sp}.or`)}">${icon('plus')}<span>Add another way to do it</span></button>
        ${r.bad.filter(x => x.startsWith('No objectives')).map(x => `<p class="mu-cw-bad">${esc(x)}</p>`).join('')}${r.warn.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}
        <div class="mu-row2"><label class="mu-field"><span>The objectives must keep holding</span><select data-input="cw-hold" data-path="${esc(`${sp}.hold`)}">${([['', 'No: once is enough'], ['days', 'For some days'], ['season', 'For a season']] as Opt[]).map(([v, l]) => `<option value="${v}" ${(typeof hold === 'number' ? 'days' : hold === 'season' ? 'season' : '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            ${typeof hold === 'number' ? num('Days', `${sp}.hold`, 1) : '<span></span>'}</div>
        <span class="mu-cw-sub">When it's done, it gives</span>
        <div class="mu-row2">${ks.length ? sel('A keepsake', `${sp}.reward.keepsake`, [['', '(none)'], ...ks], 'opt') : ''}${num('Mood (empty: a little)', `${sp}.reward.mood`, -100)}
            ${num(`Money (${esc(w.currency.symbol)})`, `${sp}.reward.money`, 0)}${num(`Life points (empty: ${GOAL_POINTS.step})`, `${sp}.reward.points`, 0)}</div></div>`;
}
function goalForm(w: WorldDef, i: number) {
    const p = `goals.add.${i}`; const goal = w.goals!.add![i]; const steps = goal.steps ?? [];
    const known = GOAL_CATEGORIES.some(c => c.id === goal.category); const issues = goalIssues(goal);
    const ks: Opt[] = (w.keepsakes ?? []).map(x => [x.id, `${x.icon ?? ''} ${x.name}`.trim()] as Opt);
    const kept = goal.reward?.keepsake; if (kept && !ks.some(([v]) => v === kept)) ks.push([kept, kept]);
    return `${issues.bad.length ? `<div class="mu-cw-bad"><b>Can't work yet</b>${issues.bad.map(x => `<small>${esc(x)}</small>`).join('')}</div>` : ''}
        ${issues.warn.length ? `<div class="mu-warn"><b>May not be offered</b>${issues.warn.map(x => `<small>${esc(x)}</small>`).join('')}</div>` : ''}
        <div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji)', `${p}.icon`, '⭐')}</div>
        <div class="mu-row2"><label class="mu-field"><span>Category</span><select data-input="cw-gcat" data-path="${esc(`${p}.category`)}">${[...GOAL_CATEGORIES.map(c => [c.id, `${c.icon} ${c.name}`] as Opt), ['', 'A category of its own…'] as Opt].map(([v, l]) => `<option value="${esc(v)}" ${(known ? goal.category === v : !v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            ${known ? '<span></span>' : txt('Its own category (a group of its own in the Goals app)', `${p}.category`, 'Night life')}</div>
        ${area('Description', `${p}.desc`, 2)}
        ${(w.starts ?? []).length ? `<div class="mu-field"><span>Starts it suits (suggested first to players who start so)</span>${pairChips((w.starts ?? []).map(s => [s.id, s.name] as Opt), `${p}.starts`)}</div>` : ''}
        ${needsBox(w, goal.needs, `${p}.needs`, 'A game with one of these off doesn\'t offer it')}
        ${chk('Adult (only with adult content on)', `${p}.adult`)}
        ${chk('A starter', `${p}.starter`, 'A short goal for the first days: offered until a goal that isn\'t one is finished, suggested first, and not counted among goals finished.')}
        ${cond('Offered while (empty: always)', `${p}.offer`, 'skill: not japanese 4', 'A goal already started stays.')}
        <h4>Steps</h4><p class="mu-muted">Done in order, each when all its objectives hold (or one of its other ways does). Three or four are best; one to six work. Counted objectives (did, attended) count only while the goal is the one followed; the rest count at once.</p>
        ${steps.map((st, k) => stepForm(w, p, k, st, steps.length)).join('')}
        ${steps.length < 6 ? `<button class="mu-ghost" data-act="cw-add" data-what="gstep" data-path="${esc(`${p}.steps`)}">${icon('plus')}<span>Add a step</span></button>` : ''}
        <h4>When it's finished, it gives (on top of the last step's)</h4>
        <div class="mu-row2">${ks.length ? sel('A keepsake', `${p}.reward.keepsake`, [['', '(none)'], ...ks], 'opt') : ''}${num('Mood (empty: a good mood)', `${p}.reward.mood`, -100)}
            ${num(`Money (${esc(w.currency.symbol)})`, `${p}.reward.money`, 0)}${num(`Life points (empty: ${GOAL_POINTS.goal})`, `${p}.reward.points`, 0)}</div>
        <h4>Its perk (for finishing it)</h4>
        ${goal.perk ? `<div class="mu-row2">${txt('Name', `${p}.perk.name`, 'Shrewd')}${txt('What it does, in a few words', `${p}.perk.desc`, 'Prices 5% lower everywhere.')}</div>
            ${txt('Was called (empty: never changed)', `${p}.perk.was`, 'Connoisseur')}<p class="mu-muted">When you change what a perk does, give its old name here: a game that finished the goal before is told once what its perk is now.</p>
            <p class="mu-muted">One or two effects, each within ±${PERK_LIMITS.pct * 100}% (a flat amount within ±${PERK_LIMITS.flat}) and the range the game allows for its kind. A perk is not a trait: it is kept with the goal and never told to the AI.</p>
            ${fxEditor(w, `${p}.perk.effects`, 'perk', 2)}
            <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(`${p}.perk`)}">${icon('x')}<span>No perk</span></button>`
        : `<p class="mu-muted">No perk: finishing it gives its life points and a good mood only.</p><button class="mu-ghost" data-act="cw-add" data-what="perk" data-path="${esc(`${p}.perk`)}">${icon('plus')}<span>Give it a perk</span></button>`}`;
}
function rewardForm(w: WorldDef, i: number) {
    const p = `rewards.add.${i}`; const r = w.rewards!.add![i]; const kind = r.kind;
    const kinds = [...REWARD_KINDS as readonly string[], ...((REWARD_KINDS as readonly string[]).includes(kind) ? [] : [kind])];
    return `<div class="mu-row2">${txt('Name', `${p}.name`)}${txt('Icon (an emoji)', `${p}.icon`, '🎁')}</div>${picField(`${p}.pic`, `item-${r.id}`)}
        ${area('Description (what the player reads in the shop)', `${p}.desc`, 2)}
        <div class="mu-row2">${num('Price (life points)', `${p}.price`, 0, 10)}<label class="mu-field"><span>What it does</span><select data-input="cw-rkind" data-path="${esc(`${p}.kind`)}">${kinds.map(k => `<option value="${esc(k)}" ${k === kind ? 'selected' : ''}>${esc(REWARD_KIND_NAMES[k] ?? k)}</option>`).join('')}</select></label></div>
        ${kind === 'boost' ? `${bounded(`For how many days (${BOOST_DAYS.min}–${BOOST_DAYS.max})`, `${p}.days`, BOOST_DAYS.min, BOOST_DAYS.max)}
            <p class="mu-muted">One or two effects, each within ±${BOOST_LIMITS.pct * 100}% (a flat amount within ±${BOOST_LIMITS.flat}) and the range the game allows for its kind. While it runs, the same item isn't for sale.</p>${fxEditor(w, `${p}.effects`, 'boost', 2)}`
        : kind === 'refill' || r.need ? sel('The need it fills', `${p}.need`, statusOpts(w), 'opt')
        : `<p class="mu-muted">${(PERSON_KINDS as string[]).includes(kind) ? 'The player picks a person you know when buying it. ' : ''}It works as the general item of this kind does, under this item's own name and words.</p>`}
        ${kind === 'insight' || r.questions ? `<div class="mu-field"><span>What it can tell (none picked: everything Insight asks)</span>${pairChips(INSIGHT_QUESTIONS.filter(([v]) => v !== 'bed' || (r.questions ?? []).includes('bed')), `${p}.questions`, true)}</div>
            ${(r.questions ?? []).some(q => q.startsWith('bed')) && !r.adult ? '<p class="mu-warn">A question about someone in bed is adult: mark the item adult below.</p>' : ''}` : ''}
        ${kind === 'traitslot' || r.group ? sel('The trait group it makes room in', `${p}.group`, [['', 'Interests (the default)'], ...(w.sheet?.traits ?? []).filter(t => !t.skills).map(t => [t.id, t.label] as [string, string])], 'opt') : ''}
        <h4>How often</h4>
        <div class="mu-row2"><label class="mu-field"><span>At most once</span><select data-input="cw-rlimit" data-path="${esc(`${p}.limit.per`)}">${LIMIT_PER.map(([v, l]) => `<option value="${v}" ${(r.limit ? r.limit.per ?? 'ever' : '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            ${r.limit ? num('Times (empty: once)', `${p}.limit.n`, 1) : '<span></span>'}</div>
        ${r.limit && ((PERSON_KINDS as string[]).includes(kind) || r.limit.person) ? chk('Counted for each person apart', `${p}.limit.person`, 'Once per person per season, say.') : ''}
        <h4>Where and when</h4>
        <div class="mu-field"><span>Only at places with one of these roles (none: anywhere)</span>${pairChips(roleOpts(w, r.roles), `${p}.roles`)}</div>
        ${cond('Only while (a condition)', `${p}.when`, 'job: any')}
        ${needsBox(w, r.needs, `${p}.needs`, 'A game with one of these off doesn\'t sell it')}
        ${chk('Adult (only with adult content on)', `${p}.adult`)}`;
}
function tabGoals(w: WorldDef) {
    const gs = w.goals ?? {}, rs = w.rewards ?? {};
    const sysOff = (needs: string[] = []) => systemNeedsOff(w, needs).map(n => n.split('|').map(x => SYSTEMS.find(s => s.id === x)?.name ?? x).join(' or '));
    const cat = (id: string) => GOAL_CATEGORIES.find(c => c.id === id)?.name ?? id;
    const general = GENERAL_GOALS.map(x => {
        const on = !(gs.off ?? []).includes(x.id), mine = (gs.add ?? []).some(a => a.id === x.id), off = sysOff(x.needs);
        return `<div class="mu-cw-gen ${on && !mine && !off.length ? '' : 'is-off'}" title="${esc(x.steps.map(s => s.name).join(' · '))}">
            <label class="mu-check"><input type="checkbox" data-input="cw-off" data-path="goals.off" data-id="${esc(x.id)}" ${on ? 'checked' : ''}><span>${esc(x.icon ?? '')}</span></label>
            <label class="mu-field"><span>${esc(cat(x.category))} · ${esc(x.perk?.name ?? '')}</span><input data-input="cw-rename" data-path="goals.names.${esc(x.id)}" data-focus="goals.names.${esc(x.id)}" value="${esc(own(gs.names, x.id) ?? '')}" placeholder="${esc(x.name)}"></label>
            <small class="mu-muted">${esc(x.perk?.desc ?? '')}${off.length ? ` Not offered here: needs ${esc(off.join(', '))} on.` : ''}${mine ? ' This world\'s own goal with the same id takes its place.' : ''}</small></div>`;
    }).join('');
    const rewards = GENERAL_REWARDS.map(x => {
        const on = !(rs.off ?? []).includes(x.id), mine = (rs.add ?? []).some(a => a.id === x.id), off = sysOff(x.needs);
        return `<div class="mu-cw-gen is-priced ${on && !mine && !off.length ? '' : 'is-off'}">
            <label class="mu-check"><input type="checkbox" data-input="cw-off" data-path="rewards.off" data-id="${esc(x.id)}" ${on ? 'checked' : ''}><span>${esc(x.icon ?? '')}</span></label>
            <label class="mu-field"><span>Name</span><input data-input="cw-rename" data-path="rewards.names.${esc(x.id)}" data-focus="rewards.names.${esc(x.id)}" value="${esc(own(rs.names, x.id) ?? '')}" placeholder="${esc(x.name)}"></label>
            <label class="mu-field"><span>Price</span><input type="number" min="0" step="10" data-input="cw-reprice" data-path="rewards.prices.${esc(x.id)}" data-focus="rewards.prices.${esc(x.id)}" value="${esc(own(rs.prices, x.id) ?? '')}" placeholder="${esc(x.price)}"></label>
            ${picField(`rewards.pics.${x.id}`, `item-${x.id}`)}
            <small class="mu-muted">${esc(x.desc ?? '')}${off.length ? ` Not sold here: needs ${esc(off.join(', '))} on.` : ''}${mine ? ' This world\'s own item with the same id takes its place.' : ''}</small></div>`;
    }).join('');
    const goalRow = (x: GoalDef) => { const is = goalIssues(x); return `<b>${esc(x.icon ?? '')} ${esc(x.name)}</b><small>${esc(cat(x.category))} · ${esc((x.steps ?? []).length)} steps${is.bad.length ? ' · can\'t work yet' : is.warn.length ? ' · may not be offered' : ''}</small>`; };
    return `<div class="mu-cw-grid mu-cw-goals">
        ${systemOn(w, 'goals') ? '' : '<section class="mu-cw-sec mu-cw-wide"><p class="mu-warn">Life goals are off in this world (Features → Systems): nothing here is offered in a game until they are on.</p></section>'}
        <section class="mu-cw-sec mu-cw-wide"><h4>General goals</h4>
            <p class="mu-muted">The game's own goals, offered in every world whose systems they need. Untick one this world can't do; give it a name of your own (empty: the game's name). A renamed goal keeps the game's steps and perk, so later changes to them still reach this world.</p>
            <div class="mu-cw-gens">${general}</div></section>
        <section class="mu-cw-sec mu-cw-wide"><h4>This world's own goals</h4>
            <p class="mu-muted">Goals of this world, shown with the general ones in their categories. A step that names one of the world's people or a storyline needs another way that names nobody: a game can leave them out. A goal removed after games picked it is gone from them, perk included.</p>
            ${master('goal', 'goals.add', goalRow, i => goalForm(w, i), 'goal', 'No goals of its own yet.')}</section>
        <section class="mu-cw-sec mu-cw-wide"><h4>General rewards</h4>
            <p class="mu-muted">What life points buy in every world. Untick one, rename it, or give it a price of its own (empty: the game's).</p>
            <div class="mu-cw-gens">${rewards}</div></section>
        <section class="mu-cw-sec mu-cw-wide"><h4>This world's own rewards</h4>
            <p class="mu-muted">A boost for a few days, a need full now, or one of the game's one-off kinds under a name of this world's (as Tokyo's omikuji is a lucky week).</p>
            ${master('reward', 'rewards.add', x => `<b>${esc(x.icon ?? '')} ${esc(x.name)}</b><small>${esc(x.price)} points · ${esc(REWARD_KIND_NAMES[x.kind] ?? x.kind)}</small>`, i => rewardForm(w, i), 'reward', 'No rewards of its own yet.')}</section>
    </div>`;
}
// A world's goals and rewards as its file keeps them: empty parts go (an untouched world saves what it had); a step keeps
// its condition even when empty (the tab says it can't work yet), and its other ways only when they say something.
function tidyGoals(w: WorldDef) {
    const blank = (o: any, keys: string[]) => { for (const k of keys) if (o[k] === '' || o[k] === undefined || o[k] === false || (Array.isArray(o[k]) && !o[k].length)) delete o[k]; };
    const g = w.goals as any;
    if (g) {
        blank(g, ['off', 'add']); if (g.names && !Object.keys(g.names).length) delete g.names;
        for (const x of g.add ?? []) {
            blank(x, ['icon', 'desc', 'starts', 'needs', 'adult', 'offer', 'starter']);
            if (x.reward) { blank(x.reward, Object.keys(x.reward)); if (!Object.keys(x.reward).length) delete x.reward; }
            for (const st of x.steps ?? []) {
                if (typeof st.when !== 'string') st.when = '';
                if (Array.isArray(st.or)) st.or = st.or.filter((v: unknown) => typeof v === 'string' && v.trim());
                blank(st, ['or']);
                if (st.reward) { blank(st.reward, Object.keys(st.reward)); if (!Object.keys(st.reward).length) delete st.reward; }
            }
            if (x.perk) blank(x.perk, ['desc', 'was']);
        }
        if (!Object.keys(g).length) delete w.goals;
    }
    const r = w.rewards as any;
    if (r) {
        blank(r, ['off', 'add']); for (const k of ['names', 'prices']) if (r[k] && !Object.keys(r[k]).length) delete r[k];
        for (const x of r.add ?? []) {
            blank(x, ['icon', 'desc', 'roles', 'needs', 'when', 'adult']);
            if (x.limit) { blank(x.limit, ['person']); if (!Object.keys(x.limit).length) delete x.limit; }
        }
        if (!Object.keys(r).length) delete w.rewards;
    }
}

const TARGETS = (w: WorldDef): [string, string][] => [['home', 'Home'], ['work', 'Work'], ['leisure', 'Free time'], ...placeOpts(w)];
function routineEditor(w: WorldDef) {
    const ids = Object.keys(w.cast.routineTemplates);
    if (!ids.includes(CW.sel.routine)) CW.sel.routine = ids[0] ?? '';
    const id = CW.sel.routine; const r = w.cast.routineTemplates[id];
    const days = (k: 'weekday' | 'weekend', label: string) => `<h4>${label}</h4>${r[k].map((_s, j) => `<div class="mu-row mu-cw-inline">
        ${num('From hour', `cast.routineTemplates.${id}.${k}.${j}.0`, 0)}${sel('Goes to', `cast.routineTemplates.${id}.${k}.${j}.1`, TARGETS(w))}
        <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="cast.routineTemplates.${id}.${k}.${j}">${icon('x')}</button></div>`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="step" data-path="cast.routineTemplates.${id}.${k}">${icon('plus')}<span>Add a step</span></button>`;
    return `<section class="mu-cw-sec"><h4>Routines</h4><div class="mu-chips">${ids.map(x => `<button class="mu-chip ${x === id ? 'is-on' : ''}" data-act="cw-routine" data-id="${esc(x)}">${esc(x)}</button>`).join('')}
            <button class="mu-chip" data-act="cw-add" data-what="routine" title="New routine">${icon('plus')}</button><button class="mu-chip" data-act="cw-rnd-routine" title="New random routine">${icon('redo')}</button></div>
        ${r ? `${days('weekday', 'Weekdays')}${days('weekend', 'Weekends')}${ids.length > 1 ? `<button class="mu-ghost" data-act="cw-del" data-path="cast.routineTemplates.${id}">${icon('trash')}<span>Remove this routine</span></button>` : ''}` : ''}</section>`;
}
// One of a person's starting feelings (core/feel.ts) toward another of the world's people: levels each way ("As usual" /
// "The same" leave it unset), and Together (a couple, or "Used to be together": `was`).
const LEVELS = (none: string): [string, string][] => [['', none], ...[...FRIEND_TIERS].reverse().map(t => [t.id, t.name] as [string, string])];
const ROMANCE = (none: string): [string, string][] => [['', none], ...ROMANCE_TIERS.map(t => [t.id, t.name] as [string, string])];
const TOGETHER: [string, string][] = [['', 'Not a couple'], ['casual', 'Something casual'], ['dating', 'Dating'], ['engaged', 'Engaged'], ['married', 'Married'], ['ex', 'Used to be together']];
function feelRow(q: string, others: [string, string][], love: boolean): string {
    const f = getPath(q) ?? {}; const together = f.status ?? (f.was ? 'ex' : '');
    return `<div class="mu-cw-feel"><div class="mu-row mu-cw-inline">${sel('With', `${q}.to`, others)}
        ${love ? `<label class="mu-field"><span>Together</span><select data-input="cw-together" data-path="${esc(q)}">${TOGETHER.map(([v, l]) => `<option value="${v}" ${together === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}
        <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button></div>
        <div class="mu-row2">${sel('Friendship', `${q}.f`, LEVELS('As usual'), 'opt')}${love ? sel('Romance', `${q}.r`, ROMANCE('As usual'), 'opt') : ''}</div>
        <div class="mu-row2">${sel('Their friendship back', `${q}.back`, LEVELS('The same'), 'opt')}${love ? sel('Their romance back', `${q}.rback`, ROMANCE('The same'), 'opt') : ''}</div>
        <div class="mu-row2">${flag('Only with adult content on', `${q}.adult`, '', true)}${love && together && together !== 'ex' ? flag('They keep it secret', `${q}.secret`, 'Seen together only by people they trust.') : '<span></span>'}</div></div>`;
}
// A person's other parts: looks and voice, pictures, their household, the rank they hold, the languages they speak, what
// they're good at, and whether they only exist with adult content on or may change their life by chance.
function personMore(w: WorldDef, p: string, e: WorldDef['cast']['examples'][number]) {
    const ranks = w.occupations.find(o => o.id === e.occupation)?.ranks ?? [];
    const at = typeof e.rank === 'number' ? e.rank : typeof e.rank === 'string' ? ranks.findIndex(r => r.name === e.rank) : -1;
    return `<h4>Looks, voice and pictures</h4>
        <div class="mu-row2">${optTxt('Their looks in a line (when present but not speaking)', `${p}.look`)}${optTxt('Their voice in a line', `${p}.voice`)}</div>
        <div class="mu-row2">${optTxt('Portrait (a picture in the world\'s folder)', `${p}.avatar`, 'people/mio.png')}${optTxt('Expression sprites (a folder in the world\'s folder)', `${p}.sprites`, 'sprites/mio')}</div>
        <details class="mu-cw-kept" ${e.bedroom ? 'open' : ''}><summary>Their room</summary><small class="mu-muted">In a home with rooms inside: how their bedroom looks (empty: the kind of home's picture).</small>
            ${roomPics(`${p}.bedroom`, `bedroom-${slug(e.name)}`)}${area('Description (told to the AI)', `${p}.bedroom.desc`, 2)}</details>
        ${Object.keys(e.outfits ?? {}).length ? `<div class="mu-row2">${Object.keys(e.outfits ?? {}).map(o => optTxt(`Outfit: ${esc(o)} (a folder of sprites; empty: no such outfit)`, `${p}.outfits.${o}`, 'sprites/mio/yukata')).join('')}</div>` : ''}
        ${Object.keys(e.outfits ?? {}).length || Object.keys(e.wear ?? {}).length ? wearBox(p, e) : ''}
        <div class="mu-row2">${optTxt('Household (everyone with the same one shares a home)', `${p}.household`, 'sharehouse')}${ranks.length ? `<label class="mu-field"><span>The rank they hold</span><select data-input="cw" data-type="num" data-path="${esc(`${p}.rank`)}"><option value="" ${at < 0 ? 'selected' : ''}>The first</option>${ranks.map((r, k) => `<option value="${k}" ${k === at ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>` : '<span></span>'}</div>
        ${skillOpts(w).length || e.languages ? skillLevels(w, `${p}.languages`, 'Languages they speak (empty: the world\'s own fluently, the others a little)', 0) : ''}
        ${skillOpts(w).length || e.skills ? skillLevels(w, `${p}.skills`, 'What they\'re good at, for training together (teaching takes 6; empty: what their job asks)', 0) : ''}
        <div class="mu-row2">${flag('Only with adult content on', `${p}.adult`, 'Otherwise their card isn\'t made, and ties and households with them are left out.', true)}${chk('Stays themselves', `${p}.anchored`, 'No random new job or home (only their storylines or the player change that).', true)}</div>
        ${systemOn(w, 'photography') || e.camera ? `<div class="mu-row2">${sel('In front of a camera', `${p}.camera`, withCur([['', CAMERA_NAMES['']], ['ask', CAMERA_NAMES.ask], ['work', CAMERA_NAMES.work], ['noface', CAMERA_NAMES.noface], ['never', CAMERA_NAMES.never]], e.camera), 'opt')}<small class="mu-muted">Whether briefs and photos may have them in front of the lens, adult content on or off; a card's own settings can only make it stricter.</small></div>` : ''}
        ${systemOn(w, 'photography') || e.cameraSteps ? cameraStepsEditor(p, e) : ''}`;
}
// Who they let into their home, asked before how close you are: as usual, nobody ever, or only once a condition holds
// (the condition itself is the rule; picking "only once" starts from an example to change). A rule may hold only with
// adult content on (a door an adult-only storyline opens), so with it off they let the player in as usual.
function doorEditor(p: string, e: WorldDef['cast']['examples'][number]) {
    const d = typeof e.door === 'string' ? e.door : '', first = e.name.split(/\s+/)[0];
    const cur = d && d !== 'never' ? d : `feels: ${first} good`;
    return `<h4>Their door</h4><p class="mu-muted">Who comes into their home, asked before how close the player is. It closes their bedroom in a home with rooms, staying the night at theirs and their "come over tonight?" too, adult content on or off (unless it holds only with adult content on).</p>
        <div class="mu-row2">${sel('Who they let in', `${p}.door`, [['', 'As usual (friends come in, close friends know where the key is)'], ['never', 'Nobody, ever (not even a partner)'], [cur, 'Only once a condition holds']], 'opt')}
            ${d && d !== 'never' ? cond('Their door opens once (a condition)', `${p}.door`, 'thread: priv_tsubaki_hands your_hands') : '<span></span>'}</div>
        ${d ? `<div class="mu-row2">${flag('Only with adult content on', `${p}.doorAdult`, 'With adult content off they let the player in as usual, as if they had no rule (for a door an adult storyline opens).', true)}<span></span></div>` : ''}
        ${d ? optTxt("What the player is told at their closed door ({name}: their name; empty: the world's words)", `${p}.doorLine`, "{name} meets you downstairs: nobody comes up to {name}'s flat.") : ''}`;
}
// (adult) The ways of getting caught with them: each row says where it can happen, who saw and how they take it, and
// what it changes (their feelings toward the player, the rumor in its own words). Ids are shown, never typed.
function caughtEditor(w: WorldDef, p: string, e: WorldDef['cast']['examples'][number]) {
    const l = e.caught ?? [];
    const tags = [...new Set(w.places.flatMap(x => x.tags ?? []))].sort();
    const acts: Opt[] = [['', 'Any risky action'], ...w.actions.filter(a => (a.risk ?? 0) > 0).map(a => [a.id, a.label || a.name] as Opt)];
    const where: Opt[] = [['', 'Anywhere with them'], ['home', 'At their home (shared or not)'], ['yours', 'At your home'],
        ...w.homes.zones.map(z => [z.id, `Any home in ${z.name}`] as Opt), ...placeOpts(w), ...tags.map(t => [`tag:${t}`, `Any place tagged ${t}`] as Opt)];
    return `<details class="mu-cw-kept" ${l.length ? 'open' : ''}><summary>Getting caught with them ${ADULT} · ${l.length}</summary>
        <p class="mu-muted">When a risky private moment with them is seen: one row that fits where it happens is drawn by weight instead of the plain line. At a home nobody bans you (word gets around from the people who live there); anywhere else the place still won't serve you for a week.</p>
        ${l.map((r, k) => { const q = `${p}.caught.${k}`; return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">${k + 1}</b>${idTag(r?.id)}<span class="mu-cw-spacer"></span><button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button></div>
            <div class="mu-row2">${sel('Where', `${q}.where`, withCur(where, r?.where), 'opt')}${sel('Doing', `${q}.action`, withCur(acts, r?.action), 'opt')}</div>
            ${cond('Only while (optional)', `${q}.when`, 'period: night or latenight')}
            ${area('Who saw, and how they take it ({{user}}: you)', `${q}.text`, 3)}
            <div class="mu-row2">${num('Weight (how often, against their other rows)', `${q}.weight`, 0)}${optTxt('The rumor in its own words ({u}: you; empty: who and where)', `${q}.rumor`)}</div>
            <div class="mu-row2">${bounded('Their friendship toward you after it (−20–20)', `${q}.feels`, -20, 20)}${bounded('Their romance toward you after it (−20–20)', `${q}.romance`, -20, 20)}</div></div>`; }).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="ccaught" data-path="${esc(`${p}.caught`)}">${icon('plus')}<span>Add a way of getting caught</span></button></details>`;
}
// (photography, the camera change) How a person's camera rule loosens over a game: each step latches the first time its
// condition holds and is never lost (sim/camera.ts); its limits come off and on in the save's copy of their profile.
const STEP_RULES: Opt[] = [['free', CAMERA_NAMES['']], ...(['ask', 'work', 'noface', 'never'] as const).map(k => [k, CAMERA_NAMES[k]] as Opt)];
function cameraChangeFields(q: string, rule: Opt[]) {
    return `<div class="mu-row2">${sel('From then on in front of a camera', `${q}.camera`, rule, 'opt')}${flag('Only with adult content on', `${q}.adult`, 'Otherwise it never opens, and its line is never shown.', true)}</div>
        <div class="mu-row2">${lines('Hard limits it lifts (one per line, as their profile has them)', `${q}.lifts`, 2, 'nothing in front of a camera')}${lines('Hard limits it adds (one per line)', `${q}.adds`, 2)}</div>
        ${optTxt('What the player is told, once ({name}: their name)', `${q}.line`, '{name} has agreed to be in your photos now, if you ask first.')}`;
}
function cameraStepsEditor(p: string, e: WorldDef['cast']['examples'][number]) {
    const l = e.cameraSteps ?? [];
    return `<details class="mu-cw-kept" ${l.length ? 'open' : ''}><summary>In front of a camera, over a game · ${l.length}</summary>
        <p class="mu-muted">Steps that loosen their rule, each the first time its condition holds, never lost; a later one brings those before it. A tier can loosen it too (its own camera, under Tiers).</p>
        ${l.map((_s, k) => { const q = `${p}.cameraSteps.${k}`; return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">${k + 1}</b><span class="mu-cw-spacer"></span><button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button></div>
            ${cond('Opens when (a condition; never lost after)', `${q}.when`, 'thread: kaoru_notebook owner_window; feels: Kaoru good')}
            ${cameraChangeFields(q, STEP_RULES)}</div>`; }).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="cstep" data-path="${esc(`${p}.cameraSteps`)}">${icon('plus')}<span>Add a step</span></button></details>`;
}
// (dress) What their outfits are, for the game to put one on (a kind, how bold, adult, the AI's words), and how bold
// they go in public.
function wearBox(p: string, e: WorldDef['cast']['examples'][number]) {
    // an outfit with its folder, or one described and waiting for its pictures (its folder asked for here)
    const names = [...new Set([...Object.keys(e.outfits ?? {}), ...Object.keys(e.wear ?? {})])].filter(o => o !== 'naked');
    const folder = (o: string) => e.outfits?.[o] === undefined ? optTxt('Its folder of sprites (empty: waiting for its pictures)', `${p}.outfits.${o}`, `sprites/mio/${o}`) : '';
    return `<details class="mu-cw-kept" ${e.wear || e.comfort ? 'open' : ''}><summary>What their outfits are · ${Object.keys(e.wear ?? {}).length}</summary>
        <small class="mu-muted">An outfit with a kind can be put on by a dress code (a pool, a swim, a festival), the boldest they go there; one with a kind uploads the first time it's worn.</small>
        ${bounded('How bold they go in public (1–3; one more in private with someone close; empty: 2)', `${p}.comfort`, 1, 3)}
        ${names.map(o => `<div class="mu-cw-feel"><b data-notr>${esc(o)}</b><div class="mu-row2">${optTxt('Kind (empty: none)', `${p}.wear.${o}.kind`, 'swim')}${bounded('How bold (1 modest, 2 everyday, 3 bold, 4 explicit)', `${p}.wear.${o}.level`, 1, 4)}</div>
            <div class="mu-row2">${optTxt('What it is, for the AI', `${p}.wear.${o}.look`, 'a black string bikini')}${flag('Only with adult content on', `${p}.wear.${o}.adult`, 'Explicit ones (4) always are.', true)}</div>${fromField(`${p}.wear.${o}.from`)}${folder(o)}</div>`).join('')}</details>`;
}
// What an outfit is a state of (`from`, sim/storydress.ts): their other outfits it opens from, "own" for their own
// clothes (a world may have written it as one name, or '' for their own clothes).
function fromField(p: string) {
    const v = getPath(p), list = (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map((x: unknown) => String(x ?? '').trim() || 'own');
    return `<label class="mu-field"><span>Opens from (the story)</span><input data-input="cw" data-type="words" data-path="${esc(p)}" data-focus="${esc(p)}" value="${esc(list.join(', '))}" placeholder="own, swim-black"><small class="mu-muted">The outfits this one is a state of, comma-separated ("own" for their own clothes): when the story has them open or take something off, it can go from those into this one, and back. In private; in public too when it isn't adult and stays within how bold they go there. A half-undressed outfit (kind "undressed") with nothing here opens from their own clothes.</small></label>`;
}
// Their profile on the dating app: what they wrote, the app's questions they answered, and their photos (a place's
// picture with one of their sprites on it; only with sprites).
function datingEditor(w: WorldDef, p: string, e: WorldDef['cast']['examples'][number]) {
    const d = e.dating ?? {}, prompts = d.prompts ?? [], photos = d.photos ?? [];
    const qs: [string, string][] = DATING_PROMPTS.map(q => [q, q]);
    const exprs: [string, string][] = [['', 'Joy (the default)'], ...LABELS.map(l => [l, l.charAt(0).toUpperCase() + l.slice(1)] as [string, string])];
    const outfits: [string, string][] = [['', 'Their usual clothes'], ...Object.keys(e.outfits ?? {}).filter(o => o !== 'naked').map(o => [o, o] as [string, string])];
    const slots: [string, string][] = [['', 'Day'], ['afternoon', 'Afternoon'], ['night', 'Night']];
    const del = (q: string) => `<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button>`;
    return `<details class="mu-cw-kept" ${e.dating ? 'open' : ''}><summary>${d.off ? 'Not on the dating app' : `On the dating app · ${photos.length} photos`}</summary>
        ${flag('Not the kind to have a dating profile', `${p}.dating.off`, 'Never on the app: an idol whose agency forbids it, someone spoken for in secret, someone who would be recognized.')}
        ${d.off ? '' : `
        <small class="mu-muted">What they put up, in their own words: no surname, job or age (the app shows the age). In a world with a matchmaker, the matchmaker's word about them. Empty: the AI writes one the first time they're shown.</small>
        ${optArea('What they wrote', `${p}.dating.bio`, 3, 'night owl · i draw strangers on the train · friday is karaoke')}
        ${prompts.map((_x, k) => { const q = `${p}.dating.prompts.${k}`; return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${sel('A question', `${q}.q`, withCur(qs, prompts[k]?.q))}<span class="mu-cw-spacer"></span>${del(q)}</div>${txt('Their answer', `${q}.a`)}</div>`; }).join('')}
        ${prompts.length < 3 ? `<button class="mu-ghost" data-act="cw-add" data-what="dprompt" data-path="${esc(`${p}.dating.prompts`)}">${icon('plus')}<span>Answer a question</span></button>` : ''}
        ${e.sprites || photos.length ? `${photos.map((_x, k) => { const q = `${p}.dating.photos.${k}`; return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">${k + 1}</b><span class="mu-cw-spacer"></span>${del(q)}</div>
            <div class="mu-row2">${sel('Where', `${q}.place`, withCur(placeOpts(w), photos[k]?.place))}${sel('Time of day', `${q}.slot`, slots, 'opt')}</div>
            <div class="mu-row2">${sel('Expression (the nearest their set has)', `${q}.expr`, withCur(exprs, photos[k]?.expr), 'opt')}${sel('Wearing', `${q}.outfit`, withCur(outfits, photos[k]?.outfit), 'opt')}</div></div>`; }).join('')}
        ${photos.length < 6 ? `<button class="mu-ghost" data-act="cw-add" data-what="dphoto" data-path="${esc(`${p}.dating.photos`)}">${icon('plus')}<span>Add a photo</span></button>` : ''}
        <small class="mu-muted">The first photo is the main one. Without photos, their portrait.</small>` : ''}`}</details>`;
}
// Standing appointments: where (a place, or their own home), which weekdays, the hours (past 24 runs into the night),
// how often, who comes, and what they're doing, for the AI. They win over free time, not over a work shift.
const EVERY: [string, string][] = [['', 'Every week'], ['2', 'Every 2 weeks'], ['3', 'Every 3 weeks'], ['4', 'Every 4 weeks'], ['month', 'Once a month'], ['year', 'Once a year']];
// One standing appointment's form (a person's own, or the one a storyline's stage adds): `q` is its path.
function ritualRow(w: WorldDef, q: string, r: Ritual, others: [string, string][]) {
    const days: [string, string][] = WEEKDAY_IDS.map((d, k) => [d, WEEKDAYS[k]] as [string, string]);
    const every = r.every === undefined || r.every === 'week' ? '' : String(r.every);
    return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${sel('Where', `${q}.place`, withCur([['home', 'Their own home'], ...placeOpts(w)], r.place))}<span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button></div>
            <div class="mu-field"><span>Weekdays (none: their days off)</span>${pairChips(days, `${q}.days`, true)}</div>
            <div class="mu-row2">${bounded('From (hour)', `${q}.from`, 0, 30, 0.5)}${bounded('To (hour)', `${q}.to`, 0, 30, 0.5)}</div>
            <div class="mu-row2"><label class="mu-field"><span>How often</span><select data-input="cw" data-type="every" data-path="${esc(`${q}.every`)}">${withCur(EVERY, every).map(([v, x]) => `<option value="${esc(v)}" ${v === every ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
                ${every ? num(every === 'month' ? 'The week of the season (1: the first, -1: the last)' : 'Starting on week', `${q}.week`, -1) : bounded('How often it happens (0 … 1; empty: always)', `${q}.chance`, 0, 1, 0.05)}</div>
            ${every ? bounded('How often it happens (0 … 1; empty: always)', `${q}.chance`, 0, 1, 0.05) : ''}
            <div class="mu-row2">${sel('Only on a festival\'s days', `${q}.festival`, withCur([['', '(any day)'], ...(w.festivals ?? []).map(f => [f.id, f.name] as [string, string])], r.festival), 'opt')}${sel('Only on an event\'s days', `${q}.event`, withCur([['', '(any day)'], ...(w.cityEvents ?? []).map(c => [c.id, c.name] as [string, string])], r.event), 'opt')}</div>
            ${txt('What they\'re doing (for the AI)', `${q}.text`, 'sings at Bar Kotori')}
            <div class="mu-row2">${cond('Only while (optional)', `${q}.when`, 'season: summer')}${flag('Only with adult content on', `${q}.adult`, '', true)}</div>
            <div class="mu-field"><span>Who comes along</span>${pairChips(withCurAll(others, r.with), `${q}.with`, true)}</div>
            <details class="mu-cw-kept" ${r.places?.length ? 'open' : ''}><summary>Some weeks one of these instead · ${r.places?.length ?? 0}</summary>${pairChips(placeOpts(w), `${q}.places`, true)}</details>
            ${dressBox(q, r.dress?.kind, "They put it on while they're at it (her fencing whites at the club).")}</div>`;
}
function ritualsEditor(w: WorldDef, p: string, e: WorldDef['cast']['examples'][number]) {
    const l = e.rituals ?? [];
    const others = peopleOpts(w).filter(([n]) => n !== e.name);
    return `<details class="mu-cw-kept" ${l.length ? 'open' : ''}><summary>Standing appointments · ${l.length}</summary>
        <p class="mu-muted">They win over free time, not over a work shift. Hours past 24 run into the night (21–26 is 21:00 to 2:00).</p>
        ${l.map((r, k) => ritualRow(w, `${p}.rituals.${k}`, r, others)).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="ritual" data-path="${esc(`${p}.rituals`)}">${icon('plus')}<span>Add an appointment</span></button></details>`;
}
// (storylines) A storyline waits for the player: it opens once the player knows its person (at friend, when they learn the
// secret, or through any of these earlier ways: one condition or a list, any one holding), runs its stages, then ends in
// a deciding scene. These are the parts of its form that say how it opens, what is at stake, the last chances by text
// and what the player can do about an ending (Help). A list of one is kept a list (nothing here rewrites a world).
const HELP_LIMITS = { money: 10_000_000, hours: 8 };   // as upgradeWorld holds a storyline's help (core/presets.ts)
type ThreadForm = NonNullable<WorldDef['cast']['examples'][number]['threads']>[number];
function opensRows(q: string, t: ThreadForm) {
    const list = t.opens === undefined ? [] : Array.isArray(t.opens) ? t.opens : [t.opens];
    return `<div class="mu-cw-path"><span class="mu-cw-sub">How it opens</span>
        ${list.map((_x, k) => `<div class="mu-row mu-cw-inline">${wayField(k ? 'Or opens earlier when' : 'Opens earlier when (optional)', Array.isArray(t.opens) ? `${q}.opens.${k}` : `${q}.opens`, 'job: ramen; feels: Genzō acquaintance')}<button class="mu-ghost mu-ibtn" data-act="cw-hire-del" data-f="opens" data-path="${esc(q)}" data-k="${k}" title="Remove">${icon('x')}</button></div>`).join('')}
        <small class="mu-muted">${t.opensOnly ? 'Opens only through these ways in (not at friend, not by learning the secret)' : 'Always opens at friend, or when the player learns the secret'}</small>
        <div class="mu-row2">${flag('Opens only through these ways', `${q}.opensOnly`, "Friendship and learning the secret don't open it (a tier of theirs, say).")}${flag('Its last chances never end it', `${q}.noLast`, 'It waits for the player; the texts come back as reminders.')}</div>
        <button class="mu-ghost" data-act="cw-add" data-what="hire" data-f="opens" data-path="${esc(q)}">${icon('plus')}<span>Add an earlier way in</span></button></div>`;
}
const optArea = (label: string, p: string, rows = 3, ph = '') => `<label class="mu-field"><span>${label}</span><textarea rows="${rows}" data-input="cw" data-type="opt" data-path="${esc(p)}" data-focus="${esc(p)}" placeholder="${esc(ph)}">${val(p)}</textarea></label>`;
const NUDGE_LABELS = ['First text', 'Second text', 'Last text (it says it is the last chance)'];
const nudgeBox = (q: string, n: number) => `<label class="mu-field"><span>${NUDGE_LABELS[n]}</span><textarea rows="2" data-input="cw-nudge" data-path="${esc(`${q}.nudges`)}" data-k="${n}" data-focus="${esc(`${q}.nudges.${n}`)}">${val(`${q}.nudges.${n}`)}</textarea></label>`;
// What the player can pay in the deciding scene (or by text) to take a good ending: money and/or hours, a button's label.
function helpForm(w: WorldDef, s: string, en: NonNullable<ThreadForm['endings']>[number]) {
    const h = en.help; const q = `${s}.help`;
    if (!h) return `<button class="mu-ghost" data-act="cw-add" data-what="thelp" data-path="${esc(q)}">${icon('plus')}<span>Add a way to help</span></button>`;
    return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><span class="mu-cw-sub">Help: the player takes this way by paying for it</span><span class="mu-cw-spacer"></span>
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove the help">${icon('x')}</button></div>
        <div class="mu-row2">${wayField('Offered while (a condition)', `${q}.when`, 'knows: kaito_debt; feels: Kaito acquaintance')}${txt('The button\'s label', `${q}.label`, 'Lend him what he owes')}</div>
        <div class="mu-row2">${bounded(`Money it costs (${esc(w.currency.symbol)}; 0 … 10,000,000)`, `${q}.money`, 0, HELP_LIMITS.money)}${bounded('Hours it takes (0 … 8)', `${q}.hours`, 0, HELP_LIMITS.hours)}</div>
        <div class="mu-row2">${flag('Can also be given by text', `${q}.remote`, 'In a last chance by text, with no meeting.')}${flag('Only through Help', `${q}.only`, 'The way never happens on its own condition: the player takes it by paying.')}</div>
        ${typeof h.when === 'string' && h.when.trim() ? '' : '<small class="mu-cw-err">A help needs a condition to say when it is offered.</small>'}
        ${typeof h.label === 'string' && h.label.trim() ? '' : '<small class="mu-cw-err">A help needs a label for its button: without one it is left out.</small>'}
        ${en.good ? '' : '<small class="mu-cw-err">A help only works on a good ending: tick “A good ending”.</small>'}</div>`;
}
// Secrets and storylines that move in stages: what they hide, how it reads once known, when they tell, the stages (when,
// how it's told, a moment, a rumor, a fact) and how it ends (a new job or home, leaving, a good ending). Ids are what
// conditions, stories and saves name: shown, never changed.
function threadsEditor(w: WorldDef, p: string, e: WorldDef['cast']['examples'][number]) {
    const l = e.threads ?? [];
    const jobs: [string, string][] = [['', '(the same)'], ...w.occupations.map(o => [o.id, o.name] as [string, string])];
    return `<details class="mu-cw-kept" ${l.length ? 'open' : ''}><summary>Secrets and storylines · ${l.length}</summary>
        ${l.map((t, k) => { const q = `${p}.threads.${k}`;
            return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${idTag(t.id)}${flag('Only with adult content on', `${q}.adult`, '', true)}<span class="mu-cw-spacer"></span>
                <button class="mu-ghost mu-danger-text" data-act="cw-del" data-path="${esc(q)}">${icon('trash')}<span>Remove this storyline</span></button></div>
            ${optTxt('What it is called once you know it', `${q}.title`, 'Mio\'s exams', 'Empty: “their name’s storyline”.')}
            ${area('What they know and don\'t say (told to the AI as hidden)', `${q}.hidden`, 2)}
            <div class="mu-row2"><label class="mu-field"><span>How it reads once you know ({{user}} knows …)</span><textarea rows="2" data-input="cw" data-type="opt" data-path="${esc(`${q}.known`)}" data-focus="${esc(`${q}.known`)}">${val(`${q}.known`)}</textarea></label>${cond('They tell you when (empty: once you\'re good friends)', `${q}.reveal`, 'feels: Mio good')}</div>
            ${opensRows(q, t)}
            <div class="mu-field"><span>Can't happen without (also in the game)</span>${pairChips(withCurAll(peopleOpts(w).filter(([n]) => n !== e.name), t.with), `${q}.with`, true)}<small class="mu-muted">While one of them isn't in the game, neither is this storyline: it never opens, and the record leaves it out.</small></div>
            ${optArea('The deciding scene (for the AI: what is at stake as they bring it up; {{user}} is the player)', `${q}.decide`, 3, 'Empty: made from what they hide and the last stage.')}
            <span class="mu-cw-sub">Last chances by text (in their voice, first to last; empty boxes are left out)</span>
            <div class="mu-row2">${[0, 1, 2].map(n => nudgeBox(q, n)).join('')}</div>
            ${sel('If its last chances all go unanswered', `${q}.ignored`, [['', 'It ends the way it would without the player (never a good way)'], ['cool', 'They cool off a friendship level and it waits again, once']], 'opt')}
            <span class="mu-cw-sub">Stages</span>
            ${(t.stages ?? []).map((st, j) => { const s = `${q}.stages.${j}`;
                return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">${j + 1}</b>${st.id ? idTag(st.id) : ''}${sel('Told as', `${s}.tell`, [['hidden', 'Hidden'], ['hinted', 'Hinted'], ['known', 'Known']])}<span class="mu-cw-spacer"></span>
                    <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(s)}" title="Remove">${icon('x')}</button></div>
                ${cond('Begins when', `${s}.when`, 'season: summer; seasonDays: 8-14')}${j === (t.stages ?? []).length - 1 ? `${bounded('Lasts at most (days; empty: while its condition holds)', `${s}.lasts`, 1, 365)}<small class="mu-muted">A last stage held up by something that keeps holding (a job the player keeps) never ends without this.</small>` : ''}${area('What is going on', `${s}.text`, 2)}
                <div class="mu-row2">${optTxt('A moment it brings', `${s}.moment`)}${optTxt('A rumor it starts', `${s}.rumor`)}</div>${optTxt('Remembered (a fact)', `${s}.fact`)}
                ${st.ritual ? `<span class="mu-cw-sub">A standing appointment while at this stage</span>${ritualRow(w, `${s}.ritual`, st.ritual, peopleOpts(w).filter(([n]) => n !== e.name))}`
                    : `<button class="mu-ghost" data-act="cw-add" data-what="tritual" data-path="${esc(`${s}.ritual`)}">${icon('plus')}<span>Add an appointment for this stage</span></button>`}${stageIndustry(w, s, st)}</div>`; }).join('')}
            ${(t.stages ?? []).length ? `<small class="mu-muted mu-cw-lastnote">The last stage waits for the player: the storyline ends in a deciding scene with them, or after its last chances</small>${(t.stages ?? []).some(x => x?.ritual) ? '<small class="mu-muted">An appointment on the last stage lasts until the storyline ends.</small>' : ''}` : ''}
            <button class="mu-ghost" data-act="cw-add" data-what="tstage" data-path="${esc(`${q}.stages`)}">${icon('plus')}<span>Add a stage</span></button>
            <span class="mu-cw-sub">Endings (the first whose condition holds; else the last without one)</span>
            ${(t.endings ?? []).map((en, j) => { const s = `${q}.endings.${j}`;
                return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline">${idTag(en.id)}<span class="mu-cw-spacer"></span>
                    <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(s)}" title="Remove">${icon('x')}</button></div>
                <div class="mu-row2">${cond('When (optional)', `${s}.when`, 'knows: mio_grades; feels: Mio friend')}${cond('Waits while (optional)', `${s}.waits`, 'venture: cafe', 'A good way still on its way: the player can wait for it')}</div>${area('How it ends', `${s}.text`, 2)}
                <div class="mu-row2">${sel('A new job', `${s}.job`, withCur(jobs, en.job), 'opt')}${sel('A new home', `${s}.home`, withCur(zoneOpts(w, '(the same)'), en.home), 'opt')}</div>
                ${optTxt('Remembered (a fact)', `${s}.fact`)}
                <div class="mu-row2">${flag('They leave the world\'s maps', `${s}.leaves`)}${flag('A good ending', `${s}.good`, 'A storyline you knew that ends this way counts as one you helped.')}</div>
                <div class="mu-row2">${sel('Together with the player after it', `${s}.couple`, withCur(ENDING_COUPLE, (en as any).couple), 'opt')}${flag('Moves in with you', `${s}.movesIn`, 'If you are together (dating or more) by then.')}</div>
                ${studioOpts(w).length || en.studio ? sel('Gives the player a photo studio', `${s}.studio`, withCur([['', '(none)'], ...studioOpts(w)], en.studio), 'opt') : ''}
                ${helpForm(w, s, en)}</div>`; }).join('')}
            <button class="mu-ghost" data-act="cw-add" data-what="tend" data-path="${esc(`${q}.endings`)}">${icon('plus')}<span>Add an ending</span></button></div>`; }).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="thread" data-path="${esc(`${p}.threads`)}">${icon('plus')}<span>Add a storyline</span></button></details>`;
}
/* ---------- (museum) people who unlock: a person's tiers and `reserved` (sim/tiers.ts; session M-E) ---------- */

const STATUS_CAPS: Opt[] = [['', 'No cap'], ['none', 'No couple at all'], ['casual', 'Something casual'], ['dating', 'Dating'], ['engaged', 'Engaged'], ['married', 'Married']];
const CAP_ORDER: Record<'f' | 'r' | 'status', string[]> = { f: FRIEND_TIERS.map(t => t.id), r: ROMANCE_TIERS.map(t => t.id), status: STATUS_CAPS.slice(1).map(([v]) => v) };
const CAP_NAMES: Record<'f' | 'r' | 'status', string> = { f: 'Friendship', r: 'Romance', status: 'Together' };
// (a cap missing is no cap: above every level)
const capRank = (k: 'f' | 'r' | 'status', v: unknown) => (typeof v === 'string' && CAP_ORDER[k].includes(v) ? CAP_ORDER[k].indexOf(v) : Infinity);
const TIER_INTIMATE: [keyof IntimateProfile, string, 'line' | 'area' | 'list'][] = [['experience', 'Experience', 'line'], ['wants', 'What they want', 'line'], ['drawnTo', 'What draws them', 'line'],
    ['flirts', 'How they flirt', 'line'], ['dynamic', 'Who leads', 'line'], ['body', 'Their body', 'area'], ['inBed', 'In bed', 'area'],
    ['prefs', 'What they like (one per line)', 'list'], ['limits', 'Hard limits (one per line; always respected)', 'list']];
const TIER_PRESETS: Opt[] = [['', 'As before (their own, or an earlier tier\'s)'], ['steady', 'Steady: a crush, and friends'], ['free', 'Free spirit: a spark is enough'], ['passionate', 'Passionate: a crush, no friendship needed'],
    ['slow', 'Slow to trust: a crush, and close friends'], ['devoted', 'Devoted: deeply in love, and best friends'], ['custom', 'Custom']];
// What world-check says of a person's tiers: caps never fall from one tier to the next, a name and a condition each, outfits
// that are theirs (each named on one tier).
export function tierIssues(e: WorldDef['cast']['examples'][number]): string[][] {
    const tiers = e.tiers ?? [], mine = Object.keys(e.outfits ?? {}), named = new Set<string>();
    return tiers.map((t, i) => {
        const out: string[] = [], prev = tiers[i - 1];
        if (!String(t.name ?? '').trim()) out.push('It needs a name: without one it is dropped when the world loads.');
        if (t.when == null || (typeof t.when === 'string' && !t.when.trim())) out.push('It needs a condition: without one it is dropped when the world loads.');
        if (prev) for (const k of ['f', 'r', 'status'] as const) if (capRank(k, t.caps?.[k]) < capRank(k, prev.caps?.[k])) out.push(`${CAP_NAMES[k]} is capped lower than at ${prev.name || 'the tier before'}: caps never fall from one tier to the next.`);
        for (const o of t.outfits ?? []) {
            // (none wired yet, the art still to come: said, as world-check's note; once some are, a name that isn't one)
            if (!mine.some(m => m.toLowerCase() === o.toLowerCase())) out.push(mine.length ? `${e.name} has no outfit called ${o}.` : `${e.name} has no outfits wired yet: ${o} waits for them.`);
            if (named.has(o.toLowerCase())) out.push(`The outfit ${o} is named on an earlier tier: name each outfit on the tier it opens at.`);
            named.add(o.toLowerCase());
        }
        return out;
    });
}
function tierForm(w: WorldDef, p: string, k: number, t: PersonTier, e: WorldDef['cast']['examples'][number], issues: string[]) {
    const q = `${p}.tiers.${k}`, n = (e.tiers ?? []).length, i = t.intimacy;
    const preset = !i ? '' : i.preset ?? 'steady', mine = Object.keys(e.outfits ?? {});
    const levelOpts = (k2: 'f' | 'r'): Opt[] => [['', 'No cap'], ...(k2 === 'f' ? [...FRIEND_TIERS].reverse() : [...ROMANCE_TIERS].reverse()).map(x => [x.id, x.name] as Opt)];
    const nameOpts = (names: Record<string, string>): Opt[] => [['', '(as before)'], ...Object.entries(names) as Opt[]];
    return `<div class="mu-cw-path"><div class="mu-row mu-cw-inline"><b class="mu-cw-stepno">${k}</b>${idTag(t.id)}<span class="mu-cw-spacer"></span>
            ${k > 0 ? `<button class="mu-ghost mu-ibtn" data-act="cw-move" data-path="${esc(`${p}.tiers`)}" data-i="${k}" data-d="-1" title="Move up">${icon('up')}</button>` : ''}${k < n - 1 ? `<button class="mu-ghost mu-ibtn" data-act="cw-move" data-path="${esc(`${p}.tiers`)}" data-i="${k}" data-d="1" title="Move down">${icon('down')}</button>` : ''}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(q)}" title="Remove">${icon('x')}</button></div>
        <div class="mu-row2">${txt('Name', `${q}.name`, 'Confidante')}${cond('Reached when (a condition; never lost after)', `${q}.when`, 'museum: 25%')}</div>
        <span class="mu-cw-sub">The most it allows toward the player</span>
        <div class="mu-row2">${sel('Friendship up to', `${q}.caps.f`, withCur(levelOpts('f'), t.caps?.f), 'opt')}${sel('Romance up to', `${q}.caps.r`, withCur(levelOpts('r'), t.caps?.r), 'opt')}</div>
        <div class="mu-row2">${sel('Together up to', `${q}.caps.status`, withCur(STATUS_CAPS, t.caps?.status), 'opt')}<span></span></div>
        <div class="mu-row2">${chk('Keep friendship gained past the cap for the next tier', `${q}.hold.f`, 'Up to one level\'s worth; off: it is lost.', true)}${chk('Keep romance gained past the cap for the next tier', `${q}.hold.r`, '', true)}</div>
        <div class="mu-row2">${sel('As it opens, their friendship becomes', `${q}.sets.f`, withCur([['', '(as it is)'], ...[...FRIEND_TIERS].reverse().map(x => [x.id, x.name] as Opt)], t.sets?.f), 'opt')}${sel('As it opens, their romance rises to at least', `${q}.sets.r`, withCur([['', '(as it is)'], ...[...ROMANCE_TIERS].reverse().map(x => [x.id, x.name] as Opt)], t.sets?.r), 'opt')}</div>
        ${optArea('What the AI is told at this tier ({{user}} is the player)', `${q}.ai`, 2, 'Tamaki lets {{user}} see her off duty now…')}
        <div class="mu-row2">${words('Outfits it lets the game put on (names, comma-separated)', `${q}.outfits`, mine.length ? `Theirs: ${mine.join(', ')}` : 'They have no outfits in this world yet.', 'yukata')}${flag('They may make the move from here', `${q}.moves`, '', true)}</div>
        <div class="mu-row2">${flag('They text you invitations from here', `${q}.invites`, 'Once any tier says so, not before that tier.')}${num('Their invitations, × as often from here (empty: as anyone; up to 5)', `${q}.inviteOdds`, 1, 0.5)}</div>
        <span class="mu-cw-sub">More for the AI while something holds (someone else here, how you stand with another person)</span>
        ${(t.about ?? []).map((_a, j) => `<div class="mu-row mu-cw-inline">${cond('While', `${q}.about.${j}.when`, 'present: Tamaki')}${optArea('Told to the AI ({{user}})', `${q}.about.${j}.ai`, 2)}<button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${esc(`${q}.about.${j}`)}" title="Remove">${icon('x')}</button></div>`).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="tabout" data-path="${esc(`${q}.about`)}">${icon('plus')}<span>Add a line while something holds</span></button>
        <div class="mu-row2">${lines(`The move in their own words (one per line; {name}, {action}) ${ADULT}`, `${q}.moveLines`, 2)}${lines(`Asking you over tonight, by text (one per line; {when})`, `${q}.askLines`, 2)}</div>
        <span class="mu-cw-sub">Before getting intimate, from this tier ${ADULT}</span>
        <label class="mu-field"><span>They need</span><select data-input="cw-tintim" data-f="preset" data-path="${esc(`${q}.intimacy`)}">${TIER_PRESETS.map(([v, l]) => `<option value="${esc(v)}" ${v === preset ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><small class="mu-muted">Once any tier sets this, nothing intimate happens before that tier.</small></label>
        ${preset === 'custom' ? `<div class="mu-row2">${sel('Romance', `${q}.intimacy.r`, withCur(Object.entries(R_NAME) as Opt[], i?.r))}${sel('Friendship', `${q}.intimacy.f`, withCur(Object.entries(F_NAME) as Opt[], i?.f))}</div>` : ''}
        ${i ? `<label class="mu-check"><input type="checkbox" data-input="cw-tintim" data-f="casual" data-path="${esc(`${q}.intimacy`)}" ${i.casual === false ? 'checked' : ''}><span>Only with a partner</span></label>` : ''}
        ${systemOn(w, 'photography') || t.camera ? `<span class="mu-cw-sub">In front of a camera, from this tier</span>${cameraChangeFields(`${q}.camera`, [['', '(as before)'], ...STEP_RULES])}` : ''}
        <details class="mu-cw-kept" ${t.intimate ? 'open' : ''}><summary>Profile lines added at this tier ${ADULT} · ${Object.keys(t.intimate ?? {}).length}</summary>
            ${TIER_INTIMATE.map(([f, l, how]) => how === 'list' ? lines(l, `${q}.intimate.${f}`, 3) : how === 'area' ? optArea(l, `${q}.intimate.${f}`, 2) : optTxt(l, `${q}.intimate.${f}`)).join('')}
            <div class="mu-row2">${sel('In bed', `${q}.intimate.role`, withCur(nameOpts(ROLE_NAME), t.intimate?.role), 'opt')}${sel('Drive', `${q}.intimate.drive`, withCur(nameOpts(DRIVE_NAME), t.intimate?.drive), 'opt')}</div></details>
        ${issues.map(x => `<p class="mu-warn">${esc(x)}</p>`).join('')}</div>`;
}
function tiersEditor(w: WorldDef, p: string, e: WorldDef['cast']['examples'][number]) {
    const l = e.tiers ?? [], issues = tierIssues(e);
    return `<h4>Tiers and who they're drawn to</h4>
        ${flag('Drawn only to the player', `${p}.reserved`, 'Whatever the player\'s gender, and to no one else: no romance with anyone else forms by itself, not on the dating app, never leaves the maps.')}
        <details class="mu-cw-kept" ${l.length ? 'open' : ''}><summary>Tiers · ${l.length}</summary>
        <p class="mu-muted">Tiers open one after another, each the first time its condition holds, and are never lost (tier: ${esc(e.name.split(/\s+/)[0])} 2 holds from the third). Each caps how close they let the player come; before the first is reached, its caps already hold.</p>
        ${l.map((t, k) => tierForm(w, p, k, t, e, issues[k] ?? [])).join('')}
        <button class="mu-ghost" data-act="cw-add" data-what="ptier" data-path="${esc(`${p}.tiers`)}">${icon('plus')}<span>Add a tier</span></button></details>`;
}
// The world's own people: a character card is made from each when a game of this world starts (or reused).
function peopleEditor(w: WorldDef) {
    const others = (e: { name: string }) => w.cast.examples.filter(x => x.name !== e.name).map(x => [x.name, x.name] as [string, string]);
    const love = systemOn(w, 'romance');
    const jobs: [string, string][] = [['', 'No job'], ...w.occupations.map(o => [o.id, o.name] as [string, string])];
    const routines = Object.keys(w.cast.routineTemplates).map(id => [id, id] as [string, string]);
    const spots = w.places.filter(p => !p.link).map(p => p.name).length;
    return `<section class="mu-cw-sec mu-cw-wide"><h4>People of this world</h4>
        <p class="mu-muted">Each becomes a character card when a game of this world starts. Their job, home and routine say where they are each hour.</p>
        ${master('people', 'cast.examples', e => `<b>${esc(e.name)}</b><small>${esc(w.occupations.find(o => o.id === e.occupation)?.name ?? 'No job')} · ${e.age}</small>`, i => {
            const p = `cast.examples.${i}`; const e = w.cast.examples[i];
            return `<div class="mu-row2">${txt('Name', `${p}.name`)}${num('Age', `${p}.age`, 18)}</div>
                ${personPanel('cw', String(i), ['gender'])}
                <div class="mu-row2">${sel('Job', `${p}.occupation`, jobs, 'nullable')}${sel('Lives in', `${p}.home`, zoneOpts(w))}</div>
                ${sel('Routine', `${p}.routine`, routines)}
                <h4>Goes out to (free time)</h4>${pairChips(w.places.filter(x => !x.link).map(x => [x.id, x.name] as [string, string]), `${p}.leisure`)}
                ${area('Description (who they are; becomes the card\'s description)', `${p}.description`, 5)}
                ${area('Personality (optional)', `${p}.personality`, 2)}
                ${area('First message (optional; the card\'s greeting)', `${p}.first_mes`, 3)}
                <h4>Family</h4><p class="mu-muted">Who ${esc(e.name)} is related to among the world's other people.</p>
                ${(e.ties ?? []).map((t, k) => `<div class="mu-row mu-cw-inline">${sel('Is', `${p}.ties.${k}.type`, TIE_TYPES.map(([id, l]) => [id, l] as [string, string]))}${sel('Of', `${p}.ties.${k}.to`, others(e))}
                    <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="${p}.ties.${k}" title="Remove">${icon('x')}</button></div>`).join('')}
                ${others(e).length ? `<button class="mu-ghost" data-act="cw-add" data-what="etie" data-i="${esc(i)}">${icon('plus')}<span>Add family</span></button>` : ''}
                <h4>How they start with others</h4><p class="mu-muted">From the start of every game: friendship${love ? ' and romance' : ''} each way ("As usual": where they would start anyway)${love ? ', a couple, or exes' : ''}.</p>
                ${(e.feelings ?? []).map((_f, k) => feelRow(`${p}.feelings.${k}`, others(e), love)).join('')}
                ${others(e).length ? `<button class="mu-ghost" data-act="cw-add" data-what="efeel" data-i="${esc(i)}">${icon('plus')}<span>Add a relation</span></button>` : ''}
                <h4>Their ways</h4><p class="mu-muted">Where every game of this world starts from (a card's own Mundi settings come first). Unset: the defaults.</p>
                ${personPanel('cw', String(i), ['attraction', 'pace', 'ways'])}
                ${stanceRows(w, p, e)}
                ${nightPersonRows(w, p, e)}
                ${personMore(w, p, e)}
                ${datingEditor(w, p, e)}
                ${doorEditor(p, e)}
                ${caughtEditor(w, p, e)}
                ${tiersEditor(w, p, e)}
                <h4>Their life</h4>${ritualsEditor(w, p, e)}${threadsEditor(w, p, e)}
                <div class="mu-row"><button class="mu-ghost" data-act="cw-rnd-person" data-i="${esc(i)}">${icon('redo')}<span>New job, home and routine</span></button></div>
                ${spots ? '' : '<small class="mu-muted">Add places on the map first.</small>'}${e ? '' : ''}`;
        }, 'person', 'Nobody lives here yet.')}
        <button class="mu-ghost" data-act="cw-rnd-all">${icon('redo')}<span>Shuffle everyone's job, home and routine</span></button></section>`;
}
// (adult) The plain likes and hard limits people made in the game draw their intimate profiles from (a private overlay
// replaces each list with its own).
function poolEditor(w: WorldDef) {
    if (!systemOn(w, 'romance')) return '';
    return `<section class="mu-cw-sec"><h4>Likes and limits for new people ${ADULT}</h4><p class="mu-muted">People made in a game (residents, guests) draw an intimate profile from these: a few likes, a hard limit or two, who leads and their drive. Plain words, one per line. Empty: they have none.</p>
        ${lines('Likes (one per line)', 'intimatePool.prefs', 6, 'slow and tender')}${lines('Hard limits (one per line)', 'intimatePool.limits', 4, 'nothing in public')}</section>`;
}
// The genders people can have in this world (the AI is told the pronouns; the plural is for sentences like "attracted
// to women").
function gendersEditor(w: WorldDef) {
    return `<section class="mu-cw-sec"><h4>Genders</h4><p class="mu-muted">Everyone can have one of these (or none). Who people are attracted to is set per gender.</p>
        ${(w.genders ?? []).map((_x, k) => `<div class="mu-row mu-cw-inline">${txt('Name', `genders.${k}.name`, 'Woman')}${txt('Plural (for the AI)', `genders.${k}.plural`, 'women')}${txt('Pronouns', `genders.${k}.pronouns`, 'she/her')}
            <button class="mu-ghost mu-ibtn" data-act="cw-del" data-path="genders.${k}" title="Remove">${icon('x')}</button></div>`).join('') || '<p class="mu-muted">No genders: nobody has one, and attraction does nothing.</p>'}
        <button class="mu-ghost" data-act="cw-add" data-what="gender">${icon('plus')}<span>Add a gender</span></button></section>`;
}
function tabPeople(w: WorldDef) {
    return `<div class="mu-cw-grid">
        ${peopleEditor(w)}
        ${gendersEditor(w)}
        ${poolEditor(w)}
        ${addressEditor(w)}
        ${languageEditor(w)}
        ${routineEditor(w)}
    </div>`;
}
// An example person's own ways, edited with the shared panel (stored on the example; `attraction` in world.json).
SCOPES.cw = {
    get: (id) => { const e = CW.w?.cast.examples[Number(id)]; return e ? cleanPerson(e) : undefined; },
    set: (id, p) => setWays(CW.w?.cast.examples[Number(id)], p),
    genders: () => CW.w?.genders ?? [],
    romance: () => systemOn(CW.w, 'romance'),
    // a world's people carry their intimate profiles whatever a game's adult switch will say (it's marked adult)
    adult: () => true,
};
// (adult industry) a roster performer's ways, the same panel on `industry.roster`
SCOPES.cwr = {
    get: (id) => { const e = CW.w?.industry?.roster?.[Number(id)]; return e ? cleanPerson(e) : undefined; },
    set: (id, p) => setWays(CW.w?.industry?.roster?.[Number(id)], p),
    genders: () => CW.w?.genders ?? [],
    romance: () => systemOn(CW.w, 'romance'),
    adult: () => true,
};
// (night bars) a bar's drawn person's ways, the same panel; the id is the person's path (a job's or a track's night)
SCOPES.cwn = {
    get: (id) => { const e = /^occupations\.\d+\.(tracks\.[^.]+\.)?night\.people\.\d+$/.test(id) ? getPath(id) : undefined; return e && typeof e === 'object' ? cleanPerson(e) : undefined; },
    set: (id, p) => { if (/^occupations\.\d+\.(tracks\.[^.]+\.)?night\.people\.\d+$/.test(id)) setWays(getPath(id), p); },
    genders: () => CW.w?.genders ?? [],
    romance: () => systemOn(CW.w, 'romance'),
    adult: () => true,
};
function setWays(e: any, p: Parameters<typeof SCOPES.cw.set>[1]) {
    if (!e) return;
    for (const k of ['gender', 'attraction', 'attMode', 'pace', 'style', 'intimacy']) delete e[k];
    if (p?.gender) e.gender = p.gender;
    if (p?.att) e.attraction = p.att;
    if (p?.attMode) e.attMode = p.attMode;
    if (p?.pace) e.pace = p.pace;
    if (p?.style) e.style = p.style;
    if (p?.intimacy) e.intimacy = p.intimacy;
    // (adult) the intimate profile (and the panel's role and drive) only when the panel changed it: one never touched stays
    // exactly as the file has it
    if (canon(cleanIntimate(e.intimate)) !== canon(p?.intimate)) { if (p?.intimate) e.intimate = p.intimate; else delete e.intimate; }
    CW.dirty = true;
}

function tabLore(w: WorldDef) {
    return master('lore', 'lore', (l, k) => `<b>${esc((l.keys ?? []).join(', ') || `#${k + 1}`)}</b><small>${l.constant ? 'Always on' : ''}${l.id ? ` · ${esc(l.id)}` : ''}</small>`, i => {
        const p = `lore.${i}`; const l = w.lore[i];
        // `when` is either a condition written as text (as goals write them) or the older choices below; each is edited
        // its own way, and switching from one to the other starts empty
        const text = typeof l.when === 'string' || CW.sel.lwhen === p;
        return `${csv('Keywords (comma separated)', `${p}.keys`, 'The entry is used when one of these comes up in the chat.')}${chk('Always on', `${p}.constant`)}
            ${optTxt('Id (optional)', `${p}.id`, 'tk_lore_hotel', 'A name a private overlay can replace this entry by: its entry with the same id is used instead of this one. Keep it once games may use the overlay.')}
            <div class="mu-row2">${flag('Only with adult content on', `${p}.adult`, '', true)}${num('Priority (higher: kept first in a busy scene)', `${p}.priority`, 0)}</div>
            <h4>Only when… (optional: the entry switches on by itself when the world is like this)</h4>
            <label class="mu-field"><span>Written as</span><select data-input="cw-lwhen" data-path="${esc(p)}"><option value="" ${text ? '' : 'selected'}>Choices (weather, place, season…)</option><option value="text" ${text ? 'selected' : ''}>A condition, as goals write them</option></select></label>
            ${text ? cond('Only while', `${p}.when`, 'place: sb_crossing; period: evening; weekend: yes', 'The same conditions as goals and things to do. One that can\'t be read never holds.') : `<div class="mu-row2">${sel('Weather', `${p}.when.weather`, [['', 'Any'], ['Sunny', 'Sunny'], ['Fair', 'Fair'], ['Partly cloudy', 'Partly cloudy'], ['Cloudy', 'Cloudy'], ['Rain', 'Rain']])}${sel('Part of the day', `${p}.when.period`, [['', 'Any'], ...w.time.periods.map(x => [x.name, x.name] as [string, string])])}</div>
            <div class="mu-row2">${sel('Place', `${p}.when.place`, [['', 'Anywhere'], ...placeOpts(w)])}${sel('Days', `${p}.when.weekend`, [['', 'Any day'], ['true', 'Weekends'], ['false', 'Weekdays']], 'tri')}</div>
            <div class="mu-row2">${sel('Region (map)', `${p}.when.region`, [['', 'Anywhere'], ...w.maps.map(m => [m.id, m.name] as [string, string])])}${sel('Season', `${p}.when.season`, [['', 'Any'], ['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']])}</div>
            <div class="mu-row2">${num('Tension above (0 … 100)', `${p}.when.tensionAbove`)}${num('Chance each day (0 … 1)', `${p}.when.chance`, 0, 0.05)}</div>
            <div class="mu-row2">${num('Public mood above (−100 … 100)', `${p}.when.moodAbove`, -100)}${num('Public mood below', `${p}.when.moodBelow`, -100)}</div>
            <div class="mu-row2">${num('From day', `${p}.when.fromDay`, 1)}${num('Until day', `${p}.when.toDay`, 1)}</div>`}
            ${chk('It is a rumor', `${p}.rumor`, 'Instead of telling the AI, people pass it around (from two people in its region, when the conditions hold); you may overhear it.')}
            ${l.rumor || l.about || l.secret ? `<div class="mu-row2">${sel('Who it is about (they never hear it)', `${p}.about`, withCur([['', '(nobody in particular)'], ...peopleOpts(w)], l.about), 'opt')}${flag('A secret', `${p}.secret`, 'Their close friends don\'t pass it on.')}</div>` : ''}
            ${area('Content', `${p}.content`, 8)}`;
    }, 'lore', 'No entries yet.') + `<p class="mu-muted">These entries, the setting and every place become the world's lorebook when a game starts.</p>`;
}

const AN_POS: [string, string][] = [['1', 'In the chat, at a depth'], ['0', 'After the story string'], ['2', 'Before the story string']];
function tabBooks(w: WorldDef) {
    const on = w.lorebooks ?? [];
    const books = lorebooks().sort((a, b) => Number(on.includes(b)) - Number(on.includes(a)) || a.localeCompare(b));
    return `<div class="mu-cw-grid">
        <section class="mu-cw-sec"><h4>Lorebooks of this world · ${on.length}</h4>
            <p class="mu-muted">SillyTavern lorebooks this world uses, like lorebooks linked to the game's group: they are switched on while you play one of its games (besides the lorebook Mundi writes from the Lore tab).</p>
            <div class="mu-wc-books">${books.map(n => `<label class="mu-check mu-wc-book ${on.includes(n) ? 'is-on' : ''}"><input type="checkbox" data-act="cw-book" data-name="${esc(n)}" ${on.includes(n) ? 'checked' : ''}><span data-notr>${esc(n)}</span></label>`).join('') || '<p class="mu-muted">You have no lorebooks yet.</p>'}</div></section>
        <section class="mu-cw-sec"><h4>Author's Note</h4>
            ${area('Every new game of this world starts with this note (you can change it in each save later, in the globe).', 'note.text', 6, 'Tone, pacing, what to focus on.')}
            <div class="mu-row2">${num('Every how many messages', 'note.interval', 0)}${num('Depth', 'note.depth', 0)}</div>
            ${sel('Position', 'note.position', AN_POS, 'num')}</section>
    </div>`;
}

/* ---------- random fill (jobs, routines, where people live and work) ---------- */

const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T>(l: T[]): T | undefined => l[Math.floor(Math.random() * l.length)];
function randomRoutine(w: WorldDef): string {
    const id = `random${Object.keys(w.cast.routineTemplates).length + 1}`;
    const start = rnd(6, 11), end = Math.min(20, start + rnd(6, 9)), night = rnd(21, 23);
    w.cast.routineTemplates[id] = {
        weekday: [[0, 'home'], [start, 'work'], [end, 'leisure'], [night, 'home']],
        weekend: [[0, 'home'], [rnd(9, 12), 'leisure'], [rnd(15, 18), 'leisure'], [rnd(21, 23), 'home']],
    };
    return id;
}
function randomizeJob(w: WorldDef, o: WorldDef['occupations'][number]) {
    const hours = pick<[number, number]>([[7, 19], [8, 18], [9, 17], [10, 22], [6, 14], [14, 23]])!;
    o.hours = hours; o.shift = rnd(4, 8);
    const work = w.places.filter(p => !p.link && (p.tags ?? []).includes('work'));
    if (!o.place && work.length) o.place = pick(work)!.id;
    let pay = rnd(12, 30);
    o.ranks = o.ranks.map(r => { const x = { ...r, pay }; pay += rnd(4, 10); return x; });
    o.promote = o.ranks.slice(0, -1).map((_r, k) => rnd(3, 6) * (k + 1));
    const opts = traitOptions(w);
    o.likes = [...new Set([pick(opts), pick(opts)].filter(Boolean) as string[])];
}
function randomizePerson(w: WorldDef, e: WorldDef['cast']['examples'][number]) {
    e.occupation = Math.random() < 0.85 ? pick(w.occupations)?.id ?? null : null;
    e.home = pick(w.homes.zones)?.id ?? e.home;
    const tpls = Object.keys(w.cast.routineTemplates);
    e.routine = pick(tpls) ?? randomRoutine(w);
    const leisure = w.places.filter(p => !p.link && (p.tags ?? []).some(t => ['leisure', 'food', 'shop'].includes(t))).map(p => p.id);
    e.leisure = [...new Set([pick(leisure), pick(leisure), pick(leisure)].filter(Boolean) as string[])];
}

/* ---------- the screen ---------- */

// A new world: its style (what the game is like), then where it starts from: a ready world (a preset) to change, or nothing.
// Life-Sim / RPG / Custom, as three cards.
const modeCards = (on: GameMode, act: string) => `<div class="mu-heropick is-start mu-modes">${GAME_MODES.map(m => `<button class="mu-herocard ${m.id === on ? 'is-on' : ''} ${m.soon ? 'is-soon' : ''}" data-act="${esc(act)}" data-v="${esc(m.id)}" ${m.soon ? 'aria-disabled="true"' : ''}><b>${m.name}${m.soon ? ' <em class="mu-soon-tag">Soon</em>' : ''}</b><p>${m.desc}</p></button>`).join('')}</div>`;
const presetsOf = (style: string, scenario = false) => worlds().filter(w => !worldLocked(w) && isScenario(w) === scenario && (scenario || styleOf(w) === style)).sort((a, b) => Number(isCustom(a.id)) - Number(isCustom(b.id)));
function startPage(): string {
    const s = CW.start!;
    const st = STYLES.find(x => x.id === s.style) ?? STYLES[0];
    const presets = presetsOf(st.id, !!s.scenario);
    const base = getWorld(s.base);
    return `<div class="mu-settings mu-cw-new">
        <div class="mu-subhead"><button data-act="cw-start-cancel" data-sfx="back">← Back</button><h2>${s.scenario ? 'New Home' : 'New world'}</h2></div>
        <div class="mu-cw-new-body mu-panel"><div class="mu-cw-new-grid"><section class="mu-cw-new-a">
            <!-- world or scenario: already chosen on the New game screen -->
            <label class="mu-field mu-cw-new-name ${CW.nameMiss ? 'is-missing' : ''}"><span>Name of your ${s.scenario ? 'Home' : 'world'}</span><input data-input="cw-start-name" data-focus="cwname" value="${esc(s.name)}" placeholder="${s.scenario ? 'My Home' : 'My world'}">${CW.nameMiss ? `<small class="mu-miss-note">Give your ${s.scenario ? 'Home' : 'world'} a name first.</small>` : ''}</label>
            <h3>Style</h3>
            <p class="mu-muted">Every style has the same parts (needs, a device to talk to people, trades, homes, people with routines), dressed for its time. The style decides how they look and what they are called.</p>
            <div class="mu-styles">${STYLES.map(x => `<button class="mu-style ${x.id === st.id ? 'is-on' : ''} ${x.ready ? '' : 'is-soon'}" data-act="cw-start-style" data-id="${esc(x.id)}" ${x.ready ? '' : 'aria-disabled="true"'}>
                <b>${x.name}</b><small>${x.ready ? x.tagline : x.soon ?? 'Coming later.'}</small></button>`).join('')}</div>
            <section class="mu-panel mu-style-info"><h4>What this style brings</h4><ul>${st.changes.map(c => `<li>${c}</li>`).join('')}</ul></section></section>
            <section class="mu-cw-new-b">${s.scenario ? '<p class="mu-muted">A Home is always Life-Sim (realistic or fantasy), made for role-play: no work, money or courses.</p>' : `<h3>Game mode</h3>
            <p class="mu-muted">What the game is about. Any style works with any mode.</p>
            ${modeCards(s.game, 'cw-start-game')}`}
            <h3>Start from</h3>
            <p class="mu-muted">A preset is a ready world: you get a copy of it to change as you like (the original stays as it is).</p>
            <div class="mu-cards">${presets.map(w => `<button class="mu-worldcard ${s.mode === 'copy' && s.base === w.id ? 'is-on' : ''}" data-act="cw-start-preset" data-id="${esc(w.id)}">
                    <span class="mu-worldart" style="${w.cover ? `background-image:url('${worldFile(w, w.cover)}')` : ''}">${slidesHtml(w)}<span class="mu-style-tags"><em class="mu-style-tag is-${esc(styleOf(w))}">${esc(STYLES.find(x => x.id === styleOf(w))?.name ?? st.name)}</em>${toneTag(w)}</span></span>
                    <b data-notr>${esc(inWorld(w, w.name))}</b><small>${isCustom(w.id) ? 'Made by you' : 'Ready world'}</small><p data-notr>${esc(shortDesc(inWorld(w, w.description)))}</p></button>`).join('')}
                <div class="mu-cw-startnew"><button class="mu-worldcard is-new ${s.mode === 'empty' ? 'is-on' : ''}" data-act="cw-start-empty"><span class="mu-worldart">${icon('map')}</span><b>Start from nothing</b><small>Only the ${esc(st.name)} rules</small><p>Needs, things to do, the device and the character sheet of this style; you draw the maps, places and people.</p></button>
                <button class="mu-worldcard is-new is-later" aria-disabled="true"><span class="mu-worldart">${icon('book')}</span><b>From lorebooks</b><small>Coming soon</small><p>Your AI reads lorebooks you choose and builds the world from them.</p></button></div></div></section></div>
            <div class="mu-row mu-cw-new-go"><span class="mu-muted">${s.mode === 'copy' ? `A copy of ${esc(base?.name ?? '')}` : `An empty ${esc(st.name)} world`}</span>
                <button class="mu-primary mu-big ${s.name.trim() ? '' : 'is-dim'}" data-act="cw-start-go" ${base ? '' : 'aria-disabled="true"'}>${s.scenario ? 'Create the Home' : 'Create the world'} ▶</button></div>
        </div></div>`;
}

export function creatorHtml(): string {
    if (CW.start && !CW.w) return startPage();
    const w = CW.w; if (!w) return '';
    const body = CW.tab === 'general' ? tabGeneral(w) : CW.tab === 'features' ? tabFeatures(w) : CW.tab === 'needs' ? tabNeeds(w) : CW.tab === 'maps' ? (isScenario(w) ? houseMapsHtml(w) : mapEditorHtml(w))
        : CW.tab === 'homes' ? tabHomes(w) : CW.tab === 'actions' ? tabActions(w) : CW.tab === 'jobs' ? tabJobs(w) : CW.tab === 'photo' ? tabPhoto(w) : CW.tab === 'industry' ? tabIndustry(w) : CW.tab === 'goals' ? tabGoals(w) : CW.tab === 'business' ? tabBusiness(w) : CW.tab === 'courses' ? tabCourses(w) : CW.tab === 'shop' ? tabShop(w) : CW.tab === 'collection' ? tabCollection(w) : CW.tab === 'words' ? tabWords(w) : CW.tab === 'character' ? tabCharacter(w) : CW.tab === 'rpg' ? tabRpg(w) : CW.tab === 'customs' ? tabCustoms(w) : CW.tab === 'realm' ? tabRealm(w) : CW.tab === 'economy' ? tabEconomy(w)
        : CW.tab === 'people' ? tabPeople(w) : CW.tab === 'books' ? tabBooks(w) : tabLore(w);
    const head = CW.view ? (isScenario(w) ? 'The Home' : 'The world') : isScenario(w) ? 'Home creator' : 'World creator';
    return `<div class="mu-settings mu-creator-ed ${CW.view ? 'is-view' : ''}">
        <div class="mu-subhead"><button data-act="cw-close" data-sfx="back">← Back</button><h2>${head}</h2><small data-notr>${esc(w.name)}${CW.dirty ? ' •' : ''}</small>
            ${CW.view ? `<span class="mu-cw-viewnote">${icon('lock')}<span>${isScenario(w) ? 'View only: the Home as it is made. What this game chose for itself (its rules, who lives where) is in This Home.' : 'View only: the world as it is made. What this game chose for itself (difficulty, work, relationships, who lives where) is in This world.'}</span></span>` : ''}
</div>
        <div class="mu-settings-layout mu-cw-layout">
            <nav class="mu-tabs">${TABS.filter(([id]) => !(RPG_LOCKED && id === 'rpg')).filter(([id]) => CW.allTabs || !isScenario(W()) || !SCENARIO_HIDES.includes(id)).filter(([id]) => id !== 'business' || systemOn(W(), 'business') || CW.tab === 'business').filter(([id]) => id !== 'photo' || systemOn(W(), 'photography') || !!W().photo || CW.tab === 'photo').filter(([id]) => id !== 'industry' || industryHere(W()) || CW.tab === 'industry').map(([id, l]) => `<button class="${CW.tab === id ? 'is-on' : ''}" data-act="cw-tab" data-tab="${esc(id)}">${l}</button>`).join('')}</nav>
            <div class="mu-settings-body mu-panel ${CW.tab === 'maps' ? 'is-maps' : ''}" data-keep="cw-body">${body}</div>
        </div>
        ${CW.view ? '' : `<div class="mu-row mu-cw-new-go mu-cw-foot">
            ${CW.confirmDel ? `<span class="mu-warn">Delete "${esc(w.name)}"? This cannot be undone.</span><button data-act="cw-delete-no">Cancel</button><button class="mu-danger" data-act="cw-delete-yes">${icon('trash')}<span>Delete</span></button>`
            : `<button class="mu-danger" data-act="cw-delete" title="Delete this ${isScenario(w) ? 'Home' : 'world'}">${icon('trash')}<span>Delete</span></button>
               <button class="mu-ghost" data-act="cw-dup" title="Make a copy of it">${icon('copy')}<span>Duplicate</span></button>
               <button class="mu-ghost" data-act="cw-export" title="Export to a file">${icon('upload')}<span>Export</span></button>
               <span class="mu-grow"></span>${CW.dirty ? '<span class="mu-muted">Not saved</span>' : ''}
               <button class="mu-primary mu-big" data-act="cw-save" ${CW.saving ? 'disabled' : ''}>${icon('save')}<span>${CW.saving ? 'Saving…' : 'Save'}</span></button>`}</div>`}
        ${CW.leaveAsk ? leaveHtml('cw') : ''}</div>`;
}

/* ---------- opening ---------- */

let backTo = 'newgame';
export function openCreatorNew(style = 'modern', scenario = false) {
    if (!STYLES.find(x => x.id === style)?.ready) style = 'modern';
    backTo = state.view; CW.w = null; CW.view = false; CW.confirmDel = false; CW.leaveAsk = false; CW.dirty = false;
    CW.nameMiss = false; CW.start = { name: '', style, base: presetsOf(style, scenario)[0]?.id ?? 'modern', mode: 'copy', game: 'lifesim', scenario };
    state.view = 'creator' as any; notify();
}
export function openCreatorEdit(id: string) {
    const w = getWorld(id); if (!w) return;
    backTo = state.view; CW.w = structuredClone(w); CW.w.base = w.base; CW.tab = 'general'; CW.view = false; CW.dirty = false; CW.confirmDel = false; CW.leaveAsk = false; CW.start = null;
    state.view = 'creator' as any; notify();
}
// The world a game plays, to look through from the game (This world): every tab and field of the creator, in the
// player's language, and nothing can change. A built-in world opens as well as one of your own.
export function openCreatorView(id: string, tab: Tab = 'general') {
    const w = getWorld(id); if (!w) return;
    backTo = state.view; CW.w = worldInLang(w); CW.w.base = w.base; CW.w.i18n = w.i18n;
    CW.tab = TABS.some(([t]) => t === tab) ? tab : 'general'; CW.view = true; CW.dirty = false; CW.confirmDel = false; CW.leaveAsk = false; CW.start = null;
    Object.assign(ME, { map: '', mode: 'move', pin: '', home: '', bgPick: false }); PE.sel = ''; PE.floor = '';
    state.view = 'creator' as any; notify();
}
// In the view, these only move around (a tab, an item of a list, a track, a map, a floor); every other action and
// field of the creator is refused (viewRefuses, called for each click and input) and drawn disabled (lockView),
// and setPath writes nothing. A button that only edits (add, remove, a picture…) is hidden instead.
const VIEW_ACTS = new Set(['cw-close', 'cw-tab', 'cw-pick', 'cw-fold', 'cw-routine', 'cw-wev', 'cw-track', 'cw-table', 'cw-climate', 'cw-tinfo', 'me-map', 'me-zoom', 'pe-view', 'pe-floor', 'pe-pick', 'pp-int-open']);
const VIEW_INPUTS = new Set(['cw-words-q', 'cw-alltabs', 'cw-briefkind']);
const EDIT_ONLY = /^(cw-(add|del|move|crel|pquick-go|photo-off|industry-off|fx-add|ti-add|ti-del|ti-reset|hire-del|qa-add|rnd-.+|cover.*|kind-img.*|homes-map|rpg-.+)|me-(add-.+|del-.+|new-zone|bg-.+|map-img.*|map-lib|mode)|pe-(floor-.+|room-off)|pp-sug.*|pp-suggest)$/;
export function viewRefuses(el: HTMLElement): boolean {
    if (!CW.view || state.view !== ('creator' as any) || !el.closest('.mu-creator-ed')) return false;
    const act = el.dataset.act, input = el.dataset.input;
    return act ? !VIEW_ACTS.has(act) : input ? !VIEW_INPUTS.has(input) : false;
}
export function lockView(root: ParentNode) {
    if (!CW.view || state.view !== ('creator' as any)) return;
    root.querySelectorAll<HTMLInputElement>('.mu-creator-ed .mu-settings-body :is(input, select, textarea, button)').forEach(el => {
        const act = el.dataset.act, input = el.dataset.input;
        if (act ? VIEW_ACTS.has(act) : input ? VIEW_INPUTS.has(input) : el.tagName === 'BUTTON') return;
        if (act && EDIT_ONLY.test(act)) el.classList.add('mu-viewhide'); else el.disabled = true;
    });
}
// Leaving with changes not saved: save them, leave without them, or stay.
export const leaveHtml = (k: string) => `<div class="mu-dlg-veil" data-act="${k}-leave-stay"><div class="mu-dlg mu-panel mu-leave" role="dialog" data-act="lib-stay">
    <h3>Unsaved changes</h3><p>You have changes that are not saved. Leave anyway?</p>
    <div class="mu-row mu-dlg-btns"><button data-act="${k}-leave-stay">Stay</button><button class="mu-danger" data-act="${k}-leave-go">Leave without saving</button><button class="mu-primary" data-act="${k}-leave-save">${icon('save')}<span>Save and leave</span></button></div></div></div>`;
function close() { CW.leaveAsk = false; CW.confirmDel = false; CW.dirty = false; CW.w = null; CW.start = null; CW.view = false; state.view = (backTo === 'creator' ? 'newgame' : backTo) as any; notify(); }

const NEW: Record<string, () => [string, any]> = {
    rattr: () => ['rpg.attributes', { id: newId('attr'), name: 'New attribute', short: 'NEW' }],
    rskill: () => ['rpg.skills', { id: newId('skill'), name: 'New skill', attr: W().rpg?.attributes[0]?.id ?? 'str' }],
    rclass: () => ['rpg.classes', { id: newId('class'), name: 'New class', hit: 8, key: W().rpg?.attributes[0]?.id ?? 'str', skills: [], subAt: 3, subclasses: [] }],
    rschool: () => ['rpg.schools', { id: newId('school'), name: 'New school' }],
    rspell: () => ['rpg.spells', { id: newId('spell'), name: 'New spell', school: W().rpg?.schools[0]?.id ?? '', level: 1, cost: 1, desc: '', effect: { kind: 'scene' } }],
    rtitle: () => ['rpg.titles', { id: newId('title'), name: 'the New', desc: '', when: { level: 5 } }],
    good: () => ['goods', { id: newId('good'), name: 'New good', icon: '📦', price: 10, kind: 'goods' }],
    crop: () => ['crops', { id: newId('crop'), name: 'New crop', icon: '🌱', days: 3, seed: 3, good: W().goods?.[0]?.id ?? '', yield: 3 }],
    biz: () => ['businesses', { id: newId('biz'), name: 'New business', icon: '🏪', cost: 300, profit: 15, staff: 2, tags: ['shop'] }],
    sky: () => ['skies.events', { id: newId('sky'), name: 'New event', every: 30, days: 1, effect: 'omen' }],
    hazard: () => ['skies.hazards', { id: newId('hz'), name: 'New hazard', climate: 'temperate', chance: 0.1 }],
    god: () => ['realm.pantheon', { id: newId('god'), name: 'New god', domain: '' }],
    faction: () => ['factions', { id: newId('fac'), name: 'New faction', kind: 'guild', ranks: ['Member', 'Officer', 'Leader'], quota: 1 }],
    inst: () => ['institutions', { id: newId('school'), name: 'New school', place: W().places.find(p => !p.link)?.id ?? '', ranks: ['Student', 'Prefect', 'Teacher', 'Head'], tuition: 10, examEvery: 7 }],
    rtal: () => ['rpg.talents', { id: newId('talent'), name: 'New talent', tier: 1, effect: { kind: 'hp', amount: 5 } }],
    festival: () => ['festivals', { id: newId('fest'), name: 'New festival', season: 'spring', day: 1, days: 1, mood: 15 }],
    cevent: () => ['cityEvents', { id: newId('event'), name: 'New event', icon: '🎉', place: W().places.find(p => !p.link)?.id ?? '', weekday: 5, every: 1, from: 18, hours: 3, mood: 12 }],
    hobby: () => ['hobbies', { id: newId('hobby'), name: 'New hobby', icon: '⭐', actions: [] }],
    recipe: () => ['recipes', { id: newId('recipe'), name: 'New recipe', needs: {}, makes: W().goods?.[0]?.id ?? '' }],
    tower: () => ['towers', { id: newId('tower'), name: 'New tower', place: W().places.find(p => !p.link)?.id ?? '', floors: 20 }],
    blade: () => ['blades', { id: newId('blade'), name: 'New blade', personality: '', likes: 'fights', bonus: 1 }],
    pet: () => ['pets', { id: newId('pet'), name: 'New animal', icon: '🐾', price: 50, mood: 3 }],
    rfoe: () => ['rpg.bestiary', { id: newId('foe'), name: 'New foe', level: 1, hp: 10, ac: 12, atk: 3, dice: 1, sides: 6, bonus: 1, row: 'front', tags: ['road'], desc: '' }],
    item: () => ['catalogs.shop', { id: newId('item'), name: 'New item', desc: '', icon: '🎁', price: 100 }],
    chall: () => ['collection.halls', { id: newId('hall'), name: 'New hall', groups: [{ id: newId('group'), name: 'New group' }] }],
    // (a slot of the hall the list shows, else the first; its id starts as Tokyo's do for that hall: mem_ for the record)
    cslot: () => { const w = W(), hs = w.collection?.halls ?? [], h = hs.find(x => x.id === CW.sel.cslotHall) ?? hs[0]; return ['collection.slots', { id: newId(h?.record ? 'mem' : (h?.id ?? 'slot')), hall: h?.id ?? '', group: h?.groups[0]?.id ?? '', name: 'New slot', ...(h?.record ? { when: '' } : {}) }]; },
    // (museum) an upgrade: bought once, nothing more until it's given a wing or a use
    mup: () => ['collection.museum.upgrades', { id: newId('up'), name: 'New upgrade', price: 100000 }],
    // (nature) a dig: at the first place, in autumn, with its things to do still to pick
    cdig: () => ['collection.digs', { id: newId('dig'), name: 'New dig', place: W().places.find(p => !p.link)?.id ?? '', actions: [], season: 'season: autumn' }],
    // (photography) a client, a brief (for the first client, at the first place; of the kind the list shows), a photobook, a studio
    pclient: () => ['photo.clients', { id: newId('cl'), name: 'New client', kind: 'magazine', contact: 'job' }],
    pbrief: () => { const w = W(), k = CW.sel.briefKind; return ['photo.briefs', { id: newId('br'), client: w.photo?.clients[0]?.id ?? '', name: 'New brief', text: '', board: k === 'small' ? 'small' : 'full', kind: PHOTO_KINDS.includes(k) ? k : 'magazine', places: [realPlaces(w)[0]?.id ?? ANY_STUDIO], pay: 100 }]; },
    pbook: () => ['photo.books', { id: newId('pb'), name: 'New photobook', kind: 'city', briefs: 4, pay: 10000 }],
    studio: () => { const w = W(), kind = Object.entries(w.homes.kinds).find(([, k]) => k.work)?.[0] ?? 'photostudio'; return ['homes.studios', { id: newId('hz_ps'), name: 'New photo studio', map: w.maps[0]?.id ?? '', kind, rent: 100, spots: [[50, 50]] }]; },
    // (adult industry) a genre, a label, a set (at the first place: one with neither is dropped), a performer on the roster
    igenre: () => ['industry.genres', { id: newId('genre'), name: 'New genre' }],
    ilabel: () => ['industry.labels', { id: newId('label'), name: 'New label', tier: 1 }],
    iset: () => ['industry.sets', { id: newId('set'), name: 'New set', place: realPlaces(W())[0]?.id ?? '' }],
    iperson: () => ['industry.roster', { id: newId('rs'), name: 'New performer', age: 25, occupation: W().industry?.job, rank: 0, description: '', personality: '', first_mes: '' }],
    fixture: () => ['homes.fixtures', { id: newId('fx'), name: 'New fixture', desc: '', icon: '🛋️', price: 1000 }],
    breakable: () => ['homes.breakables', { id: newId('thing'), name: 'the new thing', blocks: [] }],
    course: () => ['catalogs.courses', { id: newId('course'), name: 'New course', area: 'General', days: 3, cost: 100, grants: [], icon: '📚', desc: '' }],
    expense: () => ['homes.expenses', { id: newId('expense'), name: 'New expense', icon: 'wallet', blocks: [] }],
    need: () => ['statuses', { id: newId('need'), name: 'New need', icon: '⭐', color: '#4fb0ff', start: 80, max: 100, hud: true, decay: { amount: 1, everyMinutes: 60, awakeOnly: true } }],
    action: () => ['actions', { id: newId('act'), name: 'Thing', label: 'Do something', icon: '✨', cost: 0, minutes: 30, tags: ['leisure'], effects: {} }],
    job: () => ['occupations', { id: newId('job'), name: 'New job', place: W().places.find(p => !p.link)?.id ?? '', shift: 6, hours: [8, 18], cost: { energy: 25 }, ranks: [{ name: 'Junior', pay: 15 }, { name: 'Senior', pay: 22 }], promote: [6], likes: [], needs: [] }],
    zone: () => ['homes.zones', { id: newId('zone'), name: 'New area', map: W().maps[0]?.id ?? '', kind: Object.keys(W().homes.kinds)[0] ?? 'apartment', rent: 300, desc: '', spots: [] }],
    origin: () => ['catalogs.origins', { id: newId('origin'), name: 'New origin', desc: '', money: 1000, knows: 0 }],
    gender: () => ['genders', { id: newId('gender'), name: 'New gender', plural: '', pronouns: '' }],
    person: () => ['cast.examples', { name: 'New person', age: 25, occupation: null, home: W().homes.zones[0]?.id ?? '', routine: Object.keys(W().cast.routineTemplates)[0] ?? '', leisure: [], description: '', first_mes: '', personality: '' }],
    lore: () => ['lore', { keys: [], content: '', constant: false }],
    period: () => ['time.periods', { id: newId('p'), name: 'New period', from: 720 }],
    look: () => ['sheet.appearance', { id: newId('look'), label: 'New trait', options: [] }],
    trait: () => ['sheet.traits', { id: newId('trait'), label: 'New group', max: 2, options: [] }],
    skill: () => ['skills', { id: newId('skill'), name: 'New skill', icon: '🎯' }],
    goal: () => ['goals.add', { id: newId('goal'), name: 'New goal', icon: '⭐', category: 'social', desc: '', steps: [{ name: 'Step 1', when: '' }], perk: { name: 'New perk', desc: '', effects: [{ kind: 'learn', value: 0.1 }] } }],
    story: () => ['stories', { id: newId('st'), place: W().places.find(p => !p.link)?.id ?? '', setup: '', choices: [{ label: 'Choice A', text: '' }, { label: 'Choice B', text: '' }] }],
    keepsake: () => ['keepsakes', { id: newId('ks'), name: 'New keepsake', icon: '🎁', kind: 'charm' }],
    start: () => ['starts', { id: newId('start'), name: 'New start', premise: '', home: W().homes.zones[0]?.id ?? '', money: W().starts?.[0]?.money ?? 1000 }],
    venture: () => ['ventures', { id: newId('vn'), track: 'cafe', name: 'New venture', tiers: [{ id: newId('tier'), name: 'Open', ceiling: 50 }] }],
    reward: () => ['rewards.add', { id: newId('reward'), name: 'New reward', icon: '🎁', desc: '', price: 200, kind: 'boost', effects: [{ kind: 'roll', value: 1 }], days: 1, limit: { per: 'day' } }],
};
const listKey: Record<string, string> = { 'collection.halls': 'chall', 'collection.slots': 'cslot', 'collection.museum.upgrades': 'mup', 'collection.digs': 'cdig', 'rpg.attributes': 'rattr', 'rpg.skills': 'rskill', 'rpg.classes': 'rclass', 'rpg.schools': 'rschool', 'rpg.spells': 'rspell', 'rpg.titles': 'rtitle', 'rpg.bestiary': 'rfoe', festivals: 'festival', cityEvents: 'cevent', hobbies: 'hobby', pets: 'pet', 'realm.pantheon': 'god', factions: 'faction', institutions: 'inst', 'rpg.talents': 'rtal', goods: 'good', recipes: 'recipe', towers: 'tower', blades: 'blade', crops: 'crop', businesses: 'biz', 'skies.events': 'sky', 'skies.hazards': 'hazard', 'catalogs.shop': 'shop', 'homes.fixtures': 'fixtures', 'photo.clients': 'photo-clients', 'photo.briefs': 'photo-briefs', 'photo.books': 'photo-books', 'homes.studios': 'studios', 'industry.genres': 'igenre', 'industry.labels': 'ilabel', 'industry.sets': 'iset', 'industry.roster': 'iroster', 'homes.breakables': 'breakables', 'catalogs.courses': 'courses', 'homes.expenses': 'expenses', statuses: 'needs', actions: 'actions', occupations: 'jobs', 'homes.zones': 'zones', 'catalogs.origins': 'origins', 'cast.examples': 'people', lore: 'lore', 'goals.add': 'goal', 'rewards.add': 'reward', skills: 'skill', stories: 'story', keepsakes: 'keep', starts: 'start', ventures: 'venture' };

Object.assign(ACT, {
    'cw-rpg-preset': (el) => { W().rpg = structuredClone(el.dataset.v === 'modern' ? MODERN_RPG : el.dataset.v === 'powers' ? POWERS_RPG : MEDIEVAL_RPG); CW.dirty = true; notify(); },
    'cw-rpg-empty': () => { W().rpg = { attributes: [], hpAttr: '', skills: [], classes: [], xp: [100, 300, 600, 1000, 1500, 2100, 2800, 3600, 4500, 5500, 6600], schools: [], spells: [], titles: [] }; CW.dirty = true; notify(); },
});
Object.assign(ACT, {
    'cw-start-style': (el) => {
        const st = STYLES.find(x => x.id === el.dataset.id); if (!st?.ready || !CW.start) return;
        const p = presetsOf(st.id, !!CW.start.scenario)[0] ?? presetsOf(st.id)[0]; if (!p) return;
        Object.assign(CW.start, { style: st.id, base: p.id, mode: 'copy' }); setWorldDicts(p.id, p.i18n ?? {}); notify();
    },
    'cw-start-preset': (el) => { const w = getWorld(el.dataset.id!); if (!w || !CW.start) return; Object.assign(CW.start, { base: w.id, mode: 'copy' }); setWorldDicts(w.id, w.i18n ?? {}); notify(); },
    'cw-start-type': (el) => { const s = CW.start; if (!s) return; s.scenario = !!el.dataset.v; s.base = presetsOf(s.style, s.scenario)[0]?.id ?? s.base; s.mode = 'copy'; notify(); },
    'cw-start-game': (el) => { if (!CW.start || GAME_MODES.find(m => m.id === el.dataset.v)?.soon) return; CW.start.game = el.dataset.v as GameMode; notify(); },
    'cw-mode': (el) => { const w = CW.w; if (!w || GAME_MODES.find(m => m.id === el.dataset.v)?.soon) return; w.mode = el.dataset.v as GameMode; CW.dirty = true; notify(); },
    'cw-start-empty': () => { if (!CW.start) return; CW.start.mode = 'empty'; CW.start.base = presetsOf(CW.start.style, !!CW.start.scenario).find(w => !isCustom(w.id))?.id ?? CW.start.base; notify(); },
    'cw-start-cancel': () => close(),
    'cw-start-go': async () => {
        const s = CW.start!;
        // no name yet: point at the name field instead of doing nothing
        if (!s.name.trim()) { CW.nameMiss = true; notify(); setTimeout(() => { const i = document.querySelector<HTMLInputElement>('[data-input="cw-start-name"]'); i?.focus(); i?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 30); return; }
        try {
            CW.w = await busy('Creating the world', () => newWorldFrom(s.base, s.mode, s.name));
            CW.w.mode = s.scenario ? 'lifesim' : s.game;
            if (s.scenario && !CW.w.scenario) CW.w.scenario = { premise: '' };
            CW.start = null; CW.tab = 'general'; CW.dirty = true; CW.confirmDel = false;
            await saveDraft();
        } catch (e: any) { toast(String(e?.message ?? e), 'error'); }
        notify();
    },
    'cw-dup': async () => {
        const w = CW.w; if (!w) return;
        if (CW.dirty) { toast('Save your changes first, then duplicate.', 'warn'); return; }
        try {
            const copy = await busy('Duplicating', () => newWorldFrom(w.id, 'copy', `${w.name} (copy)`));
            copy.mode = w.mode; copy.madeFor = w.madeFor;
            await saveWorld(forSaving(copy));
            CW.w = copy; CW.tab = 'general'; CW.dirty = false; CW.confirmDel = false;
            toast(`"${copy.name}" created. You are editing the copy now.`, 'success');
        } catch (e: any) { toast(String(e?.message ?? e), 'error'); }
        notify();
    },
    'cw-close': () => { if (CW.dirty) { CW.leaveAsk = true; notify(); return; } close(); },
    'cw-leave-stay': (el, e) => { if (e && el.classList.contains('mu-dlg-veil') && e.target !== el) return; CW.leaveAsk = false; notify(); },
    'cw-leave-go': () => { CW.dirty = false; close(); },
    'cw-leave-save': async () => { CW.leaveAsk = false; await saveDraft(); if (!CW.dirty) close(); else notify(); },
    'cw-tab': (el) => { CW.tab = el.dataset.tab as Tab; notify(); },
    'cw-pick': (el) => { if (el.dataset.k === 'venture') OPEN.clear(); CW.sel[el.dataset.k!] = Number(el.dataset.i); notify(); },
    'cw-routine': (el) => { CW.sel.routine = el.dataset.id; notify(); },
    // (the collection) the record's missing slots from the world's own data, and its halls if it has none; nothing changed
    'cw-coll-quick': () => {
        const w = W(); if (CW.view) return;
        const m = missingFromRecord(w);
        const c = (w.collection ??= { halls: [], slots: [] });
        c.halls.push(...m.halls); c.slots.push(...m.slots);
        if (!m.halls.length && !m.slots.length) return;
        CW.dirty = true; toast(`Added ${m.slots.length} slots${m.halls.length ? ` and ${m.halls.length} halls` : ''} to the record.`, 'success'); notify();
    },
    'cw-add': (el) => {
        const what = el.dataset.what!; const w = W();
        if (what === 'rank') { (getPath(el.dataset.path!) as any[]).push({ name: 'New rank', pay: 20 }); CW.dirty = true; notify(); return; }
        if (what === 'etie' || what === 'efeel') {
            const e = w.cast.examples[Number(el.dataset.i)]; const other = w.cast.examples.find(x => x.name !== e?.name); if (!e || !other) return;
            if (what === 'etie') (e.ties ??= []).push({ to: other.name, type: 'sibling' }); else (e.feelings ??= []).push({ to: other.name, f: 'friend' });
            CW.dirty = true; notify(); return;
        }
        if (what === 'rsub') { (getPath(el.dataset.path!) as any[]).push({ id: newId('sub'), name: 'New subclass', desc: '' }); CW.dirty = true; notify(); return; }
        if (what === 'boption') { (getPath(el.dataset.path!) as any[]).push({ id: newId('path'), name: 'New path', ranks: [{ name: 'New rank', pay: 30 }] }); CW.dirty = true; notify(); return; }
        if (what === 'branch') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            const at = list.length ? Math.max(...list.map((b: any) => b.at)) + 3 : 3;
            list.push({ at, options: [{ id: newId('path'), name: 'Path A', ranks: [{ name: 'New rank', pay: 30 }] }, { id: newId('path'), name: 'Path B', ranks: [{ name: 'New rank', pay: 30 }] }] });
            CW.dirty = true; notify(); return;
        }
        if (what === 'step') { (getPath(el.dataset.path!) as any[]).push([12, 'leisure']); CW.dirty = true; notify(); return; }
        if (what === 'dprompt' || what === 'dphoto') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            const used = new Set(list.map((x: any) => x?.q));
            list.push(what === 'dprompt' ? { q: DATING_PROMPTS.find(q => !used.has(q)) ?? DATING_PROMPTS[0], a: '' } : { place: list[list.length - 1]?.place ?? placeOpts(w)[0]?.[0] ?? '' });
            CW.dirty = true; notify(); return;
        }
        if (what === 'cskill') {
            const c = ((w.catalogs as any).courses ?? [])[Number(el.dataset.i)]; if (!c) return;
            const free = skillOpts(w).find(([id]) => !own(c.skills, id)); if (!free) return;
            (c.skills ??= {})[free[0]] = 3; CW.dirty = true; notify(); return;
        }
        if (what === 'degree') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            list.push({ id: newId('deg'), name: 'New degree', terms: 4, perTerm: [2, 3], tuition: 0 }); CW.dirty = true; notify(); return;
        }
        if (what === 'aid') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            list.push({ id: newId('aid'), name: 'New aid', kind: 'public', share: 0.2 }); CW.dirty = true; notify(); return;
        }
        if (what === 'routine') { const id = `routine${Object.keys(w.cast.routineTemplates).length + 1}`; w.cast.routineTemplates[id] = { weekday: [[0, 'home'], [9, 'work'], [18, 'leisure'], [22, 'home']], weekend: [[0, 'home'], [11, 'leisure'], [22, 'home']] }; CW.sel.routine = id; CW.dirty = true; notify(); return; }
        if (what === 'kind') { w.homes.kinds[newId('kind')] = { name: 'New kind', desc: '' }; CW.dirty = true; notify(); return; }
        if (what === 'hroom') { const p = el.dataset.path!; const list = (getPath(p) as any[] | undefined) ?? (setPath(p, []), getPath(p) as any[]); list.push({ id: newId('room'), name: 'New room', tags: [] }); CW.dirty = true; notify(); return; }
        // a goal's step (six at most), another way to do a step, a perk
        if (what === 'gstep' || what === 'gor') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            if (what === 'gstep' && list.length >= 6) return;
            list.push(what === 'gstep' ? { name: `Step ${list.length + 1}`, when: '' } : ''); CW.dirty = true; notify(); return;
        }
        if (what === 'perk') { setPath(el.dataset.path!, { name: 'New perk', desc: '', effects: [{ kind: 'learn', value: 0.1 }] }); notify(); return; }
        // a key of a small map (a skill level to be hired, how someone feels after a choice): the next one not there yet
        if (what === 'mapkey') {
            const p = el.dataset.path!; const m = (getPath(p) ?? {}) as Record<string, number>;
            // (an action's picture by place: a place, then your home, a picture to fill in)
            const places = el.dataset.keys === 'places';
            const keys = el.dataset.keys === 'skills' ? skillOpts(w).map(([id]) => id) : el.dataset.keys === 'festivals' ? (w.festivals ?? []).map(f => f.id)
                : places ? [...placeOpts(w).map(([id]) => id), 'home:player', 'home:second']
                : [...(el.dataset.keys === 'who' ? ['{who}'] : []), ...w.cast.examples.map(e => e.name)];
            const k = keys.find(x => !BAD_KEYS.includes(x) && own(m, x) === undefined); if (!k) return;
            setPath(p, { ...m, [k]: places ? '' : Number(el.dataset.v) || 3 }); notify(); return;
        }
        // work events, their choices, a failed roll's own result, a boost; a track's hiring conditions
        if (what === 'wevent') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            list.push({ id: newId('ev'), setup: '', choices: [{ id: newId('c'), label: 'Choice A', text: '', perf: 1 }, { id: newId('c'), label: 'Choice B', text: '', perf: 0 }] });
            CW.sel.wev = `${el.dataset.path}.${list.length - 1}`; CW.dirty = true; notify(); return;
        }
        if (what === 'wchoice') {
            const list = getPath(el.dataset.path!) as any[]; if (!Array.isArray(list) || list.length >= 4) return;
            list.push({ ...(list.length && list.every(c => typeof c.id === 'string' && c.id) ? { id: newId('c') } : {}), label: `Choice ${String.fromCharCode(65 + list.length)}`, text: '', perf: 0 });
            CW.dirty = true; notify(); return;
        }
        // an action's outcome, a shared table's row (always with an id: actions' words name it)
        if (what === 'outcome' || what === 'row') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            const ids = what === 'row' || (list.length > 0 && list.every(o => typeof o.id === 'string' && o.id));
            list.push({ ...(ids ? { id: newId(what === 'row' ? 'r' : 'o') } : {}), weight: 1, text: '' }); CW.dirty = true; notify(); return;
        }
        if (what === 'schoice') {
            const list = getPath(el.dataset.path!) as any[]; if (!Array.isArray(list) || list.length >= 4) return;
            list.push({ ...(list.length && list.every(c => typeof c.id === 'string' && c.id) ? { id: newId('c') } : {}), label: `Choice ${String.fromCharCode(65 + list.length)}`, text: '' });
            CW.dirty = true; notify(); return;
        }
        if (what === 'table') {
            const m = (w.tables ??= {}); let n = Object.keys(m).length + 1; while (own(m, `table${n}`)) n++;
            m[`table${n}`] = [{ id: newId('r'), weight: 1, text: '' }]; CW.sel.table = `table${n}`; CW.dirty = true; notify(); return;
        }
        if (what === 'shift') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            list.push({ id: newId('shift'), name: `Shift ${list.length + 1}`, from: 9, to: 17 }); CW.dirty = true; notify(); return;
        }
        if (what === 'sknown') {
            const s = (w.starts ?? [])[Number(el.dataset.i)]; const e = w.cast.examples.find(x => !(s?.knows ?? []).some(k => k.name === x.name)); if (!s || !e) return;
            (s.knows ??= []).push({ name: e.name, f: 'acquaintance' }); CW.dirty = true; notify(); return;
        }
        if (what === 'climate') {
            const m = (w.climates ??= {}); let n = Object.keys(m).length + 1; while (own(m, `climate${n}`)) n++;
            m[`climate${n}`] = { seasons: { spring: { sunny: 30, fair: 30, cloudy: 20, rain: 20 }, summer: { sunny: 40, fair: 30, cloudy: 15, rain: 15 }, autumn: { sunny: 25, fair: 25, cloudy: 25, rain: 25 }, winter: { sunny: 25, fair: 20, cloudy: 30, rain: 15, snow: 10 } } };
            CW.sel.climate = `climate${n}`; CW.dirty = true; notify(); return;
        }
        if (what === 'cdays') { const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; list.push({ season: 'summer', from: 1, to: 5, odds: { cloudy: 40, rain: 60 } }); CW.dirty = true; notify(); return; }
        if (what === 'cregion') {
            const m = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, {}), getPath(el.dataset.path!))) as Record<string, any>; let n = Object.keys(m).length + 1; while (own(m, `regional${n}`)) n++;
            m[`regional${n}`] = { spring: 0.1, summer: 0.1, autumn: 0.1, winter: 0.1 }; CW.dirty = true; notify(); return;
        }
        if (what === 'erole') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            list.push({ who: w.cast.examples[0]?.name ?? '', text: '' }); CW.dirty = true; notify(); return;
        }
        // a person's standing appointment, storyline, a storyline's stage and ending
        if (what === 'ritual' || what === 'thread' || what === 'tstage' || what === 'tend') {
            const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[];
            list.push(what === 'ritual' ? { place: 'home', from: 19, to: 21, text: '' } : what === 'thread' ? { id: newId('th'), hidden: '', stages: [{ tell: 'hidden', text: '' }] }
                : what === 'tstage' ? { ...(list.length && list.every(x => typeof x.id === 'string' && x.id) ? { id: newId('stage') } : {}), tell: 'hinted', text: '' } : { id: newId('end'), text: '' });
            CW.dirty = true; notify(); return;
        }
        // (business) a venture's ways in (and a note), units, hours, tiers, styles, upgrades, discoveries, cards, tenants, the notebook, sightings and buyers; a new part opens folded out
        const someone = w.cast.examples[0]?.name ?? '';
        if (what === 'vtakeover' || what === 'vbuy') { setPath(el.dataset.path!, { cost: 0 }); notify(); return; }
        if (what === 'vpartner') { setPath(el.dataset.path!, { cost: 0, with: someone }); notify(); return; }
        if (what === 'vnote') { setPath(el.dataset.path!, { down: 0.25, weeks: 26 }); notify(); return; }
        if (what === 'vnotebook') { setPath(el.dataset.path!, { who: someone }); notify(); return; }
        if (what === 'vlease') { setPath(el.dataset.path!, { units: [] }); notify(); return; }
        if (what === 'vhour') { const list = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; list.push([18, 22, 1.2]); CW.dirty = true; notify(); return; }
        if (what === 'vtenant' || what === 'vsight' || what === 'vbuyer') {
            const p = el.dataset.path!; const list = (getPath(p) ?? (setPath(p, []), getPath(p))) as any[];
            list.push(what === 'vtenant' ? { id: newId('tenant'), who: someone, rent: 0 }
                : what === 'vsight' ? { id: newId('sight'), who: [someone], with: 'someone', line: '{0} came in with {1}, a night\'s stay', adult: true }
                : { id: newId('buyer'), name: 'A buyer', mul: 1.5 });
            OPEN.add(`${p}.${list.length - 1}`); CW.dirty = true; notify(); return;
        }
        if (/^v(unit|tier|style|upgrade|disc|card)$/.test(what)) {
            const p = el.dataset.path!; const list = (getPath(p) ?? (setPath(p, []), getPath(p))) as any[];
            const v = getPath(p.split('.').slice(0, 2).join('.')) as VentureDef | undefined;
            list.push(what === 'vunit' ? { place: w.places.find(x => !x.link)?.id ?? '', cost: 0, rent: 0 }
                : what === 'vtier' ? { id: newId('tier'), name: `Tier ${list.length + 1}`, ceiling: Math.min(1000, ((list[list.length - 1]?.ceiling as number) ?? 30) + 20) }
                : what === 'vstyle' ? { id: newId('style'), name: 'New style', desc: '', tier: 1 }
                : what === 'vupgrade' ? { id: newId('up'), name: 'New upgrade', stat: v ? statsOf(v)[0] : 'quality', add: 2, cost: 10000, tier: 1, how: 'basic' }
                : what === 'vdisc' ? { id: newId('disc'), name: 'New discovery', add: {}, text: '' }
                : { id: newId('card'), setup: '', choices: [{ label: 'Choice A', text: '' }, { label: 'Not now', text: '' }] });
            if (what !== 'vunit' && what !== 'vtier') OPEN.add(`${p}.${list.length - 1}`);
            CW.dirty = true; notify(); return;
        }
        if (what === 'wfail') { setPath(el.dataset.path!, { text: '' }); notify(); return; }
        if (what === 'wboost') { setPath(el.dataset.path!, { effects: [{ kind: 'pay', value: 0.1 }], days: 7 }); notify(); return; }
        if (what === 'hire') {
            const t = getPath(el.dataset.path!); if (!t) return; const f = el.dataset.f ?? 'hire';
            t[f] = t[f] === undefined ? '' : [...(Array.isArray(t[f]) ? t[f] : [t[f]]), ''];
            CW.dirty = true; notify(); return;
        }
        // (museum) a piece's way to have it (the dealer at the tile's price), a whole museum, one of its parts, a pair of
        // numbers, a renown level, a person's tier
        if (what === 'csrc') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; const price = Number(getPath(el.dataset.path!.replace(/\.sources$/, '.price'))) || 10000; l.push({ kind: 'dealer', price }); CW.dirty = true; notify(); return; }
        if (what === 'museum') {
            if (!w.collection || w.collection.museum) return;
            w.collection.museum = { place: w.places.find(x => !x.link)?.id ?? '', name: 'The museum', offer: { when: '', price: 100000 }, cases: 6, room: 12, upgrades: [], renown: { levels: [], rung: [1, 1, 1, 2, 4, 10], income: 0 } };
            CW.dirty = true; notify(); return;
        }
        if (what === 'mpart') {
            const p = el.dataset.path!, M = w.collection?.museum; if (!M || getPath(p) !== undefined) return;
            const part = p.split('.').pop();
            setPath(p, part === 'renown' ? { levels: [], rung: [1, 1, 1, 2, 4, 10], income: 0 } : part === 'dealer' ? { every: 7, stock: 3, pity: 6 }
                : part === 'eye' ? { when: '', damaged: 0.75 } : part === 'royalties' ? { curve: [{ at: 10, pay: 10000 }, { at: 100, pay: 150000 }] } : part === 'loans' ? { who: '', when: '', fees: [0, 0, 50000, 200000, 625000], min: 3, wait: 7, again: 56 } : part === 'auctions' ? { place: w.places.find(x => !x.link)?.id ?? '', days: [10], from: 15, lots: 4 } : part === 'rival' ? { wants: 0.4, top: [1.1, 1.8] }
                : { price: Math.round((Number(M.offer?.price) || 100000) / 5), renown: 10 });
            notify(); return;
        }
        if (what === 'mpair') {
            const p = el.dataset.path!; if (getPath(p) !== undefined) return;
            const parent = getPath(p.replace(/\.[^.]+$/, '')) ?? {};
            setPath(p, p.endsWith('.top') ? [1.1, 1.8] : p.endsWith('.extra') ? [2, 1] : [2, (Number(parent.stock ?? parent.lots) || 3) + 1]); notify(); return;
        }
        // (nature) a piece of parts mounted by the workshop: a tenth of the piece's price, a week
        if (what === 'cmount') { const p = el.dataset.path!; if (getPath(p) !== undefined) return; setPath(p, { price: Math.round((Number(getPath(p.replace(/\.mount$/, '.price'))) || 100000) / 10), days: 7 }); notify(); return; }
        // (R-b) a royalty point after the last (10 points on), a line at the next quarter
        if (what === 'mroypt') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; const last = l[l.length - 1]; l.push({ at: Math.min(100, (Number(last?.at) || 0) + 10), pay: Number(last?.pay) || 0 }); CW.dirty = true; notify(); return; }
        if (what === 'mroystep') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; l.push({ at: Math.min(100, (Number(l[l.length - 1]?.at) || 0) + 25), line: '' }); CW.dirty = true; notify(); return; }
        if (what === 'mlevel') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; l.push({ at: (Number(l[l.length - 1]?.at) || 0) + 20, name: '' }); CW.dirty = true; notify(); return; }
        if (what === 'tabout') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; l.push({ when: '', ai: '' }); CW.dirty = true; notify(); return; }   // (C-7)
        if (what === 'ccaught') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; l.push({ id: newId('caught'), text: '' }); CW.dirty = true; notify(); return; }   // (adult) a way of getting caught
        if (what === 'cstep') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; l.push({ when: '', camera: 'ask' }); CW.dirty = true; notify(); return; }   // (photography)
        if (what === 'ptier') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; l.push({ id: newId('tier'), name: `Tier ${l.length}`, when: '' }); CW.dirty = true; notify(); return; }
        if (what === 'cgroup') { (getPath(el.dataset.path!) as any[]).push({ id: newId('group'), name: 'New group' }); CW.dirty = true; notify(); return; }
        if (what === 'thelp') { setPath(el.dataset.path!, { when: '', label: 'Help' }); notify(); return; }
        // (NE-1) a storyline stage's appointment: the first place, an afternoon
        if (what === 'tritual') { setPath(el.dataset.path!, { place: w.places.find(x => !x.link)?.id ?? 'home', from: 14, to: 16, text: '' }); CW.dirty = true; notify(); return; }
        // (photography) the photo gigs with the game's numbers, a reputation step, the hourly studio and its plain one, who is in a brief
        if (what === 'photo') { if (!w.photo) w.photo = { words: PHOTO_WORDS.map(x => ({ ...x })), small: { ...SMALL_BOARD }, full: { ...FULL_BOARD }, clients: [], briefs: [] }; CW.dirty = true; notify(); return; }
        if (what === 'pword') { const l = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, []), getPath(el.dataset.path!))) as any[]; l.push({ at: Math.min(100, (Number(l[l.length - 1]?.at) || 0) + 10), text: '' }); CW.dirty = true; notify(); return; }
        if (what === 'prental' || what === 'prentalfb') { setPath(el.dataset.path!, { at: realPlaces(w)[0]?.id ?? '', price: 0 }); notify(); return; }
        if (what === 'psubject') { setPath(el.dataset.path!, { who: 'cast' }); notify(); return; }
        // (adult industry) the block with the game's numbers, booking the job already on bookings (else an adult-stage one, an
        // adult one, the first); a job's way in (onto its first path) and contract; a director's share, a kind of place for fame, a scene picture
        if (what === 'industry') {
            if (w.industry || !w.occupations.length) return;
            const o = w.occupations.find(x => x.bookings) ?? w.occupations.find(x => x.adult && x.tags?.includes('adult-stage')) ?? w.occupations.find(x => x.adult) ?? w.occupations[0];
            w.industry = { job: o.id, pay: { share: [...INDUSTRY.share] }, sales: { ...INDUSTRY.sales }, fame: { titles: INDUSTRY.fame.titles, fade: INDUSTRY.fame.fade, places: { ...INDUSTRY.fame.places } } };
            CW.dirty = true; notify(); return;
        }
        if (what === 'jentry' || what === 'jcontract' || what === 'ishare' || what === 'ipic') {
            const p = el.dataset.path!, list = (getPath(p) ?? (setPath(p, []), getPath(p))) as any[];
            const x = getPath(p.replace(/\.entries$/, '')), path = ((x?.branches ?? w.occupations[Number(p.split('.')[1])]?.branches ?? []) as any[]).flatMap(b => b.options ?? [])[0]?.id;
            if (what === 'jentry' && !path) return;
            list.push(what === 'jentry' ? { id: newId('entry'), name: 'New way in', path } : what === 'jcontract' ? { id: newId('contract'), name: 'New contract' }
                : what === 'ishare' ? 0 : { who: w.industry?.roster?.[0]?.id ?? '', file: '' });
            CW.dirty = true; notify(); return;
        }
        // (night bars) a job's or a track's night (empty: its parts are added below), and its parts; a person's visit to a bar
        if (what === 'night') { const p = el.dataset.path!; if (!/^occupations\.\d+\.(tracks\.[^.]+\.)?night$/.test(p) || getPath(p)) return; setPath(p, {}); notify(); return; }
        if (['nline', 'npatron', 'nperson', 'nguest', 'nevent', 'nscene', 'nrequest'].includes(what)) {
            const p = el.dataset.path!, list = (getPath(p) ?? (setPath(p, []), getPath(p))) as any[]; if (!Array.isArray(list)) return;
            const max = { nline: NIGHT_MAX.lines, npatron: NIGHT_MAX.patrons, nperson: NIGHT_MAX.people, nguest: NIGHT_MAX.roster, nevent: NIGHT_MAX.events, nscene: NIGHT_MAX.scenes, nrequest: NIGHT_MAX.requests }[what]!;
            if (list.length >= max) return;
            const free = (w.industry?.roster ?? []).find(r => !list.some(x => x?.id === r.id));
            if (what === 'nguest' && !free) return;
            list.push(what === 'nline' ? { id: newId('line'), name: 'New earning', per: 1000 } : what === 'npatron' ? { id: newId('patron'), name: 'New kind of customer' }
                : what === 'nperson' ? { id: newId('nb'), name: 'New person', age: 25 } : what === 'nguest' ? { id: free!.id } : what === 'nevent' ? { id: newId('evnight'), name: 'New event night', days: ['fri'] }
                : what === 'nscene' ? { kind: 'a scene' } : { id: newId('req'), name: 'New request' });
            if (what !== 'nline' && what !== 'nguest' && what !== 'nscene') OPEN.add(`${p}.${list.length - 1}`);
            CW.dirty = true; notify(); return;
        }
        if (what === 'nvisit') {
            const p = el.dataset.path!, m = (getPath(p) ?? {}) as Record<string, unknown>, k = barJobOpts(w).map(([id]) => id).find(id => own(m, id) === undefined); if (!k) return;
            setPath(p, { ...m, [k]: { days: ['fri'], from: 21, to: 24, odds: 0.25 } }); notify(); return;
        }
        if (what === 'ifame') {
            const p = el.dataset.path!, m = (getPath(p) ?? {}) as Record<string, number>, k = placeTags(w).find(t => own(m, t) === undefined); if (!k) return;
            setPath(p, { ...m, [k]: 1 }); notify(); return;
        }
        const [path, item] = NEW[what]();
        // (a shop item added while the list shows one category is in that category, so it stays in sight)
        if (what === 'item' && SHOP_CATS.some(c => c.id === CW.sel.shopCat)) item.cat = CW.sel.shopCat;
        const list = (getPath(path) ?? (setPath(path, []), getPath(path))) as any[];
        list.push(item);
        if (listKey[path]) CW.sel[listKey[path]] = list.length - 1;
        CW.dirty = true; notify();
    },
    // (photography) the world's photo gigs gone whole (a top-level key cw-del can't reach); a brief made from a festival, an event or a place
    'cw-photo-off': () => { const w = W(); if (CW.view || !w.photo) return; delete w.photo; CW.dirty = true; notify(); },
    // (adult industry) the block gone whole; the jobs' bookings, people's stances and the rest stay (they do nothing without it)
    'cw-industry-off': () => { const w = W(); if (CW.view || !w.industry) return; delete w.industry; CW.dirty = true; notify(); },
    'cw-pquick-go': () => {
        const w = W(); if (CW.view || !w.photo) return;
        const src = quickSources(w), on = src.some(([v]) => v === CW.sel.pquick) ? String(CW.sel.pquick) : src[0]?.[0] ?? '';
        const b = quickBrief(w, on); if (!b) { toast('Add a client first.', 'info'); return; }
        w.photo.briefs.push(b); CW.sel['photo-briefs'] = w.photo.briefs.length - 1; CW.sel.briefKind = ''; CW.dirty = true; notify();
    },
    // (photography) a photo studio's one spot, clicked on its map's picture
    'cw-studio-spot': (el, e) => {
        const z = W().homes.studios?.[Number(el.dataset.i)], me = e as MouseEvent, r = el.getBoundingClientRect?.();
        if (CW.view || !z || !r?.width || !r.height) return;
        const at = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
        z.spots = [[at(((me.clientX - r.left) / r.width) * 100), at(((me.clientY - r.top) / r.height) * 100)]]; CW.dirty = true; notify();
    },
    'cw-del': (el) => {
        const path = el.dataset.path!; const keys = path.split('.'); const last = keys.pop()!;
        if (path.startsWith('ventures.')) OPEN.clear();   // (what's folded out is kept by position)
        const parent = getPath(keys.join('.'));
        if (Array.isArray(parent)) parent.splice(Number(last), 1); else if (parent) delete parent[last];
        CW.dirty = true; notify();
    },
    // a link between a course and a job or a skill (see tabCourses)
    'cw-crel': (el) => {
        const w = W(); const c = ((w.catalogs as any).courses ?? [])[Number(el.dataset.i)]; if (!c) return;
        const id = el.dataset.id!; const g: string[] = c.grants ?? [];
        const toggle = (l: string[], items: string[], on: boolean) => { const out = l.filter(x => !items.includes(x)); return on ? [...out, ...items] : out; };
        if (el.dataset.kind === 'req') { const o: any = w.occupations.find(x => x.id === id); if (!o) return; const l: string[] = o.courses ?? []; o.courses = l.includes(c.id) ? l.filter(x => x !== c.id) : [...l, c.id]; }
        else if (!g.length) return;
        else if (el.dataset.kind === 'job') { const o = w.occupations.find(x => x.id === id); if (!o) return; const on = !g.every(t => (o.likes ?? []).includes(t)); o.likes = toggle(o.likes ?? [], g, on); }
        else { const a = w.actions.find(x => x.id === id); if (!a?.roll) return; const on = !g.every(t => (a.roll!.traits ?? []).includes(t)); a.roll.traits = toggle(a.roll.traits ?? [], g, on); }
        CW.dirty = true; notify();
    },
    // a goal's step up or down; a fixture in its list (`data-k`: the list's picked row moves with it)
    'cw-move': (el) => {
        const l = getPath(el.dataset.path!); const i = Number(el.dataset.i), j = i + Number(el.dataset.d);
        if (!Array.isArray(l) || !(i >= 0 && i < l.length) || !(j >= 0 && j < l.length)) return;
        [l[i], l[j]] = [l[j], l[i]]; if (el.dataset.k) CW.sel[el.dataset.k] = j; CW.dirty = true; notify();
    },
    // a perk's or a boost's effect (one or two), or a shop item's (up to three)
    'cw-fx-add': (el) => {
        const p = el.dataset.path!; const l = (getPath(p) ?? (setPath(p, []), getPath(p))) as EffectDef[];
        if (l.length >= (Number(el.dataset.max) || 2)) return;
        l.push({ kind: 'learn', value: el.dataset.lim === 'shop' ? 0.05 : 0.1 }); CW.dirty = true; notify();   // (a shop item's: a good thing's +5%)
    },
    // a table result told in an action's own words: only a text, or what it changes there too
    'cw-word': (el) => {
        const p = el.dataset.path!; const v = getPath(p);
        if (el.dataset.v === 'obj') setPath(p, { text: typeof v === 'string' ? v : '' });
        else setPath(p, v && typeof v === 'object' && v.text ? v.text : undefined);
        notify();
    },
    // the work event open below its list (another click closes it), the track shown
    'cw-wev': (el) => { CW.sel.wev = CW.sel.wev === el.dataset.k ? '' : el.dataset.k; notify(); },
    'cw-track': (el) => { CW.sel.track = el.dataset.id; notify(); },
    // a venture's part folded in or out (see fold): the screen is drawn again, so the browser's own toggle is left out
    'cw-fold': (el, e) => { e?.preventDefault(); const p = el.dataset.k!; if (!OPEN.delete(p)) OPEN.add(p); notify(); },
    'cw-table': (el) => { CW.sel.table = el.dataset.id; notify(); },
    'cw-climate': (el) => { CW.sel.climate = el.dataset.id; notify(); },
    // one of a track's hiring conditions; one left stays a list of one (an emptied list goes)
    'cw-hire-del': (el) => {
        const t = getPath(el.dataset.path!); const f = el.dataset.f ?? 'hire'; if (!t || t[f] === undefined) return;   // (a storyline's earlier ways in are such a list too: `data-f="opens"`)
        const l = (Array.isArray(t[f]) ? t[f] : [t[f]]).filter((_x: unknown, k: number) => k !== Number(el.dataset.k));
        if (l.length) t[f] = Array.isArray(t[f]) ? l : l[0]; else delete t[f];
        CW.dirty = true; notify();
    },
    // what a step's quick-add row has picked, added to its objectives (or to one of its other ways)
    'cw-qa-add': (el) => {
        const k = el.dataset.k!; const made = quickMade(W(), k); if (!made) return;
        if (whenError(made)) { toast(`Can't add "${made}": ${whenError(made)}`, 'warn'); return; }
        const to = qaOf(k).to; const path = `${k}.${to.startsWith('or.') && typeof getPath(`${k}.${to}`) === 'string' ? to : 'when'}`;
        const cur = String(getPath(path) ?? '').trim();
        setPath(path, cur ? `${cur}; ${made}` : made); notify();
    },
    'cw-chip': (el) => {
        const l: any[] = getPath(el.dataset.path!) ?? []; const v = el.dataset.num ? Number(el.dataset.v) : el.dataset.v!; const i = l.indexOf(v);
        i >= 0 ? l.splice(i, 1) : l.push(v);
        setPath(el.dataset.path!, l.length || !el.dataset.drop ? l : undefined); notify();
    },
    // what traits do (traitInfoEditor)
    'cw-tinfo': (el) => { CW.sel.tinfo = el.dataset.name ?? ''; notify(); },
    'cw-ti-add': (el) => { const info = infoOf(el.dataset.name!, true); if (!info) return; (info.effects ??= []).push({ kind: 'drain', ...(W().statuses[0] ? { target: W().statuses[0].id } : {}), value: -0.1 }); CW.dirty = true; notify(); },
    'cw-ti-del': (el) => { const info = infoOf(el.dataset.name!, true); if (!info?.effects) return; info.effects.splice(Number(el.dataset.j), 1); tidyInfo(info); CW.dirty = true; notify(); },
    'cw-ti-chip': (el) => {
        const info = infoOf(el.dataset.name!, true); if (!info) return; const v = el.dataset.v!;
        const l = (info.covers ??= {}).skills ?? []; info.covers.skills = l.includes(v) ? l.filter(x => x !== v) : [...l, v];
        tidyInfo(info); CW.dirty = true; notify();
    },
    // a standard name goes back to the engine's own; any other loses what it does
    'cw-ti-reset': (el) => {
        const n = el.dataset.name!; const w = W(); if (BAD_KEYS.includes(n) || !w.traitInfo) return;
        if (hasStd(n)) w.traitInfo[n] = structuredClone(STANDARD_TRAIT_INFO[n]); else delete w.traitInfo[n];
        CW.dirty = true; notify();
    },
    'cw-cover': async () => { const f = await pickFile('image/*'); if (!f) return; try { W().cover = await uploadWorldPicture(W(), f, 'cover'); CW.dirty = true; } catch (e: any) { toast(String(e?.message ?? e), 'error'); } notify(); },
    'cw-cover-map': () => { W().cover = W().maps[0]?.image; CW.dirty = true; notify(); },
    'cw-cover-room': (el) => { W().cover = el.dataset.file || undefined; CW.dirty = true; notify(); },
    'cw-cover-clear': () => { W().cover = undefined; CW.dirty = true; notify(); },
    'cw-kind-img': async (el) => {
        const f = await pickFile('image/*'); if (!f) return;
        const k = W().homes.kinds[el.dataset.id!], per = el.dataset.period;
        try { const url = await uploadWorldPicture(W(), f, `home-${el.dataset.id}${per ? `-${per}` : ''}`); if (per) (k.images ??= {})[per] = url; else k.image = url; CW.dirty = true; } catch (e: any) { toast(String(e?.message ?? e), 'error'); }
        notify();
    },
    // (homerooms) a room's picture (or one of its times of the day), and a person's bedroom
    'cw-room-img': async (el) => {
        const f = await pickFile('image/*'); if (!f) return;
        try { setPath(el.dataset.path!, await uploadWorldPicture(W(), f, slug(el.dataset.name || 'room'))); CW.dirty = true; } catch (e: any) { toast(String(e?.message ?? e), 'error'); }
        notify();
    },
    'cw-kind-img-clear': (el) => { const k = W().homes.kinds[el.dataset.id!]; if (!k?.images) return; delete k.images[el.dataset.period!]; if (!Object.keys(k.images).length) delete k.images; CW.dirty = true; notify(); },
    'cw-homes-map': (el) => { const z = W().homes.zones[Number(el.dataset.i)]; if (!z) return; CW.tab = 'maps'; ME.map = z.map || W().maps[0]?.id || ''; ME.mode = 'homes'; ME.zone = z.id; notify(); },
    'cw-rnd-all': () => { const w = W(); w.cast.examples.forEach(e => randomizePerson(w, e)); CW.dirty = true; toast('Everyone got a new job, home and routine.', 'success'); notify(); },
    'cw-rnd-person': (el) => { const w = W(); const e = w.cast.examples[Number(el.dataset.i)]; if (e) randomizePerson(w, e); CW.dirty = true; notify(); },
    'cw-rnd-routine': () => { CW.sel.routine = randomRoutine(W()); CW.dirty = true; notify(); },
    'cw-rnd-job': (el) => { const w = W(); const o = w.occupations[Number(el.dataset.i)]; if (o) randomizeJob(w, o); CW.dirty = true; notify(); },
    'cw-book': (el) => { const w = W(); const l = (w.lorebooks ??= []); const n = el.dataset.name!; const i = l.indexOf(n); i >= 0 ? l.splice(i, 1) : l.push(n); CW.dirty = true; notify(); },
    'cw-save': () => saveDraft(),
    'cw-export': async () => {
        const w = W();
        try {
            const blob = await busy('Exporting', () => exportWorld(forSaving(w)));
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${slug(w.name)}.mundi-world.json`; a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        } catch (e: any) { toast(String(e?.message ?? e), 'error'); }
    },
    'cw-delete': () => { CW.confirmDel = true; notify(); },
    'cw-delete-no': () => { CW.confirmDel = false; notify(); },
    'cw-delete-yes': async () => { const id = W().id; await busy('Deleting', () => deleteWorld(id)); toast('World deleted. Games made with it can no longer be opened.', 'info'); CW.dirty = false; close(); },
});

async function saveDraft() {
    const w = CW.w; if (!w || CW.saving) return;
    CW.saving = true; notify();
    try {
        await saveWorld(forSaving(w)); CW.dirty = false;
        toast(...savedNote(w));
    }
    catch (e: any) { toast(String(e?.message ?? e), 'error'); }
    CW.saving = false; notify();
}

// Import: a world exported from Mundi (pictures included).
export async function importWorldFile() {
    const f = await pickFile('.json,application/json'); if (!f) return null;
    try { const w = await busy('Importing the world', async () => importWorld(await f.text())); toast(`“${w.name}” imported.`, 'success'); return w; }
    catch (e: any) { toast(String(e?.message ?? e), 'error'); return null; }
}

Object.assign(INPUT, {
    // one of a storyline's three last-chance texts: the list keeps its places while typing (empty ones go when saved), none left removes it
    'cw-nudge': (el) => {
        const p = el.dataset.path!; const cur = getPath(p); const l: string[] = Array.isArray(cur) ? cur.map(String) : [];
        while (l.length < 3) l.push('');
        l[Number(el.dataset.k)] = el.value;
        setPath(p, l.some(x => x.trim()) ? l : undefined); dirtyMark();
    },
    'cw-words-q': (el) => { WORDS.q = el.value; notify(); },
    // (photography) the briefs' list by kind ('' : every one; small: the small board), the quick-add's pick
    'cw-briefkind': (el) => { CW.sel.briefKind = el.value; notify(); },
    'cw-pquick': (el) => { CW.sel.pquick = el.value; },
    // (photography) how a client becomes a contact: never (no key), job, always, or a condition (a first one to change)
    'cw-pcontact': (el) => {
        const p = el.dataset.path!, cur = getPath(p);
        if (el.value === 'when') { if (cur === undefined || cur === 'job' || cur === 'always') setPath(p, 'photorep: 20'); } else setPath(p, el.value || undefined);
        notify();
    },
    // (adult industry) a person's stance: performing unset takes the whole stance away (it's from their profile then);
    // directing unset leaves it to performing's
    'cw-stance': (el) => {
        const p = el.dataset.path!, base = p.replace(/\.(perform|direct|night)$/, ''), cur = getPath(base), s = cur && typeof cur === 'object' ? { ...cur } : {};
        // (night bars) the night seat's own: set or unset whatever performing is; what's left empty goes whole
        if (p.endsWith('.night')) { if (el.value) s.night = el.value; else delete s.night; setPath(base, Object.keys(s).length ? s : undefined); notify(); return; }
        if (p.endsWith('.perform')) { if (!el.value) { delete s.perform; delete s.direct; setPath(base, Object.keys(s).length ? s : undefined); notify(); return; } s.perform = el.value; }
        else if (!s.perform) return;
        else if (el.value) s.direct = el.value; else delete s.direct;
        setPath(base, s); notify();
    },
    // (adult industry) a stage's cancelled title: none, true (as the data writes it), or `latest` kept as written
    'cw-tcancel': (el) => { setPath(el.dataset.path!, el.value === 'true' ? true : el.value || undefined); notify(); },
    // (photography) the studio a brief needs: none, any (true), or one with that fixture
    'cw-pstudio': (el) => { setPath(el.dataset.path!, el.value === '' ? undefined : el.value === 'true' ? true : el.value); notify(); },
    // (photography) an item's gear kind: none removes its photo gear whole; another keeps its rung and bonuses
    'cw-gear': (el) => {
        const p = el.dataset.path!, cur = getPath(p);
        setPath(p, el.value ? { ...(cur && typeof cur === 'object' ? cur : {}), gear: el.value } : undefined); notify();
    },
    // (museum) a piece's source changed to another kind: what the new kind doesn't read goes (its condition kept where read)
    'cw-src-kind': (el) => {
        const q = el.dataset.path!.replace(/\.kind$/, ''); const x = getPath(q); if (!x || typeof x !== 'object' || CW.view) return;
        const uses = SOURCE_USES[el.value]; if (!uses) return;
        for (const k of Object.keys(x)) if (k !== 'kind' && !(uses as string[]).includes(k)) delete x[k];
        x.kind = el.value; CW.dirty = true; notify();
    },
    // (museum) what a tier says they need before getting intimate: none (as before), a preset, custom; only with a partner
    'cw-tintim': (el) => {
        const p = el.dataset.path!, f = el.dataset.f; const cur = getPath(p); const i: any = cur && typeof cur === 'object' ? { ...cur } : {};
        if (f === 'casual') { if ((el as HTMLInputElement).checked) i.casual = false; else delete i.casual; setPath(p, Object.keys(i).length ? i : undefined); notify(); return; }
        if (!el.value) { setPath(p, undefined); notify(); return; }
        if (el.value === 'custom') { const was = INTIMACY_PRESETS[i.preset as keyof typeof INTIMACY_PRESETS] ?? INTIMACY_PRESETS.steady; i.r ??= was.r; i.f ??= was.f; } else { delete i.r; delete i.f; }
        i.preset = el.value; setPath(p, i); notify();
    },
    // the shop's list by category ('' : every one)
    'cw-shopcat': (el) => { CW.sel.shopCat = el.value; notify(); },
    // the collection's slots by hall ('' : every one)
    'cw-cslothall': (el) => { CW.sel.cslotHall = el.value; notify(); },
    // how a shop item is bought again: kept for good (no `repeat`), a service's days or stock's uses (one kept as it was)
    'cw-repeat': (el) => {
        const p = el.dataset.path!; const cur = getPath(p); const r = cur && typeof cur === 'object' ? cur : {};
        if (el.value === 'days') setPath(p, { days: Number(r.days) || 7 });
        else if (el.value === 'stock') setPath(p, { stock: Number(r.stock) || 6 });
        else if (el.value === 'both') setPath(p, { days: Number(r.days) || 7, stock: Number(r.stock) || 6 });
        else setPath(p, undefined);
        notify();
    },
    // a starting feeling's Together: a couple's status, or the couple they used to be
    'cw-together': (el) => { const q = el.dataset.path!; setPath(`${q}.status`, undefined); setPath(`${q}.was`, undefined); if (el.value === 'ex') setPath(`${q}.was`, 'ex'); else if (el.value) setPath(`${q}.status`, el.value); notify(); },
    // a lore entry's `when` written as a condition, or as the choices (each starts empty when switched to)
    'cw-lwhen': (el) => {
        const p = el.dataset.path!; const cur = getPath(`${p}.when`);
        if (el.value === 'text') { if (typeof cur !== 'string') setPath(`${p}.when`, undefined); CW.sel.lwhen = p; }
        else { if (typeof cur === 'string') setPath(`${p}.when`, undefined); CW.sel.lwhen = ''; }
        notify();
    },
    // the start a new game picks first (one at most)
    'cw-sdefault': (el) => {
        const l = W().starts ?? []; const i = Number(el.dataset.i); if (!l[i]) return;
        l.forEach((s, k) => { if (k === i && (el as HTMLInputElement).checked) s.default = true; else delete s.default; });
        CW.dirty = true; notify();
    },
    // a key of a small map renamed in place (a regional kind of weather): a plain name, not one it has already
    'cw-mkey': (el) => {
        const p = el.dataset.path!; const m = getPath(p) as Record<string, unknown> | undefined; const from = el.dataset.from!, to = el.value.trim();
        if (!m || !/^[a-z][a-z0-9_]*$/.test(to) || to === from || own(m, to) !== undefined || BAD_KEYS.includes(to) || own(m, from) === undefined) return;
        setPath(p, Object.fromEntries(Object.entries(m).map(([k, v]) => [k === from ? to : k, v]))); el.dataset.from = to; dirtyMark();
    },
    'cw-alltabs': (el) => { CW.allTabs = (el as HTMLInputElement).checked; notify(); },
    cw: (el) => {
        const t = el.dataset.type; const p = el.dataset.path!;
        let v: any = el.value;
        if (t === 'num') {
            v = el.value === '' || !Number.isFinite(Number(el.value)) ? undefined : Number(el.value);
            if (v !== undefined && el.dataset.clamp) { const [lo, hi] = el.dataset.clamp.split(',').map(Number); v = Math.max(lo, Math.min(hi, el.dataset.int ? Math.round(v) : v)); }
        }
        else if (t === 'bool') v = el.checked;
        else if (t === 'flag') v = el.checked ? true : undefined;
        else if (t === 'inherit') v = el.value === '*' ? undefined : el.value;
        else if (t === 'words') { const l = el.value.split(',').map((x: string) => x.trim()).filter(Boolean); v = l.length ? l : undefined; }
        else if (t === 'lines') { const l = el.value.split(/\r?\n/).map((x: string) => x.trim()).filter(Boolean); setPath(p, l.length ? l : undefined); dirtyMark(); return; }
        else if (t === 'nbool') v = el.checked ? undefined : false;
        else if (t === 'tri') v = el.value === '' ? undefined : el.value === 'true';
        else if (t === 'every') v = el.value === '' ? undefined : /^\d+$/.test(el.value) ? Number(el.value) : el.value;   // a ritual: every N weeks, a month, a year
        else if (t === 'nullable') v = el.value === '' ? null : el.value;   // a choice where empty means none (no job)
        else if (t === 'opt') v = el.value === '' ? undefined : el.value;   // a choice where empty means unset (removed)
        else if (t === 'tail' && el.value === '') {   // the last of a short list taken off (a sighting's second guest), no hole left
            const list = getPath(p.replace(/\.\d+$/, '')); if (Array.isArray(list)) list.splice(Number(p.split('.').pop())); CW.dirty = true; notify(); return;
        }
        else if (p.includes('.when.') && el.value === '') v = undefined;
        else if (t === 'time') { const [h, m] = el.value.split(':').map(Number); v = (h || 0) * 60 + (m || 0); }
        else if (t === 'csv') v = el.value.split(',').map((x: string) => x.trim()).filter(Boolean);
        // (letting) a zone's homes can be let: an empty block (the defaults), or none
        if (t === 'bool' && /^homes\.zones\.\d+\.letting$/.test(p)) v = el.checked ? {} : undefined;
        // switching a block on or off (decay, zero, rent)
        if (t === 'bool' && /(\.decay|\.zero|\.crisis|^rent)$/.test(p)) v = el.checked ? (p === 'rent' ? { everyDays: 7, text: 'Rent: {cost}.' } : p.endsWith('crisis') ? { after: 120, text: '', restore: 25 } : p.endsWith('decay') ? { amount: 1, everyMinutes: 60, awakeOnly: true } : { text: '', restore: 30 }) : undefined;
        // optional parts: empty removes them; picking one fills the rest
        if (/\.(socket\.slot|inflict\.kind)$/.test(p)) {
            const base = p.replace(/\.(slot|kind)$/, '');
            if (v === '') { setPath(base, undefined); notify(); return; }
            if (!getPath(base)) setPath(base, p.endsWith('slot') ? { slot: v, kind: v === 'armor' ? 'armor' : 'attack', amount: 1 } : { kind: v, chance: 0.3, turns: 3 });
        }
        if (/\.(element|combat)$/.test(p) && v === '') v = undefined;
        // a festival's custom set to none goes whole (no empty custom left behind)
        if (/^festivals\.\d+\.custom\.kind$/.test(p) && v === undefined) { setPath(p.replace(/\.kind$/, ''), undefined); notify(); return; }
        setPath(p, v);
        if (el.tagName !== 'INPUT' || ['checkbox', 'color', 'time'].includes(el.type)) notify();
        else { dirtyMark(); refreshNotes(); }
    },
    // a condition: kept as typed, and what can't be read is said under it (see cond)
    'cw-when': (el) => {
        const v = el.value.trim(); setPath(el.dataset.path!, v || undefined);
        const err = v && v !== el.dataset.ok ? whenError(v) : '';
        const s = el.parentElement?.querySelector('.mu-cw-err'); if (s) { s.textContent = err; s.hidden = !err; }
        dirtyMark();
    },
    // a skill a course teaches, changed for another (its level kept, its place in the list too)
    'cw-cskill': (el) => {
        const c = ((W().catalogs as any).courses ?? [])[Number(el.dataset.i)]; const from = el.dataset.from!, to = el.value;
        if (!c?.skills || !to || to === from || own(c.skills, to) !== undefined || BAD_KEYS.includes(to)) return;
        c.skills = Object.fromEntries(Object.entries(c.skills as Record<string, number>).map(([s, l]) => [s === from ? to : s, l]));
        CW.dirty = true; notify();
    },
    // a key of a small map changed for another (a skill to be hired, who feels something): its value and place kept
    'cw-rekey': (el) => {
        const p = el.dataset.path!; const m = getPath(p) as Record<string, number> | undefined; const from = el.dataset.from!, to = el.value;
        if (!m || !to || to === from || own(m, to) !== undefined || BAD_KEYS.includes(to) || own(m, from) === undefined) return;
        setPath(p, Object.fromEntries(Object.entries(m).map(([k, v]) => [k === from ? to : k, v]))); notify();
    },
    // a work choice's roll: none, one with no skill, or a skill's (its difficulty kept)
    'cw-roll': (el) => {
        const c = getPath(el.dataset.path!); if (!c) return; const v = el.value;
        if (v === ROLL_NONE) delete c.roll; else c.roll = { ...(v === ROLL_PLAIN ? {} : { skill: v }), dc: c.roll?.dc ?? 12 };
        CW.dirty = true; notify();
    },
    // an action's roll: none, or one with a skill's level (none: the skill it trains); its difficulty, traits and results kept
    'cw-aroll': (el) => {
        const a = getPath(el.dataset.path!); if (!a) return; const v = el.value;
        if (v === ROLL_NONE) delete a.roll;
        else { const r = a.roll ?? { dc: 12, success: { text: '' }, fail: { text: '' } }; if (v === ROLL_PLAIN) delete r.skill; else r.skill = v; a.roll = r; }
        CW.dirty = true; notify();
    },
    // an event that comes from a colleague (as Friend, at half the usual chance with an unnamed fallback), or not
    'cw-from': (el) => { setPath(el.dataset.path!, (el as HTMLInputElement).checked ? {} : undefined); notify(); },
    // a track for one of the world's genders: the job as written until something is set
    'cw-track-add': (el) => {
        const g = el.value; if (!g || BAD_KEYS.includes(g)) return;
        const m = (getPath(el.dataset.path!) ?? (setPath(el.dataset.path!, {}), getPath(el.dataset.path!))) as Record<string, any>;
        if (own(m, g)) return; m[g] = {}; CW.sel.track = g; CW.dirty = true; notify();
    },
    // a track's own ranks (a copy of the job's ranks, paths and promotions to start from), or the job's again
    'cw-track-ranks': (el) => {
        const t = getPath(el.dataset.path!), o = getPath(el.dataset.job!); if (!t || !o) return;
        if ((el as HTMLInputElement).checked) { t.ranks = structuredClone(o.ranks ?? []); if (o.promote) t.promote = structuredClone(o.promote); if (o.branches) t.branches = structuredClone(o.branches); }
        else { delete t.ranks; delete t.promote; delete t.branches; }
        CW.dirty = true; notify();
    },
    // a strengths group on or off (strengthsEditor)
    'cw-strengths': (el) => {
        const t = W().sheet.traits?.[Number(el.dataset.k)]; if (!t) return;
        if ((el as HTMLInputElement).checked) t.skills ??= {}; else { delete t.skills; delete t.formerly; delete t.lowest; }
        CW.dirty = true; notify();
    },
    // the skill an option starts ('' : none, it stays a trait); its level is kept when the skill changes
    'cw-strength': (el) => {
        const t = W().sheet.traits?.[Number(el.dataset.k)]; const n = el.dataset.name!, from = el.dataset.from ?? '', to = el.value;
        if (!t?.skills || BAD_KEYS.includes(n) || BAD_KEYS.includes(to)) return;
        const map = own(t.skills, n) ?? {}; const out: Record<string, number> = {};
        for (const [s, l] of Object.entries(map)) { if (s !== from) out[s] = l; else if (to && !(to in map)) out[to] = l; }
        if (!from && to) out[to] = 3;
        if (Object.keys(out).length) t.skills[n] = out; else delete t.skills[n];
        CW.dirty = true; notify();
    },
    'cw-strength-lv': (el) => {
        const t = W().sheet.traits?.[Number(el.dataset.k)]; const map = own(t?.skills, el.dataset.name!); const s = el.dataset.skill!;
        const lv = Number(el.value); if (!map || own(map, s) === undefined || el.value === '' || !Number.isFinite(lv)) return;
        map[s] = Math.max(1, Math.min(10, Math.round(lv))); CW.dirty = true; dirtyMark();
    },
    // a field of what a trait does (traitInfoEditor); values held inside a trait's bounds as they are typed
    'cw-ti': (el) => {
        const w = W(); const info = infoOf(el.dataset.name!, true); const f = el.dataset.f ?? ''; if (!info) return;
        const redraw = el.tagName === 'SELECT';
        if (f === 'desc' || f === 'ai') info[f] = el.value.trim() ? el.value : '';
        else if (f === 'covers.tags') (info.covers ??= {}).tags = el.value.split(',').map(x => x.trim()).filter(Boolean);
        else if (f === 'not') info.not = el.value.split(',').map(x => x.trim()).filter(Boolean);
        else {
            const m = f.match(/^effects\.(\d+)\.(kind|target|value|when)$/); const e = m ? info.effects?.[Number(m[1])] : undefined; if (!m || !e) return;
            if (m[2] === 'kind') {
                if (!isEffectKind(el.value)) return;
                const was = pctOf(e.kind); e.kind = el.value;
                const opts = targetOpts(w, e.kind); if (!opts.some(([v]) => v === (e.target ?? ''))) { if (opts[0]?.[0]) e.target = opts[0][0]; else delete e.target; }
                if (pctOf(e.kind) !== was) e.value = (e.value < 0 ? -1 : 1) * (pctOf(e.kind) ? 0.1 : 1);
                Object.assign(e, clampEffect(e, TRAIT_LIMITS));
            } else if (m[2] === 'target') { if (el.value) e.target = el.value; else delete e.target; }
            else if (m[2] === 'value') {
                const x = Number(el.value); if (el.value === '' || !Number.isFinite(x)) return;
                const kept = clampEffect({ ...e, value: pctOf(e.kind) ? x / 100 : x }, TRAIT_LIMITS).value; e.value = kept;
                const shown = pctOf(e.kind) ? Math.round(kept * 1000) / 10 : kept; if (Number(el.value) !== shown) el.value = String(shown);
            } else {
                const v = el.value.trim(); if (v) e.when = v; else delete e.when;
                const err = v && v !== OUT_OF_WORK ? whenError(v) : '';
                const s = el.parentElement?.querySelector('.mu-cw-err'); if (s) { s.textContent = err; s.hidden = !err; }
            }
        }
        tidyInfo(info); CW.dirty = true;
        if (redraw) notify(); else dirtyMark();
    },
    // Goals & rewards: a general goal or reward offered or not (`off` lists the ones that aren't)
    'cw-off': (el) => {
        const p = el.dataset.path!, id = el.dataset.id!; if (BAD_KEYS.includes(id)) return;
        const l: string[] = ((getPath(p) ?? []) as string[]).filter(x => x !== id);
        if (!(el as HTMLInputElement).checked) l.push(id);
        setPath(p, l.length ? l : undefined); notify();
    },
    // a general goal's or reward's own name in this world; empty, or the game's own name, is the game's name again
    'cw-rename': (el) => {
        const p = el.dataset.path!; const [part, , id] = p.split('.'); if (!id || BAD_KEYS.includes(id)) return;
        const base = (part === 'goals' ? GENERAL_GOALS : GENERAL_REWARDS).find(x => x.id === id)?.name; const v = el.value.trim();
        setPath(p, v && v !== base ? v : undefined); dirtyMark();
    },
    // a general reward's price in this world; empty, or the game's own price, is the game's price again
    'cw-reprice': (el) => {
        const p = el.dataset.path!; const id = p.split('.')[2]; if (!id || BAD_KEYS.includes(id)) return;
        const x = Number(el.value), base = GENERAL_REWARDS.find(r => r.id === id)?.price;
        setPath(p, el.value === '' || !Number.isFinite(x) || Math.max(0, Math.round(x)) === base ? undefined : Math.max(0, Math.round(x))); dirtyMark();
    },
    // a step's way of being done: kept as typed (an empty one stays until removed), what can't be read said under it
    'cw-way': (el) => {
        const v = el.value.trim(); setPath(el.dataset.path!, v);
        const err = v ? whenError(v) : ''; const s = el.parentElement?.querySelector('.mu-cw-err'); if (s) { s.textContent = err; s.hidden = !err; }
        dirtyMark();
    },
    'cw-hold': (el) => { const p = el.dataset.path!; const cur = getPath(p); setPath(p, el.value === 'season' ? 'season' : el.value === 'days' ? (typeof cur === 'number' ? cur : 7) : undefined); notify(); },
    // a goal's category: one of the nine, or one of its own (typed in the field that shows then)
    'cw-gcat': (el) => { const p = el.dataset.path!; if (el.value) setPath(p, el.value); else if (GOAL_CATEGORIES.some(c => c.id === getPath(p))) setPath(p, 'other'); notify(); },
    'cw-qa': (el) => {
        const q = qaOf(el.dataset.k!); const f = el.dataset.f as 'kind' | 'what' | 'n' | 'extra' | 'to';
        if (f === 'n') q.n = Math.max(1, Math.round(Number(el.value) || 1)); else if (f in q) (q as any)[f] = el.value;
        if (f === 'kind') { q.what = ''; q.extra = ''; } if (f === 'what') q.extra = '';
        if (el.tagName === 'SELECT') notify();
        else { const c = el.closest?.('.mu-cw-quick')?.querySelector('code'); if (c) c.textContent = quickMade(W(), el.dataset.k!); }
    },
    // what a reward does: a boost gets an effect and days, a refill a need; the rest act once
    'cw-rkind': (el) => {
        const base = el.dataset.path!.replace(/\.kind$/, ''); const r = getPath(base) as RewardDef | undefined;
        if (!r || !(REWARD_KINDS as readonly string[]).includes(el.value)) return;
        r.kind = el.value;
        if (r.kind === 'boost') { if (!r.effects?.length) r.effects = [{ kind: 'learn', value: 0.1 }]; r.days ??= 1; } else { delete r.effects; delete r.days; }
        if (r.kind === 'refill') r.need ??= W().statuses.find(s => !s.rpg)?.id; else delete r.need;
        if (r.limit?.person && !(PERSON_KINDS as string[]).includes(r.kind)) delete r.limit.person;
        CW.dirty = true; notify();
    },
    'cw-rlimit': (el) => { const p = el.dataset.path!; if (el.value) setPath(p, el.value); else setPath(p.replace(/\.per$/, ''), undefined); notify(); },
    // a field of a perk's or a boost's effect, held inside its limits and its kind's range as it is typed (see fxEditor)
    'cw-fx': (el) => {
        const m = el.dataset.path!.match(/^(.*)\.(\d+)\.(kind|target|value|when)$/); if (!m) return;
        const list = getPath(m[1]); const e: EffectDef | undefined = Array.isArray(list) ? list[Number(m[2])] : undefined; if (!e) return;
        const lim = FX_LIMITS[el.dataset.lim ?? 'perk'] ?? PERK_LIMITS;
        if (m[3] === 'kind') {
            if (!isEffectKind(el.value)) return;
            const was = pctOf(e.kind); e.kind = el.value;
            const opts = targetOpts(W(), e.kind, '', true); if (!opts.some(([v]) => v === (e.target ?? ''))) { if (opts[0]?.[0]) e.target = opts[0][0]; else delete e.target; }
            if (pctOf(e.kind) !== was) e.value = (e.value < 0 ? -1 : 1) * (pctOf(e.kind) ? 0.1 : 1);
            Object.assign(e, holdEffect(e, lim));
        } else if (m[3] === 'target') { if (el.value) e.target = el.value; else delete e.target; }
        else if (m[3] === 'value') {
            const x = Number(el.value); if (el.value === '' || !Number.isFinite(x)) return;
            e.value = holdEffect({ ...e, value: pctOf(e.kind) ? x / 100 : x }, lim).value;
            const shown = pctOf(e.kind) ? Math.round(e.value * 1000) / 10 : e.value; if (Number(el.value) !== shown) el.value = String(shown);
        } else {
            const v = el.value.trim(); if (v) e.when = v; else delete e.when;
            const err = v ? whenError(v) : ''; const s = el.parentElement?.querySelector('.mu-cw-err'); if (s) { s.textContent = err; s.hidden = !err; }
        }
        CW.dirty = true;
        if (el.tagName === 'SELECT') notify(); else dirtyMark();
    },
    'cw-where': (el) => {
        const a = W().actions[Number(el.dataset.i)]; if (!a) return;
        delete a.anywhere; delete a.home; delete a.place;
        if (el.value === 'anywhere') { a.anywhere = true; a.tags = []; } else if (el.value === 'home') { a.home = true; a.tags = []; } else if (el.value === 'place') { a.place = W().places.find(p => !p.link)?.id; a.tags = []; } else a.tags ??= [];
        CW.dirty = true; notify();
    },
    'cw-start-name': (el) => { CW.start!.name = el.value; document.querySelector('[data-act="cw-start-go"]')?.classList.toggle('is-dim', !el.value.trim()); if (CW.nameMiss && el.value.trim()) { CW.nameMiss = false; el.closest('.mu-cw-new-name')?.classList.remove('is-missing'); el.parentElement?.querySelector('.mu-miss-note')?.remove(); } },
});
export const _tr = tr;
