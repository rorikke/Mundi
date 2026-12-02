// The lifestyle shop: what the world sells (catalogs.shop), online or at the places that sell it, what you have, and
// what having it does. Vehicles shorten trips (a car drives you home after the last train), a good bed lifts your mood
// each morning, some items unlock things to do (an action with `needsItem`), services last some days, a case of wine
// holds six bottles, and a few things help a little (small effects, the best item per kind counting). What you order
// on the phone comes a day later (big things later still), while a store hands it over at once, and some weeks a store
// marks one of its categories down for a few days, so going there is worth it. The AI is told
// what you own in a line of its own (`shopLine`). Everything that reads what you own goes through `ownedDefs` (the
// `thingsOwned` hook in sim/hooks.ts), so a home's rooms and fixtures can join later in the same shape. There is no
// selling back and nothing is charged weekly. sim/life.ts re-exports the older names for its callers.
import { adultOn, nowAbs, toast, type Save } from '../core/store.js';
import { systemOn, type WorldDef, type ActionDef } from '../core/world.js';
import type { ShopItem } from '../core/presets.js';
import { cleanEffects, EFFECT_KINDS, type EffectDef } from '../core/traits.js';
import { priceOf } from './bills.js';
import { priceHere } from './worldstate.js';
import { book } from './ledger.js';
import { note } from './facts.js';
import { playerHomeId, placeOf } from './places.js';
import { weekday } from './time.js';
import { lifeOf } from './life.js';
import { thingsOwned, onDay, onHour, onAction, privateResults } from './hooks.js';
import { effectSources, effectMul } from './effects.js';
import { openNow } from './daynight.js';
import { whenHolds, parseWhen } from './when.js';
import { addStatus } from './needs.js';
import { addKeepsake, keepsakeDef, giftsGiven, drawnToYou } from './social.js';
import { earn } from './points.js';
import { skillName } from './hobbies.js';
import { sceneAct, isPrivateAct } from './actions.js';
import { sceneAt } from './homerooms.js';

export type Item = ShopItem;

/* ---------- categories and limits ---------- */

/** A category of the shop: its English name and icon, when the AI is told of what you own in it, and whether it's
 *  adult content (shown only with adult content on). */
export interface ShopCat { id: string; name: string; icon: string; told: 'always' | 'home' | 'no'; adult?: boolean }
/** The categories, in the order the Shop app shows them. A fixed list: a world's items name one of these. */
export const SHOP_CATS: ShopCat[] = [
    { id: 'home', name: 'Home & furniture', icon: '🛋️', told: 'home' },
    { id: 'kitchen', name: 'Kitchen', icon: '🍳', told: 'home' },
    { id: 'tech', name: 'Tech', icon: '💻', told: 'home' },
    { id: 'hobby', name: 'Hobbies & instruments', icon: '🎸', told: 'home' },
    { id: 'fashion', name: 'Fashion & accessories', icon: '👜', told: 'always' },
    { id: 'vehicle', name: 'Vehicles', icon: '🚲', told: 'always' },
    { id: 'luxury', name: 'Luxury', icon: '💎', told: 'always' },
    { id: 'wellness', name: 'Wellness & services', icon: '🧖', told: 'home' },
    { id: 'gift', name: 'Gifts to give', icon: '🎁', told: 'no' },
    { id: 'adult', name: 'Adult', icon: '🌹', told: 'home', adult: true },
    { id: 'explicit', name: 'Explicit', icon: '🔞', told: 'home', adult: true },
];
/** How far one item's effects may go (per kind and target only the best item counts): a share for `mul` kinds
 *  (±10%), an amount for `add` kinds (±1). */
export const SHOP_LIMITS = { mul: 0.1, add: 1 };
/** The most a service's end may be ahead, in its own lengths (a week's flowers: two weeks at most). */
export const SHOP_AHEAD = 2;
/** A need changed at once by a purchase (a spa day): at most this much each way. */
export const SHOP_NOW_MAX = 40;
/** The chance, on a day someone spends time at your home with you, that they come across one of your put-away adult
 *  things they didn't know of (once per thing and person). */
export const SHOP_FIND = 0.1;
/** The longest an order from the Shop app may take to arrive, in days. */
export const SHOP_SHIP_MAX = 14;
/** Store sales: the chance a store has one in a week (Monday to Sunday), how many days it runs, the share taken off. */
export const SHOP_SALE = { chance: 0.4, days: 3, off: [0.1, 0.15, 0.2] };
// How many things the AI is told of: out and about, at home, and adult things at home (one sentence).
const TOLD = { out: 3, home: 4, services: 3, adult: 3 };
// Kinds where less is better (a need draining slower, a lower price…): an item's best effect is its lowest.
const LOWER_IS_BETTER = new Set(['drain', 'price', 'risk', 'jealousy', 'fade']);

// The defaults of an item's optional fields (core/presets.ts), read here so worlds stay as they were written.
/** Its category: the one it names, `vehicle` when it has `travel`, else `home` (an unknown one reads as `home`). */
export const catOf = (it: Item): string => (it.cat ? (SHOP_CATS.some(c => c.id === it.cat) ? it.cat : 'home') : Number(it.travel) > 0 ? 'vehicle' : 'home');
export const shopCat = (it: Item): ShopCat => SHOP_CATS.find(c => c.id === catOf(it))!;
/** Sold in the phone's Shop app: as it says, else when it isn't sold at places. */
export const onlineOf = (it: Item): boolean => it.online ?? !it.at?.length;
/** When the AI is told of it: as it says, else as its category. */
export const toldOf = (it: Item): 'always' | 'home' | 'no' => it.told ?? shopCat(it).told;
/** Adult content: marked so, or in an adult category. */
export const isAdultItem = (it: Item) => !!it.adult || !!shopCat(it).adult;
const itemOk = (g: Save, it: Item) => !isAdultItem(it) || adultOn(g);
/** Kept for good once bought (into `player.items`): not a service, stock, something used at once or a gift to give. */
export const isKept = (it: Item) => !it.repeat && !it.keepsake && !it.now;
const daysOf = (it: Item) => Math.max(0, Math.round(Number(it.repeat?.days) || 0));
const stockOf = (it: Item) => Math.max(0, Math.round(Number(it.repeat?.stock) || 0));
/** Days an order of it from the Shop app takes to arrive: as it says, else a day for a thing (kept, stock, a gift to
 *  give) and none for a service or what's used at once (a booking starts when it's paid). */
