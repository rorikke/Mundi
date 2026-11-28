// The Shop app (phone, system `shop`): what money buys, in tabs by category (only the ones with something offered;
// Adult and Explicit only with adult content on), Here at a place that sells (its stock, and the gifts sold there as
// keepsakes), and Yours (kept things, services with the days left, stock with the uses left). A card: icon, name,
// description, price, what the engine says the item does, and Buy / Owned / Buy again; tapping its picture opens it large. Items whose `when` doesn't hold
// are hidden; a category with some says "More by invitation." once. Hide owned leaves out the kept things you have.
// Online, a card says when an order would arrive and where a store has it on sale; an order on its way shows in Yours.
// Sales lists the stores' sales on today with what they mark down (store-only things too, to buy there).
// Search (the name, description and what it does, in English or as shown) and the uses filter narrow every tab at once:
// tabs with nothing left are hidden, so the tabs that stay show where the matches are.
// Unfolded, like Messages: your money and the tabs as a list on the left (how many for sale, how many yours), the tab's
// cards side by side on the right. Also the HUD's "Shop here" row at such a place. The engine owns every number
// (sim/shop.ts); this file only draws and calls.
import { esc, game, toast, notify, saveGame, adultOn, SAVE, type Save } from '../core/store.js';
import { getWorld, systemOn, type WorldDef, type KeepsakeDef } from '../core/world.js';
import { num } from '../core/safe.js';
import { money } from '../sim/needs.js';
import { refreshPrompt } from '../sim/prompt.js';
import { placeOf } from '../sim/places.js';
import { giftsForSale, giftPrice } from '../sim/social.js';
import * as S from '../sim/shop.js';
import { SHOP_CATS, shopItems, offers, ownedDefs, hasItem, catOf, type Item, type ShopCat, type ShopState } from '../sim/shop.js';
import { ACT, INPUT } from './reg.js';
import { tr } from '../core/tr.js';

import { itemDoes, isKept as kept, whyNotBuy as whyNot, moreByInvitation as invitedCats, daysLeft as daysOf, serviceLeft,
    stockLeft as stockOf, shopPrice as priceAt, buy as buyAt, itemUses, ITEM_USES, type ItemUse } from '../sim/shop.js';
import { saleAt, salesNow, saleItems, itemSale, shipOf, arrivesIn, onItsWay, type Sale } from '../sim/shop.js';
import { weekday } from '../sim/time.js';
import { itemIco } from './itempic.js';
import { icon } from './icons.js';
const offeredAt = offers;

/** What the app shows (memory only): the tab (`here`, `yours` or a category id; '' picks the first there is), Hide
 *  owned, the search (`q`) and the use shown ('' every one). */
export const SH = { tab: '', hideOwned: false, q: '', use: '' as ItemUse | '' };
SAVE.hooks.push(() => { SH.tab = ''; SH.q = ''; SH.use = ''; });

const catShown = (g: Save, c: ShopCat) => !c.adult || adultOn(g);
const peek = (g: Save): Partial<ShopState> => ((g as any).shop ?? {}) as Partial<ShopState>;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('{0}', String(n)));

/** The phone's place: the place you're at, when the shop sells something there (or a gift is sold there). */
const herePlace = (g: Save, w: WorldDef): string => (systemOn(w, 'shop') && g.player.loc && g.player.loc !== 'online' && (offeredAt(g, w, g.player.loc).length || giftsForSale(g, w).length) ? g.player.loc : '');

/** How many of the shop's things are offered where you are (0 elsewhere, or with the system off). */
export const shopHereCount = (g: Save, w: WorldDef): number => (systemOn(w, 'shop') && g.player.loc ? offeredAt(g, w, g.player.loc).length : 0);

/* ---------- search and the uses filter ---------- */

