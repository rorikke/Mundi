// Places other systems hook into time (kept apart, with no imports, so no module waits on another).
import type { Save, Resident } from '../core/store.js';
import type { WorldDef, ActionDef, Place, StatusDef, WorkResult, SlotDef, VentureDef, ThreadStage } from '../core/world.js';
import type { PrivateCtx, ActionDone } from './actions.js';
import type { ShopItem } from '../core/presets.js';
import type { SetCall, TitleRec, PhotoCall, PhotoCallResult, Seat } from '../core/industry.js';
import type { RoomHere } from './homerooms.js';
export const onHour: ((g: Save, w: WorldDef) => string[])[] = [];
export const onDay: ((g: Save, w: WorldDef) => string[])[] = [];
// After anything changed (the prompt is refreshed: arriving somewhere, a click, the clock): the world's stories and
// threads look at the scene (sim/stories.ts, sim/threads.ts).
export const onLook: ((g: Save, w: WorldDef) => void)[] = [];

// Things you have, in a shop item's shape: each entry lists what you own right now. Only the shop's (sim/shop.ts) for
// now; a home's rooms and fixtures can join later. Read through `ownedDefs` in sim/shop.ts, never one by one.
export const thingsOwned: ((g: Save, w: WorldDef) => ShopItem[])[] = [];

// After you quit a job (sim/work.ts `quitJob`), with the job's id: what was tied to it ends (the adult industry's
// exclusive contract, sim/bookings.ts).
export const onQuit: ((g: Save, w: WorldDef, job: string) => void)[] = [];

