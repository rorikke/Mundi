// What the AI knows about the scene right now. Injected as an extension prompt before every reply, so it works
// with SillyTavern's normal generation (and with any preset). The world's lore lives in its lorebook instead.
import { homeJobsLine } from './hometime.js';
import { dressLine } from './dress.js';
import { approvalLine, couplesLine, rumorLines, activeWorldLore } from './living.js';
import { backgroundOn, backgroundLine, sheetPeople, castSheet, addressLine, profileLines, SHEETS_MAX } from './scenepeople.js';
import './longlife.js';
import './fading.js';   // romance fades without contact, partners may leave (day by day)   // people's lives over the weeks (runs by itself, day by day)
import { feelingLine, physiqueLine } from './life.js';
import { goalLine, checkGoals } from './goals.js';
import { game, settings, changed, adultOn, toast, saveGame } from '../core/store.js';
import { getWorld, homeNeedsOn } from '../core/world.js';
import { aiLangNote } from '../core/i18n.js';
import { setPrompt, nameOf, chat } from '../st/bridge.js';
import { weekday, hm, period, seasonOf } from './time.js';
import { scenePlace, sceneHere, elsewhereLine, partyRoomsLine } from './homerooms.js';
import { whereNow, OUT } from './people.js';
import { partyLine as houseLine } from './houseparty.js';
import { feelings } from './needs.js';
import { planLines, busyLine, fixLines } from './plans.js';
import { visitorLine } from './visitors.js';
import { memoryLines } from './facts.js';
import { diaryLines } from './diary.js';
import { tiesLine, householdLine, colleaguesLine } from './living.js';
import { feelingsLine } from './relations.js';   // also runs feelings between people, hour by hour
import { romanceLine } from './romance.js';
import { tierLines } from './tiers.js';   // (museum) people who unlock: their tier's line, and the rules behind it
import { genderLine } from './gender.js';
import { rivalsLine } from './jealousy.js';
import { checkInitiative, momentsFor, momentsLine, wantsLine } from './initiative.js';
import { markSent } from './moments.js';
import { threadLines } from './threads.js';
import { favorLines } from './stories.js';
import { sceneActLine } from './actions.js';
import { familyLine } from './family.js';
import { social, livePlan, companions, withYou } from './social.js';
import { approachOn, keepToMyself } from './approach.js';
import { personaName } from '../st/bridge.js';
import { nowAbs, type Save, type Resident } from '../core/store.js';
import { worldLine, weatherHere } from './worldstate.js';
import { placeMemoryLines, whyHereLines } from './daylife.js';
import { openNow } from './daynight.js';
import { lastOrders } from './closing.js';
import { neighbors } from './happenings.js';
import { sheetLine } from './rpg.js';
import { questLines } from './quests.js';
import { partyLine } from './party.js';
import { combatLine } from './combat.js';
import { festivalLine } from './festivals.js';
import { eventLine } from './cityevents.js';
import { hobbyLine } from './hobbies.js';
import { workLine } from './work.js';
import { languageLines } from './language.js';
import { realmLine } from './realm.js';
import { legendLines } from './legends.js';
import { skiesLine } from './skies.js';
import { bountyLine } from './crime.js';
import { guestLine } from './guests.js';
import { tradeLine } from './economy.js';
import { holdingsLine } from './holdings.js';
import { ventureLine } from './ventures.js';
import { shopLine } from './shop.js';
import { homeLine } from './fixtures.js';
import './letting.js';   // (letting's Monday rent: an onDay hook, loaded with the engine)
import './milestones.js';   // (track 7) the end game's life points: an onHour hook
import { museumLine } from './museum.js';
import { digLine } from './dig.js';
import { royaltyLine } from './royalties.js';   // (R-b) what the museum's name has come to
import { industryLine } from './industry.js';   // (adult industry) your seats, today's shoot, the stances of those present
import { nightLine } from './nightwork.js';   // (night bars) the bar's rules, who's here and the night so far, during a shift
import './titles.js';   // (adult industry) titles and bookings: their hooks, loaded with the engine
import './stance.js';   // (adult industry) fame, recognition and stances (stance.ts loads fame.ts)
import { sightingLine } from './sightings.js';
import './exec.js';   // (business) the executive's division and bonuses
import { afflictionLine } from './afflictions.js';
import { artifactLines } from './artifacts.js';
import { towerLines } from './towers.js';
import { contractLines } from './contracts.js';
import { prisonLine } from './prison.js';
import { institutionLines } from './institutions.js';
import { factionLines } from './factions.js';
import { standingLine } from './standing.js';
import { traitLine } from './traits.js';
import { degreeLine } from './degrees.js';
import { petLine } from './pets.js';
import { trainingLine } from './training.js';
import { photoLine } from './photo.js';   // (photography) your photography, after the job's line
import './assignments.js';   // (photography) the photo boards: their days and hours, the shoot's scene line
import './freelance.js';   // (photography) the freelance retainer and events
import './photobooks.js';   // (photography) photobooks and their royalties
import './letters.js';
import './spread.js';   // opinions spread through friends (day by day)
import './journey.js';
import { systemOn, blockSystem, isScenario, SCENARIO_STARTS, type WorldDef } from '../core/world.js';
import { lockedOutLine } from './bills.js';
import { sceneLines } from './hooks.js';   // (C-7) the market's lines at a sale and at the van, and others

