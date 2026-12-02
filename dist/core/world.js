import { settings, game, adultOn } from './store.js';
import { safeUrl, cleanData } from './safe.js';
import { upgradeWorld, presetOf, PRESETS } from './presets.js';
import { applyOverlay, overlayFile, flatUrl } from './overlay.js';
/** Days of the week as worlds write them (day 1 of a game is a Monday). */
export const WEEKDAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
// Roles a place can have. A place with its own list uses only that list; one without is guessed from its name, so
// older worlds keep working and any world can set them in the map editor.
export const PLACE_ROLES = [
    { id: 'healer', name: 'Healer or hospital', re: /heal|hospital|infirm|mending|balm|apothec|doctor/i },
    { id: 'shrine', name: 'Shrine or temple (prayers, rituals)', re: /temple|chapel|church|shrine|cathedral|monaster|altar|circle/i },
    { id: 'tavern', name: 'Tavern or bar (rumors and clues)', re: /tavern|inn|mead|mug|goose|dog|plough|lantern|camel|mermaid|torch|pickaxe|caf[eé]|\bbar\b|pub|club/i },
    { id: 'hire', name: 'Companions for hire', re: /tavern|inn|barrack|guild|plough|saltdog|fort|\bbar\b|pub|club/i },
    { id: 'contracts', name: 'Contracts board', re: /guild|lodge|hunter|board/i },
    { id: 'guarded', name: 'Guarded (wanted people are stopped)', re: /guard|barrack|police|customs|fort|station|gate|castle|palace|civic|jarl|watch|square|market|bazaar/i },
    { id: 'jail', name: 'Jail', re: /barrack|fort|castle|jarl|palace|civic|police|guard/i },
    { id: 'blackmarket', name: 'Black market (night auctions)', re: /dock|bazaar|warehouse|black|underground|industrial/i },
];
export const guessRoles = (p) => PLACE_ROLES.filter(r => r.re.test(`${p.id} ${p.name}`) || (p.tags ?? []).includes(r.id)).map(r => r.id);
export const placeIs = (p, role) => !!p && (p.roles ? p.roles.includes(role) : guessRoles(p).includes(role));
export function career(o, path = []) {
    const branches = [...(o.branches ?? [])].filter(b => b.at > 0 && b.options?.length).sort((a, b) => a.at - b.at);
    const first = branches[0];
    const ranks = first ? o.ranks.slice(0, first.at) : [...o.ranks];
    const promote = (o.promote ?? []).slice(0, Math.max(0, ranks.length - 1));
    const likesOf = [...(o.likes ?? [])];
    const pace = ranks.map(() => 1);
    const pad = () => { while (promote.length < ranks.length - 1)
        promote.push((promote.at(-1) ?? 4) + 3); };
    pad();
    let i = 0;
    for (const b of branches) {
        if (ranks.length < b.at)
            break; // not reached (the job has fewer ranks than this branch)
        ranks.length = b.at;
        pace.length = b.at;
        promote.length = Math.min(promote.length, b.at - 1);
        pad();
        const offered = b.options.filter(x => !x.after?.length || x.after.some(a => path.includes(a)));
        const pick = offered.find(x => x.id === path[i]);
        if (!pick)
            return { ranks, promote, likes: likesOf, open: offered.length ? { ...b, options: offered } : null, options: offered, pace };
        const p = pick.pace && pick.pace > 0 ? pick.pace : 1;
        for (const [k, r] of pick.ranks.entries()) {
            ranks.push(r);
            pace.push(p);
            promote.push(pick.promote?.[k] ?? (promote.at(-1) ?? 4) + 3);
        }
        likesOf.push(...(pick.likes ?? []));
        i++;
    }
    return { ranks, promote, likes: likesOf, open: null, options: [], pace };
}
export const INTIMATE_ROLES = ['lead', 'follow', 'switch'];
export const INTIMATE_DRIVES = ['low', 'average', 'high'];
export const exampleTag = (w, ex) => `${ex.from ?? w.id}:${ex.name}`;
/** Whose pictures (sprites, outfits) to draw for someone by name: one of the world's people, else a performer of the
 *  adult industry's roster (not one of the world's people, drawn the same way: photos, covers). */