export function shipOf(it: Item): number {
    const v = Number(it.ship);
    if (it.ship !== undefined && it.ship !== null && Number.isFinite(v)) return Math.max(0, Math.min(SHOP_SHIP_MAX, Math.round(v)));
    return daysOf(it) || Object.keys(it.now ?? {}).length ? 0 : 1;
}

/* ---------- the save ---------- */

/** What the shop keeps in the save besides `player.items` (the kept things): when each service ends (`until`, an
 *  absolute minute), the uses left of each stock item, how many times each was bought, the money spent by category,
 *  and who knows of which put-away adult item (`known[avatar]`: item ids). `looked[avatar]`: the last day they might
 *  have come across one; `found`: the last one found (who, what, when), told to the AI for a little while; `coming`:
 *  orders from the Shop app on their way, each with the day it arrives. */
export interface ShopState { until: Record<string, number>; stock: Record<string, number>; bought: Record<string, number>; spent: Record<string, number>; known: Record<string, string[]>;
    looked?: Record<string, number>; found?: { who: string; item: string; at: number }; coming?: { id: string; day: number }[] }
/** The shop's part of the save, for writing: created when first written, each part read with a default. */
export function shopOf(g: Save): ShopState {
    const s = ((g as any).shop ??= {}) as Partial<ShopState>;
    s.until ??= {}; s.stock ??= {}; s.bought ??= {}; s.spent ??= {}; s.known ??= {};
    return s as ShopState;
}
// For reading: the same, without writing anything into a save that has bought nothing yet.
const peek = (g: Save): Partial<ShopState> => ((g as any).shop ?? {}) as Partial<ShopState>;

/* ---------- what's sold ---------- */

export const shopItems = (w: WorldDef): Item[] => (systemOn(w, 'shop') ? (w.catalogs as any).shop ?? [] : []) as Item[];
// The catalog by id, kept with the list it was made from: made again when the list's length changes (an item added in
// the World creator) or an id isn't where it was (one renamed, or held but missing).
const byIdCache = new WeakMap<Item[], { n: number; map: Map<string, Item> }>();
function itemsById(w: WorldDef, fresh = false): Map<string, Item> {
    const list = shopItems(w), c = byIdCache.get(list);
    if (c && c.n === list.length && !fresh) return c.map;
    const map = new Map<string, Item>();
    for (const it of list) if (!map.has(it.id)) map.set(it.id, it);
    byIdCache.set(list, { n: list.length, map });
    return map;
}
/** A kept thing you bought (`player.items`). */
export const hasItem = (g: Save, id: string) => lifeOf(g).items.includes(id);
/** Days left of a service (rounded up; 0 when none is running). */
export const daysLeft = (g: Save, id: string) => Math.max(0, Math.ceil(((peek(g).until?.[id] ?? 0) - nowAbs(g)) / 1440));
/** Uses left of a stock item (a case of wine: bottles). */
export const stockLeft = (g: Save, id: string) => Math.max(0, peek(g).stock?.[id] ?? 0);
// (a save from before deliveries has none; anything that isn't a list reads as none)
const comingList = (g: Save): { id: string; day: number }[] => { const c = peek(g).coming; return Array.isArray(c) ? c.filter(x => x && typeof x.id === 'string') : []; };
/** Days until an order of it arrives (the soonest one), or 0 when none is on its way. */
export function arrivesIn(g: Save, id: string): number {
    const days = comingList(g).filter(x => x.id === id).map(x => Math.max(1, Math.round(Number(x.day) - g.day) || 1));
    return days.length ? Math.min(...days) : 0;
}
/** The orders on their way, the soonest first. */
export const onItsWay = (g: Save, w: WorldDef): { it: Item; days: number }[] => [...new Set(comingList(g).map(x => x.id))]
    .map(id => ({ it: itemsById(w).get(id)!, days: arrivesIn(g, id) })).filter(x => !!x.it && itemOk(g, x.it)).sort((a, b) => a.days - b.days);
// Its `when` holds now (an item without one always does).
const invited = (g: Save, w: WorldDef, it: Item) => !it.when || whenHolds(g, w, it.when, { key: `shop|${it.id}` });
// Sold `where` ('online', or the place you're at while it's open), adult content aside.
function soldAt(g: Save, w: WorldDef, it: Item, where: string): boolean {
    if (where === 'online') return onlineOf(it);
    return g.player.loc === where && !!it.at?.includes(where) && openNow(g, w, where);
}
/** What's offered `where`: `'online'` (the phone's Shop app) or a place id (you there, the place open). Adult items only
 *  with adult content on; an item whose `when` doesn't hold is hidden, unless you already have it (kept once bought). */
export function offers(g: Save, w: WorldDef, where: string): Item[] {
    return shopItems(w).filter(it => itemOk(g, it) && soldAt(g, w, it, where) && (invited(g, w, it) || holding(g, it.id)));
}
/** The categories with something sold `where` that its `when` still hides ("More by invitation."). */
export function moreByInvitation(g: Save, w: WorldDef, where: string): string[] {
    const out = new Set<string>();
    for (const it of shopItems(w)) if (it.when && itemOk(g, it) && soldAt(g, w, it, where) && !holding(g, it.id) && !invited(g, w, it)) out.add(catOf(it));
    return SHOP_CATS.map(c => c.id).filter(id => out.has(id));
}
/* ---------- store sales ---------- */