export const PROMPT_KEY = 'mundi_scene';

// The blocks Mundi can send. `cut`: the order in which they are dropped when the text is over the token budget
// (1 first); blocks without `cut` are always sent (where and when we are, who is here, safety lines). They are sent in
// this order. A new block is one entry here and one line in `raw` (sceneBlocks); its system, if any, in SYSTEMS
// (core/world.ts).
export interface Block { id: string; name: string; desc: string; cut?: number }
export const BLOCKS: Block[] = [
    { id: 'core', name: 'Scene basics', desc: 'World, day and time, weather, place, who is here, and the rules of the scene.' },
    { id: 'around', name: 'Who is around', desc: 'How the world\'s own people here look and sound, and the staff, regulars and passers-by the AI may describe in the background (in worlds that have them).', cut: 7 },
    { id: 'world', name: 'The mood around', desc: 'How busy it is here, the public mood and tension of the region, and its prices.', cut: 4 },
    { id: 'memories', name: 'Memories', desc: 'What the people here remember about you, and what happened earlier in this place.', cut: 9 },
    { id: 'plans', name: 'Plans', desc: 'Plans you made with the people here.', cut: 8 },
    { id: 'focus', name: 'Scene focus', desc: 'Why you are here: a date, a meet-up, someone who came along.', cut: 8 },
    { id: 'language', name: 'Language', desc: 'When you don\'t speak the local language well yet (a newcomer in Tokyo): how much you follow, and with whom you share another language.', cut: 7 },
    { id: 'moments', name: 'Their initiatives', desc: 'What the people here bring up on their own this scene (opening up, a confession, asking you something), and what each one wants from you.', cut: 8 },
    { id: 'solo', name: 'Talking alone', desc: 'Who you are talking to when you talk only with one person.' },
    { id: 'romance', name: 'Friendship and romance', desc: 'Where you stand with each person here.', cut: 7 },
    { id: 'threads', name: 'Their stories', desc: 'The secrets and storylines of the people here (kept hidden until you learn them), and favors they owe you.', cut: 7 },
    { id: 'family', name: 'Your children', desc: 'Your children\'s age and how to treat them. Always sent when they are here.' },
    { id: 'gender', name: 'Gender and attraction', desc: 'The gender and pronouns of the people here (and yours), and who they are attracted to when it is not everyone.', cut: 6 },
    { id: 'intimate', name: 'Intimate profiles', desc: 'Adult content only: what the people here want and like in intimacy, in a private scene or when they are drawn to someone here. Their hard limits are sent even over the budget.', cut: 5 },
    { id: 'ties', name: 'Family and ties', desc: 'Who is whose sister or parent, who lives or works together, and how the people here feel about each other.', cut: 6 },
    { id: 'needs', name: 'How you feel', desc: 'Hunger, tiredness… only what stands out.', cut: 6 },
    { id: 'diary', name: 'Diary', desc: 'The last two days of your diary.', cut: 5 },
    { id: 'lore', name: 'World lore', desc: 'World lore that switches on with weather, time or place.', cut: 5 },
    { id: 'feelings', name: 'Their feelings', desc: 'Feelings with an end date, like "upset: you stood them up".', cut: 4 },
    { id: 'you', name: 'About you', desc: 'How fit you look and your life goal (RPG: level, class, titles, hit points).', cut: 3 },
    { id: 'approval', name: 'Approval', desc: 'What people here think of how you behave.', cut: 2 },
    { id: 'couples', name: 'Their relationships', desc: 'Who is dating whom among the people here, and who used to.', cut: 2 },
    { id: 'rumors', name: 'Rumors', desc: 'Gossip the people here have heard.', cut: 1 },
    { id: 'extra', name: 'Your own instructions', desc: 'Whatever you write here, sent with every reply (empty: nothing).' },
];
// The scene's rules, sent last (the game handles travel and time). Editable: an empty text means this one.
export const DEFAULT_RULES = 'Write only what happens in this place and at this moment. Do not move the story to another place or skip time; the game handles travel and time.';
// A block's own text: `{text}` is where Mundi puts what it wrote for the block; without it, the text replaces it
// (sent only when the block has something to say). SillyTavern's macros ({{user}}, {{char}}…) work as usual.
export const applyTemplate = (tpl: string | undefined, text: string) => (!tpl?.trim() || !text.trim() ? text : tpl.includes('{text}') ? tpl.split('{text}').join(text) : tpl);
// The blocks this world has: those of a system turned off in it are gone (Home: needs turned on for this game count),
// and so are intimate profiles in a game without adult content.
export const blocksOf = (w: WorldDef | null | undefined, g?: Save | null) => BLOCKS.filter(b => (!blockSystem(b.id) || systemOn(w, blockSystem(b.id)!) || (b.id === 'needs' && !!w && isScenario(w) && homeNeedsOn(g))) && (b.id !== 'intimate' || adultOn(g)));
// off: blocks switched off; budget: tokens (0 = no limit); text: each block's own text (see applyTemplate);
// rules: the scene's rules (empty = DEFAULT_RULES); extra: your own instructions; lore: at most this many rows of
// world lore (-1 = the world's own limit, 0 = no limit).
export interface PromptCfg { off: string[]; budget: number; text: Record<string, string>; rules: string; extra: string; lore: number }
export const promptCfg = (): PromptCfg => {
    const s = settings() as any; s.promptCfg ??= {};
    const c = s.promptCfg; c.off ??= []; c.budget ??= 0; c.text ??= {}; c.rules ??= ''; c.extra ??= ''; c.lore ??= -1;
    return c;
};
/** (E32) How many rows of world lore a scene gets: yours, else the world's (`scene.lore`), else no limit (0). */
export const loreMax = (w: WorldDef | null | undefined) => { const n = promptCfg().lore; return n >= 0 ? n : w?.scene?.lore ?? 0; };
// A quick token estimate (about 3.6 characters per token in English); the screen shows SillyTavern's own count.
export const estTokens = (t: string) => Math.ceil(t.length / 3.6);