export const personPictures = (w, name) => (w.cast?.examples ?? []).find(e => e.name === name) ?? (w.industry?.roster ?? []).find(p => p.name === name);
// The phone's apps, as the Modern style has them (a world can rename them, change icons or turn them off).
export const DEFAULT_APPS = [
    { id: 'messages', name: 'Messages', icon: 'chat', color: '#34c759', on: true },
    { id: 'people', name: 'People', icon: 'users', color: '#ff9f0a', on: true },
    { id: 'jobs', name: 'Jobs', icon: 'briefcase', color: '#0a84ff', on: true },
    { id: 'bank', name: 'Money', icon: 'wallet', color: '#5e5ce6', on: true },
    { id: 'homes', name: 'Homes', icon: 'home', color: '#ff375f', on: true },
    { id: 'dating', name: 'Spark', icon: 'flame', color: '#ff4f6d', on: true },
    { id: 'plans', name: 'Calendar', icon: 'calendar', color: '#ff9500', on: true },
    { id: 'journal', name: 'Journal', icon: 'book', color: '#8e6cf0', on: true },
    { id: 'shop', name: 'Shop', icon: 'wallet', color: '#16c79a', on: true },
    { id: 'goals', name: 'Goals', icon: 'star', color: '#ffb02e', on: true },
    { id: 'campus', name: 'Campus', icon: 'cap', color: '#2f7dd1', on: true },
    { id: 'business', name: 'Business', icon: 'store', color: '#b86b2e', on: true },
    { id: 'collection', name: 'Collection', icon: 'museum', color: '#c0883a', on: true },
    { id: 'photos', name: 'Lens', icon: 'camera', color: '#3a8fb7', on: true },
    { id: 'take', name: 'Take', icon: 'film', color: '#c2185b', on: true, adult: true },
    { id: 'sheet', name: 'Character', icon: 'user', color: '#e0533f', on: true, rpg: true },
    { id: 'quests', name: 'Quests', icon: 'map', color: '#c08a2e', on: true, rpg: true },
    { id: 'grimoire', name: 'Grimoire', icon: 'sparkles', color: '#7b5cff', on: true, rpg: true },
    { id: 'party', name: 'Party', icon: 'users', color: '#b5562b', on: true, rpg: true },
    { id: 'standing', name: 'Reputation', icon: 'crown', color: '#c9a227', on: true },
    { id: 'pets', name: 'Animals', icon: 'heart', color: '#e58a4e', on: true },
    { id: 'factions', name: 'Factions', icon: 'crown', color: '#6b4fd8', on: true },
    { id: 'assets', name: 'Holdings', icon: 'wallet', color: '#2f9e6b', on: true },
    { id: 'tower', name: 'Tower', icon: 'up', color: '#7a3db8', on: true, rpg: true },
    { id: 'contracts', name: 'Contracts', icon: 'pin', color: '#a8452c', on: true, rpg: true },
    { id: 'workshop', name: 'Recipes', icon: 'gear', color: '#8a6d3b', on: true },
    { id: 'trophies', name: 'Trophies', icon: 'star', color: '#d4a017', on: true, rpg: true },
    { id: 'blade', name: 'Weapon', icon: 'bolt', color: '#4a6fa5', on: true, rpg: true },
    { id: 'soulbond', name: 'Soul bond', icon: 'sparkles', color: '#9b59b6', on: true },
    { id: 'health', name: 'Health', icon: 'pulse', color: '#d64550', on: true },
];
export const appsOf = (w) => {
    const own = w.features?.apps ?? [];
    return DEFAULT_APPS.map(d => ({ ...d, ...(own.find(a => a.id === d.id) ?? {}) }));
};
// The apps the player sees: on in the world, and their system on too.
// A scenario's phone is smaller: one house, so no moving, holdings, factions or reputation per region.
export const SCENARIO_APPS_OFF = ['homes', 'assets', 'factions', 'standing', 'dating', 'workshop', 'jobs', 'bank', 'shop', 'goals', 'collection', 'photos', 'take'];
/** Systems a scenario never has: no neighbors (everyone lives in the house), no social network, no crafting. */
// Home (a scenario): a simpler world made for role-play with your characters in one house. Work, money, courses,
// the economy and the like are gone; what is left is the house, the people, love and plans.
export const SCENARIO_SYSTEMS_OFF = ['neighbors', 'social', 'crafting', 'events', 'jobs', 'courses', 'shop', 'consults', 'rumors', 'goals',
    'trade', 'farming', 'dice', 'factions', 'institutions', 'property', 'banks', 'auctions', 'taxes', 'ecology', 'mounts', 'prison', 'trophies', 'identity',
    'mentors', 'letters', 'legends', 'festivals', 'hobbies', 'reputation', 'bills', 'breakdowns', 'living', 'business', 'housing', 'collection', 'homerooms', 'photography', 'industry', 'nightwork'];