// Lower case without accents, so "cafe" finds "Café" and "musica" finds "Música".
const fold = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// An item's searchable text and uses, worked out once per drawing (what it unlocks reads every action).
let memo = new Map<string, { text: string; uses: ItemUse[] }>();
const filtering = () => !!SH.q.trim() || !!SH.use;
// Each word of the search is somewhere in the text, and the item has the use picked.
function passes(text: string, uses: readonly string[]): boolean {
    if (SH.use && !uses.includes(SH.use)) return false;
    return fold(SH.q).split(/\s+/).filter(Boolean).every(x => text.includes(x));
}
// (the English text and, in another language, the text as shown)
const textOf = (parts: (string | undefined)[]) => fold(parts.filter(Boolean).flatMap(t => { const s = String(t), o = tr(s); return o === s ? [s] : [s, o]; }).join('\n'));
function factsOf(g: Save, w: WorldDef, it: Item) {
    let f = memo.get(it.id);
    if (!f) memo.set(it.id, f = { text: textOf([it.name, it.desc, S.shopCat(it).name, ...itemDoes(g, w, it)]), uses: itemUses(g, w, it) });
    return f;
}
const matches = (g: Save, w: WorldDef, it: Item) => { const f = factsOf(g, w, it); return passes(f.text, f.uses); };
const giftMatches = (k: KeepsakeDef) => !filtering() || passes(textOf([k.name, k.desc, 'Can be given as a gift']), ['gift']);
const shown = (g: Save, w: WorldDef, list: Item[]) => (filtering() ? list.filter(it => matches(g, w, it)) : list);
const noMatch = '<p class="mu-muted mu-shop-allown">Nothing matches.</p>';
// The search box, the uses (only those something in the shop has) and Clear while either is set.
function finder(g: Save, w: WorldDef, place: string): string {
    const pool = [...offeredAt(g, w, 'online'), ...(place ? offeredAt(g, w, place) : []), ...ownedDefs(g, w)].filter(it => catShown(g, S.shopCat(it)));
    const have = new Set<string>(pool.flatMap(it => factsOf(g, w, it).uses));
    if (place && giftsForSale(g, w, place).length) have.add('gift');
    const opts = ITEM_USES.filter(u => have.has(u.id) || u.id === SH.use);
    const uses = opts.length > 1 || SH.use ? `<select data-input="sh-use" aria-label="${esc('Filter by use')}" title="${esc('Filter by use')}"><option value="">${esc('Every use')}</option>${opts.map(u => `<option value="${esc(u.id)}" ${u.id === SH.use ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>` : '';
    return `<div class="mu-shop-find"><div class="mu-ph-search">${icon('search')}<input type="search" placeholder="${esc('Search the shop')}" value="${esc(SH.q)}" data-input="sh-q" data-focus="sh-q" autocomplete="off"></div>
        ${uses}${filtering() ? `<button class="mu-shop-clear" data-act="sh-clear">${esc('Clear')}</button>` : ''}</div>`;
}

/* ---------- a card ---------- */

function leftWords(g: Save, it: Item): string {
    const d = daysOf(g, it.id), stock = stockOf(g, it.id);
    if (d > 0) return d === 1 ? '1 day left' : serviceLeft(d);
    if (stock > 0) return plural(stock, '1 left', '{0} left');
    return '';
}
// When a sale ends, and how much it takes off.
const untilWords = (g: Save, s: Sale) => (s.to <= g.day ? 'ends today' : `until ${weekday(s.to)}`);
const pctOff = (s: Sale) => Math.round(s.off * 100);
const catName = (id: string) => SHOP_CATS.find(c => c.id === id)?.name ?? id;
const arrivalWords = (d: number) => (d <= 1 ? 'Arrives tomorrow' : `Arrives in ${d} days`);
function card(g: Save, w: WorldDef, it: Item, where: string, canBuy = true): string {
    const price = priceAt(g, w, it, where), why = whyNot(g, w, it, where);
    const owned = kept(it) && hasItem(g, it.id), left = leftWords(g, it);
    const again = !kept(it) && (!!left || num(peek(g).bought?.[it.id]) > 0);
    const does = itemDoes(g, w, it).map(t => `<li>${esc(t)}</li>`).join('');
    const online = where === 'online', coming = online ? arrivesIn(g, it.id) : 0, waiting = kept(it) && coming > 0;
    // at a store with a sale on its category, the price before it, struck through
    const here = online ? null : saleAt(g, w, where), was = here && here.cat === catOf(it) ? priceAt(g, w, it, where, false) : 0;
    const ship = online && canBuy && !owned && !waiting ? shipOf(it) : 0, away = online && !owned && !waiting ? itemSale(g, w, it) : null;
    const act = owned ? '<em>Owned</em>' : waiting ? '<em>On its way</em>'
        : canBuy ? `<button data-act="shop-buy" data-id="${esc(it.id)}" data-where="${esc(where)}" ${why ? `aria-disabled="true" title="${esc(why.replace(/\.$/, ''))}"` : ''}>${again ? 'Buy again' : 'Buy'}</button>` : '';
    // (what's left, when an order arrives or would, a sale elsewhere: one block of notes under the description)
    const notes = [
        left ? `<small class="mu-shop-left">${esc(left)}</small>` : '',
        coming ? `<small class="mu-shop-left">${esc(arrivalWords(coming))}</small>` : '',
        ship ? `<small class="mu-shop-ship">${esc(ship === 1 ? 'Delivered tomorrow' : `Delivered in ${ship} days`)}</small>` : '',
        away ? `<small class="mu-shop-sale"><i aria-hidden="true">🏷️</i> ${esc(`On sale at ${placeOf(g, w, away.place)?.name ?? away.place}: ${money(w, priceAt(g, w, it, away.place))} · ${untilWords(g, away)}`)}</small>` : '',
    ].join('');
    return `<article class="mu-shop-item ${owned ? 'is-owned' : ''}" data-item="${esc(it.id)}">${itemIco(w, it, '', true)}
        <span><b data-notr>${esc(it.name)}</b>${it.desc ? `<small data-notr>${esc(it.desc)}</small>` : ''}${does ? `<ul class="mu-shop-does">${does}</ul>` : ''}
        <small class="mu-shop-price">${was ? `<s>${esc(money(w, was))}</s> ` : ''}${esc(money(w, price))}</small>${notes ? `<span class="mu-shop-notes">${notes}</span>` : ''}</span>${act}</article>`;
}
// A gift sold at the place as a keepsake (its "Buy a gift" row in the scene does the same).
function giftCard(g: Save, w: WorldDef, k: KeepsakeDef): string {
    const price = giftPrice(g, w, k), poor = num(g.player.money) < price;
    return `<article class="mu-shop-item" data-item="${esc(k.id)}">${itemIco(w, k, '', true)}<span><b data-notr>${esc(k.name)}</b>${k.desc ? `<small data-notr>${esc(k.desc)}</small>` : ''}
        <small class="mu-shop-price">${esc(money(w, price))}</small></span>
        <button data-act="buy-gift" data-id="${esc(k.id)}" ${poor ? 'aria-disabled="true" title="Not enough money"' : ''}>Buy</button></article>`;
}
// (cheapest first, as a shop window would)
const cheapestFirst = (g: Save, w: WorldDef, where: string, list: Item[]) => list.map(it => ({ it, p: priceAt(g, w, it, where) })).sort((a, b) => a.p - b.p).map(x => x.it);
const invite = '<p class="mu-muted mu-shop-invite">More by invitation.</p>';
// A kept thing you have (left out with Hide owned; services and stock can always be bought again).
const isOwned = (g: Save, it: Item) => kept(it) && hasItem(g, it.id);
const unowned = (g: Save, list: Item[]) => (SH.hideOwned ? list.filter(it => !isOwned(g, it)) : list);
// What a tab lists before Hide owned: what's offered there that the search and the use let through.
const catList = (g: Save, w: WorldDef, cat: string) => shown(g, w, offeredAt(g, w, 'online').filter(it => catOf(it) === cat));
const hereList = (g: Save, w: WorldDef, place: string) => shown(g, w, offeredAt(g, w, place).filter(it => catShown(g, S.shopCat(it))));
const hereGifts = (g: Save, w: WorldDef, place: string) => giftsForSale(g, w, place).filter(giftMatches);
const yoursList = (g: Save, w: WorldDef) => shown(g, w, ownedDefs(g, w).filter(it => catShown(g, S.shopCat(it))));
const comingList = (g: Save, w: WorldDef) => shown(g, w, onItsWay(g, w).map(x => x.it).filter(it => catShown(g, S.shopCat(it))));
// Each sale on today with what it marks down that the search and the use let through (a sale with nothing left out).
const saleLists = (g: Save, w: WorldDef) => salesNow(g, w).map(s => ({ s, list: shown(g, w, saleItems(g, w, s)) })).filter(x => x.list.length);
const allOwned = '<p class="mu-muted mu-shop-allown">You own everything here.</p>';
const hideToggle = () => `<label class="mu-shop-hide"><input type="checkbox" data-input="sh-hide" ${SH.hideOwned ? 'checked' : ''}><span>${esc('Hide owned')}</span></label>`;

/* ---------- the tabs ---------- */

function tabsOf(g: Save, w: WorldDef, place: string): { id: string; name: string; icon: string }[] {
    const on = shown(g, w, offeredAt(g, w, 'online'));
    const here = !!place && (!filtering() || hereList(g, w, place).length > 0 || hereGifts(g, w, place).length > 0);
    return [
        ...(here ? [{ id: 'here', name: 'Here', icon: '📍' }] : []),
        ...SHOP_CATS.filter(c => catShown(g, c) && on.some(it => catOf(it) === c.id)).map(c => ({ id: c.id, name: c.name, icon: c.icon })),
        // (after the categories, so the app doesn't open on it)
        ...(saleLists(g, w).length ? [{ id: 'sales', name: 'On sale', icon: '🏷️' }] : []),
        { id: 'yours', name: 'Yours', icon: '🧺' },
    ];
}
function catTab(g: Save, w: WorldDef, cat: string): string {
    const all = catList(g, w, cat), on = cheapestFirst(g, w, 'online', unowned(g, all));
    if (!all.length && filtering()) return noMatch;
    return `${on.length || !all.length ? on.map(it => card(g, w, it, 'online')).join('') : allOwned}${invitedCats(g, w, 'online').includes(cat) ? invite : ''}`;
}
function hereTab(g: Save, w: WorldDef, place: string): string {
    const all = hereList(g, w, place), on = cheapestFirst(g, w, place, unowned(g, all));
    const hidden = !filtering() && invitedCats(g, w, place).some(c => catShown(g, SHOP_CATS.find(x => x.id === c) ?? SHOP_CATS[0]));
    const gifts = hereGifts(g, w, place);
    const name = placeOf(g, w, place)?.name ?? '', sale = saleAt(g, w, place);
    const banner = sale ? `<p class="mu-shop-sale is-banner"><i aria-hidden="true">🏷️</i> ${esc(`Sale here: ${catName(sale.cat)}, ${pctOff(sale)}% off · ${untilWords(g, sale)}`)}</p>` : '';
    return `<p class="mu-shop-where"><small>Sold at</small> <b data-notr>${esc(name)}</b></p>${banner}${on.length || !all.length ? on.map(it => card(g, w, it, place)).join('') : allOwned}${hidden ? invite : ''}
        ${gifts.length ? `<h4 class="mu-shop-sub">Gifts sold here</h4>${gifts.map(k => giftCard(g, w, k)).join('')}` : ''}`;
}
// The stores' sales on today: each store and what it marks down, cheapest first (bought from here only while you're
// at that store and it's open).
function salesTab(g: Save, w: WorldDef): string {
    const sales = saleLists(g, w);
    if (!sales.length) return filtering() ? noMatch : '<p class="mu-muted">No sales today.</p>';
    return sales.map(({ s, list }) => {
        const atStore = new Set(offeredAt(g, w, s.place).map(it => it.id));
        const cards = cheapestFirst(g, w, s.place, unowned(g, list)).map(it => card(g, w, it, s.place, atStore.has(it.id))).join('');
        return `<h4 class="mu-shop-sub">🏷️ <b data-notr>${esc(placeOf(g, w, s.place)?.name ?? s.place)}</b></h4>
            <p class="mu-shop-sale">${esc(`Sale on ${catName(s.cat)}: ${pctOff(s)}% off · ${untilWords(g, s)}`)}</p>${cards || allOwned}`;
    }).join('');
}
function yoursTab(g: Save, w: WorldDef): string {
    const mine = yoursList(g, w), coming = comingList(g, w);
    if (!mine.length && !coming.length) return filtering() ? noMatch : '<p class="mu-muted">Nothing bought yet.</p>';
    const way = coming.length ? `<h4 class="mu-shop-sub">📦 ${esc('On its way')}</h4>${coming.map(it => card(g, w, it, 'online', false)).join('')}` : '';
    // (a service or stock can be bought again from here, where it's sold online)
    const online = new Set(offeredAt(g, w, 'online').map(it => it.id));
    return way + SHOP_CATS.filter(c => mine.some(it => catOf(it) === c.id)).map(c => `<h4 class="mu-shop-sub">${esc(c.icon)} ${esc(c.name)}</h4>${mine.filter(it => catOf(it) === c.id).map(it => card(g, w, it, 'online', online.has(it.id))).join('')}`).join('');
}

/* ---------- the app ---------- */

// How many a tab holds, for the unfolded list: for sale (and how many of them are yours), or yours.
function tabCount(g: Save, w: WorldDef, id: string, place: string): string {
    if (id === 'yours') return String(yoursList(g, w).length + comingList(g, w).length);
    if (id === 'sales') return String(saleLists(g, w).reduce((n, x) => n + x.list.length, 0));
    const list = id === 'here' ? hereList(g, w, place) : catList(g, w, id);
    const n = list.length + (id === 'here' ? hereGifts(g, w, place).length : 0), mine = list.filter(it => isOwned(g, it)).length;
    return mine ? `${mine}/${n}` : String(n);
}
// Unfolded: your money and the tabs on the left, the open tab's cards on the right (its key changes with the tab, so
// each opens at its top).
function wideShop(g: Save, w: WorldDef, head: string, tabs: { id: string; name: string; icon: string }[], tab: string, place: string, body: string): string {
    const t = tabs.find(x => x.id === tab)!;
    const rows = tabs.map(x => `<button class="mu-shop-row ${x.id === tab ? 'is-on' : ''}" data-act="sh-tab" data-v="${esc(x.id)}" aria-pressed="${x.id === tab}">
        <i aria-hidden="true">${esc(x.icon)}</i><b>${esc(x.name)}</b><small>${esc(tabCount(g, w, x.id, place))}</small></button>`).join('');
    return `${head}<div class="mu-ph-split mu-shop-split"><div class="mu-ph-pane is-list" data-keep="sh-pane-list"><div class="mu-ph-body mu-shop">
            <section class="mu-ph-card mu-shop-wallet"><small>${esc('Your money')}</small><b>${esc(money(w, num(g.player.money)))}</b></section>
            ${finder(g, w, place)}${tab === 'yours' ? '' : hideToggle()}<nav class="mu-shop-rows">${rows}</nav></div></div>
        <div class="mu-ph-pane is-open" data-keep="sh-pane-${esc(tab)}"><div class="mu-ph-body mu-shop">
            <h3 class="mu-shop-title"><i aria-hidden="true">${esc(t.icon)}</i><b>${esc(t.name)}</b></h3><div class="mu-shop-list is-grid">${body}</div></div></div></div>`;
}
/** The Shop app: the tabs and the one open; `wide`: the unfolded phone (the tabs listed beside the open one). */
export function shopApp(g: Save, w: WorldDef, head: string, wide = false): string {
    if (!systemOn(w, 'shop') || !shopItems(w).length) return `${head}<div class="mu-ph-body mu-shop"><p class="mu-muted">Nothing for sale in this world.</p></div>`;
    memo = new Map();
    const place = herePlace(g, w), tabs = tabsOf(g, w, place);
    const tab = tabs.find(t => t.id === SH.tab)?.id ?? (tabs.length > 1 ? tabs[0].id : 'yours');
    const body = tab === 'here' ? hereTab(g, w, place) : tab === 'sales' ? salesTab(g, w) : tab === 'yours' ? yoursTab(g, w) : catTab(g, w, tab);
    if (wide) return wideShop(g, w, head, tabs, tab, place, body);
    return `${head}<div class="mu-ph-body mu-shop">
        <nav class="mu-shop-tabs" data-keep="shop-tabs">${tabs.map(t => `<button class="${t.id === tab ? 'is-on' : ''}" data-act="sh-tab" data-v="${esc(t.id)}" aria-pressed="${t.id === tab}"><i>${esc(t.icon)}</i><span>${esc(t.name)}</span></button>`).join('')}</nav>
        ${finder(g, w, place)}${tab === 'yours' ? '' : hideToggle()}<div class="mu-shop-list">${body}</div></div>`;
}

/* ---------- the HUD's row at a place that sells ---------- */

/** "Shop here" in the scene's things to do, where the shop sells something (beside "Buy a gift"); it opens the
 *  phone's Shop app on Here. */
export function shopHereRows(g: Save, w: WorldDef): string[] {
    const n = shopHereCount(g, w), sale = n ? saleAt(g, w, g.player.loc) : null;
    // (the sale apart, so each part is translated on its own)
    const small = `${esc(plural(n, '1 for sale', '{0} for sale'))}${sale ? `<span> · ${esc(`🏷️ Sale: ${pctOff(sale)}% off`)}</span>` : ''}`;
    return n ? [`<button class="mh-act mh-glass mh-shop-here" data-act="ph-open-shop"><i>🛒</i><b>Shop here</b><small>${small}</small></button>`] : [];
}

Object.assign(INPUT, {
    'sh-hide': (el) => { SH.hideOwned = (el as HTMLInputElement).checked; notify(); },
    'sh-q': (el) => { SH.q = (el as HTMLInputElement).value; notify(); },
    'sh-use': (el) => { const v = (el as HTMLSelectElement).value; SH.use = ITEM_USES.some(u => u.id === v) ? v as ItemUse : ''; notify(); },
});
Object.assign(ACT, {
    'sh-clear': () => { SH.q = ''; SH.use = ''; notify(); },
    'sh-tab': (el) => { SH.tab = el.dataset.v ?? ''; notify(); },
    'shop-buy': (el) => {
        const g = game(); const w = g && getWorld(g.world); if (!g || !w) return;
        const id = el.dataset.id!, where = el.dataset.where || 'online', err = buyAt(g, w, id, where);
        if (err) { toast(err, 'info'); return; }
        const it = shopItems(w).find(x => x.id === id), ship = where === 'online' && it ? shipOf(it) : 0;
        toast(!ship ? 'Bought!' : ship === 1 ? 'Ordered: it arrives tomorrow.' : `Ordered: it arrives in ${ship} days.`, 'success'); saveGame(); refreshPrompt(); notify();
    },
});