// `keep`: what is still sent when the block is cut for the budget (hard limits).
export interface Built { id: string; text: string; state: 'sent' | 'off' | 'cut' | 'empty'; keep?: string }
// The premise of this game: your own (custom), or the scenario's with how you fit in it.
export function scenarioPremise(g: any, w: WorldDef): string {
    const st = g?.cfg?.start; if (st?.text) return st.text;
    const how = SCENARIO_STARTS.find(s => s.id === st?.id)?.premise ?? '';
    return [w.scenario?.premise ?? '', how].filter(Boolean).join(' ');
}
// A scenario: the house is the whole stage; the premise, and who is out of the house right now (off-screen).
export function scenarioLines(g: any, w: WorldDef): string[] {
    if (!isScenario(w)) return [];
    const out = Object.values(g.cast ?? {}).filter((r: any) => whereNow(g, w, r) === OUT).map((r: any) => r.name);
    const premise = scenarioPremise(g, w);
    return [`Home: everything happens in and around this one house; when someone goes out (work, errands, nights out) it is off-screen and only told afterwards.${premise ? ` Premise: ${premise}` : ''}`,
        ...(out.length ? [`Out of the house right now (not in any scene): ${out.join(', ')}.`] : []), homeJobsLine(g), dressLine(g, w), houseLine(g, w)].filter(Boolean);
}
export function sceneBlocks(): Built[] {
    const g = game();
    const w = g && getWorld(g.world);
    if (!g || !w) return [];
    const here = scenePlace(g, w);   // (homerooms) the home with the room you're in: "My home › Shared kitchen"
    const present = sceneHere(g, w);
    const met = present.filter(r => r.met);
    const pc = promptCfg();
    const intimate = blocksOf(w, g).some(b => b.id === 'intimate') ? profileLines(g, w, here, present) : { lines: [], limits: '' };
    // (E1) background people the AI may describe and (E27) short sheets for the world's people here, unless you
    // switched that block off
    const around = !pc.off.includes('around');
    const bg = around && backgroundOn(w, here), sheets = around ? sheetPeople(g, w, present) : [];
    const raw: Record<string, string[]> = {
        core: [
            `[World state — ${w.name}]`,
            ...scenarioLines(g, w),
            `Now: ${weekday(g.day)}, day ${g.day}, ${hm(g.minutes)} (${period(w, g.minutes).name.toLowerCase()}). Weather: ${weatherHere(g, w).name.toLowerCase()}. Season: ${seasonOf(g).name.toLowerCase()}.`,
            `Place: ${here?.name ?? 'somewhere'}${here?.desc ? ` — ${here.desc}` : ''}${here && !here.home && systemOn(w, 'living') && !openNow(g, w, here.id) ? ' (closed at this hour: the doors are shut; only staff, if anyone, is around)' : ''}${lastOrdersLine(g, w)}`,
            hereLine(g, w, present, bg, sheets.length > 0),
            // (dress) what people here have put on for the place or what they're doing (a Home's code is in scenarioLines)
            ...(() => { const l = isScenario(w) ? '' : dressLine(g, w); return l ? [l] : []; })(),
            ...(elsewhereLine(g, w) ? [elsewhereLine(g, w)] : []),   // (homerooms) the others at home, in their rooms
            ...(guestLine(g, present) ? [guestLine(g, present)] : []),
            ...(present.some(r => !r.met) ? [`Strangers to {{user}}: ${present.filter(r => !r.met).map(r => r.name).join(', ')}. They and {{user}} have never met: they do not know each other's names until they talk and introduce themselves.`] : []),
        ],
        around: [...sheets.map(r => castSheet(w, r)), bg ? backgroundLine(g, w, here) : ''],
        // only the people in this scene and this place: nobody else's memories, nobody else's whereabouts
        world: [worldLine(g, w), festivalLine(g, w), realmLine(g, w), skiesLine(g, w), ...legendLines(g, w)],
        diary: diaryLines(g),
        memories: [...memoryLines(g, w, met, personaName()), ...placeMemoryLines(g, w, present)],
        plans: [...fixLines(g, present), ...planLines(g, present, w), busyLine(g, w, present), visitorLine(g, w, present)],
        language: languageLines(g, w, present),
        focus: [eventLine(g, w), combatLine(g, w), prisonLine(g, w), ...towerLines(g, w), ...contractLines(g, w), ...institutionLines(g, w), focusLine(g, w, present, bg), ...whyHereLines(g, w, present), ...questLines(g), ...sceneLines.flatMap(f => f(g, w, present))],
        feelings: [feelingLine(g, met)],
        you: [premiseLine(g), (g.player as any).bio ? `About {{user}} in this world: ${(g.player as any).bio}` : '', sheetLine(g, w), afflictionLine(g, w), ...artifactLines(g, w), partyLine(g, w), partyRoomsLine(g, w), photoLine(g, w), standingLine(g, w), bountyLine(g, w), tradeLine(g, w), holdingsLine(g, w), ventureLine(g, w), shopLine(g, w), homeLine(g, w), museumLine(g, w), royaltyLine(g, w), digLine(g, w), sightingLine(g, w, present.map(r => r.avatar)), lockedOutLine(g, w), traitLine(g, w), hobbyLine(g, w), degreeLine(g, w), workLine(g, w, met), industryLine(g, w, present), nightLine(g, w), petLine(g, w), trainingLine(g, w, present.map(r => r.avatar)), physiqueLine(g), goalLine(g, w)],
        solo: [soloLine(g, present)],
        approval: [approvalLine(g, met)],
        couples: [couplesLine(g, present, w)],
        ties: [...factionLines(g, w, present), tiesLine(g, present), householdLine(g, w, present), colleaguesLine(g, w, present), feelingsLine(g, w, present), rivalsLine(g, w, present), (() => { const n = new Set(neighbors(g).map(r => r.avatar)); const near = present.filter(r => n.has(r.avatar)).map(r => r.name); return near.length && systemOn(w, 'neighbors') ? `Neighbors of {{user}} (they live in the same area): ${near.join(', ')}.` : ''; })()],
        romance: [romanceLine(g, met), addressLine(g, w, met), ...tierLines(g, w, met)],
        gender: [genderLine(g, w, present)],
        intimate: [...intimate.lines, intimate.limits],
        moments: [momentsLine(momentsFor(g, w, present)), wantsLine(g, w, present)],
        threads: [...threadLines(g, w, present), ...favorLines(g, present)],
        family: [familyLine(g, present)],
        rumors: rumorLines(g, met),
        lore: activeWorldLore(g, w, loreMax(w)),
        needs: [feelings(g, w)],
        extra: [pc.extra],
    };
    const tail = [pc.rules.trim() || DEFAULT_RULES, aiLangNote()].filter(Boolean).join('\n');
    // a block whose system is off in this world is not there at all (not even as "off")
    const out: Built[] = blocksOf(w, g).map(b => {
        const own = (raw[b.id] ?? []).filter(Boolean).join('\n');
        const text = b.id === 'core' ? `${own}\n${tail}` : applyTemplate(pc.text[b.id], own);
        const x: Built = { id: b.id, text, state: !text.trim() ? 'empty' : b.cut && pc.off.includes(b.id) ? 'off' : 'sent' };
        if (b.id === 'intimate' && intimate.limits) x.keep = intimate.limits;
        return x;
    });
    // over the budget: drop the least important blocks first (a block's `keep` stays)
    if (pc.budget > 0) {
        const size = () => estTokens(out.map(sentText).filter(Boolean).join('\n'));
        const order = blocksOf(w, g).filter(b => b.cut).sort((a, b) => a.cut! - b.cut!);
        for (const b of order) {
            if (size() <= pc.budget) break;
            const x = out.find(o => o.id === b.id)!;
            if (x.state === 'sent') x.state = 'cut';
        }
    }
    return out;
}