// After you do an action (interests, pets…).
export const onAction: ((g: Save, w: WorldDef, a: { id: string; tags?: string[]; name: string }) => void)[] = [];
// (museum, sim/museum.ts) What the rest of the game asks of the museum's engine, so neither waits on the other; with none,
// nothing. `settle`: run inside the collection's settle (sim/collection.ts), lines to show; `found`: after an action's
// roll (sim/actions.ts, `ok` its success, null without a roll; `began`: the minute the action began, so a find's
// window is judged as you set out, not as the try ends), a find's lines; `story`: a street story's result with
// `renown` or `damage` (sim/stories.ts), lines; `begun`: are the display halls shown (null: the world has no museum,
// track 4's rule); `tile`: what a display piece's tile adds (sim/collection.ts `recordView`); `hall`: how a display
// hall is on show. (nature, sim/dig.ts) `dug`: after the same action, a dig's day and roll, lines; `inSeason`: can a
// piece's way come round in the season now (the tiles' mark); `settleDig`: the dig's part of the settle, run right after
// the museum's (pieces mounted on their ready day), lines.
export const museumHooks: {
    settle: (g: Save, w: WorldDef) => string[];
    settleDig: (g: Save, w: WorldDef) => string[];
    found: (g: Save, w: WorldDef, a: ActionDef, ok: boolean | null, mates: string[], began?: number) => string[];
    dug: (g: Save, w: WorldDef, a: ActionDef, ok: boolean | null, mates: string[], began?: number) => string[];
    inSeason: (g: Save, w: WorldDef, slot: string) => boolean;
    story: (g: Save, w: WorldDef, r: { renown?: number; damage?: boolean }) => string[];
    begun: (g: Save, w: WorldDef) => boolean | null;
    tile: (g: Save, w: WorldDef, slot: string) => Record<string, unknown>;
    hall: (g: Save, w: WorldDef, hall: string) => Record<string, unknown> | undefined;
} = { settle: () => [], settleDig: () => [], found: () => [], dug: () => [], inSeason: () => false, story: () => [], begun: () => null, tile: () => ({}), hall: () => undefined };
// Who you are seen as right now (an alter ego in disguise): facts, and so rumors, are about that name.
export const seenAs: ((g: Save) => string)[] = [];
// Other things that help or hurt a d20 check (a familiar, an injury, a debuff, a talent…).
export const checkMods: ((g: Save, w: WorldDef, skill: string) => number)[] = [];
// How fast a need drops right now (a heatwave dries you out faster…): multipliers.
export const decayMods: ((g: Save, w: WorldDef, status: string) => number)[] = [];
// Places shut by events (a blood moon, a storm…).
export const closedByEvents: ((g: Save, w: WorldDef, placeId: string) => boolean)[] = [];
// Things that react to the end of a fight (a quest step, the ecology…).
export const afterFight: ((g: Save, w: WorldDef, c: any) => string[])[] = [];
// Life goals and life points meet here, so neither waits on the other (sim/goals.ts on one side, sim/points.ts and
// sim/rewards.ts on the other). A step of the active goal was done (`step`: its index; `last`: the goal is finished):
// the points ledger pays for it. Returns lines to show.
export const onGoalStep: ((g: Save, w: WorldDef, goal: string, step: number, last: boolean) => string[])[] = [];
// What the rewards shop asks of life goals; sim/goals.ts fills these in (until then: no goal, nothing to skip).
export const goalLink: {
    active: (g: Save) => string | null;
    /** every goal followed (two with A second life goal), the first slot's first */
    followed: (g: Save) => string[];
    /** how many goals you may follow at once (1, or 2 with A second life goal) */
    slots: (g: Save) => number;
    /** A second life goal: the second slot (false: already there) */
    addSlot: (g: Save) => boolean;
    canSkip: (g: Save, w: WorldDef, id?: string) => boolean;
    skip: (g: Save, w: WorldDef, id?: string) => string[];
} = { active: () => null, followed: () => [], slots: () => 1, addSlot: () => false, canSkip: () => false, skip: () => [] };
// A keepsake gained (actions, stories, goal steps, the shop, a gift bought): the collection remembers it was held.
export const onKeepsake: ((g: Save, id: string) => void)[] = [];
// What the condition grammar asks of the collection (sim/collection.ts fills these in; until then nothing holds):
// `seen: all in <map>` (a district's street stories, less those that can't happen any more) and `goal: all`; (museum,
// sim/museum.ts) `piece:` and `museum:` and their words.
export const collectionLink: {
    storiesDone: (g: Save, w: WorldDef, map: string) => boolean;
    storiesWords: (g: Save, w: WorldDef, map: string) => string;
    goalsAll: (g: Save, w: WorldDef) => boolean;
    goalsWords: (g: Save, w: WorldDef) => string;
    piece: (g: Save, w: WorldDef, v: string) => boolean;
    pieceWords: (g: Save, w: WorldDef, v: string) => string;
    museum: (g: Save, w: WorldDef, v: string) => boolean;
    museumWords: (g: Save, w: WorldDef, v: string) => string;
    /** (museum, the market: sim/market.ts) `sales:` and `dealer:`, the counters the rival's and the dealer's tiers read. */
    market: (g: Save, w: WorldDef, key: 'sales' | 'dealer', v: string) => boolean;
    marketWords: (g: Save, w: WorldDef, key: 'sales' | 'dealer', v: string) => string;
    /** (track 7: sim/collection.ts) `record:`, the record's percentage or a record hall's fill, and its words. */
    record: (g: Save, w: WorldDef, v: string) => boolean;
    recordWords: (g: Save, w: WorldDef, v: string) => string;
    /** (nature: sim/dig.ts) `dig:`, the counters of the world's digs, and its words. */
    dig: (g: Save, w: WorldDef, v: string) => boolean;
    digWords: (g: Save, w: WorldDef, v: string) => string;
} = { storiesDone: () => false, storiesWords: () => '', goalsAll: () => false, goalsWords: () => '',
    piece: () => false, pieceWords: (_g, _w, v) => v, museum: () => false, museumWords: (_g, _w, v) => v,
    market: () => false, marketWords: (_g, _w, _k, v) => v, record: () => false, recordWords: (_g, _w, v) => v, dig: () => false, digWords: (_g, _w, v) => v };