/** A store's sale: one of its categories marked down by `off` (a share) from day `from` to day `to`. */
export interface Sale { place: string; cat: string; off: number; from: number; to: number }
const H = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
// The categories a store can put on sale: those of the things it sells to everyone (not adult ones, not those behind a
// `when`), in the app's order, each with how many things of it the store sells (a store's main line comes up most).
// Kept with the list it was made from, like the catalog by id.
const saleCatsCache = new WeakMap<Item[], { n: number; map: Map<string, { cat: string; n: number }[]> }>();
function saleCats(w: WorldDef, place: string): { cat: string; n: number }[] {
    const list = shopItems(w);
    let c = saleCatsCache.get(list);
    if (!c || c.n !== list.length) saleCatsCache.set(list, c = { n: list.length, map: new Map() });
    let cats = c.map.get(place);
    if (!cats) {
        const sold = list.filter(it => it.at?.includes(place) && !isAdultItem(it) && !it.when).map(catOf);
        c.map.set(place, cats = SHOP_CATS.filter(x => !x.adult && sold.includes(x.id)).map(x => ({ cat: x.id, n: sold.filter(id => id === x.id).length })));
    }
    return cats;
}
// One of them, by a share of 0–1 along their counts.
function pickCat(cats: { cat: string; n: number }[], r: number): string {
    let left = r * cats.reduce((t, x) => t + x.n, 0);
    for (const x of cats) { left -= x.n; if (left < 0) return x.cat; }
    return cats[cats.length - 1].cat;
}
/** The sale at a store on a day, or null. Some weeks (`SHOP_SALE.chance`) a store marks one of its categories down for
 *  a few days inside that week; worked out from the game's seed, so nothing is kept in the save. */
export function saleAt(g: Save, w: WorldDef, place: string, day = g.day): Sale | null {
    if (!systemOn(w, 'shop') || !place || place === 'online') return null;
    const week = Math.floor((Math.max(1, day) - 1) / 7), key = `${g.world}|${(g as any).seed ?? ''}|sale|${place}|${week}`;
    if (H(key) >= SHOP_SALE.chance) return null;
    const cats = saleCats(w, place);
    if (!cats.length) return null;
    const from = week * 7 + 1 + Math.floor(H(`${key}|from`) * (8 - SHOP_SALE.days)), to = from + SHOP_SALE.days - 1;
    if (day < from || day > to) return null;
    return { place, cat: pickCat(cats, H(`${key}|cat`)), off: SHOP_SALE.off[Math.floor(H(`${key}|off`) * SHOP_SALE.off.length)], from, to };
}
/** The sales on today at the stores that sell something of the shop, the biggest first. */
export function salesNow(g: Save, w: WorldDef): Sale[] {
    const places = new Set(shopItems(w).flatMap(it => it.at ?? []));
    return [...places].map(p => saleAt(g, w, p)).filter((s): s is Sale => !!s).sort((a, b) => b.off - a.off || a.place.localeCompare(b.place));
}
/** The best sale on an item today at a store that sells it, or null (for the Shop app's card). */
export function itemSale(g: Save, w: WorldDef, it: Item): Sale | null {
    const cat = catOf(it);
    return (it.at ?? []).map(p => saleAt(g, w, p)).filter((s): s is Sale => !!s && s.cat === cat).sort((a, b) => b.off - a.off)[0] ?? null;
}

/** What a sale marks down: the store's things in its category, as its shelves show them (adult ones only with adult
 *  content on, one behind a `when` once it holds or while you have it). */
export const saleItems = (g: Save, w: WorldDef, s: Sale): Item[] =>
    shopItems(w).filter(it => it.at?.includes(s.place) && catOf(it) === s.cat && itemOk(g, it) && (invited(g, w, it) || holding(g, it.id)));

/** What an item costs now: the difficulty, then the prices where it's sold (online: where you live; at a place: that
 *  place, less its sale on the item's category), then what effects aimed at the shop take off (`shop`,
 *  `shop:<category>`: a perk, a service). `sale` false: the price before the store's sale. */
export function shopPrice(g: Save, w: WorldDef, it: Item, where = 'online', sale = true): number {
    const place = where === 'online' ? playerHomeId : where;
    const s = sale && where !== 'online' ? saleAt(g, w, where) : null, off = s && s.cat === catOf(it) ? 1 - s.off : 1;
    return Math.round(priceOf(g, it.price) * priceHere(g, w, place) * off * effectMul(g, w, 'price', ['shop', `shop:${catOf(it)}`], { exact: true }));
}
/** Why it can't be bought `where` right now ('' when it can): not sold here, kept already or on its way, a service
 *  already paid far enough ahead, not enough money. */
export function whyNotBuy(g: Save, w: WorldDef, it: Item, where = 'online'): string {
    if (!offers(g, w, where).some(x => x.id === it.id)) return 'That isn\'t sold here.';
    if (isKept(it) && hasItem(g, it.id)) return 'You already have it.';
    if (isKept(it) && arrivesIn(g, it.id)) return 'It\'s on its way.';
    const d = daysOf(it);
    if (d && (peek(g).until?.[it.id] ?? 0) - nowAbs(g) > d * 1440 * (SHOP_AHEAD - 1)) return `You have it for ${daysLeft(g, it.id)} more days.`;
    if (g.player.money < shopPrice(g, w, it, where)) return 'Not enough money.';
    return '';
}

/* ---------- buying ---------- */