// What a block puts in the text: all of it when sent, its `keep` when cut for the budget.
export const sentText = (b: Built) => (b.state === 'sent' ? b.text : b.state === 'cut' ? b.keep ?? '' : '');
export function sceneText(): string {
    const list = sceneBlocks();
    const core = list.find(b => b.id === 'core');
    // the basics first and the scene's rules last, the rest in between (as before)
    const mid = list.filter(b => b.id !== 'core').map(sentText).filter(Boolean);
    if (!core) return '';
    const [head, ...rest] = core.text.split('\n');
    const basics = [head, ...rest.slice(0, 3)].join('\n'), rules = rest.slice(3).join('\n');
    return [basics, ...mid, rules].filter(Boolean).join('\n');
}

// Characters' initiatives are checked first (feelings may have just changed); the moments that went out with the
// prompt are marked as sent (the verdict of that scene finishes them). The life goal is checked here too, so a step
// finishes as soon as it holds (a place reached, an action done) rather than at the next game hour.
export function refreshPrompt() {
    changed();   // called after changes: where people are is worked out again
    const g = game(), w = g && getWorld(g.world);
    if (g && w) {
        checkInitiative(g, w);   // (its look notes the place you're at: the goal check reads it)
        const news = checkGoals(g, w);
        if (news.length) { news.forEach(m => toast(m, 'success')); saveGame(); }
    }
    setPrompt(PROMPT_KEY, sceneText());
    if (g && w && sceneBlocks().find(b => b.id === 'moments')?.state === 'sent') markSent(momentsFor(g, w, sceneHere(g, w)), chat().length);
}
export const clearPrompt = () => setPrompt(PROMPT_KEY, '');
export const speakerName = (avatar: string) => nameOf(avatar);