// (museum) What the market (sim/market.ts) asks of the museum's engine (sim/museum.ts fills these in, so neither file
// imports the other's rules). Unset, the market uses its own plain answers: renown level 0, a piece can be housed when
// it needs no upgrade or the museum has one by that id or `does`, prices through the difficulty only, and a piece
// bought is written into the collection as it is.
export const museumLink: {
    /** The renown level now (0: below the first level). */
    level?: (g: Save, w: WorldDef) => number;
    /** Can the museum house this piece now (the upgrade it needs is built)? */
    canHouse?: (g: Save, w: WorldDef, s: SlotDef) => boolean;
    /** A museum price from its yen before difficulty: the difficulty and any perk. */
    price?: (g: Save, w: WorldDef, base: number) => number;
    /** The piece is yours, bought from the dealer or at a sale for `paid`: write it, return any lines. */
    give?: (g: Save, w: WorldDef, id: string, x: { src: 'dealer' | 'auction'; paid: number }) => string[];
} = {};
// (museum) Whether a place is in the game now (sim/places.ts `placeOn` asks every entry): the museum's place stays off
// the maps until it's yours. Empty: every place is.
export const placeGates: ((g: Save | null | undefined, w: WorldDef, id: string) => boolean)[] = [];
// Every d20 check that is rolled (the screen can show the die).
export const onRoll: ((c: { skill: string; d20: number; other?: number; total: number; dc: number; grade: string }) => void)[] = [];

// Adult content's private moments (Tokyo's adult progression) meet here, so the sessions that fill them never wait on
// each other; empty, nothing changes.
// Before an action is offered or done: why it can't be ('' when it can): a place that won't serve you after you were
// caught there. Asked by `canDo` in sim/needs.ts.
export const actionGates: ((g: Save, w: WorldDef, a: ActionDef) => string)[] = [];
// A private action about to play (adult content on), and the same one once its result is in: see `PrivateCtx` in
// sim/actions.ts. A check may stop it (`x.stop`) or choose its outcome; a result adds to what came of it.
export const privateChecks: ((g: Save, w: WorldDef, x: PrivateCtx) => void)[] = [];
export const privateResults: ((g: Save, w: WorldDef, x: PrivateCtx, done: ActionDone) => void)[] = [];
// More lines for the intimate block (sim/scenepeople.ts), for the people here: what you know of them, their drive,
// their wanting you… (`who`: whose profiles the block tells, as `profilePeople` chose them).
export const intimateLines: ((g: Save, w: WorldDef, here: Place | null, present: Resident[], who: { full: Resident[]; limitsOnly: Resident[] }) => string[])[] = [];
// An adult need's empty-need drain (Desire's restlessness at zero) as the player's drive makes it (sim/drive.ts): each
// gets the world's rule and returns the one to use. Asked by the timed rules in sim/needs.ts.
export const zeroDrainMods: ((g: Save, w: WorldDef, s: StatusDef, z: { status: string; amount: number; everyMinutes: number }) => { status: string; amount: number; everyMinutes: number })[] = [];
// What an action (or its outcome) gives back of a need, after its `rest` effects (`restGain` in sim/needs.ts): being
// alone and a private action's mood, by drive.
export const gainMods: ((g: Save, w: WorldDef, a: { id: string; tags?: string[] }, id: string, v: number) => number)[] = [];
// You learned a like or a hard limit of someone's (`learn()` in sim/intimacy.ts, only when it's new): the points ledger pays
// for it (sim/points.ts). `value`: its words, as in their profile.
export const onLearned: ((g: Save, who: string, what: 'like' | 'limit', value: string) => void)[] = [];

// Degrees (sim/degrees.ts) meet the courses engine and the rest of the game here, so neither waits on the other. A
// module (a course of a degree) ended in the courses engine: its classes all done, or failed for missed classes; the
// degree grades it when the term ends. `held`: why a module's classes wait ('' when they don't: the term's tuition unpaid).
export const moduleLink: {
    ended: (g: Save, w: WorldDef, course: string, how: 'done' | 'failed') => void;
    held: (g: Save, w: WorldDef, course: string) => string;
} = { ended: () => {}, held: () => '' };
// Being a student: the most shifts a week you may work (null: no cap), why you can't move to a home ('' when you can),
// and the ranks a new job starts you up (a distinguished degree's head start). Asked by sim/work.ts and the Homes app.
// (A job that wants a degree goes through `missingCourses` in sim/courses.ts.)
export const studentLink: {
    workCap: (g: Save, w: WorldDef) => number | null;
    homeBlock: (g: Save, w: WorldDef, zone: string) => string;
    headStart: (g: Save, w: WorldDef, job: string) => number;
} = { workCap: () => null, homeBlock: () => '', headStart: () => 0 };