// Hands a bought thing over: a kept thing goes into `player.items`; a service starts or runs longer (from its end,
// never more than two of its lengths ahead); stock adds its uses; `now` changes the needs at once; a gift to give adds
// its keepsake. Returns the life points' message when a new keepsake pays them ('' otherwise).
function handOver(g: Save, w: WorldDef, it: Item): string {
    const s = shopOf(g), now = nowAbs(g), id = it.id;
    if (isKept(it) && !hasItem(g, id)) lifeOf(g).items.push(id);
    const d = daysOf(it);
    if (d) s.until[id] = Math.min(now + SHOP_AHEAD * d * 1440, Math.max(now, s.until[id] ?? 0) + d * 1440);
    const n = stockOf(it);
    if (n) s.stock[id] = (s.stock[id] ?? 0) + n;
    for (const [need, v] of Object.entries(it.now ?? {})) if (Number.isFinite(Number(v))) addStatus(g, w, need, Math.max(-SHOP_NOW_MAX, Math.min(SHOP_NOW_MAX, Number(v))));
    if (it.keepsake) { addKeepsake(g, it.keepsake); return earn(g, w, 'keepsake', it.keepsake); }
    return '';
}
/** Buys an item `where` ('online' or the place you're at). Returns '' when bought, else why not. Bought at a place, or
 *  online when it ships at once (`shipOf` 0), it's handed over now; otherwise it's on its way and arrives that many
 *  days later, in the morning. */
export function buy(g: Save, w: WorldDef, id: string, where = 'online'): string {
    const it = shopItems(w).find(x => x.id === id);
    if (!it) return 'That isn\'t sold here.';
    const why = whyNotBuy(g, w, it, where);
    if (why) return why;
    const price = shopPrice(g, w, it, where);
    g.player.money -= price; book(g, it.name, -price);
    const s = shopOf(g), cat = catOf(it), ship = where === 'online' ? shipOf(it) : 0;
    if (ship) (s.coming = comingList(g)).push({ id, day: g.day + ship });
    else { const p = handOver(g, w, it); if (p) toast(p, 'success'); }
    s.bought[id] = (s.bought[id] ?? 0) + 1;
    s.spent[cat] = (s.spent[cat] ?? 0) + price;
    note(g, ship ? '{u} ordered: {0}.' : '{u} bought: {0}.', [it.name], [], g.player.loc, 'shop');
    return '';
}
// Each morning: the orders due today arrive (one that's gone from the world is dropped; with the shop off they wait).
onDay.push((g, w) => {
    const c = comingList(g);
    if (!c.length || !systemOn(w, 'shop')) return [];
    const out: string[] = [], left: { id: string; day: number }[] = [];
    for (const x of c) {
        if (Number(x.day) > g.day) { left.push(x); continue; }
        const it = itemsById(w).get(x.id);
        if (!it) continue;
        const p = handOver(g, w, it);
        if (itemOk(g, it)) out.push(`📦 Delivered: ${it.name}.`);
        if (p) out.push(p);
    }
    shopOf(g).coming = left;
    return out;
});

/* ---------- what you have ---------- */

// Holding an item of the shop: kept, a service not yet ended, or stock left.
const holding = (g: Save, id: string) => hasItem(g, id) || (peek(g).until?.[id] ?? 0) > nowAbs(g) || (peek(g).stock?.[id] ?? 0) > 0;
// The shop's entry: its items you hold, with the shop on and (adult ones) adult content on.
// (asked on every effect query, so it looks up only the ids you hold, not the whole catalog)
thingsOwned.push((g, w) => {
    const p = g.player as any, s = peek(g);
    if (!p.items?.length && !s.until && !s.stock) return [];
    const now = nowAbs(g);
    const ids = [...(Array.isArray(p.items) ? p.items as string[] : []), ...Object.keys(s.until ?? {}).filter(id => s.until![id] > now), ...Object.keys(s.stock ?? {}).filter(id => s.stock![id] > 0)];
    if (!ids.length) return [];
    let byId = itemsById(w);
    if (ids.some(id => byId.get(id)?.id !== id)) byId = itemsById(w, true);
    const seen = new Set<string>(), out: Item[] = [];
    for (const id of ids) { const it = byId.get(id); if (it && it.id === id && !seen.has(id) && itemOk(g, it)) { seen.add(id); out.push(it); } }
    return out;
});
/** Everything you own that counts right now, in a shop item's shape, from every `thingsOwned` entry. */
export const ownedDefs = (g: Save, w: WorldDef): Item[] => thingsOwned.flatMap(f => f(g, w));
/** Do you have it (an action's `needsItem`, `owns:`): anything you own by that id that counts right now (nothing with
 *  the shop off, and adult things nothing with adult content off). */
export const haveItem = (g: Save, w: WorldDef | null | undefined, id: string) => !!w && ownedDefs(g, w).some(it => it.id === id);
/** What you have of the shop, for the Yours tab: each with how it's held (kept, days left, uses left). */
export function yours(g: Save, w: WorldDef): { it: Item; kept: boolean; days: number; stock: number }[] {
    return shopItems(w).filter(it => itemOk(g, it) && holding(g, it.id)).map(it => ({ it, kept: hasItem(g, it.id), days: daysLeft(g, it.id), stock: stockLeft(g, it.id) }));
}