// (E16) The start's premise: until now only a persona made by the new game had it (in its description).
function premiseLine(g: Save): string {
    const p = (g.player.premise ?? '').replace(/\s+/g, ' ').trim();
    return p ? `How {{user}}'s story began: ${p.length > 600 ? `${p.slice(0, 600).replace(/\s+\S*$/, '')}…` : p}` : '';
}

// Who is here with you. With background people (E1) or sheets (E27): only the people here are characters, and with
// more than a few of them (more than get a sheet), those with you (who came along, who know you) come first, the
// others are "also here". When nobody is with you (sim/social.ts), the people here are only around: they keep to their
// own things, and the engine decides who comes over (sim/approach.ts).
function hereLine(g: Save, w: WorldDef, present: Resident[], bg: boolean, sheets: boolean): string {
    const names = present.map(r => r.name);
    const head = approachOn(w) && present.length && !withYou(g, w).length
        ? `Here, not with {{user}}${keepToMyself(g) ? ' (who wants to be left alone)' : ''}`
        : 'Here with {{user}}';
    if (!bg && !sheets) return names.length ? `${head}: ${names.join(', ')}. Only they are in this scene; nobody else speaks or appears.` : 'Nobody else is here right now.';
    const extras = bg ? ' Background people may be described and say a short line, but never join in or become characters.' : '';
    if (!names.length) return `None of the world's characters is here right now.${extras}`;
    const along = new Set(companions(g));
    const mine = present.length > SHEETS_MAX && sheets ? present.filter(r => r.met || along.has(r.avatar)) : present;
    const also = mine.length ? present.filter(r => !mine.includes(r)) : [];
    return `${head}: ${(mine.length ? mine : present).map(r => r.name).join(', ')}.${also.length ? ` Also here: ${also.map(r => r.name).join(', ')}.` : ''} Only they are characters in this scene${bg ? `.${extras}` : '; nobody else speaks or appears.'}`;
}