// Life-Sim keeps to daily life: no groups to join, property to run or recipes to craft (those come with the RPG mode).
export const LIFESIM_APPS_OFF = ['factions', 'assets', 'workshop'];
// (the Campus app only where a school offers degrees)
const hasDegrees = (w) => (w.institutions ?? []).some(i => (i.degrees ?? []).length);
export const appsShown = (w) => appsOf(w).filter(a => a.on && (a.id !== 'campus' || hasDegrees(w)) && (a.id !== 'business' || !!w.ventures?.length) && (a.id !== 'collection' || !!w.collection?.halls?.length) && (a.id !== 'photos' || !!w.photo) && (a.id !== 'take' || !!w.industry) && !(isScenario(w) && SCENARIO_APPS_OFF.includes(a.id)) && !(gameMode(w) === 'lifesim' && LIFESIM_APPS_OFF.includes(a.id)) && (!appSystem(a.id) || systemOn(w, appSystem(a.id))) && (!DEFAULT_APPS.find(d => d.id === a.id)?.rpg || (gameMode(w) === 'rpg' && !!w.rpg?.classes?.length)));
const registry = new Map();
export const BUILT_IN = ['modern', 'urban', 'medieval', 'house', 'manor', 'tokyo'];
// The RPG mode waits for a later update: while this is on, nothing of it can be chosen, made or played. Worlds made
// for it are shown locked, any other world plays as Life-Sim, and its systems stay off. Turn it off to bring it back.
export const RPG_LOCKED = !globalThis.__MUNDI_RPG; // the tests turn it on (tests/env.mjs)
export const RPG_NOTE = 'The RPG mode comes in a later update.';
// The medieval style is locked for this release too: its worlds show "Soon" and it cannot be picked in the creator.
export const MEDIEVAL_LOCKED = !globalThis.__MUNDI_MEDIEVAL; // the tests turn it on (tests/env.mjs)
// Tokyo is being built (its pictures and the engine work it needs come first): it shows "Soon" until it's ready.
export const TOKYO_LOCKED = !globalThis.__MUNDI_TOKYO;
export const GAME_MODES = [
    { id: 'lifesim', name: 'Life-Sim', desc: 'Daily life: work, home and bills, friends and love. Needs: energy, hunger, thirst, mood and hygiene.' },
    { id: 'rpg', soon: RPG_LOCKED, name: 'RPG', desc: 'Life-Sim plus a character sheet: level, hit points, focus, attributes, a class and subclass, d20 checks, quests, titles, magic and long journeys. Needs the world\'s RPG (RPG tab).' },
    { id: 'custom', name: 'Custom', desc: 'You choose each system: which needs exist, the phone, jobs, plans.' },
];
// The game mode: the open game's own (a world with an RPG can be played as Life-Sim or RPG), else the world's.
export const gameMode = (w) => {
    const g = w ? game() : null;
    const own = g && g.world === w.id ? g.cfg?.mode : undefined;
    if (isScenario(w))
        return 'lifesim'; // a scenario is always Life-Sim (realistic or fantasy)
    const m = own ?? w?.mode ?? 'lifesim';
    return RPG_LOCKED && m === 'rpg' ? 'lifesim' : m;
};
// The needs in play: RPG-only ones (health) stay out of Life-Sim; a Custom world can turn any of them off, and with
// the needs system off only the RPG ones (health) are left.
// Home: the needs are off, unless turned on for this game (This Home → Needs): then hunger, thirst, mood and hygiene
// (no energy, and no health at stake). `g` is the game, when the caller has it.
export const HOME_NEEDS = ['hunger', 'thirst', 'mood', 'hygiene'];
export const homeNeedsOn = (g) => !!g?.cfg?.needs;
// An adult need (Desire) is in play only with the game's adult content on (so never without the game).
export const activeStatuses = (w, g) => (isScenario(w) && g !== undefined
    ? (homeNeedsOn(g) ? w.statuses.filter(s => !s.off && HOME_NEEDS.includes(s.id)) : [])
    : w.statuses.filter(s => !s.off && !(s.rpg && gameMode(w) === 'lifesim') && (s.rpg || systemOn(w, 'needs')) && (!s.adult || adultOn(g))));