// Vehicles shorten every trip (the best one you own).
// (a mount you keep well fed counts too)
export const travelFactor = (g: Save, w?: WorldDef | null) => (w ? Math.min(1, ...ownedDefs(g, w).map(it => (Number(it.travel) > 0 ? Number(it.travel) : 1)), ...mountSpeeds(g, w)) : 1);
const mountSpeeds = (g: Save, w: WorldDef) => ((w.features as any)?.mounts === false ? [] : ((g as any).pets ?? []).map((p: any) => { const d = (w.pets ?? []).find(x => x.id === p.kind); return d?.mount && p.hunger > 20 ? Math.max(0.3, (d.speed ?? 0.6) - (p.bound ? Math.min(0.2, (p.level ?? 1) * 0.02) : 0)) : 1; }));
/** Mood gained when you wake up at home: the best bed you own (two beds don't add up). */
export const sleepMood = (g: Save, w: WorldDef) => Math.max(0, ...ownedDefs(g, w).map(it => Number(it.sleepMood) || 0));
/** You drive after the last train: a car of yours (`late`), with the shop on. */
export const drivesLate = (g: Save, w: WorldDef | null | undefined) => !!w && ownedDefs(g, w).some(it => !!it.late);

// A stock item is used up by the action that needs it (one use each time it's done); none left, it isn't offered.
onAction.push((g, w, a) => {
    const id = (w.actions.find(x => x.id === a.id) as ActionDef | undefined)?.needsItem;
    const s = peek(g).stock;
    if (!id || !s || !(s[id] > 0) || !systemOn(w, 'shop')) return;
    s[id]--;
    if (s[id] <= 0) delete s[id];
});
// Each morning: services that ended are forgotten (and said so).
onDay.push((g, w) => {
    const u = peek(g).until; if (!u) return [];
    const now = nowAbs(g), out: string[] = [];
    for (const [id, end] of Object.entries(u)) if (!(end > now)) {
        delete u[id];
        const it = shopItems(w).find(x => x.id === id);
        if (it && itemOk(g, it) && !it.now) out.push(`${it.icon ?? ''} ${it.name} has ended.`.trim());
    }
    return out;
});

/* ---------- what having it does ---------- */

const LIMITS = { pct: SHOP_LIMITS.mul, flat: SHOP_LIMITS.add };
// one effect is better than another of the same kind and target
const better = (a: EffectDef, b: EffectDef) => (LOWER_IS_BETTER.has(a.kind) ? a.value < b.value : a.value > b.value);
/** The small effects of what you own (sim/effects.ts): each item's held inside `SHOP_LIMITS` and kept while its `when`
 *  holds; per kind and target only the best item's counts (three good knives don't stack). */
// (housing) a home's rooms and fixtures are things of the same shape: they count here too, with the same limits and
// best-of, while the shop is off as well (they're the house's; sim/fixtures.ts says when they count)
export function shopEffects(g: Save, w: WorldDef): EffectDef[] {
    const shopOn = systemOn(w, 'shop'), fixtures = new Set((Array.isArray(w.homes?.fixtures) ? w.homes.fixtures : []).map(f => f?.id));
    if (!shopOn && !fixtures.size) return [];
    const best = new Map<string, EffectDef>();
    for (const it of ownedDefs(g, w)) {
        if (!it.effects?.length || (!shopOn && !fixtures.has(it.id))) continue;
        for (const e of cleanEffects(it.effects, LIMITS)) {
            if (e.when && !whenHolds(g, w, e.when, { key: `shop|${it.id}|${e.kind}` })) continue;
            const k = `${e.kind}|${e.target ?? ''}`, cur = best.get(k);
            if (!cur || better(e, cur)) best.set(k, e);
        }
    }
    return [...best.values()];
}
effectSources.push(shopEffects);

/* ---------- in words: what an item does (the Shop app's cards) ---------- */

const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
const plus = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v)}`;
const needName = (w: WorldDef, id: string) => w.statuses.find(s => s.id === id)?.name ?? id;
// An action's name as offered.
const actName = (a: ActionDef) => a.label || a.name;
// One effect in words ("Photography trains 5% faster").
function effectWords(w: WorldDef, e: EffectDef): string {
    const t = e.target ?? '', v = e.value;
    switch (e.kind) {
        case 'learn': return `${t && t !== 'all' ? skillName(w, t) : 'Every skill'} trains ${pct(v)} ${v >= 0 ? 'faster' : 'slower'}`;
        case 'drain': return `${t ? needName(w, t) : 'Needs'} ${t ? 'drains' : 'drain'} ${pct(v)} ${v <= 0 ? 'slower' : 'faster'}`;
        case 'warm': return t === 'new' ? `${plus(v)} on first impressions` : `${plus(v)} warmth (${t})`;
        case 'interview': return `${plus(v)} at job interviews`;
        case 'morning': return `${plus(v)} ${needName(w, t || 'mood').toLowerCase()} each morning`;
        case 'roll': return t === 'private' ? `${plus(v)} on private moments` : `${plus(v)} on ${t ? skillName(w, t) : 'every'} rolls`;
        case 'rest': {
            const what = t === 'sleep home' ? 'Sleep at home' : t === 'sleep together' ? 'Sleeping together' : t === 'bath' ? 'A bath' : t === 'food' ? 'A meal' : t ? `${t[0].toUpperCase()}${t.slice(1)}` : 'Rest';
            return `${what} restores ${pct(v)} more`;
        }
        case 'letting': return `Rent from your tenants ${v >= 0 ? '+' : '−'}${pct(v)}`;
        case 'price': return `Prices ${pct(v)} ${v <= 0 ? 'lower' : 'higher'}${t ? ` (${t})` : ''}`;
        case 'royalty': return `The museum's royalties ${v >= 0 ? '+' : '−'}${pct(v)}`;
        // (track 7)
        case 'venture': return `${t === 'cafe' ? 'Your café takes' : t === 'hotel' ? 'Your hotels take' : t ? `${w.ventures?.find(x => x.id === t)?.name ?? t} takes` : 'Your ventures take'} ${pct(v)} ${v >= 0 ? 'more' : 'less'}`;
        case 'find': return `Finds ${pct(v)} ${v >= 0 ? 'likelier' : 'less likely'}`;
        case 'renown': return `Renown ${v >= 0 ? '+' : '−'}${pct(v)}`;
        default: return `${e.kind} ${EFFECT_KINDS[e.kind]?.mode === 'mul' ? `${v >= 0 ? '+' : '−'}${pct(v)}` : plus(v)}${t ? ` (${t})` : ''}`;
    }
}
// What it unlocks: actions that need it, or name it in an `owns:` (adult ones only with adult content on).
function unlocksOf(g: Save, w: WorldDef, it: Item): ActionDef[] {
    const named = (a: ActionDef) => parseWhen(a.when).conds.some(c => c.key === 'owns' && !c.not && c.values.includes(it.id));
    return w.actions.filter(a => (!a.adult || adultOn(g)) && (a.needsItem === it.id || (!!a.when && named(a))));
}
/** What an item is for, the Shop app's filter: the uses in the order offered, with English names (the screens
 *  translate them). `plain`: kept things that do none of the others (a sofa, a dress). */