// The scene's focus (a short directive so the story does not wander): the plan or company that brought you here, and
// (E14.6) what you're doing together now, which says more than who came along.
function focusLine(g: Save, w: WorldDef, present: Resident[], bg = false): string {
    const doing = sceneActLine(g, w), base = focusBase(g, w, present, bg);
    return doing && (!base || base.includes(' came along with ')) ? doing : [base, doing].filter(Boolean).join('\n');
}
function focusBase(g: Save, w: WorldDef, present: Resident[], bg: boolean): string {
    const now = nowAbs(g);
    const s = social(g);
    const here = new Set(present.map(r => r.avatar));
    const plan = s.appts.find(a => here.has(a.avatar) && a.place === g.player.loc && (a.state === 'met' || livePlan(a)) && a.from <= now + 30 && a.to >= now);
    if (plan) return `Scene focus: ${plan.kind === 'date' ? 'a date' : plan.kind === 'party' ? "{{user}}'s party" : 'meeting up'} with ${g.cast[plan.avatar]?.name}${plan.title ? `: "${plan.title}" (play the scene around this)` : ''}.`;
    const along = s.with.map(c => g.cast[c.avatar]?.name).filter(Boolean);
    if (along.length) return `Scene focus: ${along.join(' and ')} came along with {{user}}.`;
    if (!present.length) return `Scene focus: {{user}} is alone here. Describe the place, the passing moment and how {{user}} feels; ${bg ? 'nobody but the background people appears' : 'nobody else appears'}.`;
    void w;
    return '';
}

function soloLine(g: Save, present: Resident[]) {
    const solo = String((g as any).social?.solo ?? '');
    const r = present.find(x => x.avatar === solo);
    if (!r || present.length < 2) return '';
    return `{{user}} is talking only with ${r.name}; the others here (${present.filter(x => x !== r).map(x => x.name).join(', ')}) give them space and stay out of the conversation.`;
}

// (the living world) Half an hour before the place closes: last orders, so the scene can wind down before you're shown out.
function lastOrdersLine(g: Save, w: WorldDef): string {
    const t = lastOrders(g, w);
    return t === null ? '' : ` (last orders: it closes at ${hm(t % 1440)}; the staff are starting to close up and will see the guests out)`;
}