export const WORLD_TAGS = [
    { id: 'lifesim', name: 'Life-Sim', desc: 'can be played as a life: needs, work, home, people.' },
    { id: 'rpg', name: 'RPG', desc: 'can be played as an adventure: a class, checks, fights and quests.' },
    { id: 'realistic', name: 'Realistic', desc: 'no magic or gods: martial arts, technology, the street.' },
    { id: 'fantasy', name: 'Fantasy', desc: 'magic, gods, familiars and weapons with a soul.' },
];
// A world's tags; a world from before tags gets them from what it has (its RPG, its gods, its style).
export const worldTags = (w) => (RPG_LOCKED ? allTags(w).filter(t => t !== 'rpg') : allTags(w));
export const allTags = (w) => {
    if (!w)
        return [];
    if (w.tags?.length)
        return isScenario(w) ? w.tags.filter(t => t !== 'rpg') : w.tags;
    const t = [];
    if (w.mode !== 'rpg')
        t.push('lifesim');
    if (w.mode === 'rpg' || w.rpg?.classes?.length)
        t.push('rpg');
    t.push(styleOf(w) === 'modern' && !w.realm?.pantheon?.length ? 'realistic' : 'fantasy');
    return t;
};
export const madeFor = (w) => w.madeFor ?? (w.mode === 'rpg' ? 'rpg' : 'lifesim');
export const hasTag = (w, t) => worldTags(w).includes(t);
export const SYSTEMS = [
    { id: 'living', name: 'Living world', desc: 'places are never busier or emptier, and no region changes its mood, tension or prices.', apps: [], blocks: ['world', 'threads'] },
    { id: 'needs', name: 'Needs', desc: 'no hunger, energy, thirst, mood or hygiene to look after (health, in RPG, stays).', apps: [], blocks: ['needs'] },
    { id: 'jobs', name: 'Jobs and promotions', desc: 'nobody works, not even you; no jobs anywhere.', apps: ['jobs'], blocks: [] },
    { id: 'bills', name: 'Rent and bills', desc: 'homes are free and nothing is ever cut off.', apps: [], blocks: [] },
    { id: 'housing', name: 'Owning a home', desc: 'homes can only be rented: none to buy or sell, no rooms or fixtures to add, no second home.', apps: [], blocks: [] },
    { id: 'dress', name: 'Outfits for the place', desc: 'nobody changes into swimwear or other outfits for a place or an activity (with adult content on, private moments still undress).', apps: [], blocks: [] },
    { id: 'homerooms', name: 'Rooms at home', desc: 'homes are one place: no rooms to walk between, and everyone at home is in the scene with you.', apps: [], blocks: [] },
    { id: 'courses', name: 'Courses', desc: 'no courses to take; jobs do not ask for any.', apps: [], blocks: [] },
    { id: 'shop', name: 'Shop', desc: 'nothing to buy for your home.', apps: ['shop'], blocks: [] },
    { id: 'breakdowns', name: 'Things break at home', desc: 'nothing at home ever breaks.', apps: [], blocks: [] },
    { id: 'plans', name: 'Plans', desc: 'no meet-ups, dates, "come with me" or invitations.', apps: ['plans'], blocks: ['plans'] },
    { id: 'busy', name: 'Busy people', desc: 'everyone answers your messages at once, even at work or asleep.', apps: [], blocks: [] },
    { id: 'romance', name: 'Romance', desc: 'only friendship: no dating, love, engagement or marriage.', apps: ['dating'], blocks: ['couples', 'intimate'] },
    { id: 'relations', name: 'Relationships between people', desc: 'people\'s feelings for each other never change, and couples between them never form, move on or end by themselves.', apps: [], blocks: [] },
    { id: 'family', name: 'Children', desc: 'no babies (children already born stay).', apps: [], blocks: [], needs: 'romance' },
    { id: 'social', name: 'News and introductions', desc: 'no news in Messages (what people post, the news of their lives, what is on in town), and friends never introduce you to their friends.', apps: [], blocks: [] },
    { id: 'neighbors', name: 'Neighbors', desc: 'nobody from your area knocks at your door. (Needs at least 2 of the world\'s people living in your area.)', apps: [], blocks: [] },
    { id: 'consults', name: 'Advice and life events', desc: 'friends do not ask your advice, and you do not hear of birthdays, promotions or weddings.', apps: [], blocks: [] },
    { id: 'rumors', name: 'Rumors', desc: 'people do not gossip about what you do.', apps: [], blocks: ['rumors'] },
    { id: 'diary', name: 'Diary', desc: 'no diary written when you sleep, and none sent to the AI (the notes of each day stay).', apps: [], blocks: ['diary'] },
    { id: 'goals', name: 'Life goals', desc: 'no life goal to chase.', apps: ['goals'], blocks: [] },
    { id: 'reputation', name: 'Reputation', desc: 'no reputation per region (and it never fades).', apps: ['standing'], blocks: [] },
    { id: 'identity', name: 'Secret identity', desc: 'no alter ego or disguise.', apps: [], blocks: [] },
    { id: 'pets', name: 'Pets and familiars', desc: 'no animals to keep.', apps: ['pets'], blocks: [] },
    { id: 'mentors', name: 'Training together', desc: 'nobody teaches you or learns from you: no lessons or language exchanges with the people you know.', apps: [], blocks: [], needs: 'hobbies' },
    { id: 'letters', name: 'Letters from afar', desc: 'friends in other towns never write, and distance never cools a friendship.', apps: [], blocks: [] },
    { id: 'festivals', name: 'Festivals', desc: 'no festivals in the calendar.', apps: [], blocks: [] },
    { id: 'events', name: 'City events', desc: 'no shows, matches or fairs in the city calendar.', apps: [], blocks: [] },
    { id: 'hobbies', name: 'Hobbies', desc: 'practice never levels up a hobby (guitar, painting…), and no job asks for one.', apps: [], blocks: ['language'] },
    { id: 'factions', name: 'Factions and guilds', desc: 'no guilds, orders, gangs or kingdoms to join or lead.', apps: ['factions'], blocks: [] },
    { id: 'legends', name: 'Legends', desc: 'your deeds never become tales that travel and grow.', apps: [], blocks: [] },
    { id: 'talents', name: 'Talent trees', desc: 'no talents to choose when you level up (RPG).', apps: [], blocks: [], tag: 'rpg' },
    { id: 'institutions', name: 'Schools and academies', desc: 'no schools to enroll in, no exams, clubs or degrees.', apps: ['campus'], blocks: [] },
    { id: 'trade', name: 'Trade and smuggling', desc: 'no goods to buy and sell between towns, no contraband.', apps: [], blocks: [] },
    { id: 'business', name: 'Running a business', desc: 'no café of your own and no executive\'s division: no ventures to open, grow or run.', apps: ['business'], blocks: ['business'] },
    { id: 'collection', name: 'Collection', desc: 'nothing collected: no Collection app and no record of what you have done.', apps: ['collection'], blocks: [] },
    { id: 'photography', name: 'Photography', desc: 'no Lens app, no photo gigs or reputation, no photobooks (taking photos and the skill stay).', apps: ['photos'], blocks: [] },
    { id: 'industry', name: 'Adult industry', desc: 'no Take app: no bookings, titles, fame or stances, and the adult video job is worked in shifts (only with adult content on).', apps: ['take'], blocks: [], needs: 'jobs' },
    { id: 'nightwork', name: 'Night bars', desc: 'the night bars\' jobs are plain shifts: no patrons, nights, event nights, requests or ranking (only with adult content on).', apps: [], blocks: [], needs: 'jobs' },
    { id: 'property', name: 'Property and businesses', desc: 'you cannot buy houses to rent out or open a business.', apps: ['assets'], blocks: [] },
    { id: 'banks', name: 'Banks and moneylenders', desc: 'nobody lends money.', apps: [], blocks: [] },
    { id: 'farming', name: 'Growing things', desc: 'nothing to plant at home.', apps: [], blocks: [] },
    { id: 'auctions', name: 'Black market auctions', desc: 'no auctions of rare things.', apps: [], blocks: [] },
    { id: 'taxes', name: 'Taxes', desc: 'nobody collects taxes.', apps: [], blocks: [] },
    { id: 'skies', name: 'Celestial events and extreme weather', desc: 'no eclipses, storms of mana, blizzards or heatwaves.', apps: [], blocks: [] },
    { id: 'ecology', name: 'Living ecology', desc: 'hunting never changes the animals of a region.', apps: [], blocks: [] },
    { id: 'debuffs', name: 'Debuffs', desc: 'no poisons, curses, blindness or silence.', apps: [], blocks: [], tag: 'rpg' },
    { id: 'injuries', name: 'Long-term injuries', desc: 'no broken bones or deep wounds after a defeat.', apps: ['health'], blocks: [], tag: 'rpg' },
    { id: 'fatigue', name: 'Arcane fatigue', desc: 'spells never strain you.', apps: [], blocks: [], tag: 'fantasy' },
    { id: 'elements', name: 'Elements and weather', desc: 'fire, water and lightning are all the same, rain or shine.', apps: [], blocks: [] },
    { id: 'mounts', name: 'Mounts', desc: 'no horses or other mounts to ride.', apps: [], blocks: [] },
    { id: 'prison', name: 'Crime and prison', desc: 'no stealing, arrests or prison.', apps: [], blocks: [] },
    { id: 'towers', name: 'Towers', desc: 'no endless towers to climb.', apps: ['tower'], blocks: [], tag: 'rpg' },
    { id: 'sentient', name: 'Sentient weapons', desc: 'no weapons with a will of their own.', apps: ['blade'], blocks: [], tag: 'fantasy' },
    { id: 'crafting', name: 'Crafting and gems', desc: 'nothing to craft, no gems to set.', apps: ['workshop'], blocks: [] },
    { id: 'trophies', name: 'Trophies', desc: 'no trophies from great foes.', apps: ['trophies'], blocks: [] },
    { id: 'contracts', name: 'Hunting contracts', desc: 'no contracts to hunt monsters and outlaws.', apps: ['contracts'], blocks: [], tag: 'rpg' },
    { id: 'soulbound', name: 'Soul bond', desc: 'you cannot bind your soul to a companion creature, mount or weapon.', apps: ['soulbond'], blocks: [], tag: 'fantasy' },
    { id: 'dice', name: '3D dice', desc: 'checks show no rolling die.', apps: [], blocks: [] },
    { id: 'pins', name: 'Pin a memory', desc: 'no button to turn a reply into a memory.', apps: [], blocks: [] },
    { id: 'faith', name: 'Divine favor', desc: 'no devotion or miracles, even with gods in the realm.', apps: [], blocks: [], tag: 'fantasy' },
];
/** A place of the world by id: the same answer as `w.places.find(p => p.id === id)`, through an index (where everyone
 *  is asks for places by id thousands of times a game hour). The index is made again when the list is replaced or its
 *  length changes, and a hit is checked, so a place whose id was changed since is found the plain way. */