// Ventures (business, sim/ventures.ts) meet the rest of the game here, so neither waits on the other. A street story's
// result (or anything else) `finds` an upgrade of a venture you own: it waits in the Business app (lines to show; nothing
// without the venture).
// A choice at work (sim/work.ts) whose result `add`s to a venture's numbers or `finds` an upgrade: the division of that
// job gets it (sim/exec.ts). Lines to show.
// (hospitality) Someone renting a room of a venture of yours for their own business (B-19) works there, not at their
// job's own place (sim/dayplan.ts asks; null: their job's place as usual).
export const ventureLink: {
    find: (g: Save, w: WorldDef, upgrade: string) => string[];
    workResult: (g: Save, w: WorldDef, job: string, r: WorkResult, ok: (n: number | undefined) => number) => string[];
    workPlace: (g: Save, w: WorldDef, avatar: string) => string | null;
    /** (the love hotel) after your hours at the desk: what you saw (sim/sightings.ts; lines to show) */
    stint: (g: Save, w: WorldDef, venture: string) => string[];
    /** (night bars) more for the AI's line about a venture of yours (sim/barventure.ts: a bar's theme, its regulars) */
    line: (g: Save, w: WorldDef, venture: string) => string;
} = { find: () => [], workResult: () => [], workPlace: () => null, stint: () => [], line: () => '' };

// (museum) People who unlock (sim/tiers.ts fills these in; until it loads, and in a world without tiers, nothing changes).
// Asked with store ids (the person's avatar). `cap`: the highest friendship or romance toward you their tier allows now
// (null: no cap); `hold`: a gain's raw points that passed it (kept for the next tier, or dropped); `reserved`: drawn to
// whoever you play, whatever your gender, and to no one else; `notYet`: why their tier doesn't allow a couple status
// (`casual`… `married`) with you now (null: it does; `ever`: no tier ever will); `intimacy`: their needs from their tier
// (undefined: no tier says, their own apply; null: not before a later tier); `moves`: they may make the move now;
// `outfit`: the game may put that outfit on them now; `invites`: they may text you invitations now (`inviteOdds`: how many
// times as often as anyone, 1 without a tier saying; `inviteMax`: the most any tier of the world says); `words`: their own
// words for the move's card or for asking you over (empty: the engine's).
export const tierLink: {
    cap: (g: Save, m: 'f' | 'r', x: string) => number | null;
    hold: (g: Save, m: 'f' | 'r', x: string, raw: number) => void;
    reserved: (g: Save, x: string) => boolean;
    notYet: (g: Save, x: string, status: 'casual' | 'dating' | 'engaged' | 'married') => { ever: boolean; when: string } | null;
    intimacy: (g: Save, x: string) => { preset?: string; r?: string; f?: string; casual?: false } | null | undefined;
    moves: (g: Save, x: string) => boolean;
    outfit: (g: Save, x: string, outfit: string) => boolean;
    invites: (g: Save, x: string) => boolean;
    inviteOdds: (g: Save, x: string) => number;
    inviteMax: (g: Save) => number;
    words: (g: Save, x: string, k: 'moveLines' | 'askLines') => string[];
} = { cap: () => null, hold: () => {}, reserved: () => false, notYet: () => null, intimacy: () => undefined, moves: () => true, outfit: () => true,
    invites: () => true, inviteOdds: () => 1, inviteMax: () => 1, words: () => [] };