export const ITEM_USES = [
    { id: 'unlock', name: 'Unlocks something' },
    { id: 'skill', name: 'Skill training' },
    { id: 'needs', name: 'Needs & rest' },
    { id: 'social', name: 'People & dating' },
    { id: 'money', name: 'Work & money' },
    { id: 'travel', name: 'Getting around' },
    { id: 'gift', name: 'Gifts to give' },
    { id: 'service', name: 'Services & supplies' },
    { id: 'plain', name: 'Just to have' },
] as const;
export type ItemUse = typeof ITEM_USES[number]['id'];
// each effect kind's use (the private-moments roll goes to people, other rolls to skills)
const USE_OF: Partial<Record<string, ItemUse>> = {
    learn: 'skill', study: 'skill', roll: 'skill', reroll: 'skill',
    drain: 'needs', rest: 'needs', morning: 'needs',
    warm: 'social', jealousy: 'social', fade: 'social', hint: 'social', party: 'social', risk: 'social',
    interview: 'money', career: 'money', pay: 'money', perf: 'money', gain: 'money', points: 'money', price: 'money',
    letting: 'money', royalty: 'money', venture: 'money', find: 'money', renown: 'money', travel: 'travel',
};
/** The uses of an item (the same facts its card's lines come from). */
export function itemUses(g: Save, w: WorldDef, it: Item): ItemUse[] {
    const out = new Set<ItemUse>();
    if (unlocksOf(g, w, it).length) out.add('unlock');
    for (const e of cleanEffects(it.effects, LIMITS)) { const u = e.kind === 'roll' && e.target === 'private' ? 'social' : USE_OF[e.kind]; if (u) out.add(u); }
    if (Number(it.travel) > 0 || it.late) out.add('travel');
    if (Number(it.sleepMood) > 0 || Object.values(it.now ?? {}).some(v => Number(v))) out.add('needs');
    if (it.keepsake && keepsakeDef(w, it.keepsake).gift !== false) out.add('gift');
    if (it.repeat) out.add('service');
    if (!out.size && isKept(it)) out.add('plain');
    return ITEM_USES.map(u => u.id).filter(id => out.has(id));
}
/** What an item does, in words for its card: trips, driving late, mood on waking, its effects, what it unlocks, how
 *  long a service lasts or how many uses it holds, what it changes at once, the keepsake it gives. English interface
 *  text (the screens translate it). */
export function itemDoes(g: Save, w: WorldDef, it: Item): string[] {
    const out: string[] = [];
    if (Number(it.travel) > 0 && Number(it.travel) < 1) out.push(`Trips take ${pct(1 - Number(it.travel))} less time`);
    if (it.late) out.push('Drive after the last train');
    if (Number(it.sleepMood) > 0) out.push(`${plus(Number(it.sleepMood))} mood waking up at home`);
    for (const e of cleanEffects(it.effects, LIMITS)) out.push(effectWords(w, e));
    const unlocks = unlocksOf(g, w, it);
    if (unlocks.length) out.push(`Unlocks: ${[...new Set(unlocks.map(actName))].join(', ')}`);
    const d = daysOf(it), n = stockOf(it);
    if (d && !it.now) out.push(d === 1 ? 'Lasts a day' : `Lasts ${d} days`);
    if (n) out.push(n === 1 ? 'One use' : `${n} uses`);
    const now = Object.entries(it.now ?? {}).filter(([, v]) => Number(v)).map(([id, v]) => `${needName(w, id)} ${plus(Math.max(-SHOP_NOW_MAX, Math.min(SHOP_NOW_MAX, Number(v))))}`);
    if (now.length) out.push(`At once: ${now.join(', ')}`);
    // a gift to give (what most keepsakes are), else what you keep, by name when it isn't the item's own
    if (it.keepsake) { const k = keepsakeDef(w, it.keepsake); out.push(k.gift !== false ? 'Can be given as a gift' : k.name.toLowerCase() === String(it.name ?? '').toLowerCase() ? 'Yours to keep' : `Gives: ${k.name}`); }
    return out;
}

/* ---------- what the AI is told ---------- */