const placeIndex = new WeakMap();
export function placeById(w, id) {
    let k = placeIndex.get(w);
    if (!k || k.list !== w.places || k.n !== w.places.length) {
        const at = new Map();
        w.places.forEach((p, i) => { if (!at.has(p.id))
            at.set(p.id, i); }); // (the first of an id, as find gives)
        placeIndex.set(w, k = { list: w.places, n: w.places.length, at });
    }
    const i = k.at.get(id), p = i === undefined ? undefined : w.places[i];
    return p && p.id === id ? p : w.places.find(x => x.id === id);
}
export const systemOn = (w, id) => {
    if (!w)
        return true;
    if (w.features?.[id] === false)
        return false;
    if (isScenario(w) && SCENARIO_SYSTEMS_OFF.includes(id))
        return false;
    const d = SYSTEMS.find(x => x.id === id);
    // a system made for another kind of world starts off, but the world can turn it on (anything can be in any world)
    if (RPG_LOCKED && d?.tag === 'rpg')
        return false;
    if (d?.tag && !hasTag(w, d.tag) && w.features?.[id] !== true)
        return false;
    return !d?.needs || systemOn(w, d.needs);
};
// The system that owns an app or a prompt block (none: always there).
export const appSystem = (app) => SYSTEMS.find(x => x.apps.includes(app))?.id;
export const blockSystem = (block) => SYSTEMS.find(x => x.blocks.includes(block))?.id;
export const styleOf = (w) => (w?.style ?? ((w?.kind || '').toLowerCase().includes('modern') ? 'modern' : (w?.kind || 'modern').toLowerCase()));
export const customWorlds = () => (settings().customWorlds ??= []);
export const isCustom = (id) => customWorlds().some(c => c.id === id);
export const builtInIds = () => BUILT_IN;
export function registerWorld(w) { registry.set(w.id, upgradeWorld(cleanData(w))); } // numbers stay numbers, colors stay colors
export function forgetWorld(id) { registry.delete(id); }
// Loads a world: a bundled one (worlds/<id>/world.json, next to the extension) or one made with the creator.
export async function loadWorld(id) {
    const hit = registry.get(id);
    if (hit)
        return hit;
    const custom = customWorlds().find(c => c.id === id);
    if (custom) {
        const res = await fetch(`/${custom.file}?t=${custom.updated}`, { cache: 'no-cache' });
        if (!res.ok)
            throw new Error(`World "${custom.name}" could not be loaded.`);
        const w = (await res.json());
        w.base = new URL('/', location.href).href;
        await syncHomeActions(w);
        w.i18n = {};
        registry.set(id, upgradeWorld(cleanData(w)));
        return w;
    }
    const base = new URL(`../../worlds/${id}/`, import.meta.url).href;
    const res = await fetch(`${base}world.json`);
    if (!res.ok)
        throw new Error(`World "${id}" could not be loaded.`);
    let w = (await res.json());
    w.base = base;
    w.i18n = {};
    w = await withOverlay(w);
    registry.set(id, upgradeWorld(cleanData(w)));
    return w;
}
// The bundled worlds loaded with an overlay this page load, and those whose overlay came in a pack (its pictures saved
// without folders: see `flatUrl()` in overlay.ts).
const FLAT = new Set();
const OVERLAYS = new Map();
export const overlaysInUse = () => [...OVERLAYS].map(([id, r]) => ({ id, ...r }));
// The player's private overlay for a bundled world, if they have one (see core/overlay.ts): a file in SillyTavern's
// user files, so it never reaches the repository. No file is the usual case; a broken one is left out, with a warning.
async function withOverlay(w) {
    try {
        const res = await fetch(`/${overlayFile(w.id)}`, { cache: 'no-cache' });
        if (!res.ok)
            return w;
        const raw = await res.json();
        const r = applyOverlay(w, raw);
        console.info(`[Mundi] private overlay for ${w.id}: ${r.added} added, ${r.changed} changed`);
        if (raw.flatFiles === true)
            FLAT.add(w.id);
        else
            FLAT.delete(w.id);
        OVERLAYS.set(w.id, { added: r.added, changed: r.changed });
        return r.world;
    }
    catch (e) {
        console.warn(`[Mundi] the private overlay for ${w.id} was left out:`, e);
        return w;
    }
}
export const worlds = () => [...registry.values()];
export const SCENARIO_STARTS = [
    { id: 'moved', name: 'You just moved in', desc: 'You needed a room and took the last free one. Nobody here knows you yet.', premise: '{{user}} has just moved in, renting the last free room; nobody in the house knows {{user}} yet.', you: 'You have just moved in, renting the last free room; nobody in the house knows you yet.' },
    { id: 'host', name: 'Your house, your guests', desc: 'The house is yours, and these people are staying with you.', premise: 'The house belongs to {{user}}; the others are staying there as {{user}}\'s guests, under {{user}}\'s roof and rules.', you: 'The house is yours; the others are staying as your guests, under your roof and rules.', met: true, bond: 30, approval: 20 },
    { id: 'longtime', name: 'Together for a long time', desc: 'You have shared this house with them for years: everyone knows you, for better or worse.', premise: '{{user}} has lived in this house with the others for a long time; they all know {{user}} well, habits, history and all.', you: 'You have lived in this house with the others for a long time; they all know you well, habits, history and all.', met: true, bond: 45, approval: 30 },
    { id: 'custom', name: 'Custom', desc: 'Write your own premise, or let your AI write it from one or more lorebooks.', premise: '' },
];
/** In a scenario every job happens off-screen: you leave the house for the shift and come back. */
export const offScreenWork = (w) => isScenario(w);
export const isScenario = (w) => !!w?.scenario;
export const loadAllWorlds = () => Promise.all([...BUILT_IN, ...customWorlds().map(c => c.id)].map(id => loadWorld(id).catch(e => console.warn('[Mundi] world', id, e))));
export const getWorld = (id) => registry.get(id) ?? null;
// A world's short description is only for choosing it (it is never sent to the AI): kept short so the cards line up.
export const WORLD_DESC_MAX = 160;
export const shortDesc = (s) => { const t = String(s ?? '').trim(); return t.length <= WORLD_DESC_MAX ? t : `${t.slice(0, WORLD_DESC_MAX - 1).trimEnd()}…`; };
// a world's picture or sound: always a safe address (it goes into style="" and url('…'))
export const worldFile = (w, file) => { if (!file)
    return ''; try {
    return safeUrl(new URL(FLAT.has(w.id) ? flatUrl(file) : file, w.base).href);
}
catch {
    return '';
} };
/** An item's picture as an address ('' when it has none: show its icon): a keepsake, shop item, home fixture, reward or
 *  museum upgrade. A shop item that gives a keepsake and has no picture of its own shows the keepsake's. */