// (museum) A place that is yours (the museum you own and its rooms), asked when you're caught at a place: null when it
// isn't; else being caught there bans nothing, and `risk` multiplies the chance of being seen (the night guard's
// rounds). sim/museum.ts fills it in.
export const ownedPlaces: ((g: Save, w: WorldDef, place: string) => { risk: number } | null)[] = [];
// (photography) What the rest of the game asks of the photo gigs (sim/photo.ts and sim/studio.ts fill these in; until
// then, and with the system off, nothing holds). `holds`: the condition keys `photorep`, `portfolio`, `contact`,
// `photobook`, `photos`, `studio`, `freelance`; `words`: such a key in words for what a goal or a rank still asks ("a
// photo reputation of 30 (12 now)"; '' when it has none); `count`: how far you are on a counted one (null: not counted).
// `photo`: an action or a work event's choice that takes a photo was done (`ok`: its roll; null without one; `roll`: its
// total and difficulty), lines. `act`: one of the engine's own photo actions was done (Shoot the assignment, Edit today:
// sim/assignments.ts, offered through `engineActions`; `began`: the minute it began, the window judged then), its
// lines and what the AI is told, or null for any other action.
export const photoLink: {
    holds: (g: Save, w: WorldDef, key: string, v: string) => boolean;
    words: (g: Save, w: WorldDef, key: string, v: string) => string;
    count: (g: Save, w: WorldDef, key: string, v: string) => number | null;
    photo: (g: Save, w: WorldDef, from: { action?: ActionDef; choice?: WorkResult & { photo?: true; label?: string }; ok: boolean | null; mates: string[]; roll?: { total: number; dc: number } }) => string[];
    act: (g: Save, w: WorldDef, a: ActionDef, mates: string[], began?: number) => { lines: string[]; ai: string } | null;
    /** a work result's `photorep`: the reputation moved, lines */
    rep: (g: Save, w: WorldDef, n: number) => string[];
} = { holds: () => false, words: () => '', count: () => null, photo: () => [], act: () => null, rep: () => [] };
// (adult industry) What the rest of the game asks of the industry (sim/industry.ts and the files beside it fill these
// in; until then, and with the `industry` system or adult content off, nothing holds). `holds`: the condition keys
// `titles`, `chart`, `fame`, `stance`, `seat`; `words`: such a key in words for what a goal or a rank still asks
// ('' when it has none); `count`: how far you are on a counted one (null: not counted); `act`: one of the industry's
// own actions was done (Play the next scene, Wait for your call, Edit the title: sim/onset.ts, offered through
// `engineActions`), its lines and what the AI is told, or null for any other action.
export const industryLink: {
    holds: (g: Save, w: WorldDef, key: string, v: string) => boolean;
    words: (g: Save, w: WorldDef, key: string, v: string) => string;
    count: (g: Save, w: WorldDef, key: string, v: string) => number | null;
    act: (g: Save, w: WorldDef, a: ActionDef, mates: string[]) => { lines: string[]; ai: string } | null;
} = { holds: () => false, words: () => '', count: () => null, act: () => null };
// (adult industry) Someone's stance on your work in adult video (sim/stance.ts fills these in; until then nothing
// changes). Asked with store ids. `gain`: what a romance gain toward you is multiplied by now (1: as it is; uneasy while
// you perform: less); `notYet`: why they won't start a couple status with you now (null: nothing in your work stops it;
// `ever` is never true: a stance always lifts once you stop performing).
export const stanceLink: {
    gain: (g: Save, x: string) => number;
    notYet: (g: Save, x: string, status: 'casual' | 'dating' | 'engaged' | 'married') => { ever: boolean; when: string } | null;
} = { gain: () => 1, notYet: () => null };
// (adult industry) A venture kind's own earnings for a day (sim/label.ts: a label's are its titles' sales), before the
// share, ownership, closed days and effects; null: the usual takings (the tier's base, its fill and the day's demand).
// `ran`: whether you ran it yourself that day (night bars, sim/barventure.ts: a bar's night is mostly yours).
export const kindEarn: ((g: Save, w: WorldDef, d: VentureDef, day: number, ran?: boolean) => number | null)[] = [];
// (adult industry) The set (sim/onset.ts fills `setLink` in; sim/titles.ts calls it on a shoot day). `start`: the call
// time has come: the roster performers arrive on set, and the scenes can be played; its lines. `current`: the shoot
// being played now, or null. `wrap`: the shoot ends (all scenes played or skipped, or you left the set): performers
// leave, its lines; the title's scenes then hold their `q`, `grade`, `parts` and `pic`. `visit`: a photo call (a
// brief's roster subject, plans/industry-lens.md Part 2) brings a roster performer to a place for a window, the way
// she comes on set; nobody comes until sim/onset.ts fills it in.
export const setLink: {
    start: (g: Save, w: WorldDef, call: SetCall) => string[];
    current: (g: Save) => SetCall | null;
    wrap: (g: Save, w: WorldDef) => string[];
    visit: (g: Save, w: WorldDef, call: PhotoCall) => PhotoCallResult;
} = { start: () => [], current: () => null, wrap: () => [], visit: () => ({ avatar: null, lines: [] }) };
// (adult industry) After a shoot wraps (sim/onset.ts calls these; sim/titles.ts counts the title as a shift, sets its
// quality and release): lines.
export const onWrap: ((g: Save, w: WorldDef, title: TitleRec) => string[])[] = [];
// (adult industry) A title is released (sim/titles.ts calls these; sim/fame.ts adds fame, sim/stance.ts may let people
// learn of it): lines.
export const onRelease: ((g: Save, w: WorldDef, title: TitleRec) => string[])[] = [];
// (adult industry) Are you performing now (a performer title in the last 30 days, or a performer offer taken)?
// sim/titles.ts fills it in; sim/stance.ts reads it. False until then.
export const performingLink: { now: (g: Save, w: WorldDef) => boolean; lastDay: (g: Save) => number | null } = { now: () => false, lastDay: () => null };
// Work people can have a stance on (sim/stance.ts reads these in order; the first source that's on and holds a seat
// decides which seat a stance is about). The adult industry adds its own (performing, directing, a label: sim/stance.ts);
// (night bars) sim/nightlife.ts adds the night bars' (`night`). `on`: the source can apply at all (its system and adult
// content on); `seat`: the seat you hold now, or null.
export const workSeats: { id: string; on: (g: Save, w: WorldDef) => boolean; seat: (g: Save, w: WorldDef) => Seat | null }[] = [];
// (night bars) What the rest of the game asks of the night bars (sim/nightwork.ts and the files beside it fill these in;
// until then, and with the `nightwork` system or adult content off, nothing holds). `holds`: the condition keys
// `ranking`, `loyalty`, `request`, `book`; `words`: such a key in words for what a goal or a rank still asks ('' when
// it has none); `count`: how far you are on a counted one (null: not counted); `act`: one of the bars' own actions
// was done (an event night's scene, a request: sim/barnights.ts), its lines and what the AI is told, or null.
export const nightLink: {
    holds: (g: Save, w: WorldDef, key: string, v: string) => boolean;
    words: (g: Save, w: WorldDef, key: string, v: string) => string;
    count: (g: Save, w: WorldDef, key: string, v: string) => number | null;
    act: (g: Save, w: WorldDef, a: ActionDef, mates: string[]) => { lines: string[]; ai: string } | null;
} = { holds: () => false, words: () => '', count: () => null, act: () => null };
// (adult industry) What a storyline stage brings besides its moment, rumor and fact (sim/threads.ts calls these as the
// stage begins; sim/titles.ts reads its `offer`, an entry of the industry's job such as the lens, and its `cancel`).
export const stageGives: ((g: Save, w: WorldDef, stage: ThreadStage, thread: string, avatar: string) => void)[] = [];
// (C-7) Lines for the AI about the people here and the place right now, from systems that have them (the market's: the
// other collector at a sale, the dealer at her van). Called in the scene's focus block (sim/prompt.ts).
export const sceneLines: ((g: Save, w: WorldDef, present: Resident[]) => string[])[] = [];
/** (homerooms) Rules other parts of the game add to who is in which room of a home (sim/homerooms.ts's homeRoomMap),
 *  checked after the drop-ins and the host, before sleep and the house's rhythm (a friend staying over: where they
 *  sleep, the sofa room by day). A room id, or null to leave it to the next rule. */
export const roomRules: ((g: Save, w: WorldDef, r: Resident, x: { loc: string; rooms: RoomHere[]; at: number; mine: string }) => string | null)[] = [];
/** (homerooms) During a party at home, where someone is (a room tagged leisure or food). Null: no party for them. */
export const partyRooms: ((g: Save, w: WorldDef, r: Resident, x: { loc: string; rooms: RoomHere[]; at: number }) => string | null)[] = [];
// (photography) Actions a system offers from its own state where you are (the hourly studio rental), added to the
// engine's own (`extraActions` in sim/life.ts); what one does is its system's own `onAction`.
export const engineActions: ((g: Save, w: WorldDef) => ActionDef[])[] = [];