const dearest = (a: Item, b: Item) => (Number(b.price) || 0) - (Number(a.price) || 0);
// The verb for something seen on you (a car is driven, a bike ridden, clothes and a watch worn).
const verbOf = (it: Item) => (catOf(it) === 'vehicle' ? (it.late ? 'drives' : Number(it.travel) > 0 ? 'rides' : 'owns') : catOf(it) === 'fashion' || catOf(it) === 'luxury' ? 'wears' : 'has');
// Items told in one sentence: their own `ai` lines, then the rest by verb ("{{user}} wears: …; drives: …").
function toldWords(list: Item[], head: (parts: string) => string): string {
    const own = list.filter(it => it.ai?.trim()).map(it => it.ai!.trim().replace(/([^.!?])$/, '$1.'));
    const byVerb = new Map<string, string[]>();
    for (const it of list.filter(x => !x.ai?.trim())) { const v = verbOf(it); byVerb.set(v, [...(byVerb.get(v) ?? []), it.name]); }
    const rest = [...byVerb].map(([v, names]) => `${v}: ${names.join(', ')}`).join('; ');
    return [rest ? head(rest) : '', ...own].filter(Boolean).join(' ');
}
// How long a service paid ahead still lasts: whole weeks as weeks ("two more weeks"), else days ("10 more days").
const WEEKS = ['', 'one more week', 'two more weeks', 'three more weeks', 'four more weeks'];
export const serviceLeft = (d: number): string => (d <= 1 ? 'today' : d % 7 ? `${d} more days` : WEEKS[d / 7] ?? `${d / 7} more weeks`);
const serviceWords = (g: Save, it: Item) => `${it.name} (${serviceLeft(daysLeft(g, it.id))})`;
// Adult things you have: owned ones, and those whose keepsake you hold (a blindfold bought as a gift to give).
// (housing) a home's adult fixtures (a bedroom suite) are adult things of yours too, told under the same rules; their
// `ai` is a noun phrase (the home's line lists fixtures), so it stands for their name here
const fixtureList = (w: WorldDef): Item[] => (Array.isArray(w.homes?.fixtures) ? w.homes.fixtures : []).filter(f => !!f?.id);
// The name of what an action needs (`needsItem`): a shop item or a home's fixture (the home bar), else its id.
export const neededName = (w: WorldDef, id: string): string => [...shopItems(w), ...fixtureList(w)].find(x => x.id === id)?.name ?? id;
const isFixtureOf = (w: WorldDef, it: Item) => fixtureList(w).some(f => f.id === it.id);
const thingName = (w: WorldDef, it: Item) => (isFixtureOf(w, it) ? it.ai?.trim().replace(/[.!]$/, '') || it.name : it.name);
function adultThings(g: Save, w: WorldDef): Item[] {
    const held = new Set(Object.entries(((g.player as any).keepsakes ?? {}) as Record<string, number>).filter(([, n]) => n > 0).map(([id]) => id));
    const owned = new Set(ownedDefs(g, w).map(it => it.id));
    return [...shopItems(w), ...fixtureList(w)].filter(it => isAdultItem(it) && toldOf(it) !== 'no' && (owned.has(it.id) || (!!it.keepsake && held.has(it.keepsake)))).sort(dearest);
}
const seenOf = (it: Item) => it.seen ?? 'away';
/** Who knows of a put-away thing: from a private action with them that used it, finding it, or having it as a gift. */
export function knowsOf(g: Save, w: WorldDef, avatar: string, it: Item): boolean {
    return !!peek(g).known?.[avatar]?.includes(it.id) || (!!it.keepsake && !!giftsGiven(g)[avatar]?.includes(it.keepsake));
}
// The people at your home with you, when every one of them is a partner or drawn to you (else none: adult things
// aren't told with a friend, family or a colleague over, nor with nobody there to see them).
function intimateCompany(g: Save, w: WorldDef): { avatar: string; name: string }[] {
    if (g.player.loc !== playerHomeId || !adultOn(g)) return [];
    const here = sceneAt(g, w, playerHomeId);
    return here.length && here.every(r => drawnToYou(g, w, r.avatar)) ? here.map(r => ({ avatar: r.avatar, name: r.name.split(/\s+/)[0] })) : [];
}
// The adult part: what's in sight in the bedroom, and what's put away with who knows of it. One sentence at most.
function adultLine(g: Save, w: WorldDef): string {
    const who = intimateCompany(g, w);
    if (!who.length) return '';
    const list = adultThings(g, w).slice(0, TOLD.adult);
    if (!list.length) return '';
    const out = list.filter(it => seenOf(it) === 'out'), away = list.filter(it => seenOf(it) === 'away');
    const parts: string[] = [], said = out.filter(it => it.ai?.trim() && !isFixtureOf(w, it)).map(it => it.ai!.trim().replace(/([^.!?])$/, '$1.'));
    const plain = out.filter(it => !it.ai?.trim() || isFixtureOf(w, it));
    if (plain.length) parts.push(`In {{user}}'s bedroom, in plain sight: ${plain.map(it => thingName(w, it)).join(', ')}`);
    if (away.length) {
        const known = (it: Item) => who.filter(p => knowsOf(g, w, p.avatar, it)).map(p => p.name);
        const words = away.map(it => {
            const k = known(it), unknown = who.filter(p => !k.includes(p.name)).map(p => p.name);
            return `${thingName(w, it)} (${!unknown.length ? `${k.join(' and ')} ${k.length > 1 ? 'know' : 'knows'} of it` : k.length ? `${k.join(' and ')} ${k.length > 1 ? 'know' : 'knows'} of it; ${unknown.join(' and ')} not` : `unknown to ${unknown.join(' and ')}`})`;
        });
        parts.push(`put away out of sight, where nobody sees them unless {{user}} brings them out: ${words.join(', ')}`);
    }
    const s = parts.join('; ');
    return [s ? `${s[0].toUpperCase()}${s.slice(1)}.` : '', ...said].filter(Boolean).join(' ');
}
// Just now someone came across one of your put-away things (for an hour, while they're still here with you).
function foundLine(g: Save, w: WorldDef): string {
    const f = peek(g).found;
    if (!f || nowAbs(g) - f.at > 60 || !adultOn(g) || g.player.loc !== playerHomeId) return '';
    const r = g.cast[f.who], it = shopItems(w).find(x => x.id === f.item);
    if (!r || !it || !sceneAt(g, w, playerHomeId).includes(r)) return '';
    const name = r.name.split(/\s+/)[0];
    return `Just now ${name} came across {{user}}'s ${it.name} put away in a drawer: play ${name}'s reaction.`;
}
// A sale at the store you're at (the AI may mention it; the engine sets the prices).
function saleLine(g: Save, w: WorldDef): string {
    const s = saleAt(g, w, g.player.loc);
    if (!s) return '';
    const cat = SHOP_CATS.find(c => c.id === s.cat)?.name.toLowerCase() ?? s.cat;
    return `${placeOf(g, w, s.place)?.name ?? 'This store'} has a sale on ${cat} ${s.to === g.day ? 'ending today' : `until ${weekday(s.to)}`}: ${Math.round(s.off * 100)}% off.`;
}
/** What the AI is told of what you own (sim/prompt.ts, after the ventures' line). Out and about, the dearest things
 *  people can see on you; at home, the dearest things there and the services running. Adult things only at home with
 *  partners or people drawn to you there (in sight, or put away with who knows of them); during a private action,
 *  only what it uses. Gifts to give are never told. Nothing with the shop off. */