export function itemPic(w, it) {
    if (!it)
        return '';
    const pic = typeof it.pic === 'string' && it.pic ? it.pic : it.keepsake ? w.keepsakes?.find(k => k.id === it.keepsake)?.pic : undefined;
    return typeof pic === 'string' ? worldFile(w, pic) : '';
}
// How this world's device, social app and messages work, and how its people write (from the world; its style's
// preset fills them in when missing, see core/presets.ts).
const kinds = (w) => (w ? presetOf(w) : PRESETS.modern).kinds;
export const deviceLook = (w) => (w?.features?.deviceLook ?? kinds(w).deviceLook);
export const socialKind = (w) => (w?.features?.socialKind ?? kinds(w).socialKind);
export const messageKind = (w) => (w?.features?.messageKind ?? kinds(w).messageKind);
export const aiVoice = (w) => String(w?.ai?.voice ?? kinds(w).voice);
// A world that cannot be played yet (RPG worlds wait for the next update).
export const worldLocked = (w) => !!w && ((MEDIEVAL_LOCKED && styleOf(w) === 'medieval')
    || (((w.mode ?? 'lifesim') === 'rpg' || (RPG_LOCKED && w.madeFor === 'rpg')) && (RPG_LOCKED || !w.rpg?.classes?.length))); // an RPG world without its RPG, or a style coming later
// What a locked world is waiting for (its "Soon" badge).
export const lockedFor = (w) => (MEDIEVAL_LOCKED && styleOf(w) === 'medieval' ? 'Medieval' : 'RPG mode');
// A Home made with the creator copied the built-in Home's actions when it was made. When it opens, it gets the ones
// added since (swimming at the pool, washing the car…) and loses built-in ones that no longer exist. Actions you made
// yourself (ids "act_…") are never touched, and a built-in one you removed stays removed (homeSync remembers what
// was already offered). The file is saved again only when something changed.
export async function syncHomeActions(w) {
    if (!isScenario(w))
        return;
    try {
        const base = await loadWorld(styleOf(w) === 'medieval' ? 'manor' : 'house');
        const known = new Set();
        for (const id of BUILT_IN) {
            try {
                (await loadWorld(id)).actions.forEach(a => known.add(a.id));
            }
            catch { /* missing */ }
        }
        const offered = new Set(w.homeSync ?? []);
        const before = JSON.stringify(w.actions.map(a => a.id));
        w.actions = w.actions.filter(a => /^act_/.test(a.id) || known.has(a.id));
        const have = new Set(w.actions.map(a => a.id));
        for (const a of base.actions)
            if (!have.has(a.id) && !offered.has(a.id))
                w.actions.push(structuredClone(a));
        const firstTime = !w.homeSync;
        w.homeSync = base.actions.map(a => a.id);
        if (firstTime || JSON.stringify(w.actions.map(a => a.id)) !== before) {
            const copy = structuredClone({ ...w, base: undefined, i18n: undefined });
            void import('../sim/creator.js').then(m => m.saveWorldFile(copy)).catch(() => { });
        }
    }
    catch { /* the built-in Home could not be read: leave it as it is */ }
}