export function shopLine(g: Save, w: WorldDef): string {
    if (!systemOn(w, 'shop')) return '';
    // a private action going on: what it uses, in use (the rest is left out): the item it needs, and those whose
    // keepsake its condition asks you to hold (a blindfold bought as a gift)
    const act = sceneAct(g);
    if (act && isPrivateAct(g, act.a)) {
        const holds = parseWhen(act.a.when).conds.filter(c => c.key === 'holds' && !c.not).flatMap(c => c.values);
        const used = [...shopItems(w), ...fixtureList(w)].filter(x => itemOk(g, x) && (x.id === act.a.needsItem || (!!x.keepsake && holds.includes(x.keepsake) && ((g.player as any).keepsakes?.[x.keepsake] ?? 0) > 0))).slice(0, TOLD.adult);
        const said = used.filter(it => it.ai?.trim() && !isFixtureOf(w, it)).map(it => it.ai!.trim().replace(/([^.!?])$/, '$1.')), plain = used.filter(it => !it.ai?.trim() || isFixtureOf(w, it));
        return [plain.length ? `In use right now: ${plain.map(it => thingName(w, it)).join(', ')}.` : '', ...said].filter(Boolean).join(' ');
    }
    // (a home's own fixtures are told by its own line, sim/fixtures.ts; adult ones stay here, under the rules below)
    const fixtures = new Set((Array.isArray(w.homes?.fixtures) ? w.homes.fixtures : []).map(f => f?.id));
    const owned = ownedDefs(g, w).filter(it => !isAdultItem(it) && catOf(it) !== 'gift' && !fixtures.has(it.id));
    const atHome = g.player.loc === playerHomeId;
    const parts: string[] = [];
    if (!atHome) parts.push(toldWords(owned.filter(it => toldOf(it) === 'always').sort(dearest).slice(0, TOLD.out), s => `{{user}} ${s}.`));
    if (!atHome) parts.push(saleLine(g, w));
    else {
        const things = owned.filter(it => toldOf(it) === 'home' && isKept(it)).sort(dearest).slice(0, TOLD.home);
        const services = owned.filter(it => toldOf(it) === 'home' && !isKept(it) && daysLeft(g, it.id) > 0 && !it.now).sort(dearest).slice(0, TOLD.services);
        const own = things.filter(it => it.ai?.trim()).map(it => it.ai!.trim().replace(/([^.!?])$/, '$1.'));
        const list = [...things.filter(it => !it.ai?.trim()).map(it => it.name), ...services.map(it => serviceWords(g, it))];
        if (list.length) parts.push(`At {{user}}'s home: ${list.join(', ')}.`);
        parts.push(...own, adultLine(g, w), foundLine(g, w));
    }
    return parts.filter(Boolean).join(' ');
}

/* ---------- who knows of your put-away things ---------- */

const learnOf = (g: Save, avatar: string, id: string) => { const k = (shopOf(g).known[avatar] ??= []); if (!k.includes(id)) k.push(id); };
// A private action done with someone, using one of your things: they know of it now.
privateResults.push((g, w, x, done) => {
    const id = x.a.needsItem;
    if (!id || done.stopped || !systemOn(w, 'shop') || ![...shopItems(w), ...fixtureList(w)].some(it => it.id === id && isAdultItem(it))) return;
    for (const a of done.with) learnOf(g, a, id);
});
// On a day someone spends time at your home with you (everyone there drawn to you), a small chance they come across one
// of your put-away things they didn't know of; the AI is told it just happened.
onHour.push((g, w) => {
    if (!systemOn(w, 'shop') || g.player.loc !== playerHomeId || !adultOn(g)) return [];
    // (what's put away first: who is home means placing everyone, and most hours there's nothing to come across)
    const away = adultThings(g, w).filter(it => seenOf(it) === 'away' && !isFixtureOf(w, it));   // (a room isn't found in a drawer)
    if (!away.length) return [];
    const who = intimateCompany(g, w);
    if (!who.length) return [];
    for (const p of who) {
        const looked = peek(g).looked?.[p.avatar];
        if (looked === g.day) continue;
        const left = away.filter(it => !knowsOf(g, w, p.avatar, it));
        if (!left.length) continue;
        const s = shopOf(g); (s.looked ??= {})[p.avatar] = g.day;
        if (Math.random() >= SHOP_FIND) continue;
        const it = left[Math.floor(Math.random() * left.length)];
        learnOf(g, p.avatar, it.id);
        s.found = { who: p.avatar, item: it.id, at: nowAbs(g) };
        return [`${p.name} came across your ${it.name}.`];
    }
    return [];
});
