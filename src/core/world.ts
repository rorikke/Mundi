import { settings, game, adultOn, type Save } from './store.js';
import { safeUrl, cleanData } from './safe.js';
import { upgradeWorld, presetOf, PRESETS } from './presets.js';
import { applyOverlay, overlayFile, flatUrl } from './overlay.js';
import type { RpgDef } from './rpgdef.js';
import type { FeelParts, FamilyType, FriendLevel, RomLevel } from './feel.js';
import type { TraitInfo, EffectDef } from './traits.js';
import type { ShopItem } from './presets.js';
// The world format. A world is pure data (worlds/<id>/world.json); Mundi's systems read it.
// Everything a world can configure is declared here, so this file is also the format's documentation.

/** A part of the day. `prices`: what things cost then (× as listed; 1 or none = as listed). */
export interface Period { id: string; name: string; from: number; prices?: number }
export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
/** Days of the week as worlds write them (day 1 of a game is a Monday). */
export const WEEKDAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type WeekdayId = typeof WEEKDAY_IDS[number];
/** A condition, read by sim/when.ts: `key: value` with `;` between conditions that must all hold, `or` between
 *  alternatives inside one, and `not` before them to exclude them all (`weekday: not sat or sun`). A key may repeat
 *  (`present: Ren; present: Mio`: both are here). Example: `period: evening or night; weekday: fri; feels: Kyōko friend`.
 *  Keys: `period` (an id; a name in older worlds), `weekday` (`mon` … `sun`), `weekend` (`yes`/`no`), `season`,
 *  `seasonDays` (`3-6`: days of the season), `weather` (`rain`, `cloudy`…; region weather `fujiview`, `gas`),
 *  `festival` (id, on today), `event` (a city event's id, on now), `place`, `zone` (the home zone of the place you're
 *  at), `region` (a map id), `daily` (`yes`: once a day), `regular` (visits here: `8`), `skill` (`cooking 3`), `feels`
 *  (`Ayaka friend`: one of the world's people toward you, at that level or closer), `onShift` (someone at work here),
 *  `present` (someone here now), `after` (an action done here today), `job` (an id, or `here`), `start` (the player's
 *  start), `chance` (per day, `0.2`), `clock` (`19:00-20:00`), `stayed` (slept at that place last night), `holds` (a
 *  keepsake), `gave` (someone here has that keepsake from you, a gift), `companion` (someone with you at that level or
 *  closer: `dating`), `perf` (your performance at work, at
 *  least: `80`; a rank's `when` reads it as the performance it asks for), `course` (a course id: finished; a number:
 *  at least that many courses finished). An outcome's own condition may be
 *  written `when: present: Kaito`. Worlds made before conditions were text give an object (LoreWhen), read as before. */
export type When = string | LoreWhen;
/** The old form of a condition (lore before E26): the weather, a period by name, a place or region, weekends, a
 *  season, the region's public mood or tension, a range of days, a chance each day. */
export interface LoreWhen {
    weather?: string; period?: string; place?: string; weekend?: boolean;
    region?: string; season?: string; tensionAbove?: number; moodAbove?: number; moodBelow?: number;
    fromDay?: number; toDay?: number; chance?: number;
}
/** A map. `parent`: the bigger map it sits in (a city inside a region). `minutesPerUnit` (E4): on a town whose districts
 *  are maps of their own (a city on a rail map), minutes of travel per unit of distance between the districts' pins on
 *  it (a unit is 1% of the map's width); missing: every trip between its districts takes the usual time. */
export interface MapDef {
    id: string; name: string; image: string; ratio: number; parent?: string; minutesPerUnit?: number;
    /** Where it is: its city, state or province (shown in the maps picker). */
    area?: string;
    /** A town with districts: trips between its own places stay short even though other maps hang from it. */
    town?: boolean;
    /** Minutes to get here from the map it is inside (a district of a city: 20-30; a village up the road: 60-90). */
    trip?: number;
    /** (E4) Minutes between two of its own places (a district crossed on foot: 15); missing: 30. */
    local?: number;
    /** temperate, cold, hot, coastal…: which extreme weather can strike here, and (E2) which of the world's `climates`
     *  draws its weather (none of its own: the map it sits in). */
    climate?: string;
    /** Life in the region (the living world): usual public mood -100..100, tension 0..100, prices ×, crowds ×, own weather. */
    mood?: number; tension?: number; prices?: number; crowd?: number; ownWeather?: boolean;
    /** The map's picture for some parts of the day (period id → picture). */
    images?: Record<string, string>;
}
export interface Place {
    id: string; name: string; map: string; x: number; y: number;
    tags?: string[]; desc?: string; event?: string; bg?: string;
    /** How busy it gets compared with places of its kind (0.5 quiet, 1.5 lively). */
    crowd?: number;
    /** The parts of the day (period ids) it is closed in; none given: like places of its kind. */
    closed?: string[];
    /** The scene's background for some parts of the day (period id → picture). */
    bgs?: Record<string, string>;
    /** A pin that opens another map (a city on the region map) instead of being a place. */
    link?: string;
    /** A scenario: a room that is off unless the player chooses it when starting (the rooms are picked per game). */
    scenarioOff?: boolean;
    /** What the place is for the game (a healer, a jail, a contracts board…); none given: guessed from its name. */
    roles?: string[];
    /** (E1) Who's around besides the world's people, 6–20 words ("the master works in silence; old men at the
     *  counter"): background the AI may describe, never characters. */
    staff?: string;
    /** (E14) Ids of actions offered here besides those that name this place. `generic: false`: none of the actions its
     *  tags bring (walk, coffee, meal…); missing: they're offered, as before. */
    actions?: string[]; generic?: boolean;
    /** (E6) You can sleep here (a capsule, a ryokan): see PlaceSleep. */
    sleep?: PlaceSleep;
    /** (E19) Opening hours by the clock, [from, to) in hours (17.5 = 17:30; `to` below `from` goes past midnight:
     *  `[18, 5]`, and the hours after midnight belong to the day before), on top of `closed` (without `closed`, they
     *  replace the guess from its tags); `openBySeason` for hours that change through the year (`winter: [10, 18]`). */
    open?: [number, number]; openBySeason?: Partial<Record<SeasonId, [number, number]>>;
    /** (E19) Weekdays it's closed all day (`mon` … `sun`). */
    closedDays?: WeekdayId[];
    /** (dress) Seasons it's closed all through (a hotel's night pool, open only in summer). */
    closedSeasons?: SeasonId[];
    /** (E19) Hours on some weekdays (a club open until 5 on Fridays and Saturdays, a pub opening early on Sundays): the
     *  weekday the evening starts on → [from, to), as `open` reads them; over `openBySeason` and `open` on those days. */
    openByDay?: Partial<Record<WeekdayId, [number, number]>>;
    /** (E2) Kinds of weather it's closed in, its region's own included (`gas`: a valley shut on volcanic-gas days;
     *  `storm`: a walkway shut in strong wind). */
    closedIn?: string[];
    /** (E19) Festival ids on whose days it never closes, through the night after until the first trains (a temple
     *  open all night on New Year's Eve). */
    festivalOpen?: string[];
    /** (E19) What it costs to get in (a garden's gate), paid once a day on the way in (not by guests staying the night). */
    entry?: number;
    /** (E33) A private place (a karaoke room, a love-hotel room): a private scene for the intimate profiles (E15). */
    private?: boolean;
    /** (dress) What people wear here while its `when` holds (a pool in summer: `{ kind: 'swim' }`): see DressDef. */
    dress?: DressDef;
    /** (E15) Only with adult content on: otherwise it's on no map and nobody's routine sends them there. */
    adult?: boolean;
    /** (E12) What you hear there, as sound tags (`station`, `crowd`, `izakaya`, `cicadas`…): played as a quiet loop with
     *  the sound setting on (ui/ambience.ts); the world's `sounds` may give a file of its own for a tag. */
    sound?: string[];
    /** (business) The id of a venture (`WorldDef.ventures`) this place is a unit of: it's on the map and in anyone's
     *  plans only while a venture of yours runs here (a café unit you lease, or a second café you open in it). */
    venture?: string;
    /** (housing) The id of a fixture (`homes.fixtures`) this place is a room of (the penthouse's terrace): it's on the
     *  map and in anyone's plans only while a home of yours in zone `homeZone` has that fixture (not `home`: a place
     *  built for a home carries `home: true`). */
    room?: string; homeZone?: string;
    /** (museum) On the map and in anyone's plans only while this holds (the kura's back room: `museum: open; tier:
     *  Tamaki 3`). A place that holds only with the museum open (`museum:` in it) is one of the museum's rooms. */
    when?: When;
}
/** (E6) Sleeping at a place: what a night costs (0: free or paid with something else), how well you rest, when you
 *  must leave (an hour, default the world's `sleep.until`), actions included with the night (the ryokan's bath,
 *  dinner and breakfast, by action id: free from booking the room until you leave the morning after), and who may
 *  stay (`when`, see When: `feels: Haru friend or job: animator`). */
export interface PlaceSleep { price: number; rest: 'poor' | 'fair' | 'good' | 'great'; until?: number; includes?: string[]; when?: When }
// Roles a place can have. A place with its own list uses only that list; one without is guessed from its name, so
// older worlds keep working and any world can set them in the map editor.
export const PLACE_ROLES: { id: string; name: string; re: RegExp }[] = [
    { id: 'healer', name: 'Healer or hospital', re: /heal|hospital|infirm|mending|balm|apothec|doctor/i },
    { id: 'shrine', name: 'Shrine or temple (prayers, rituals)', re: /temple|chapel|church|shrine|cathedral|monaster|altar|circle/i },
    { id: 'tavern', name: 'Tavern or bar (rumors and clues)', re: /tavern|inn|mead|mug|goose|dog|plough|lantern|camel|mermaid|torch|pickaxe|caf[eé]|\bbar\b|pub|club/i },
    { id: 'hire', name: 'Companions for hire', re: /tavern|inn|barrack|guild|plough|saltdog|fort|\bbar\b|pub|club/i },
    { id: 'contracts', name: 'Contracts board', re: /guild|lodge|hunter|board/i },
    { id: 'guarded', name: 'Guarded (wanted people are stopped)', re: /guard|barrack|police|customs|fort|station|gate|castle|palace|civic|jarl|watch|square|market|bazaar/i },
    { id: 'jail', name: 'Jail', re: /barrack|fort|castle|jarl|palace|civic|police|guard/i },
    { id: 'blackmarket', name: 'Black market (night auctions)', re: /dock|bazaar|warehouse|black|underground|industrial/i },
];
export const guessRoles = (p: { id: string; name: string; tags?: string[] }) => PLACE_ROLES.filter(r => r.re.test(`${p.id} ${p.name}`) || (p.tags ?? []).includes(r.id)).map(r => r.id);
export const placeIs = (p: { id: string; name: string; tags?: string[]; roles?: string[] } | null | undefined, role: string) => !!p && (p.roles ? p.roles.includes(role) : guessRoles(p).includes(role));
export interface HomeZone {
    /** `rent`: a week. 0 or missing in a zone with a `price`: it can only be bought (read through `buyOnly()` in
     *  sim/housing.ts, as every field below is read through its helper there). */
    id: string; name: string; map: string; kind: string; rent: number; desc?: string;
    spots: [number, number][];
    /** A home a student can live in (a share house, a dorm, cheap rooms): while you study for a degree, only these, unless
     *  your start's family pays (`StartDef.anyHome`). Read by sim/degrees.ts. */
    student?: boolean;
    /** (housing) What a home here costs to buy; none: not for sale. */
    price?: number;
    /** (housing) What a home here you own costs a week (management, taxes, staff): the upkeep bill. */
    upkeep?: number;
    /** (housing) The share of what you paid that selling gives back (0.5–0.9; default 0.7). */
    resale?: number;
    /** (housing) How big a home here is, 1–5 (what rooms and fixtures fit); default the kind's, else 1. */
    size?: number;
    /** (housing) Whether a home here can be a second home (default: any zone you can buy). */
    second?: boolean;
    /** (housing) The rent before a version raised it: read only when an old save opens, to tell a tenant here. */
    was?: number;
    /** (housing) Homes here you own can be let to a tenant: the rent the tenant pays a week (default: the zone's rent),
     *  how likely a week is to have a tenant (0.1–1, default 0.75) and the agent's share of the rent (0–0.5, default
     *  0.2). Read through `lettable()` and the `let…` helpers in sim/housing.ts. */
    letting?: { rent?: number; chance?: number; fee?: number };
    /** (homerooms) This area's own rooms inside (see HomeRoom): when it lists any, they replace the kind's. */
    rooms?: HomeRoom[];
}
/** (homerooms) A room inside a home: not a place on the map. The first one listed is the entry. `tags`: what it is
 *  for the things to do (`kitchen`, `living`, `bath`, `gym`), plus place tags (`food`, `leisure`…) for actions and
 *  parties. `sofa`: where a visitor sleeps (else the first `living` room). `actions`: extra action ids only here.
 *  Bedrooms are never listed: they are made from the people who live at the address (sim/homerooms.ts). */
export interface HomeRoom {
    id: string; name: string; desc?: string; tags?: string[]; image?: string; images?: Record<string, string>;
    sofa?: boolean; actions?: string[];
}
/** A kind of home (studio, tower flat, villa…): its name, words and pictures by time of day, and its weekly bills. */
export interface HomeKind {
    name: string; desc: string; image?: string; images?: Record<string, string>; bills?: Record<string, number>;
    /** (housing) Its size, 1–5, for zones that don't give one. */
    size?: number;
    /** (housing) How many guests can come to a party here; none: no limit. */
    guests?: number;
    /** (housing) Fixtures that come with a home of this kind when you buy it (the villa's hot-spring bath). */
    fixtures?: string[];
    /** (homerooms) The rooms inside every home of this kind (see HomeRoom); an area's own list wins. */
    rooms?: HomeRoom[];
    /** (photography) A place to work, never lived in, let or anybody's home (a photo studio: `homes.studios`). */
    work?: boolean;
}
/** (photography, housing) A photo studio you can rent or buy (`homes.studios`): a zone of its own with one spot, kept
 *  out of `homes.zones` so no list of homes sees it. Its own pictures (the kind's otherwise), what comes with it, and
 *  `given`: never offered (only an ending gives it, `ThreadEnding.studio`). Read by sim/studio.ts. */
export interface StudioZone extends HomeZone {
    image?: string; images?: Record<string, string>; fixtures?: string[]; given?: boolean;
}
/** (housing) A room or fixture of a home you own (a sauna, a grand piano, a rooftop terrace): a shop item's shape
 *  (`effects`, `ai`, `told`, `seen`, `adult`, `when`; never `at`, `online`, `repeat`, `now`, `keepsake`, `travel`,
 *  `late`), bought once for one house and kept while it's yours, plus where it fits. */
export interface HomeFixture extends ShopItem {
    /** the home's size at least */ size?: number;
    /** only in homes of these kinds */ kinds?: string[];
    /** only in homes of these zones */ zones?: string[];
    /** another fixture of the same house first (the koi pond needs the garden) */ needs?: string;
    /** the id of a place that opens with it (`Place.room`: the terrace, the bath) */ room?: string;
}
export interface StatusDef {
    id: string; name: string; icon: string; color: string; start: number; max: number; hud?: boolean;
    /** `rpg`: only in the RPG game mode (health…); `off`: turned off in a Custom world. */
    rpg?: boolean; off?: boolean;
    /** Only with adult content on (Desire): otherwise it isn't in play (activeStatuses) and nothing changes it. */
    adult?: boolean;
    decay?: { amount: number; everyMinutes: number; awakeOnly?: boolean };
    zero?: {
        text?: string; place?: string; cost?: number; restore?: number;
        drain?: { status: string; amount: number; everyMinutes: number };
        /** A crisis: after `after` minutes at zero, something happens once (you faint, you break down…). */
        crisis?: Crisis;
    };
}
// A crisis at zero: the message, where you end up ('home', a place, or '' to stay), what it costs, what the need
// comes back to, your mood, how much the people who saw it think less of you, and the fact they remember
// ({u} you, {0} the place).
export interface Crisis { after: number; text: string; place?: string; cost?: number; restore?: number; mood?: number; shame?: number; seen?: string;
    /** (H) Kept there for the night (a hospital bed after a collapse): a free bed until the morning, and the shifts
     *  until then are sick days (sim/stays.ts). */
    stay?: boolean }
export interface ActionDef {
    id: string; name: string; label: string; icon?: string; cost: number; minutes: number;
    tags?: string[]; place?: string; home?: boolean; anywhere?: boolean;
    /** An outing (a scenario): you leave the house off-screen for a while (work, errands, a night out) and come back. */
    outing?: boolean;
    effects: Record<string, number>;
    /** A one-click skill action (fishing, fixing something): an invisible d20 roll + the one roll bonus against `dc`
     *  (`rollBonus()` in sim/dice.ts: +1 for every two levels of the roll's skill, −2 each for very low energy and mood,
     *  and what effects add). Time and the base effects always apply; then `success` or `fail` adds its own effects and
     *  money. `skill` (J3): the skill whose level counts (without it, the skill the action trains). `traits`: +2 for
     *  each one the player has (kept for custom worlds; being good at something belongs in `skill`). */
    roll?: { dc: number; traits?: string[]; skill?: string; success: RollOutcome; fail: RollOutcome };
    /** Only shown when the player owns this shop item (a coffee machine, a loom…). */
    needsItem?: string;
    /** Not offered in places with any of these tags (a run is not for the gym). */
    notTags?: string[];
    /** The hobby this action trains (its level counts in the roll when `roll.skill` names none, and raises what it
     *  pays). Set by the engine from `hobbies`. */
    hobby?: string;
    /** (E14) More places that offer it (one action for three karaoke boxes), next to `place`. */
    places?: string[];
    /** (E14) When it's offered (see When): `period: afternoon; daily: yes; feels: Ayaka friend`. */
    when?: When;
    /** (E14) Done with the people with you (it counts as time together): `needed` when it can't be done alone;
     *  `text`: what it means for you two, for the AI ("eating side by side at the counter"). With you (`withYou()` in
     *  sim/social.ts): the people who came with you and are here, the one you talk to alone, someone you're meeting
     *  here, and whoever you've just been talking with; not people who are only around. */
    together?: { needed?: boolean; text?: string };
    /** (E14) Weighted outcomes (an omikuji's four results), one drawn after the roll if there is one. */
    outcomes?: ActionOutcome[];
    /** (E14) Draws its outcome from one of the world's shared `tables` instead (an omikuji: one table for every shrine),
     *  told in this action's own `words`: a result's id → its text here, or what it changes here (`{ text, effects: {},
     *  fact }`: Meiji Jingū's poems carry no luck). A result without words keeps the table's. */
    table?: string;
    words?: Record<string, string | Partial<RollOutcome>>;
    /** (E14.6) Played out in the scene instead of off-screen: it becomes the scene's focus while the clock runs (a
     *  step with each of your lines, or the live clock), and ends with its results once its time is up. `false`:
     *  never. Without it, a world with `scene.actions` plays out an action of 20 minutes or more when someone is with
     *  you (see `together`). */
    scene?: boolean;
    /** (E14) A keepsake it always leaves (an id from the world's `keepsakes`); an outcome's or a roll result's own
     *  keepsake only when that one comes out. */
    keepsake?: string;
    /** (photography) Doing it takes a photo, kept in the Lens app (the place as it was, a friend with you in the frame). */
    photo?: true;
    /** (E14) What's remembered and told to the AI ({u} the player, {0} the place): "{u} ate ramen at {0}". */
    fact?: string;
    /** (J3) The skill it trains a little (an id from the world's `skills`). */
    trains?: string;
    /** (E33) Done in private (a room of your own, a private bath): a private scene for the intimate profiles. */
    private?: boolean;
    /** (E15) Only with adult content on. */
    adult?: boolean;
    /** (dress) What the people doing it with you wear while it plays out (a swim: `{ kind: 'swim' }`); in a private
     *  action, instead of undressing. See DressDef. */
    dress?: DressDef;
    /** (adult) A chance of being caught, 0–1 (a karaoke corner room 0.15), for a private action done where you
     *  shouldn't: rolled with the `risk` effects (`riskRoll` in sim/dice.ts). Missing: none. */
    risk?: number;
    /** (adult) What getting caught costs on the spot (a cleaning fee at a karaoke box or a manga café), in the world's
     *  money, through the usual prices; missing: nothing. Only read with a `risk`. */
    fee?: number;
    /** (adult) Words a private action matches against someone's intimate likes and hard limits (`prefs`, `limits`), by
     *  the same word test gifts use: "rope", "being led", "bath together". */
    matches?: string[];
    /** (adult) A private action's difficulty for its roll (a lazy morning 8, bed 10, toys or a costume 12); missing:
     *  the engine's default. */
    dc?: number;
    /** (E-5) Its own background, for a room inside a place that isn't a place (a bar's back room, a hotel's themed
     *  room): a file in the world's folder or an absolute `/user/files/…` address. While it plays, the scene shows it
     *  instead of the place's or the room's, until the scene moves on (sim/actionbg.ts). */
    bg?: string;
    /** (E-5) The same at other parts of the day (`day`, `afternoon`, `night`, or a period id → picture), as `Place.bgs`. */
    bgs?: Record<string, string>;
    /** (E-5) Its picture by place id, for an action played at several places (four love hotels, a hotel or the ryokan):
     *  where it plays at a place listed, this one picture is shown instead of `bg`/`bgs`; elsewhere `bg`/`bgs` as usual
     *  (with neither, the place's own). A home is keyed as the player stands in it: `home:player`, `home:second`. */
    bgAt?: Record<string, string>;
    /** (E-5) It keeps the room the scene is in: an action's picture showing when it starts stays, as though this were
     *  part of it, its time renewed from this one's (tea after a back-room scene, aftercare). Nothing showing: nothing. */
    keepBg?: true;
}
/** A roll's result. `keepsake` and `fact` as on the action (E14); `feels`: how some of the world's people feel about
 *  you after it (a name → a small change, up paced and down in full: "Mio's and Chloe's friendship up a little");
 *  `feelsDaily`: those gains count once a game day per person and action (Kaito's "this one's due"), and the text is
 *  still told after that. (E31) `rumor`: a rumor it starts among the people here. */
export interface RollOutcome { text: string; money?: number; effects?: Record<string, number>; keepsake?: string; fact?: string; feels?: Record<string, number>; feelsDaily?: boolean; rumor?: string }
/** (E14) One of an action's outcomes: drawn by `weight` among those whose own condition holds (`when: present: Kaito`).
 *  `id` (optional): a name a private overlay can rewrite it by (`{ id, text }`), keeping its weight and effects; when
 *  every outcome of the action has one, the overlay's are merged into them by id. */
export interface ActionOutcome extends RollOutcome { weight: number; when?: When; id?: string }
/** (E14) A row of a world's shared outcome table: an outcome with an id the actions' `words` name. */
export interface TableRow extends ActionOutcome { id: string }
export interface Attribute { id: string; name: string; desc?: string }
/** A group of traits the player picks from when making a character. `skills` (new, optional) makes it a strengths
 *  group: each option stands for skill levels the pick starts with (`{ "Good cook": { cooking: 3 } }`). `formerly`:
 *  options no longer offered that keep their mapping in `skills`, so old saves and persona sheets still convert. */
export interface TraitGroup { id: string; label: string; max: number; options: string[]; skills?: Record<string, Record<string, number>>; formerly?: string[];
    /** (a strengths group) Options that raise only the lowest of the skills they name, at the new game (Bilingual:
     *  English or Japanese, whichever the start gives less of). */
    lowest?: string[];
    /** The whole group only with adult content on (In bed, Drive). */
    adult?: boolean;
    /** More options offered only with adult content on (Good in bed in the strengths group, Shameless in personality),
     *  after `options`. A private overlay marked adult that adds `options+` adds them here instead. */
    adultOptions?: string[] }
/** Who pays part of a course (`Course.aid`): an employer, a school's merit scholarship or the public benefit. Only the
 *  best one a player qualifies for counts (the biggest share; never two). `share`: 0–1 of the fee; `when`: who
 *  qualifies, checked at each fee (`employer` aid also needs a job; `merit` aid is decided at enrollment and kept);
 *  `pays`: off the fee at enrollment (the default for employer and merit aid) or that share of the fees paid back when
 *  it's finished (the default for public aid); `stay`: a season with that employer after finishing, or the share of it
 *  left is paid back. */
export interface CourseAid { id: string; name: string; kind: 'employer' | 'merit' | 'public'; share: number; when?: When; pays?: 'enroll' | 'finish'; stay?: boolean;
    /** The player has held a job (any) for at least this many seasons; `jobless`: only while out of work. */
    held?: number; jobless?: boolean }
/** A course (`catalogs.courses`), taken in classes (sim/courses.ts). `skills`: the levels it teaches (each class gives
 *  experience toward them, and finishing gives at least these). `grants`: traits it gives when finished (for custom
 *  worlds; a trait the world maps to a skill gives that skill's levels instead). `length`: how long it lasts, as a share
 *  of a game year (like a career's: it follows the season length and the work preset's speed); without it, `days` is
 *  its length in days. Its classes are the days of that span its schedule (`when`, a condition: `weekday: tue or thu;
 *  clock: 19:00-21:00`) meets, else five in every seven days. `at`: only at this place (else at home or a `study`
 *  place); `needs`: a condition to enroll (`skill: japanese 4`, `course: japanese`); `perSeason`: the fee is charged
 *  every season (missing: when it lasts longer than a season); `retired`: not offered any more, but a save taking it
 *  can finish it, and jobs that list it in `courses` stop asking for it; `aid`: who may pay part of it. */
export interface Course {
    id: string; name: string; area: string; days: number; cost: number; grants: string[]; icon: string; desc: string; skills?: Record<string, number>;
    length?: number; at?: string; when?: When; needs?: When; perSeason?: boolean; retired?: boolean; aid?: CourseAid[];
    /** Only with adult content on: otherwise not offered, no aid and no boss's message, and one being taken is on hold. */
    adult?: boolean;
    /** A module of a degree (sim/degrees.ts): taken only as part of that degree, for one term (its classes run to the
     *  term's end), graded A–F; not in the courses window, no fee of its own (the degree's tuition pays), not counted in
     *  "two at once". `term`: offered from this term of the degree on (1 when missing); `core`: required to graduate;
     *  `study`: hours of coursework a week it asks for (3 when missing). */
    degree?: string; term?: number; core?: boolean; study?: number;
}
export interface Origin {
    id: string; name: string; desc?: string; money: number; home?: string; knows?: number;
    attributes?: Record<string, number>;
    /** RPG: the skills this background is trained in, and what it gives you (like a BG3 background). */
    skills?: string[]; feature?: string;
}
/** A rank of a job: its name and pay per hour. (J3) What it takes to be promoted to it: skill levels (`needs`:
 *  `{ cooking: 4 }`; `performance` there is the performance it asks for, 0–100, instead of the usual 60), one of some
 *  traits (`traits`, for custom worlds: who you are no longer gates a rank in the built-in ones), a course, or anything
 *  else as a condition (`when: feels: Genzō good`; `perf: 80` there is the performance it
 *  asks for).
 *  (E20) `place`: where this rank works, when not the job's place (an idol's top ranks at the TV studio). */
export interface Rank { name: string; pay: number; needs?: Record<string, number>; traits?: string[]; course?: string; when?: When; place?: string;
    /** The rank you can hold while you take the job's course (a medical student, a nursing assistant): on a job's first
     *  rank, the job hires you while you take a course it lists in `courses`, and leaving the rank needs it finished. */
    student?: boolean;
    /** Days a week at this rank, in place of the job's (an AV extra is called once a week, a regular three times). */
    days?: number;
    /** (business) A rank above the career's top (an executive's): its time is its gate's (`inrank`, a course, a story),
     *  not a share of the career's length, so `topDays`/`rankDays` and `rank: top` stop below it, and the world's people
     *  never rise into it. */
    beyond?: boolean }
// Career branches (like The Sims): reaching rank `at` (3, 6, 9…), you choose a path; its ranks come next.
// `promote`: shifts to reach each of its ranks; `after`: the option is only offered after one of these paths.
/** A path at a branch. `after`: offered only after one of these earlier paths. `adult`: only with adult content on.
 *  `hire`: a condition to take it, or a list where one is enough (an introduction, `gender: woman`, a skill at the top);
 *  without it the path shows closed, with `closed` saying why. `tags`: kinds of job it is on this path, on top of the
 *  job's own (`adult-stage` for a streamer's adult shows), which effects aim at as they do at a job's. `pace`: its ranks
 *  take this many times as long to reach (a slow, hard path: 1.6), as a job track's `pace` does. */
export interface BranchOption { id: string; name: string; desc?: string; ranks: Rank[]; promote?: number[]; likes?: string[]; after?: string[];
    adult?: boolean; hire?: When | When[]; closed?: string; tags?: string[]; pace?: number;
    /** (photography) A path with no shifts (a freelance photographer's): its ranks' `pay` is a weekly retainer, paid
     *  for a week with at least one delivery, and a delivery counts as a shift toward promotion (sim/freelance.ts).
     *  Its ranks set `days` (deliveries a week, nominally). The world's people never draw such a path. */
    freelance?: boolean }
export interface Branch { at: number; options: BranchOption[] }
// A career as you live it: the job's ranks up to its first branch, then the ranks of each path you chose. `open`: a
// branch waiting for your choice (you are at its rank); the next promotion comes once you choose. `pace`: per rank,
// how many times as long it takes to reach it (its path's `pace`; 1 for the job's own ranks).
export interface Career { ranks: Rank[]; promote: number[]; likes: string[]; open: Branch | null; options: BranchOption[]; pace: number[] }
export function career(o: Occupation, path: string[] = []): Career {
    const branches = [...(o.branches ?? [])].filter(b => b.at > 0 && b.options?.length).sort((a, b) => a.at - b.at);
    const first = branches[0];
    const ranks = first ? o.ranks.slice(0, first.at) : [...o.ranks];
    const promote = (o.promote ?? []).slice(0, Math.max(0, ranks.length - 1));
    const likesOf = [...(o.likes ?? [])];
    const pace = ranks.map(() => 1);
    const pad = () => { while (promote.length < ranks.length - 1) promote.push((promote.at(-1) ?? 4) + 3); };
    pad();
    let i = 0;
    for (const b of branches) {
        if (ranks.length < b.at) break;   // not reached (the job has fewer ranks than this branch)
        ranks.length = b.at; pace.length = b.at; promote.length = Math.min(promote.length, b.at - 1); pad();
        const offered = b.options.filter(x => !x.after?.length || x.after.some(a => path.includes(a)));
        const pick = offered.find(x => x.id === path[i]);
        if (!pick) return { ranks, promote, likes: likesOf, open: offered.length ? { ...b, options: offered } : null, options: offered, pace };
        const p = pick.pace && pick.pace > 0 ? pick.pace : 1;
        for (const [k, r] of pick.ranks.entries()) { ranks.push(r); pace.push(p); promote.push(pick.promote?.[k] ?? (promote.at(-1) ?? 4) + 3); }
        likesOf.push(...(pick.likes ?? []));
        i++;
    }
    return { ranks, promote, likes: likesOf, open: null, options: [], pace };
}

export interface Occupation {
    id: string; name: string; place: string; ranks: Rank[]; shift: number;
    cost?: Record<string, number>; requires?: Record<string, number>;
    /** Traits it likes (personality and interests): each makes every rank 5% shorter (up to three) and adds +2 to the
     *  interview (up to +4). `needs`: traits the job asks for (the map's apply button wants one; having one adds +4 to
     *  the interview, which is then harder), for custom worlds: who you are no longer gates a job in the built-in ones. */
    likes?: string[]; needs?: string[];
    /** Opening hours [from, to) and shifts needed at each rank before the next. */
    hours?: [number, number]; promote?: number[];
    /** A hobby level needed to be hired (a bar musician needs Guitar 4). */
    hobby?: { id: string; level: number };
    /** Career branches: at some ranks you choose a path (see Branch). */
    branches?: Branch[];
    /** Course ids needed to be hired (sim/courses.ts): finished, or being taken when the first rank is a `student` one.
     *  (J3) `skills`: skill levels needed to be hired. */
    courses?: string[]; skills?: Record<string, number>;
    /** Degrees it wants (sim/degrees.ts): one of these held to be hired (a degree's id is its credential, in
     *  `learning.done` once you graduate). */
    degree?: string[];
    /** (J1) When it's worked; missing: whenever the place is open, as before (see Schedule). */
    schedule?: Schedule;
    /** (J4) How long the top takes compared with the average career (1: about a game year at 1×; a konbini clerk 0.5,
     *  a doctor 2). Missing: 1. */
    length?: number;
    /** (E20) Extra pay for night hours (22:00–5:00), as a share of the hourly pay (0.25: +25%). */
    nightPay?: number;
    /** (E20) Worked off-screen, as Home mode's jobs are: during a shift the person is away, on no map. */
    offScreen?: boolean;
    /** (E20) false: not open to the player (only the world's people have it). */
    hireable?: boolean;
    /** (J6) Things that happen at work now and then (see WorkEvent). */
    events?: WorkEvent[];
    /** (J3) Skills the job trains a little each shift. (J1) `overtime`: the boss asks for extra hours now and then. */
    trains?: string[]; overtime?: boolean;
    /** (E15) Only with adult content on. */
    adult?: boolean;
    /** (E10) Where colleagues go for drinks after work (place ids); missing: only to a team's standing appointment
     *  right after work (sim/work.ts). */
    drinks?: string[];
    /** Ids of changes that moved this job's ranks up (a new bottom rank was added): a save's rank for this job moves
     *  up once for each id it hasn't seen (`player.shifts`). */
    shifted?: string[];
    /** Kinds of job it is (`adult-stage`, `nightwork`): effects can aim at them (`perf`, `pay`). */
    tags?: string[];
    /** Tracks by gender (a gender id → what that track does differently): one job, one listing, with its own ranks,
     *  pay, hours and gates for each track (the AV actor's track, men's and women's esthe). The player's track comes
     *  from their gender, else is picked once when hired (`JobState.track`); the world's people use their own gender's.
     *  Missing, or no track for a gender: the job as written. */
    tracks?: Record<string, JobTrack>;
    /** Months between signing and the first shift (1: a month, a third of a season; Japan's AV law). Missing: from the
     *  next shift, as before. A track can set its own. */
    startAfter?: number;
    /** How much harder its interview is than the usual (added to the d20's target: 3 is about 15% less likely; below 0
     *  easier). Missing: 0. A track can set its own. */
    interview?: number;
    /** A condition to be hired at all, or a list of them where one is enough (`gender: woman`, an introduction, a
     *  skill at the top): without one it isn't among your openings. A track can set its own. */
    hire?: When | When[];
    /** (adult industry) Worked by bookings, not shifts, from the first rank: offers of one title each, a title counted as
     *  a shift toward promotion (sim/bookings.ts). Only while the `industry` system and adult content are on; otherwise
     *  the job is worked on shifts as written. A track can set its own. */
    bookings?: boolean;
    /** (adult industry) Ways to be hired straight onto a branch path's first rank (EntryDef: the lens). A track can set
     *  its own. */
    entries?: EntryDef[];
    /** (adult industry) Contracts a booking job's player chooses between (ContractDef: exclusive or freelance). A track
     *  can set its own. */
    contracts?: ContractDef[];
    /** (adult industry) How a coworker recognizing you from adult video goes: 0 or missing, nobody minds; 1 a warning;
     *  2 a warning, then let go the second time in a season. */
    stigma?: 0 | 1 | 2;
    /** (night bars) The job is a bar's: its nights, patrons, event nights and requests (NightDef). Only while the
     *  `nightwork` system and adult content are on; otherwise the job is worked on shifts as written. A track can set
     *  its own (it replaces the job's). */
    night?: NightDef;
}
/** (night bars) What a bar's job plays on its nights (plans/night-bars.md; sim/nightwork.ts and the files beside it). */
export interface NightDef {
    /** what a night earns besides the hourly pay: backs, nominations, trouble handled… (`per`: yen each; `track`: only
     *  on that track; `skill`: the skill that makes more of them) */
    lines?: NightLine[];
    /** the kinds of customer who come (text-only: the AI plays them from a line) */
    patrons?: PatronType[];
    /** drawn people who exist only at this bar (an ExampleCharacter's art and profile, as the industry's roster) */
    people?: NightPerson[];
    /** the industry's roster performers who come as customers, by roster id */
    roster?: NightGuest[];
    /** event nights on the Calendar, played like a shoot day */
    events?: BarEventDef[];
    /** small jobs with a story, offered a few at a time */
    requests?: RequestDef[];
    /** the monthly ranking's made-up colleagues */
    board?: { names: string[] };
    /** the bar's rules, for the AI and its events (the counter, no dating staff, no play on duty) */
    rules?: string[];
    /** the law's risks: an inspection's and a raid's odds a week (0–1) */
    risks?: { inspect?: number; raid?: number };
}
/** (night bars) An earning line of a night. */
export interface NightLine { id: string; name: string; per: number; skill?: string; track?: string }
/** (night bars) When someone comes to a bar: weekdays (or how many days a week), the hours they come in, the odds. */
export interface NightVisit { days?: WeekdayId[] | number; from?: number; to?: number; odds?: number }
/** (night bars) A kind of customer: what they spend a visit, what they want (words), the loyalty they start at, their
 *  story beats (story ids) and the odds a week they turn bad (obsessive, a complainer). */
export interface PatronType { id: string; name: string; look?: string; spend?: number; wants?: string[]; loyalty?: number; beats?: string[]; bad?: number; track?: string; adult?: boolean }
/** (night bars) A drawn person who exists only at one bar: an ExampleCharacter's fields plus an id, the patron type
 *  they are, the track they matter most to, and when they come (`comes`). Never one of the world's people. */
export interface NightPerson extends ExampleCharacter { id: string; type?: string; track?: string; comes?: NightVisit; stories?: string[] }
/** (night bars) A roster performer who comes to a bar as a customer. */
export interface NightGuest { id: string; comes?: NightVisit }
/** (night bars) An event night: when (weekdays or a city event's rule), its scenes, the outfit kind its staff wear. */
export interface BarEventDef { id: string; name: string; days?: WeekdayId[]; every?: number; week?: number; scenes?: BarSceneDef[]; wear?: string; when?: When; adult?: boolean }
/** (night bars) A scene of an event night: its kind, words (checked against limits), the skill rolled and its dc. */
export interface BarSceneDef { kind: string; words?: string[]; skill?: string; dc?: number }
/** (night bars) A request: who asks (a person's id, a patron type, `manager`, `mentor`), when it can be offered, what
 *  it takes (`night`: part of a shift, `event`: an event night's scene, `after`: an hour after closing, `day`: a day
 *  off), the roll, what it pays, its words (checked against limits) and the outfit kind it puts on. */
export interface RequestDef {
    id: string; name: string; who?: string; text?: string; when?: When; track?: string;
    takes?: 'night' | 'event' | 'after' | 'day'; skill?: string; dc?: number;
    pays?: { money?: number; loyalty?: number; perf?: number; board?: number };
    words?: string[]; wear?: string; again?: string; adult?: boolean;
}
/** (adult industry) A way to be hired straight onto a branch path's first rank (`path`: a branch option's id), offered
 *  when `when` holds and something offers it (a storyline stage's `offer`): a photographer hired as an assistant
 *  director, never having performed. */
export interface EntryDef { id: string; name: string; path: string; when?: When }
/** (adult industry) A contract on a booking job: titles a month (missing: the rank's days a week), the fee and fame per
 *  title as multiples, how many shifts a title counts for, and the season's sales an exclusive is renewed on. */
export interface ContractDef { id: string; name: string; exclusive?: boolean; titles?: number; fee?: number; counts?: number; fame?: number; renew?: number }
/** (adult industry) What someone thinks of the player's work in adult video, by seat (sim/stance.ts). */
export type Stance = 'fine' | 'uneasy' | 'no';
/** What a job's track changes (see Occupation.tracks); what it doesn't set is the job's own. `hire`: a condition to be
 *  hired on it, or a list of them where one is enough (an introduction); `fee`: money the job takes when you're hired
 *  (a training fee), waived once you've finished one of the track's `courses`; `pace`: its ranks take this many times
 *  as long (1.5). Its `events` come on top of the job's (one with the id of one of the job's replaces it); every other
 *  field replaces the job's (sim/tracks.ts). `title`: what the job is called on this track (AV actor), where `name`
 *  names the track itself. */
export interface JobTrack {
    name?: string; title?: string; interview?: number; ranks?: Rank[]; branches?: Branch[]; promote?: number[]; schedule?: Schedule; length?: number; place?: string; hireable?: boolean;
    courses?: string[]; skills?: Record<string, number>; likes?: string[]; trains?: string[]; events?: WorkEvent[];
    hire?: When | When[]; fee?: number; pace?: number;
    shift?: number; hours?: [number, number]; offScreen?: boolean; nightPay?: number; cost?: Record<string, number>; overtime?: boolean; startAfter?: number;
    bookings?: boolean; entries?: EntryDef[]; contracts?: ContractDef[]; night?: NightDef;
}
/** (J1) A weekly schedule: how many days a week (the engine picks which) or which weekdays, and a shift's hours
 *  [from, to) (`to` below `from` goes past midnight: 20–6). A job worked round the clock lists its `shifts` instead
 *  of from/to. The work preset (J9) scales the days. */
export interface Schedule { days: number | WeekdayId[]; from?: number; to?: number; shifts?: { id: string; name?: string; from: number; to: number }[] }
/** (J6) A thing that happens on a shift: a setup sentence and two or three choices. */
export interface WorkEvent { id: string; setup: string; when?: When; choices: WorkChoice[]; adult?: boolean;
    /** (business) what a gate that asks for it (`seen: <id>`) calls it in words: "the nomination" */ title?: string;
    /** It comes from a colleague: one of the world's people in the same job, met, at `level` or closer with you (a
     *  friendship level, `friend` when missing), whose name stands for {who} in its texts (and a `feels` key "{who}").
     *  Without one, `fallback` stands for them ("another actress"), at `odds` of the usual chance (0.5); with no
     *  fallback the event waits for such a colleague. */
    from?: { level?: string; fallback?: string; odds?: number } }
/** A choice at work: an optional roll (a skill against `dc`), and what it does: performance up or down (`perf`,
 *  −2…2), money, how some of the world's people feel about you (`feels`: name → friendship points, 2–5 for "a
 *  little"), a fact; `fail`: what happens instead when the roll fails. `when`: only offered then (`present: Mio`). */
export interface WorkChoice extends WorkResult { label: string; roll?: { skill?: string; dc: number }; fail?: WorkResult; when?: When;
    /** (optional) a name a private overlay can rewrite it by, keeping its numbers (as an outcome's `id`) */ id?: string;
    /** (photography) it takes a photo, kept in the Lens app, when it succeeds */ photo?: true }
export interface WorkResult { text?: string; perf?: number; money?: number; effects?: Record<string, number>; feels?: Record<string, number>; fact?: string; /** (E31) a rumor it starts at work */ rumor?: string;
    /** (H) a skill it trains a little (a roll's own skill is trained anyway) */ trains?: string;
    /** (adult) a chance (0–1) the job gets raided over this, rolled with the `risk` effects as an action's is: the job's
     *  place shuts for 7 days (no shifts, no pay), a warning, a rumor, and the second time you're let go (sim/caught.ts) */ risk?: number;
    /** effects for some days (1–7), as a boost: a ranking's +15% pay for a week (`addBoost` in sim/perks.ts) */ boost?: { effects: EffectDef[]; days: number };
    /** (business: a venture's event or card) points added to the venture's numbers (`quality: 2`), inside its ceiling */ add?: Record<string, number>;
    /** (business) an upgrade (by id) this turns up for the venture, waiting in the Business app until bought */ finds?: string;
    /** (photography) photo reputation up or down (a photo of yours going viral: 3), as a full-board brief moves it */ photorep?: number }
export type RoutineStep = [number, string];   // [hour, 'home' | 'work' | 'leisure' | placeId]
export interface Routine { weekday: RoutineStep[]; weekend: RoutineStep[] }
export interface ExampleCharacter {
    name: string; age: number; occupation: string | null; home: string; routine: string; leisure?: string[];
    description: string; first_mes?: string; personality?: string;
    /** The world whose card this is (a copied world reuses the original's cards instead of making new ones). */
    from?: string;
    /** Their family among the world's other people: they are the `type` (parent, child, sibling, cousin) of `to` (the
     *  other person's name). Worlds made before family-only ties may have any relation type and a tone here (`back`: how
     *  the other feels back): upgradeWorld() moves those into `feelings`. */
    ties?: { to: string; type: string; tone?: string; back?: string }[];
    /** How they start with the world's other people, in every game (`to`: the other person's name): friendship and
     *  romance levels each way, a couple's status, or the couple they used to be (core/feel.ts). */
    feelings?: (FeelParts & { to: string; /** (E15) only with adult content on (an adult thread) */ adult?: boolean;
        /** (E29) a couple that keeps it secret: seen together only by people they trust */ secret?: boolean })[];
    /** Their own ways, from the start of every game (all optional: unset means the defaults). `gender`: one of the
     *  world's gender ids. `attraction`: per gender id, how much of the normal rate their friendship (`f`) and romance
     *  (`r`) grow toward people of that gender (0..1, missing = 1). `attMode`: `'set'` when `attraction` is all there
     *  is (no romance value: attracted to everyone); without it and without a romance value, their romance follows
     *  the player's gender in each game (sim/gender.ts). */
    gender?: string; attraction?: Record<string, { f?: number; r?: number }>; attMode?: 'you' | 'set';
    pace?: { f?: 'slow' | 'normal' | 'fast'; r?: 'slow' | 'normal' | 'fast' }; style?: 'exclusive' | 'open';
    /** (adult industry) What they think of the player's work in adult video: performing, and directing or running a
     *  label (missing: from their profile, sim/stance.ts). Directing is never above `uneasy`. (night bars) `night`: what
     *  they think of the player's work at the night bars. */
    stance?: { perform?: Stance; direct?: Stance; night?: Stance };
    /** (night bars) The bars they come to as customers, by the bar job's id, and when (sim/patrons.ts). */
    visits?: Record<string, NightVisit>;
    intimacy?: { preset?: string; r?: string; f?: string; casual?: false };
    /** (E18) Everyone with the same household id shares one home in every game (like the new game's households). */
    household?: string;
    /** (E3) Their portrait (a picture in the world's folder) and a folder of expression sprites, uploaded when their
     *  card is first made. */
    avatar?: string; sprites?: string;
    /** Outfits: a name → a folder of sprites like `sprites` (it may have only some expressions), uploaded once into
     *  that outfit of their Expressions ("naked" is worn during a private action, sim/dress.ts). */
    outfits?: Record<string, string>;
    /** (dress) What some of those outfits are (outfit name → WearDef): a kind and how bold it is, so the game can put
     *  one on for a place or an activity (sim/dress.ts). An outfit here is uploaded the first time it's worn. */
    wear?: Record<string, WearDef>;
    /** (dress) The boldest level (1–3) they wear in public; one more in private with someone close. Missing: 2. */
    comfort?: number;
    /** (J5) The rank they hold in their job: an index (0 = the first) or the rank's name. */
    rank?: number | string;
    /** (E21) Standing appointments (see Ritual); a stage of one of their storylines can add one for a while
     *  (ThreadStage.ritual). */
    rituals?: Ritual[];
    /** (E22) Their secrets and storylines (see Thread). */
    threads?: Thread[];
    /** (E25) Chemistry hints toward the world's other people (by name), 0..1: how strongly they're drawn. */
    chemistry?: Record<string, number>;
    /** (E15) Only with adult content on: otherwise their card isn't made, and ties, feelings and households with them
     *  are left out. */
    adult?: boolean;
    /** (E15) Their intimate profile, sent to the AI only with adult content on (see IntimateProfile). */
    intimate?: IntimateProfile;
    /** (E27) One short line on their looks and one on their voice, for scenes where they're present but not speaking. */
    look?: string; voice?: string;
    /** Their profile on the dating app (see DatingCard). Missing: the AI writes one the first time it's shown. */
    dating?: DatingCard;
    /** (homerooms) Their bedroom's look, in a home with rooms inside: a picture (by time of day, as a place's) and
     *  words. Without one, their room shows the kind of home's picture. */
    bedroom?: { image?: string; images?: Record<string, string>; desc?: string };
    /** (E13) How well they speak the world's languages (skill id → level 0–10: `{ english: 9 }`); missing: the world's
     *  own language fluently and its other languages a little (see LanguageDef). */
    languages?: Record<string, number>;
    /** What they're good at, beyond their languages (skill id → level 0–10: `{ cooking: 9 }`), for training together
     *  (sim/training.ts): a teacher needs 6. Missing: what their job's rank asks, else nothing. */
    skills?: Record<string, number>;
    /** (E25) The world's own people stay themselves: no random new job or home (only their threads or the player change
     *  that). Missing: they stay themselves; `false` lets one change by chance. */
    anchored?: boolean;
    /** (museum, people who unlock) Tiers that open one after another (see PersonTier): an end-game character's content and
     *  how close they let you come, step by step. Read by sim/tiers.ts. */
    tiers?: PersonTier[];
    /** (museum) Attracted to the player whatever the player's gender, and to no one else: no romance toward, couple with or
     *  fling with another person forms by itself; not on the dating app; never leaves the maps. */
    reserved?: boolean;
    /** (photography) In front of a camera: `never` (no photos of them at all), `noface` (only from behind), `work` (only
     *  for work: never an adult brief or a private session), `ask` (they're asked first). Missing: free. Read with adult
     *  content on or off; an overlay may make it stricter, never looser. Read through `cameraOf` in sim/photo.ts. */
    camera?: CameraRule;
    /** (photography) How that rule loosens over a game (CameraStep): each step latches once its `when` holds and is
     *  never lost. A base person's live in the base world only; an overlay may give them only to its own people. */
    cameraSteps?: CameraStep[];
    /** Who they let into their home, asked before how close you are (sim/homerooms.ts `doorShut`): `never` (nobody comes
     *  in, however close, a partner too), or a condition (`thread: priv_tsubaki_hands your_hands`) that has to hold first.
     *  Missing: the usual (a friend lets you in, a close friend or a partner knows where the key is). It closes their
     *  bedroom in a home with rooms or a Home, staying the night at theirs and their "come over tonight?" too. Read with
     *  adult content on or off (unless `doorAdult`); an overlay may make it stricter, never looser. */
    door?: string;
    /** (adult) The `door` rule holds only with adult content on: with it off they let you in by the usual rules, as if
     *  there were no rule (a door kept by an adult-only storyline that would otherwise never open). Only beside a `door`. */
    doorAdult?: true;
    /** What the player is told at their door while it stays closed (`{name}`: their name). Missing: the world's words
     *  (the lexicon's `doorKept`). */
    doorLine?: string;
    /** (adult) Getting caught with them (see CaughtRow): who saw and how they take it, wherever you're caught with them;
     *  read by sim/caught.ts only with adult content on. */
    caught?: CaughtRow[];
}
/** (adult) A way of getting caught with someone (ExampleCharacter.caught): drawn by `weight` (missing: 1) among their
 *  rows that fit where you're caught and whose `when` holds. `where`: `home` (their own home, shared or not), `yours`
 *  (your home), a place id, a home area's id (any home in it), or `tag:<word>` (a place with that tag, or a home of that
 *  kind); missing: anywhere with them. `action`: only when that risky action is the one caught (an id, or several with
 *  `or`); missing: any. `text`: who saw and how they take it (`{{user}}`: you), shown and told to the AI.
 *  The reaction: `feels` and `romance`, a small change (±20) in how they feel toward you (up through the usual gain,
 *  down in full), and `rumor`, the rumor in its own words (`{u}`: you) instead of the plain "… were caught at …". */
export interface CaughtRow { id: string; where?: string; action?: string; when?: When; text: string; weight?: number; feels?: number; romance?: number; rumor?: string }
/** (dating) What someone puts on the dating app, in their own words: `bio` (no surname, job or age: the app shows the
 *  age; in a world where a matchmaker introduces people, it's the matchmaker's word about them), `prompts` the app's
 *  questions they answered (`q` one of DATING_PROMPTS in sim/feed.ts, word for word, so it's translated), and `photos`
 *  the pictures they put up, each drawn as a place's picture with one of their sprites on it: `place` a place id,
 *  `slot` its time of day (missing: day), `expr` an expression (missing: joy; the nearest one their set has), `outfit`
 *  one of their outfits (missing: their usual clothes; an adult outfit only with adult content on). Without photos (or
 *  sprites) the portrait is the only picture. `off`: they aren't the kind to have a profile at all (never on the app,
 *  and nothing else here is read); someone the world wrote a profile for is on it. */
export interface DatingCard { off?: boolean; bio?: string; prompts?: { q: string; a: string }[]; photos?: DatingPhoto[] }
export interface DatingPhoto { place: string; slot?: 'day' | 'afternoon' | 'night'; expr?: string; outfit?: string }
/** (dress) What an outfit is: its `kind` (`swim`, `yukata`…; any word), how bold it is (`level` 1 modest, 2
 *  everyday, 3 bold, 4 explicit; missing: 1), `adult`: only with adult content on (level 4 always is), and `look`: the
 *  words the AI is told ("a black string bikini"). `from`: the outfits it is a state of, '' for their own clothes (a
 *  string or a list), so in private (or anywhere, when it isn't adult and is within their public comfort) the story
 *  can open what they actually have on into it, and dress them back (sim/storydress.ts); any kind may have one (a sheer wrap left on with the bikini off), and a half-undressed state
 *  (kind `undressed`) without one is a state of their own clothes. */
export interface WearDef { kind: string; level?: number; adult?: boolean; look?: string; from?: string | string[] }
/** (dress) A dress code: people put on an outfit of this `kind` while `when` holds, each the boldest their comfort
 *  allows there (WearDef, ExampleCharacter.comfort). Scripted: `level` sets the level instead, whatever their comfort,
 *  the place or their tier (only adult content still holds), for everyone it covers or only those named in `who`. */
export interface DressDef { kind: string; when?: When; level?: number; who?: string[] }
/** (photography) How someone stands in front of a camera, from the freest to the strictest (see ExampleCharacter.camera). */
export type CameraRule = 'ask' | 'work' | 'noface' | 'never';
/** (photography) A loosening of someone's camera rule (a step, or a tier's `camera`): the rule from then on (`free`:
 *  none), hard limits it takes off (`lifts`, by their words) and adds (`adds`) in the save's copy of their profile, the
 *  line the player sees once (`{name}`), and `adult`: only with adult content on (else it never latches). */
export interface CameraChange { camera: CameraRule | 'free'; lifts?: string[]; adds?: string[]; line?: string; adult?: boolean }
/** (photography) A camera step: latched the first time `when` holds (checked every hour and day); a later step that
 *  latches brings the ones before it. */
export interface CameraStep extends CameraChange { when: When }
/** (museum, people who unlock) A tier of an end-game character, reached the first time `when` holds (latched: never
 *  lost). `caps`: the highest friendship, romance and couple status toward the player this tier allows (missing: no cap;
 *  status `none`: no couple at all; before the first tier is reached, the first tier's caps hold); `hold`: whether a
 *  gain past a cap is kept for the next tier (default) or dropped (`false`). `ai`: told to the AI while at this tier
 *  ({{user}}); `intimacy`: their needs from this tier; `intimate`: profile lines added at it (an overlay adds the
 *  explicit ones by id); `outfits`: outfits the game may put on from it; `moves`: they may make the move from it.
 *  `invites`: they text you invitations (to hang out, on a date) from it (when no tier says so: as anyone does);
 *  `inviteOdds`: from it, those invitations come this many times as often (the nearest reached tier's; up to 5).
 *  `moveLines`: the move's card in their own words from it, one picked (`{name}`; `{action}`: what they have in mind);
 *  `askLines`: what they text when they ask you over tonight (`{when}`); both the nearest reached tier's, else the
 *  engine's own words. */
export interface PersonTier { id: string; name: string; when: When;
    caps?: { f?: FriendLevel; r?: RomLevel; status?: 'none' | 'casual' | 'dating' | 'engaged' | 'married' };
    hold?: { f?: boolean; r?: boolean };
    ai?: string;
    intimacy?: { preset?: string; r?: string; f?: string; casual?: false };
    intimate?: Partial<IntimateProfile>;
    outfits?: string[];
    moves?: boolean;
    invites?: boolean; inviteOdds?: number; moveLines?: string[]; askLines?: string[];
    /** (C-7) Once, as this tier opens: friendship toward you set to `f` (the rival starts hating you), romance raised
     *  to `r` when it's below (the heat a tier brings; never lowered). */
    sets?: { f?: FriendLevel; r?: RomLevel };
    /** (C-7) More for the AI while a condition holds (someone else here, how you stand with another person: `present:
     *  Tamaki`, `feels: Tamaki dating`): the nearest reached tier's list, each line told while its `when` holds. */
    about?: { when: When; ai: string }[];
    /** (photography) As this tier opens, their camera rule loosens (CameraChange; read by sim/camera.ts). */
    camera?: CameraChange }
/** (E21) A standing appointment: where (a place, or `home`: the owner's own home, where those who come join them), which
 *  weekdays (none: the owner's days off), hours [from, to) (past 24 runs into the
 *  night: 21–26 is 21:00 to 2:00). `every`: each week (default), every N weeks (`2`, starting on week `week`), once a
 *  month (the season's week `week`: 1 = the first, -1 = the last) or once a year; `festival` or `event`: only on those
 *  days. `places`: some weeks one of these instead. `with`: others who come (names of the world's people); `chance`:
 *  how often it happens (1 = always); `text`: what they're doing, for the AI ("sings at Bar Kotori"). It wins over free
 *  time, not over a work shift. */
export interface Ritual {
    place: string; days?: WeekdayId[]; from: number; to: number;
    every?: 'week' | 'month' | 'year' | number; week?: number; festival?: string; event?: string;
    places?: string[]; with?: string[]; chance?: number; text: string; when?: When; adult?: boolean;
    /** (dress) What the people at it wear while it lasts (her fencing whites at the club): see DressDef. */
    dress?: DressDef;
}
/** (E22) A secret or storyline that moves in stages. `hidden`: what the character knows and doesn't say (told to the
 *  AI as hidden); `known`: how it reads once the player knows ({{user}} knows …); `reveal`: when the character tells
 *  the player, asked while the two are together (a condition; missing: `feels: <them> good`). A story's choice
 *  (`reveal` on its result) or an overheard rumor of one of its stages also tells it (sim/threads.ts). */
export interface Thread { id: string; hidden: string; known?: string; reveal?: When; stages: ThreadStage[]; endings?: ThreadEnding[]; adult?: boolean;
    /** What the player sees it called once they know it ("Mio's exams"; missing: "{name}'s storyline"). */ title?: string;
    /** Earlier ways in, besides friend and learning the secret (any one holding): a storyline never opens before its
     *  person has met you, and then opens at friend, through one of these, or when you learn the secret. */ opens?: When | When[];
    /** The deciding scene, for the AI: what's at stake as they bring it up (`{{user}}`; missing: from `hidden` and the
     *  last stage's text). */ decide?: string;
    /** The last chances by text, in their voice, first to last (at most 3; missing: three plain engine lines). */ nudges?: string[];
    /** When its last chances all go unanswered: `end` (missing) it ends the way it would without the player (never a
     *  good way); `cool` (a storyline whose bad ending is only "things go on as they are") they cool toward the
     *  player by a friendship level and it waits again, once; ignored a second time, it ends without the player. */
    ignored?: 'end' | 'cool';
    /** (museum, people who unlock) Opens only through `opens` (friendship alone doesn't open it). */ opensOnly?: boolean;
    /** (museum, people who unlock) Its last chances never end it: it waits for the player; the nudges stay reminders. */ noLast?: boolean;
    /** Others of the world's people (by name) it can't happen without: while one of them isn't in the game, neither is
     *  it (it never opens, a record slot about it is left out, and `thread:` holds as for a person left out). */ with?: string[] }
/** A stage: when it begins (a condition on the calendar or the story so far: `season: summer; seasonDays: 8-14`), how
 *  it's told (`hidden`, `hinted` or `known`), the text, and what it brings: a moment, a rumor, a fact. */
export interface ThreadStage { id?: string; when?: When; tell?: 'hidden' | 'hinted' | 'known'; text: string; moment?: string; rumor?: string; fact?: string;
    /** (NE-1) A standing appointment its person keeps while the storyline is at this stage (at the last stage, until it
     *  ends): a person's `rituals` format (Lisa's physio twice a week while her shoulder heals). */
    ritual?: Ritual;
    /** The most days the last stage lasts, though its condition still holds (a stage held up by a job you keep would
     *  never end otherwise: Emi's counter, Kurenai's frame, Saki's door). Not set: as long as the condition holds. */
    lasts?: number;
    /** (adult industry) An offer it brings: an entry of the industry's job by id (the lens: `lens`), made when the entry's
     *  own condition holds (sim/titles.ts). */
    offer?: string;
    /** (adult industry) A title it cancels: `true` (or `latest`), the latest title with its person in it, within a year
     *  of its release (a performer's right: Momo's family). */
    cancel?: true | 'latest' }
/** How a thread ends, picked by what happened (`when`, asked once the last stage is over; the first that holds, the
 *  last one without `when` otherwise): the text, and a life that changes (a new job or home: a home zone id). */
export interface ThreadEnding { id: string; when?: When; text: string; job?: string; home?: string; fact?: string;
    /** (H) They leave the world's maps (Chloe goes back to Manchester): kept in the save, never seen around again. */
    leaves?: boolean;
    /** A good ending: a thread you knew that ends this way counts as one you helped (the `helped` condition, life goals). */
    good?: boolean;
    /** A good way still on its way: while this holds and the ending's own condition doesn't yet, the deciding scene
     *  offers to wait for it (Mei waits while you are at Asahina's top), for as long as it holds. */
    waits?: When;
    /** A price paid in the deciding scene (or by text, `remote`) that takes this way when `when` holds; with `only`, the
     *  way is taken through Help alone, never on its own condition (Genzō's key money). */
    help?: ThreadHelp;
    /** (museum) The couple its person and the player become (Tamaki's `together` starts dating): never past what their
     *  tier allows (the highest it does, at most this), never lowering a couple you are already, nothing with romance
     *  off or with someone romance is closed to. */
    couple?: 'dating' | 'engaged' | 'married';
    /** (museum) Its person moves in with the player (Tamaki's `partner`), when they're partners (dating or more) by then. */
    movesIn?: boolean;
    /** (photography, housing) It gives the player this photo studio (a `homes.studios` zone) for free; a studio they
     *  had is given up first (sold, or its rent ended), with a message. */
    studio?: string }
/** (storylines) Help in a deciding scene: money (0…10,000,000) and/or hours together (0…8), a label for the button. */
export interface ThreadHelp { when: When; money?: number; hours?: number; remote?: boolean; only?: boolean; label: string }
/** (E15) An intimate profile, character-sheet style: experience (a line), what they want, what draws them, how they
 *  flirt, who leads, preference tags, hard limits (never cut by the token budget). */
export interface IntimateProfile { experience?: string; wants?: string; drawnTo?: string; flirts?: string; dynamic?: string;
    /** Their body, as a partner knows it (longer than the other lines). */
    body?: string;
    /** How they are in bed (longer than the other lines). */
    inBed?: string;
    prefs?: string[]; limits?: string[];
    /** Who leads in bed, as a field (from `dynamic`): matched against the player's In bed trait. */
    role?: IntimateRole;
    /** How often they want it (unset: average): when they're ready again, start wanting you, or get frustrated. */
    drive?: IntimateDrive }
export type IntimateRole = 'lead' | 'follow' | 'switch';
export type IntimateDrive = 'low' | 'average' | 'high';
export const INTIMATE_ROLES: IntimateRole[] = ['lead', 'follow', 'switch'];
export const INTIMATE_DRIVES: IntimateDrive[] = ['low', 'average', 'high'];
/** (adult) A world's plain likes and hard limits that people made in the game draw an intimate profile from (a private
 *  overlay replaces the lists with its own). */
export interface IntimatePool { prefs?: string[]; limits?: string[] }
/** One of a world's genders: `pronouns` and the `plural` ("women") are what the AI is told. */
export interface GenderDef { id: string; name: string; plural?: string; pronouns?: string }
export const exampleTag = (w: WorldDef, ex: ExampleCharacter) => `${ex.from ?? w.id}:${ex.name}`;
/** Whose pictures (sprites, outfits) to draw for someone by name: one of the world's people, else a performer of the
 *  adult industry's roster (not one of the world's people, drawn the same way: photos, covers). */
export const personPictures = (w: WorldDef, name: string): ExampleCharacter | undefined =>
    (w.cast?.examples ?? []).find(e => e.name === name) ?? (w.industry?.roster ?? []).find(p => p.name === name);
/** A phone app: which one (`id`), and how it is called and looks in this world. */
export interface AppDef { id: string; name: string; icon: string; color: string; on: boolean; rpg?: boolean; /** shown only with adult content on (the phone checks) */ adult?: boolean }
/** A lore entry: keyed (in the lorebook, sent when a key word comes up), or with `when` (sent with the scene while the
 *  condition holds, see When), or a `rumor` (goes around between people once its `when` holds, sim/living.ts).
 *  (E15) `adult`: only with adult content on. (E31) `about`: who a rumor is about (by name; they never "hear" it);
 *  `secret`: their close friends don't pass it on. (E32) `priority`: kept first when a busy scene has too much lore. */
export interface LoreEntry { keys: string[]; content: string; constant?: boolean; when?: When; rumor?: boolean; adult?: boolean; about?: string; secret?: boolean; priority?: number;
    /** (optional) a name a private overlay can replace it by: an overlay entry with the same id changes this one
     *  instead of being sent next to it. */
    id?: string }

/** A life goal: the player follows one at a time (the `goals` system). Its steps are done in order, each when all its
 *  objectives hold; finishing the last gives the perk for good. The engine's general goals are in core/goals.ts; a
 *  world turns some off, renames them and adds its own (`WorldDef.goals`). `category`: one of `GOAL_CATEGORIES`
 *  (core/goals.ts) or a new one. `starts`: the starts it suits (suggested first). `needs`: systems (`jobs`,
 *  `romance`…) and needs (`energy`…) it can't do without: with one off, it isn't offered. `adult`: only with adult
 *  content on. `offer`: offered only while this condition holds (Nihongo jōzu: while Japanese is below 4); a goal you
 *  have started or finished stays. No step may depend on one of the world's people or a thread alone: name them only as
 *  one option (`or`) among others that don't (a person may be left out of a game). `starter`: a short goal for your first
 *  days, to learn how the game goes: offered until you finish a goal that isn't one, suggested first, and not counted
 *  among the goals finished (`goal: 5`). `reward`: what finishing it gives on top of the last step's (missing: the
 *  engine's mood and points for a finished goal). */
export interface GoalDef { id: string; name: string; icon?: string; category: string; desc?: string; starts?: string[]; steps: GoalStep[]; perk?: PerkDef; needs?: string[]; adult?: boolean; offer?: When;
    starter?: boolean; reward?: StepReward }
/** A step: what it says (`name`, "Cook 15 meals"), its objectives as one condition (`when`: `did: meal 15; skill:
 *  cooking 3`), other ways to do it (`or`: conditions, any one of which also does it: "a set with a musician friend, or
 *  Music 7"; a step that names one of the world's people or a thread needs one that names neither), how long they must
 *  keep holding (`hold`: days, or `season`: "together a season"), and what it gives at once (`reward`). Counted
 *  objectives (`did`, `attended`) count only while the goal is active: sim/when.ts reads them through the asker's own
 *  counts; everything else is a state and counts at once. */
export interface GoalStep { name: string; when: string; or?: string[]; hold?: number | 'season'; reward?: StepReward }
/** What finishing a step gives: a keepsake (an id of the world's), mood, money (built-in goals give none), life points
 *  (default: the engine's amount per step). */
export interface StepReward { keepsake?: string; mood?: number; money?: number; points?: number }
/** A goal's perk: a name, a few words on what it does, and one or two effects from the fixed list (core/traits.ts),
 *  each held inside the perk limits (`PERK_LIMITS` in core/goals.ts). Kept by the finished goal's id, never a trait. */
/** `was`: the perk's old name, when a world changed what a goal's perk is: a save that finished the goal before is told
 *  once that its perk is now this one (sim/goals.ts). */
export interface PerkDef { name: string; desc?: string; effects: EffectDef[]; was?: string }
/** Something life points buy in the rewards shop. `kind`: what it does: a timed `boost` (its `effects` for `days`, 1–7,
 *  each held inside `BOOST_LIMITS` in core/goals.ts), `refill` (a need full now: `need`), or one of the one-off kinds the
 *  engine has (`REWARD_KINDS` in core/goals.ts: the nudge, clearing the air, insight…), re-themed with its own name and
 *  text. `limit`: how often (`n` times, default 1, `per` day, week, season, year, goal, or `ever`; `person`: counted
 *  for each person apart, "once per person per season"). `roles`: only at a place with one of these roles (a shrine).
 *  `when`: only while this holds. `needs`, `adult`: as for goals. */
export interface RewardDef { id: string; name: string; icon?: string; /** a picture shown instead of the icon */ pic?: string; desc?: string; price: number; kind: string; effects?: EffectDef[]; days?: number; need?: string;
    limit?: RewardLimit; roles?: string[]; when?: string; needs?: string[]; adult?: boolean;
    /** An `insight` item kept to these questions (`heart`, `view`, `secret`, `bed`); missing: all of them. */
    questions?: string[];
    /** A `traitslot` item's trait group (`interests`, `personality`); missing: interests. */
    group?: string }
export interface RewardLimit { per?: 'day' | 'week' | 'season' | 'year' | 'goal' | 'ever'; n?: number; person?: boolean }
/** A world's life goals beside the general ones: `off` (general goals it doesn't offer), `names` (general goals renamed:
 *  id → name; the rest of the goal still comes from the engine), `add` (its own goals; one with a general goal's id
 *  takes its place). A private overlay adds to `add` by id and to `off` with `off+`. */
export interface WorldGoals { off?: string[]; names?: Record<string, string>; add?: GoalDef[] }
/** The world's rewards shop beside the general items: `off`, `names`, `add` as for goals, and `prices` (id → points). */
/** `pics`: pictures for the general rewards it keeps (by id), shown instead of their icons. */
export interface WorldRewards { off?: string[]; names?: Record<string, string>; prices?: Record<string, number>; pics?: Record<string, string>; add?: RewardDef[] }

export interface WorldDef {
    format: 1;
    id: string; name: string; kind: string; version: string; description: string; setting: string;
    cover?: string;
    /** (no longer used) */
    music?: Record<string, string>;
    /** One currency per world. `after`: the symbol goes after the amount ("40 g" instead of "$40").
     *  (`tiers`, coins of several metals, is no longer used: amounts were always counted in the smallest coin.) */
    currency: { name: string; symbol: string; after?: boolean; tiers?: { symbol: string; value: number }[] };
    /** The style it is built on (modern, medieval…): the look of the game and the base the world creator copies. */
    style?: string;
    /** The game mode: Life-Sim (daily life, the base), RPG (adds health, and later factions, missions and fights)
     *  or Custom (each system turned on or off in the creator). The style only sets the look and the words. */
    mode?: GameMode;
    /** A scenario instead of a world: one closed place (a house, a mansion) with its residents and a premise. */
    scenario?: { premise: string };
    /** Ids the world no longer has, and what took their place (saves are moved over when they load). */
    retired?: { maps?: Record<string, string>; places?: Record<string, string>;
        /** a job now part of another: who held it works the new one, on `path` (then the old job's own paths) */
        jobs?: Record<string, { to: string; path?: string[] }> };
    /** A scenario's floor plan (optional): when on, the house map is a plan with floors instead of the room pictures. */
    plan?: HousePlan;
    /** what kind of world this is: how it can be played (Life-Sim, RPG) and what it holds (realistic or fantasy); systems for one kind stay off in the others */
    tags?: WorldTag[];
    /** The way of playing this world was made for (shown on its card): Life-Sim or RPG. */
    madeFor?: 'lifesim' | 'rpg';
    time: { startDay: number; startMinutes: number; speed: number; periods: Period[] };
    /** (no longer used: trips take 30 minutes inside a town, 2 hours between towns) */
    travel?: { minutesPerUnit: number; round: number[]; sameMap: number };
    maps: MapDef[];
    places: Place[];
    /** `bills`: water, power… charged with the rent (each kind of home its own amounts). */
    /** `kinds.<kind>.bills`: what each kind of home pays a week for each expense (by expense id).
     *  `expenses`: the bills besides the rent (water, power, firewood, taxes…); each `blocks` the actions it stops while
     *  it is a week unpaid. Without it, a world has water and power. */
    homes: { zones: HomeZone[]; kinds: Record<string, HomeKind>;
        expenses?: { id: string; name: string; icon?: string; blocks?: string[]; cut?: string; back?: string }[];
        /** (housing) Rooms and fixtures you can buy for a home you own. */
        fixtures?: HomeFixture[];
        /** (photography, housing) Photo studios to rent or buy, one at a time (see StudioZone). */
        studios?: StudioZone[] };
    statuses: StatusDef[];
    actions: ActionDef[];
    sleep: { until: number; restore: Record<string, number>; homeOnly?: boolean };
    rent?: { everyDays: number; text?: string };
    sheet: {
        /** (no longer used) */
        fields?: string[];
        age?: { min: number; max: number; default: number };
        appearance?: { id: string; label: string; options: string[] }[];
        attributes?: { points: number; min: number; max: number; list: Attribute[] };
        /** Ready-made descriptions the player picks (e.g. Proficiency: strong, smart), up to `max` each. */
        traits?: TraitGroup[];
        /** What the player chooses when making a character (each one on unless set to false). */
        ask?: { portrait?: boolean; age?: boolean; appearance?: boolean; origin?: boolean; traits?: boolean; bio?: boolean };
    };
    catalogs: { origins?: Origin[]; [name: string]: unknown };
    occupations: Occupation[];
    cast: { routineTemplates: Record<string, Routine>; examples: ExampleCharacter[] };
    /** The genders people can have here (the style's list when a world has none). */
    genders?: GenderDef[];
    lore: LoreEntry[];
    /** SillyTavern lorebooks this world uses (switched on while one of its games is open). */
    lorebooks?: string[];
    /** The Author's Note every new game of this world starts with. */
    note?: { text: string; depth?: number; interval?: number; position?: number };
    /** The RPG of the world (attributes, classes, magic…): needed for the RPG mode. */
    rpg?: RpgDef;
    /** What a trait means here, by name: a description, effects from the fixed list (core/traits.ts) and, for an
     *  interest, what it covers. The standard names get theirs from `upgradeWorld()` unless an entry is here. */
    traitInfo?: Record<string, TraitInfo>;
    /** Life goals: the general ones (core/goals.ts) turned off or renamed, and the world's own (see WorldGoals). */
    goals?: WorldGoals;
    /** The rewards shop for life points: the general items turned off, renamed or re-priced, and the world's own
     *  (see WorldRewards). Not `catalogs.shop`, which is the lifestyle shop bought with money. */
    rewards?: WorldRewards;
    /** The calendar's festivals (fixed days of a season: prices, crowds at a place, a celebration). */
    festivals?: FestivalDef[];
    /** City events of the week: shows, matches, fairs (a weekday, every N weeks, at a place; in the calendar, you go if you want). */
    cityEvents?: CityEventDef[];
    /** Hobbies that level up with practice (guitar, painting…): a bonus on their rolls, more money, jobs that ask for them. */
    hobbies?: HobbyDef[];
    /** Pets and familiars you can buy and keep. */
    pets?: PetDef[];
    /** Crafting recipes (ingredients → a good or gem; a d20 check; legendary ones are named by you). */
    recipes?: RecipeDef[];
    /** Endless towers (a place; floors of foes that grow stronger, loot, checkpoints). */
    towers?: TowerDef[];
    /** Weapons with a will of their own (found deep in towers or at auctions). */
    blades?: BladeDef[];
    /** Goods that are bought and sold (prices differ by town: cheap where made, dear where scarce; some illegal). */
    goods?: GoodDef[];
    /** What can be grown at home (seed, days to grow, the good it yields). */
    crops?: CropDef[];
    /** Kinds of business you can open (cost, daily profit, staff, the places that suit it). */
    businesses?: BusinessDef[];
    /** (business) Ventures you can own or run (a café, an executive's division): see VentureDef. */
    ventures?: VentureDef[];
    /** (business) Where a venture's hired hands come from: names and quirks, drawn for each hire. */
    staffPool?: StaffPool;
    /** Celestial events (eclipses, mana storms, blood moons…) and extreme weather by climate. */
    skies?: { events?: CelestialDef[]; hazards?: HazardDef[] };
    /** Schools, academies, universities: a ladder of ranks, tuition, lessons, exams and clubs. */
    institutions?: InstitutionDef[];
    /** Factions: guilds, orders, houses, gangs, kingdoms (standing, membership, ranks, power, rivalries). */
    factions?: FactionDef[];
    /** How the realm is ruled, what power it leans on, and its gods (none: altars are only monuments). */
    realm?: RealmDef;
    /** (E16) Ready-made starts: who you are when the game begins (see StartDef). Missing: the origins are the starts. */
    starts?: StartDef[];
    /** (J3) Skills with levels 0–10 (cooking, fitness, Japanese…), trained by actions, courses and jobs. */
    skills?: SkillDef[];
    /** (E14, E20, E35) Things you can keep, from actions and street stories (a goshuin stamp, a claw-machine plush). */
    keepsakes?: KeepsakeDef[];
    /** (collection) Halls of display slots and the completion record (Tokyo memories): see WorldCollection. */
    collection?: WorldCollection;
    /** (photography) The photo gigs: reputation, the boards' clients and briefs, photobooks, the hourly studio (see
     *  PhotoDef; made safe by core/photo.ts). Missing: no Lens app, no boards, no photobooks. */
    photo?: PhotoDef;
    /** (adult industry) The AV job as a system of its own: genres, labels, sets, the job-only performers, pay, sales,
     *  fame, scene pictures (see IndustryDef; made safe by core/industry.ts). Missing: no Take app; the job, if any, is
     *  worked on shifts. */
    industry?: IndustryDef;
    /** (E17, E28) Street stories: short one-off stories that happen at a place (see StoryDef). */
    stories?: StoryDef[];
    /** (E14) Outcome tables shared by several actions (Tokyo's `omikuji`: one table for every shrine and temple, each
     *  action with its own `words`). */
    tables?: Record<string, TableRow[]>;
    /** (E2) Weather by climate and season (a map's `climate` picks one; see ClimateDef). Missing: one table all year,
     *  as before. */
    climates?: Record<string, ClimateDef>;
    /** (E8) How people address you as they get closer (see AddressDef). */
    address?: AddressDef;
    /** (E4) Trains: the last and first ones, taxis and the walk to the station (see TransitDef). Missing: no last
     *  train, as before. */
    transit?: TransitDef;
    /** (J9) The work rules a new game starts with (Tokyo: `reduced`). Missing: the engine's default. */
    workPreset?: 'realistic' | 'reduced' | 'relaxed';
    /** (J4) How fast careers go in this world (2: twice as fast; 0.5: half as fast). Missing: 1. */
    careerSpeed?: number;
    /** (E1, E32) What the AI is told in a scene (see SceneDef). Missing: as before. */
    scene?: SceneDef;
    /** (adult) Plain likes and limits for intimate profiles of people made in the game (see IntimatePool). */
    intimatePool?: IntimatePool;
    /** (E12) Your own sound files for places' sound tags (tag → a file in the world's folder); a tag without a file (an
     *  empty slot) plays the engine's own sound, made on the fly. */
    sounds?: Record<string, string>;
    /** (E13) The language people speak here, for a newcomer who doesn't (see LanguageDef). Missing: no barrier. */
    language?: LanguageDef;
    /** What the world has: a phone (modern), a journal (medieval)… and which systems are on. */
    features?: { phone?: boolean; device?: string; apps?: AppDef[] } & Partial<Record<SystemId, boolean>>;
    /** Set by the loader: the folder URL the world's files live in. */
    base?: string;
    /** Set by the loader: the world's own interface translations (worlds/<id>/lang/<lang>.json). */
    i18n?: Record<string, Record<string, string>>;
}

/** (E16) A start. `premise`: what the AI is told; `home`: a home zone id; `job`: a job id; `knows`: people you already
 *  know (by name) and how they feel about you (`f`, `r`, a couple's `status`, `was`), or what they are to you in the
 *  family (`family: 'cousin'`); `traits` and `skills` (levels) you begin with; `default`: picked first. `household`:
 *  you live with this household of the world's people (their `household` id), in your home. `rent`: the weekly rent you
 *  pay in the start's home instead of the home's own (a share of a family house), until you move. Made from an origin (an
 *  older world), a start has the origin's id, and the origin still gives what only it has (RPG skills, "knows N"). */
export interface StartDef { id: string; name: string; desc?: string; premise: string; home?: string; money?: number; rent?: number; job?: string; knows?: StartKnown[]; traits?: string[]; skills?: Record<string, number>; default?: boolean; adult?: boolean; household?: string;
    /** Enrolled from the first day in this degree (the new game may let you pick another of the same school's);
     *  `scholarship`: its tuition paid while your grades hold; `anyHome`: family money, so a student may live in any home. */
    degree?: string; scholarship?: boolean; anyHome?: boolean }
export interface StartKnown extends FeelParts { name: string; family?: FamilyType }
/** (J3) A skill. */
export interface SkillDef { id: string; name: string; icon?: string; desc?: string;
    /** Only with adult content on (Sensuality): hidden from the profile, the AI and conditions otherwise. */
    adult?: boolean }
/** (E14, E35) A keepsake: its kind (charm, photo, print…: a gift of each kind counts once per person), whether it can
 *  be given (`gift: false`: it can't; missing: it can), and who would love it (names of the world's people, or words
 *  matched against a person's job and the places, and kinds of place, where they spend their free time). */
export interface KeepsakeDef { id: string; name: string; icon: string; kind?: string; desc?: string; gift?: boolean; loves?: string[]; adult?: boolean;
    /** Its picture (a world file or a /user/files/ address), shown instead of the icon. */
    pic?: string;
    /** Sold at these places (place ids) for `price`: a "Buy a gift" row there. */
    at?: string[]; price?: number;
    /** A romantic gift (flowers, jewelry): with someone drawn to you (a partner, or a Crush and up) romance grows too. */
    romantic?: boolean;
    /** An intimate gift: welcome only from a partner or someone with a Crush on you and up (anyone else hands it back);
     *  refused when a word of `loves` is in their hard limits, loved when one is in their intimate profile. */
    intimate?: boolean;
    /** Who can't stand it (names of the world's people): given to them it's thanked for politely, gains nothing and
     *  costs a little friendship (GIFT_HATED). Tamaki and new things made to look old. */
    hates?: string[] }
/** (collection) Halls, each a set of slots in groups. A `record` hall (Tokyo memories) fills by itself from what you did
 *  (each slot's `when`, latched the first time it holds); the others hold pieces you find or buy (their `sources`, from
 *  the museum's track). `minKind`: a keepsake kind gets a record slot only when this game can have that many of it (3). */
export interface WorldCollection { halls: HallDef[]; slots: SlotDef[]; minKind?: number;
    /** (museum) The museum itself: its place, the offer, upgrades, renown, the dealer, the sales, shows (see MuseumDef).
     *  Without it, display halls are a plain collection (finds, shops, festivals, endings, stories, milestones). */
    museum?: MuseumDef;
    /** (nature) Digs that come back every season of theirs (Tokyo: Hijiri University's, every autumn); a piece with a
     *  `dig` source comes from one. */
    digs?: DigDef[] }
/** (nature) A dig: at `place`, its `actions` dig while `season` holds, each season counted apart. One action's odds of a
 *  find are `chance` (times the finds' multipliers); `sure` days dug in a season make sure of one find, `most` finds a
 *  season at most. `lend`: its finds go only to an open museum, on loan. */
export interface DigDef { id: string; name: string; place: string; actions: string[]; season: When;
    chance?: number; sure?: number; most?: number; lend?: boolean }
/** (photography) A world's photo gigs (`WorldDef.photo`, made safe by `upgradePhoto` in core/photo.ts; played by
 *  sim/photo.ts and sim/assignments.ts). `words`: the photography reputation in words from these floors up (default:
 *  0 unknown, 20 getting noticed, 50 in demand, 80 a name). `small`: the small board anyone with a camera has (gigs at
 *  once, a new one every so many days, the reputation it can raise you to). `full`: the job's board (briefs at once by
 *  rank). `keepsakes`: keepsakes the Lens app shows as photos besides those of kind `photo`. `rental`: a studio rented
 *  by the hour (where, its price an hour, while `when` holds; `fallback` the plain one used when it doesn't). `job`: the
 *  job these rules belong to. `weddingAt`: where the world's weddings are shot (the first open that day). */
export interface PhotoDef {
    words?: { at: number; text: string }[];
    small?: { size?: number; every?: number; cap?: number };
    full?: { min?: number; max?: number };
    clients: PhotoClient[];
    briefs: BriefDef[];
    books?: PhotobookDef[];
    keepsakes?: string[];
    rental?: { at: string; price: number; when?: When; fallback?: { at: string; price: number } };
    job?: string;
    weddingAt?: string[];
    /** (freelance) The job's mentor, one of the world's people by name (Erika): going freelance has her blessing when
     *  she's a friend of yours or closer then and `leaving` holds (her storyline's leaving stage was played), a
     *  falling-out otherwise; with no mentor, always the blessing. */
    mentor?: string; leaving?: When;
    /** (photobooks) The client who publishes photobooks (Kōyōsha): with reputation 70 and it as a contact, its offers
     *  come before the third freelance rank. */
    publisher?: string;
}
export type PhotoKind = 'magazine' | 'wedding' | 'event' | 'portrait' | 'stock';
export type ClientKind = 'magazine' | 'wedding' | 'event' | 'portrait' | 'small';
/** (photography) Who a brief is for. `floor`: the reputation it asks for to offer anything; `contact`: how it becomes a
 *  contact (`job`: the first delivery for it while you hold the job; `always`: from the start; or a condition);
 *  `pay`: its briefs' pay × this (1 by default). */
export interface PhotoClient {
    id: string; name: string; icon?: string; desc?: string; kind: ClientKind;
    floor?: number; contact?: 'job' | 'always' | When; pay?: number; adult?: boolean;
}
/** (photography) A brief as a client writes it. `board`: the small board or the job's full one; `branches`: the
 *  freelance paths it's mostly offered in; `places`: one of them (or `studio`: any photo studio); `window`: when it can
 *  be shot (the light, the weather, a festival); `days`: its deadline (5); `pay`: at quality 50, before the client's
 *  and the difficulty; `rep`: reputation at five stars (3 small, 5 full); `floor`/`contact`: asks for reputation, for
 *  the client as a contact; `needs`: skills; `rung`: a camera at least this good; `gear`: gear kinds; `studio`: a
 *  studio (and that fixture in it); `dc` (12), `hours` (1–3); `when`: when it can be offered at all; `book`: part of a
 *  photobook project. */
export interface BriefDef {
    id: string; client: string; name: string; text: string;
    board: 'small' | 'full'; kind: PhotoKind;
    branches?: string[]; places: string[]; window?: When; days?: number;
    pay: number; rep?: number; floor?: number; contact?: boolean;
    needs?: Record<string, number>; rung?: number; gear?: string[];
    studio?: boolean | 'cyc' | 'dressing';
    subject?: SubjectDef; dc?: number; hours?: number;
    when?: When; book?: string; adult?: boolean;
}
/** (photography) Who is in front of the camera: a person by name, `couple` (a wedding's two), `cast` (someone the
 *  board picks among the people you know), `client` (an anonymous one), `roster:<id>` (a performer of the adult
 *  industry's roster) or `roster` (one whose genres and rank fit the brief); the expression wanted (one of the 28,
 *  `back`: from behind), the outfit (`clothes`, `naked` or any outfit the person has: `robe`, `lingerie`, `swim-red`…),
 *  whether they're asked first, and the scene's words for the AI. `title`: a promo brief for one of your titles (adult
 *  industry, plans/industry-lens.md IQL-3): offered only while the person named is in the cast of one of your titles
 *  (its label's, when the client is a label), from the offer to two weeks after release; then their camera rule and
 *  photo limits don't refuse it (filming it was work they agreed to). */
export interface SubjectDef { who: string; expr?: string; outfit?: string; consent?: boolean; scene?: string; title?: boolean }
/** (photography) A photobook a publisher can offer: a city, a person (`who`) or a season; `briefs` to shoot (3–5);
 *  `pay`: weekly royalties by sales at the start, fading to nothing over `weeks`; `ai`: what the AI is told once out;
 *  `when`: only offered while this holds (a season book's season, an idol's book through her storyline's hook). */
export interface PhotobookDef {
    id: string; name: string; kind: 'city' | 'person' | 'season'; who?: string; briefs: number;
    pay: number; weeks?: number; adult?: boolean; ai?: string; when?: When;
}
/** (photography) What a shop item or fixture is as photo gear (`ShopItem.photo`), read by the engine itself (not as
 *  effects) so a shoot can name what added: a kind (`camera`, `lens`, `flash`, `drone`, `housing`, `rig`, `cyc`,
 *  `dressing`, `desk`, `darkroom`), a camera's or lens's rung (1–5), quality points it adds to a shoot or an edit, the
 *  studio work it opens. */
export interface PhotoGear { gear: string; rung?: number; shoot?: number; edit?: number; studio?: string }

/** (museum) A museum of your own. `place`: hidden until it's yours. `offer`: when it can be taken on and its price;
 *  `cases`: pieces on show at home before it opens; `room`: pieces its first room shows (any hall) before wings;
 *  `curator`: one of the world's people, given `curatorJob` when it opens. `renown`: levels, renown per piece on show by
 *  rung (free, R1…R5), yen a week per renown point from visitors. `dealer`: a visit every `every` days with `stock`
 *  pieces (`more`: [renown level, stock]), the pity timer in visits, the premium for asking for a piece, the premium
 *  for a piece whose one-time way has passed. `auctions`: at `place` on these days of each season at hour `from`, `lots`
 *  lots (`more`), the rival (odds she wants a lot, her top bid as a share of the estimate, more per renown level), a lost
 *  lot back within `back` sales at `again` more. `shows`: price, renown while on, lasting renown per theme (at most
 *  `most`), pieces on show a theme needs. */
export interface MuseumDef { place: string; name: string;
    offer: { when: When; price: number };
    cases?: number; room?: number;
    curator?: string; curatorJob?: string;
    /** (museum) An eye that goes with you (Tamaki's appraisal lessons): once `when` holds, finds' damaged odds × `damaged`
     *  (0…1), for good (`when` should be something that stays true, like `did: <lesson> 5`). */
    eye?: { when: When; damaged: number };
    upgrades: MuseumUpgrade[];
    renown?: { levels: { at: number; name: string }[]; rung?: number[]; income?: number };
    dealer?: { every: number; stock: number; more?: [number, number]; pity: number; ask?: number; late?: number;
        /** (C-7) the dealer is this one of the world's people (the market names her once she's in the game); `extra`:
         *  from her tier `extra[0]` on, `extra[1]` more pieces a visit */
        who?: string; extra?: [number, number] };
    auctions?: { place: string; days: number[]; from: number; lots: number; more?: [number, number];
        rival?: { wants: number; top: [number, number]; perLevel?: number;
            /** (C-7) the other collector is this one of the world's people */ who?: string }; back?: number; again?: number };
    shows?: { price: number; renown?: number; lasting?: number; most?: number; min?: number };
    /** (C-7) Someone's foundation borrowing your pieces for a season (see LoanDef). */
    loans?: LoanDef;
    /** (R-b) The museum's name on things: a weekly royalty by its percentage (see RoyaltyDef). */
    royalties?: RoyaltyDef }
/** (museum, R-b) Royalties: the museum's name on books, prints and a documentary, paid each Monday once the museum is
 *  yours, by its percentage (the display halls'). `curve`: points rising by `at` (a percentage, 0…100) with what a week
 *  pays there; a straight line between two points, nothing below the first, the last's above it. `steps`: a line said
 *  once the percentage first reaches `at`, and what the AI is told from then on (`ai`). */
export interface RoyaltyDef { curve: { at: number; pay: number }[]; steps?: { at: number; line: string; ai?: string }[] }
/** (museum, C-7) Someone borrowing your pieces for a season for a fee (the rival's foundation, RR-1). `who`: one of the
 *  world's people (nothing while she isn't in the game); from when `when` holds, at the start of each season she asks
 *  for one piece of yours on show of rung `min` (3) or more that you took from her at a sale (won over her bid, or sold
 *  back by her), or one of `also` (slot ids); `fees`: the fee a season by rung R1…R5 (0: never asked); answered within
 *  `wait` days (7); the piece is away (not on show: no renown; still yours, still counted) until the season's last day,
 *  and not asked for again for `again` days (56). `label`: what it's lent for ("the Mikage Foundation's exhibition");
 *  `place`: where it's shown (the AI is told there). */
export interface LoanDef { who: string; when: When; fees: number[]; min?: number; wait?: number; again?: number; also?: string[]; label?: string; place?: string }
/** (museum) An upgrade bought once: `opens` a hall (the wing that puts it on show), `needs` other upgrades first,
 *  `does` what the engine reads (a climate room, security, a night guard, the workshop, the reading room, the
 *  exhibition hall), `renown` it adds. */
export interface MuseumUpgrade { id: string; name: string; icon?: string; /** a picture shown instead of the icon */ pic?: string; desc?: string; price: number; renown?: number;
    opens?: string; needs?: string[];
    does?: 'climate' | 'security' | 'guard' | 'workshop' | 'reading' | 'exhibition';
    when?: When; adult?: boolean }
export interface HallDef {
    id: string; name: string; icon?: string; desc?: string;
    /** The completion record: filled by itself, nothing bought, its own percentage. */
    record?: boolean;
    /** A record hall of its own (a person's cabinet): counted in neither percentage, its own share shown, what fills in
     *  it told under its own name and only while it's open. */
    apart?: boolean;
    groups: { id: string; name: string; icon?: string }[];
    adult?: boolean; needs?: SystemId[];
    /** (museum) When the hall is open, a wing bought; missing: always. */
    open?: When }
export interface SlotDef {
    id: string; hall: string; group: string; name: string; icon?: string;
    /** One of the world's people (an example's name): the tile shows their portrait. */
    who?: string;
    /** The empty slot's hint; missing: its condition in words. */
    hint?: string;
    adult?: boolean; needs?: SystemId[];
    /** Only for these starts. */
    starts?: string[];
    /** A record slot: filled for good the first time this holds. */
    when?: When;
    /** A storyline slot's plaque by ending id; missing: the ending's own words. */
    plaques?: Record<string, string>;
    /** (museum) A display piece's own plaque, one line, shown once it's yours (an ending's plaque wins for a storyline's
     *  piece); `{{user}}` is the player's name. */
    plaque?: string;
    /** A picture (a world file), written by the art track's wiring; missing: the icon or the portrait. */
    pic?: string;
    /** (museum) A display piece: where it comes from, its price, an upgrade it needs, its parts (a fossil). */
    sources?: PieceSource[]; price?: number; needsUpgrade?: string; parts?: string[];
    /** (nature) A piece of parts is put together by the workshop for `price` in `days` (missing, or no museum: it fills
     *  the moment its last part comes); a picture per part. */
    mount?: { price: number; days: number }; partPics?: Record<string, string>;
    /** (museum) A bonus piece: shown with a gold frame, never counted in a percentage (it can come after 100%). */
    bonus?: boolean }
/** (museum) Where a piece comes from: `find` (after `action`, or any action `at` places, on a roll of `chance`;
 *  `damaged`: the odds it needs restoring), `sold` (at places, for `price`), `festival` (a stall at festival `id`),
 *  `dealer` and `auction` (`price`, `chance` as a rarity weight), `ending` (storyline `id`, any ending), `milestone` and
 *  `story` (`when`, or story `id`), `replica` (the curator's, once `when` holds, for `price`), `dig` (dig `id`, `chance`
 *  as a weight among its pieces, `when`). */
export interface PieceSource { kind: 'find' | 'sold' | 'dealer' | 'auction' | 'festival' | 'ending' | 'milestone' | 'story' | 'replica' | 'dig';
    at?: string[]; action?: string; when?: When; chance?: number; price?: number; id?: string; damaged?: number }
/** (E17) A street story, seen once: where, when (see When), the setup told to the AI (unnamed background people, or one
 *  of the world's people by name), and two or three choices. (E28) `brings`: someone placed at the story's place while
 *  it lasts; `after`: another story seen first; `yearly`: it comes back every year. */
/** (business) `place` may be `venture:<id>`: the story happens at whichever place of that venture you own. */
export interface StoryDef { id: string; place: string; when?: When; setup: string; choices: StoryChoice[]; brings?: string; after?: string; yearly?: boolean; adult?: boolean;
    /** (dress) What the people it names (`brings`, `present:`) wear while it goes on. See DressDef. */ dress?: DressDef;
    /** (business) what a gate that asks for it (`seen: <id>`) calls it in words: "the board's vote" */ title?: string }
/** A street story's choice: a label, an optional roll (a skill against `dc`), what happens, and `fail` instead when the
 *  roll fails. `when`: only offered then (`feels: Rina friend`; `favor: Rina` for a favor you can call in). `minutes`:
 *  the time it takes (missing: 15). */
export interface StoryChoice extends StoryResult { label: string; roll?: { skill?: string; dc: number }; fail?: StoryResult; when?: When; minutes?: number;
    /** (optional) a name a private overlay can rewrite it by, keeping its numbers; choices keep their order (`seen:
     *  story:2` counts by position) */ id?: string }
/** What a story's choice leads to: text, needs and money (a cost below 0), a keepsake, a rumor it starts, a fact, how
 *  some of the world's people feel about you (`feels`: name → small change), and (E28) `favor`: someone who now owes
 *  you one (one of the world's people by name, or a stranger's id another story can ask about); `spend`: a favor it
 *  calls in. (E22) `reveal`: a thread (by id) the player learns this way. */
export interface StoryResult { text: string; effects?: Record<string, number>; money?: number; keepsake?: string; rumor?: string; fact?: string; feels?: Record<string, number>; favor?: string; spend?: string; reveal?: string;
    /** (H) a skill it trains a little (a roll's own skill is trained anyway) */ trains?: string;
    /** (business) an upgrade (by id) of a venture you own that this turns up: found, it waits in the Business app until
     *  you buy it (a find story's result; nothing without the venture) */ finds?: string;
    /** (museum) Lasting renown for the museum (a milestone story) */ renown?: number;
    /** (museum) The dearest piece on show needs restoring (the theft's worst outcome; never taken) */ damage?: boolean;
    /** (C-7) How some of the world's people's romance toward you changes (name → small change), as `feels` does
     *  friendship: through the usual pacing, their caps and their tier */ romance?: Record<string, number> }
/** (E2) A climate: per season, the odds of each kind of weather (weights: `sunny`, `hot`, `fair`, `humid`, `partly`,
 *  `cloudy`, `snow`, `rain`, `heavyrain`, `storm`); `days`: a stretch of a season with odds of its own (the rainy season,
 *  summer 1–5: days of the season as written, like festivals); `regional`: weather a region has on its own (`fujiview`,
 *  `gas`), with its odds per season (one draw a day for the whole world; a view, a kind ending in `view`, only on a
 *  clear day there, in the morning light). */
export interface ClimateDef {
    seasons: Partial<Record<SeasonId, Record<string, number>>>;
    days?: { season: SeasonId; from: number; to: number; odds: Record<string, number> }[];
    regional?: Record<string, Partial<Record<SeasonId, number>>>;
    /** The climate's own word for a kind (`storm: Typhoon`). */
    names?: Record<string, string>;
}
/** (E8) How people address you, by how close they are: a few words per friendship level and per romance level or
 *  couple status, and how a senior or junior at work does. Told to the AI. */
export interface AddressDef { friend?: Partial<Record<FriendLevel, string>>; romance?: Record<string, string>; senior?: string; junior?: string }
/** (E13) Languages: `local` is the skill everyone here speaks (`japanese`); `others`, the skills of other languages
 *  people may share with a newcomer (`english`). The world's people speak `local` fluently (10) and the others at
 *  `level` (default 2) unless their `languages` say otherwise. The player's levels in those skills shape what the AI
 *  is told; time spent with people who speak only `local` trains it (sim/language.ts). */
export interface LanguageDef { local: string; others?: string[]; level?: number }
/** (E1, E32) Scene settings. `background`: the AI may describe unnamed background people (staff, regulars,
 *  passers-by) at every place, not only at places with `staff`; `lore`: at most this many conditional lore rows in a
 *  scene (missing or 0: no limit). (E14.6) `actions`: things to do play out in the scene when someone you've met is
 *  here (see ActionDef.scene). */
export interface SceneDef { background?: boolean; lore?: number; actions?: boolean }
/** (E4) Trains: the hour the last ones leave (0.5 = 0:30) and the first ones (5), the fare of a taxi (a base and per
 *  minute of the trip), and the walk to the station (minutes) added to trips between districts. Between the last and
 *  the first train, a trip between two maps is a taxi or a wait; the world's people out past the last train stay out
 *  until the first one, unless home is near (E36). */
export interface TransitDef { last?: number; first?: number; taxi?: { base: number; perMinute?: number }; walk?: number }

// The phone's apps, as the Modern style has them (a world can rename them, change icons or turn them off).
export const DEFAULT_APPS: AppDef[] = [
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
export const appsOf = (w: WorldDef): AppDef[] => {
    const own = w.features?.apps ?? [];
    return DEFAULT_APPS.map(d => ({ ...d, ...(own.find(a => a.id === d.id) ?? {}) }));
};
// The apps the player sees: on in the world, and their system on too.
// A scenario's phone is smaller: one house, so no moving, holdings, factions or reputation per region.
export const SCENARIO_APPS_OFF = ['homes', 'assets', 'factions', 'standing', 'dating', 'workshop', 'jobs', 'bank', 'shop', 'goals', 'collection', 'photos', 'take'];
/** Systems a scenario never has: no neighbors (everyone lives in the house), no social network, no crafting. */
// Home (a scenario): a simpler world made for role-play with your characters in one house. Work, money, courses,
// the economy and the like are gone; what is left is the house, the people, love and plans.
export const SCENARIO_SYSTEMS_OFF: SystemId[] = ['neighbors', 'social', 'crafting', 'events', 'jobs', 'courses', 'shop', 'consults', 'rumors', 'goals',
    'trade', 'farming', 'dice', 'factions', 'institutions', 'property', 'banks', 'auctions', 'taxes', 'ecology', 'mounts', 'prison', 'trophies', 'identity',
    'mentors', 'letters', 'legends', 'festivals', 'hobbies', 'reputation', 'bills', 'breakdowns', 'living', 'business', 'housing', 'collection', 'homerooms', 'photography', 'industry', 'nightwork'];
// Life-Sim keeps to daily life: no groups to join, property to run or recipes to craft (those come with the RPG mode).
export const LIFESIM_APPS_OFF = ['factions', 'assets', 'workshop'];
// (the Campus app only where a school offers degrees)
const hasDegrees = (w: WorldDef) => (w.institutions ?? []).some(i => (i.degrees ?? []).length);
export const appsShown = (w: WorldDef): AppDef[] => appsOf(w).filter(a => a.on && (a.id !== 'campus' || hasDegrees(w)) && (a.id !== 'business' || !!w.ventures?.length) && (a.id !== 'collection' || !!w.collection?.halls?.length) && (a.id !== 'photos' || !!w.photo) && (a.id !== 'take' || !!w.industry) && !(isScenario(w) && SCENARIO_APPS_OFF.includes(a.id)) && !(gameMode(w) === 'lifesim' && LIFESIM_APPS_OFF.includes(a.id)) && (!appSystem(a.id) || systemOn(w, appSystem(a.id)!)) && (!DEFAULT_APPS.find(d => d.id === a.id)?.rpg || (gameMode(w) === 'rpg' && !!w.rpg?.classes?.length)));
const registry = new Map<string, WorldDef>();
export const BUILT_IN = ['modern', 'urban', 'medieval', 'house', 'manor', 'tokyo'];
export type GameMode = 'lifesim' | 'rpg' | 'custom';
// The RPG mode waits for a later update: while this is on, nothing of it can be chosen, made or played. Worlds made
// for it are shown locked, any other world plays as Life-Sim, and its systems stay off. Turn it off to bring it back.
export const RPG_LOCKED: boolean = !(globalThis as any).__MUNDI_RPG;   // the tests turn it on (tests/env.mjs)
export const RPG_NOTE = 'The RPG mode comes in a later update.';
// The medieval style is locked for this release too: its worlds show "Soon" and it cannot be picked in the creator.
export const MEDIEVAL_LOCKED: boolean = !(globalThis as any).__MUNDI_MEDIEVAL;   // the tests turn it on (tests/env.mjs)
// Tokyo is being built (its pictures and the engine work it needs come first): it shows "Soon" until it's ready.
export const TOKYO_LOCKED: boolean = !(globalThis as any).__MUNDI_TOKYO;
export const GAME_MODES: { id: GameMode; name: string; desc: string; soon?: boolean }[] = [
    { id: 'lifesim', name: 'Life-Sim', desc: 'Daily life: work, home and bills, friends and love. Needs: energy, hunger, thirst, mood and hygiene.' },
    { id: 'rpg', soon: RPG_LOCKED, name: 'RPG', desc: 'Life-Sim plus a character sheet: level, hit points, focus, attributes, a class and subclass, d20 checks, quests, titles, magic and long journeys. Needs the world\'s RPG (RPG tab).' },
    { id: 'custom', name: 'Custom', desc: 'You choose each system: which needs exist, the phone, jobs, plans.' },
];
// The game mode: the open game's own (a world with an RPG can be played as Life-Sim or RPG), else the world's.
export const gameMode = (w: WorldDef | null | undefined): GameMode => {
    const g = w ? game() : null;
    const own = g && g.world === w!.id ? ((g as any).cfg?.mode as GameMode | undefined) : undefined;
    if (isScenario(w)) return 'lifesim';   // a scenario is always Life-Sim (realistic or fantasy)
    const m = own ?? w?.mode ?? 'lifesim';
    return RPG_LOCKED && m === 'rpg' ? 'lifesim' : m;
};
// The needs in play: RPG-only ones (health) stay out of Life-Sim; a Custom world can turn any of them off, and with
// the needs system off only the RPG ones (health) are left.
// Home: the needs are off, unless turned on for this game (This Home → Needs): then hunger, thirst, mood and hygiene
// (no energy, and no health at stake). `g` is the game, when the caller has it.
export const HOME_NEEDS = ['hunger', 'thirst', 'mood', 'hygiene'];
export const homeNeedsOn = (g: unknown) => !!(g as any)?.cfg?.needs;
// An adult need (Desire) is in play only with the game's adult content on (so never without the game).
export const activeStatuses = (w: WorldDef, g?: unknown) => (isScenario(w) && g !== undefined
    ? (homeNeedsOn(g) ? w.statuses.filter(s => !s.off && HOME_NEEDS.includes(s.id)) : [])
    : w.statuses.filter(s => !s.off && !(s.rpg && gameMode(w) === 'lifesim') && (s.rpg || systemOn(w, 'needs')) && (!s.adult || adultOn(g as Save | undefined))));

// The game's systems. Each one can be turned off in a world (features.<id> = false): then it is gone from the HUD,
// the phone or journal, the AI's prompt, and the engine stops running it. What the save holds for it is kept, so
// turning it back on picks up where it was. `apps`: the apps it owns; `blocks`: the prompt blocks it owns.
export type SystemId = 'living' | 'neighbors' | 'consults' | 'needs' | 'jobs' | 'bills' | 'courses' | 'shop' | 'breakdowns' | 'plans' | 'romance' | 'relations' | 'family' | 'social' | 'rumors' | 'diary' | 'goals'
    | 'reputation' | 'identity' | 'pets' | 'mentors' | 'letters' | 'festivals' | 'factions' | 'faith' | 'legends' | 'talents' | 'institutions' | 'trade' | 'property' | 'banks' | 'farming' | 'auctions' | 'taxes' | 'skies' | 'ecology' | 'debuffs' | 'injuries' | 'fatigue' | 'elements' | 'mounts' | 'prison' | 'towers' | 'sentient' | 'crafting' | 'trophies' | 'contracts' | 'soulbound' | 'dice' | 'pins' | 'events' | 'hobbies' | 'business' | 'housing' | 'collection' | 'homerooms' | 'photography' | 'dress' | 'busy' | 'industry' | 'nightwork';
export interface CityEventDef {
    id: string; name: string; icon?: string; desc?: string; place: string;
    /** 0 = Monday … 6 = Sunday; `every` weeks (1 = every week), starting on week `week`. */
    weekday: number; every?: number; week?: number;
    /** Starts at this hour and lasts `hours`. */
    from: number; hours?: number;
    /** The ticket (0: free), the mood it gives, how long you stay (minutes) and what the button says. */
    price?: number; mood?: number; minutes?: number; action?: string;
    /** The world's thing to do that is going to it (watching the tuna auction at the market): while it can be done,
     *  its button stands in for the event's own, and doing it counts as going. */
    via?: string;
    /** Called off when it rains. `crowd`: how many in 100 people with free time go. */
    outdoor?: boolean; crowd?: number;
    /** Perform there with a hobby (an open mic, a stall at the fair): the level it needs, the button, the pay. */
    stage?: { hobby: string; level: number; label: string; pay: number };
    /** (E19) More weekdays it's on, besides `weekday` (Friday and Saturday nights). */
    weekdays?: number[];
    /** (E9) Only in these seasons, and only on these days of the season [from, to] (summer days 1–11). */
    seasons?: SeasonId[]; seasonDays?: [number, number];
    /** (E23) Who comes and who has a part in it (see Audience, EventRole). */
    audience?: Audience[]; roles?: EventRole[];
    /** (E15) Only with adult content on. */
    adult?: boolean;
}
/** (E23) Who a festival or event draws: `everyone`, `couples`, `friends` (of those taking part), `fans` (people who
 *  spend their free time at the place), `colleagues` (people who work there), `neighbors` (who live on its map),
 *  `students`; or `hobby:<id>`, `job:<id>`. */
export type Audience = string;
/** (E23) Someone's part in a festival or event (Kanon behind her convention table): who (a name of the world's people),
 *  where (default the event's place), the hours [from, to) (default the event's), and what they do, for the AI. It wins
 *  over their routine like a ritual. */
export interface EventRole { who: string; place?: string; from?: number; to?: number; text: string }
// A floor plan: floors (a picture each, optional) and where each room is on them. A room is a place of the world
// (`id`) or a bedroom: `spot:<area>:<n>`, the n-th home spot of a housing area (whoever lives there in the game).
export interface PlanFloor { id: string; name: string; image?: string; /** the plan at other parts of the day */ images?: Record<string, string>; ratio?: number }
export interface PlanRoom { id: string; floor: string; x: number; y: number; w: number; h: number }
export interface HousePlan { on?: boolean; floors: PlanFloor[]; rooms: PlanRoom[]; /** the color a room lights up with under the mouse */ glow?: string; /** false: names only under the mouse */ labels?: boolean }
export interface HobbyDef { id: string; name: string; icon?: string; desc?: string; actions: string[]; /** extra pay per level, in % (default 12) */ pay?: number }
/** A festival: a season's day(s), its place (none: everyone's), prices × and mood. (E19) `places`: more places it
 *  fills (cherry blossoms in three parks). (E23) `crowd`: how many in 100 people with free time go; `audience`,
 *  `roles` as for city events. (E5) `custom`: what it means between people (see FestivalCustom). (E15) `adult`. */
export interface FestivalDef {
    id: string; name: string; season: string; day: number; days?: number; place?: string; prices?: number; mood?: number; desc?: string;
    /** An emoji for it in the Calendar (🎊 when none). */ icon?: string;
    places?: string[]; crowd?: number; audience?: Audience[]; roles?: EventRole[]; custom?: FestivalCustom; adult?: boolean;
    /** (dress) What people at its places wear on its days (yukata at a summer festival): see DressDef. */
    dress?: DressDef;
}
/** (E5) A festival's custom between people, played as moments chosen by each person's feelings: `gift` (people who
 *  like you give you something: Valentine's chocolate), `return` (the return gift: White Day), `couples` (partners
 *  expect a date: Christmas Eve), `family` (family and close friends go together: the New Year shrine visit), `group`
 *  (friends invite you along: hanami). `text`: the custom in a sentence, for the AI. `at`: the hour it's done (23: the
 *  temple bells; 10: the shrine visit), for an invitation; missing: a couple of hours from when they ask. */
export interface FestivalCustom { kind: 'gift' | 'return' | 'couples' | 'family' | 'group'; text?: string; at?: number }
export interface GoodDef { id: string; name: string; icon: string; price: number; kind?: string; cheap?: string[]; dear?: string[]; illegal?: boolean; socket?: { slot: 'weapon' | 'armor'; kind: 'attack' | 'damage' | 'armor'; amount: number }; cures?: boolean }
export interface RecipeDef { id: string; name: string; needs: Record<string, number>; makes: string; count?: number; skill?: string; dc?: number; at?: string[]; risky?: boolean; legendary?: boolean }
export interface TowerDef { id: string; name: string; place: string; floors: number; tags?: string[]; desc?: string }
export interface BladeDef { id: string; name: string; personality: string; likes: 'fights' | 'quests' | 'gold' | 'mercy'; bonus: number; desc?: string }
export interface CropDef { id: string; name: string; icon: string; days: number; seed: number; good: string; yield: number }
/* ---------- (business) ventures: a café, an executive's division (sim/ventures.ts, sim/exec.ts) ---------- */

/** A venture: something you own or run, growing like an incremental game (B-15). Four numbers (`stats`: Quality,
 *  Atmosphere, Capacity, Fame by default; an executive's Results, Team, Network, Standing), raised for good by upgrades,
 *  discoveries and events inside the ceiling of its tier; a milestone opens the next tier. `track`: what kind it is
 *  (`cafe`, `exec`; later `hotel`, `stake`). `place`: where it runs (exec: the company's office; a lease: the unit
 *  chosen). `job`: (exec) the job whose ranks it rides on: its tiers are that career's `beyond` ranks (`TierDef.rank`),
 *  opened by reaching them and closed when you leave the job. `ways`: how you come to own it. `adult`: only with
 *  adult content on. */
export interface VentureDef {
    id: string; track: string; name: string; desc?: string; place?: string; job?: string;
    ways?: VentureWays;
    tiers: TierDef[]; styles?: StyleDef[]; upgrades?: UpgradeDef[]; discoveries?: DiscoveryDef[];
    /** Things that happen while you run it yourself (the work-event format; a result can `add` to its numbers or
     *  `finds` an upgrade). */
    events?: WorkEvent[];
    /** Calendar cards: one optional choice now and then (a stall at a festival), at most one a week in all. */
    cards?: CardDef[];
    /** Its numbers' ids (default `quality`, `atmosphere`, `capacity`, `fame`; exec `results`, `team`, `network`,
     *  `standing`), and their names where they aren't the usual words. */
    stats?: string[]; statNames?: Record<string, string>;
    /** Skills running it yourself trains a little each time (a café: cooking, charisma). */
    trains?: string[];
    /** Hours a stint of running it yourself takes (default 4), and its opening hours [from, to) (default its place's). */
    stint?: number; hours?: [number, number];
    /** How busy the calendar makes it: weekends, festivals in its part of town, each season (multipliers, 1 when
     *  missing; a festival anywhere else counts a little). */
    demand?: VentureDemand;
    /** The units a later tier (`places` above 1) can open at (default: its lease units): the kissaten you took over
     *  opening a second café in a unit. */
    more?: LeaseUnit[];
    adult?: boolean;
    /** (hospitality) What kind of venture of its track it is (`capsule`, `ryokan`, `lovehotel`; default the track): one
     *  of each kind at a time. */
    kind?: string;
    /** (night bars) A bar's theme (`girlsbar`, `smbar`, `happening`: its own line, sim/barventure.ts); its `job` is the
     *  bar job whose book of regulars follows you there. */
    theme?: string;
    /** How running it yourself is called on its button ("Work the front desk") and its icon (default the café's). */
    run?: { label?: string; icon?: string };
    /** false: your friends don't come here to spend their free time (a love hotel). */
    hangout?: boolean;
    /** (hospitality) People who may rent a room of it for a business of their own (B-19: tenants, never staff). */
    tenancies?: TenancyDef[];
    /** (love hotel) Who tells you what the night desk saw while you're not at it (Kaoru's notebook, B-20), while `when`
     *  holds and that person is on their shift there. */
    notebook?: { who: string; when?: When };
    /** (love hotel, adult) Guests you'd notice: written sightings (B-14), beside the world's couples. */
    sightings?: SightingDef[];
    /** Who may buy it from you, for more than selling it gives (a hotel chain), and when they would. */
    buyers?: BuyerDef[];
}
/** How busy the calendar makes a venture (multipliers, 1 when missing): weekends, festivals in its part of town, each
 *  season; (hospitality) each weekday (`days`: `fri: 1.4`), named festivals (`festivals`: `christmas: 2.5`, over
 *  `festival`), and the hours (`hours`: `[from, to, multiplier]` rows, for tonight and now). */
export interface VentureDemand {
    weekend?: number; festival?: number; season?: Partial<Record<SeasonId, number>>;
    days?: Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', number>>;
    festivals?: Record<string, number>;
    hours?: [number, number, number][];
}
/** A room someone rents for a business of their own (Tsubaki's aroma salon at your ryokan): who, the job their life
 *  gives them there (their workplace is your venture's place while it lasts), the weekly rent, when it can be offered,
 *  the story that offers it, and what it adds to the venture's numbers. */
export interface TenancyDef { id: string; who: string; job?: string; rent: number; when?: When; story?: string; add?: Record<string, number>; text?: string; adult?: boolean }
/** A sighting at the desk (B-14): who comes in (one or two names; with one, `with` says with whom in words), when it
 *  can happen, the line you'd hear ("{0} came in with {1}, a night's stay"), the thread whose secret it shows
 *  (`learn`), the rumor if you let it slip, and what keeping it means. */
export interface SightingDef { id: string; who: string[]; with?: string; when?: When; line: string; learn?: string; slip?: string; kept?: string; adult?: boolean }
/** Someone who would buy the venture (Shiori's family's hotel group): when, how many times what selling gives, the
 *  story that offers it. */
export interface BuyerDef { id: string; name: string; when?: When; mul: number; story?: string; text?: string }
/** (hospitality) Paying a hotel off over time (H-2): `down` of the price at once (a share, 0–1), the rest out of the
 *  weekly takings over about `weeks` weeks, never out of your own money. */
export interface NoteDef { down: number; weeks: number }
/** How a venture becomes yours. `takeover`: a place you already know (the kissaten whose right hand you are): a
 *  condition (`rank: …; seen: …`), the key money, the story that offers it, the tier it starts at (1: the first), its
 *  weekly rent, its numbers when it becomes yours (`start`; default a third of the tier's ceiling) and a job it ends
 *  (`endsJob`: the master's right hand becomes the master). `lease`: small units to rent, one chosen (its place has
 *  `venture` set to this venture), each with what moving in costs and its weekly rent. An executive's division has
 *  neither: the job's rank opens it. */
export interface VentureWays {
    /** (adult industry) None of the ways opens until this holds (the label: Naomi's storyline has ended). */
    when?: When;
    takeover?: { place?: string; when?: When; cost: number; story?: string; tier?: number; rent?: number; start?: Record<string, number>; endsJob?: string; note?: NoteDef };
    lease?: { units: LeaseUnit[]; tier?: number; start?: Record<string, number>; /** (night bars) the job it ends: you run your own bar now, not shifts at the old one */ endsJob?: string };
    /** (hospitality) Buying it from outside, while it's for sale (`when`): the price, the story, the tier it starts at,
     *  the weekly upkeep (`rent`), its numbers, the owner's note. */
    buy?: { place?: string; when?: When; cost: number; story?: string; tier?: number; rent?: number; start?: Record<string, number>; note?: NoteDef };
    /** (hospitality) A partnership (the ryokan with Shizuka's family): offered through `story` while `when` holds, the
     *  buy-in, `with` the partner's name; your share of the takings is the tier's `share`. */
    partner?: { place?: string; when?: When; cost: number; story?: string; tier?: number; rent?: number; start?: Record<string, number>; with: string; endsJob?: string };
}
export interface LeaseUnit { place: string; cost: number; rent: number }
/** A tier (café: a stand, a kissaten, a second café, a roastery): the ceiling its numbers can't pass, and the
 *  milestone that opens the next one (an upgrade owned, a story seen, a condition: all that are set; or, instead, its
 *  `or` condition: a label's own work for it). `alone`: the share it earns on days
 *  you don't run it yourself (0: open only while you do, as a first tier). `places`: how many places it runs at.
 *  `base`: a day's takings with every number at the ceiling, before the calendar. `rank`: (exec) the rank it is. */
export interface TierDef {
    id: string; name: string; ceiling: number; desc?: string;
    milestone?: { upgrade?: string; story?: string; when?: When; /** another way to the next tier: this alone holds */ or?: When };
    alone?: number; places?: number; base?: number; rank?: string;
    /** (hospitality) Rooms at the ceiling (fewer while Capacity is short), the night's and a rest's prices, how many
     *  rests a room turns in a day, and (a partnership) your share of the takings at this tier. A tier without `rooms`
     *  earns by `base` as a café does. */
    rooms?: number; prices?: { stay: number; rest?: number }; rests?: number; share?: number;
    /** (hospitality) The share of a hotel's takings its running costs take (the laundry, the cleaning, the staff). */
    costs?: number;
}
/** A style, chosen once per tier (*as it was*, *specialty coffee*, *open late*): its words lay over the place's for
 *  the AI, its multipliers shift the numbers a little (`fame: 1.1`), and some upgrades are found only with it. */
export interface StyleDef { id: string; name: string; desc: string; tier: number; mul?: Record<string, number>; finds?: string[];
    /** its own opening hours [from, to) (open late: until two), over the venture's and its place's */ hours?: [number, number];
    /** (hospitality) its own prices, over the tier's */ prices?: { stay?: number; rest?: number } }
/** An upgrade: points added to one number for good (`stat`, `add`), at a price, from a tier on. `how`: bought from the
 *  app from the start (`basic`), turned up somewhere in the city (`found`: a street story's `finds`), or opened by a
 *  condition (`earned`: `when`). `style`: only with that style; `place`: only at that unit; `staff`: comes with a hire
 *  from the pool (what they do: "a second hand at the counter"); `manager`: the manager (a larger share on its own, and
 *  the small things dealt with); `hint`: where a found one might be, shown while it's still to find. */
export interface UpgradeDef {
    id: string; name: string; desc?: string; stat: string; add: number; cost: number; tier: number;
    how: 'basic' | 'found' | 'earned'; when?: When; style?: string; place?: string; staff?: string; manager?: boolean; hint?: string;
    /** (hospitality) A place that joins the venture once it's bought (the owner's suite, the detached rooms): it has
     *  `venture` set, so it's on the map only from then. */
    opens?: string;
}
/** A discovery: a pairing found while you run the place yourself and its condition holds (iced coffee in summer), kept
 *  for good: points added, and a short line. */
export interface DiscoveryDef { id: string; name: string; when?: When; add: Record<string, number>; text: string }
/** A calendar card: one clear, optional choice (a stall at the Awa Odori: a day of your time, money, some Fame). */
export interface CardDef { id: string; when?: When; setup: string; choices: CardChoice[]; adult?: boolean }
export interface CardChoice extends WorkChoice { minutes?: number }
/** Names and quirks a venture's hired hands are drawn from (seeded, one of each per hire). */
export interface StaffPool { names: string[]; quirks: string[] }

export interface BusinessDef { id: string; name: string; icon: string; cost: number; profit: number; staff: number; tags: string[] }
export interface CelestialDef { id: string; name: string; desc?: string; every: number; days: number; effect: 'mana' | 'monsters' | 'omen'; amount?: number }
/** Extreme weather. `weather` (E2): it only strikes on days of these kinds of weather in its region (a typhoon on a
 *  storm day), and `chance` is then its odds on such a day. */
export interface HazardDef { id: string; name: string; desc?: string; climate: string; season?: string; chance: number; drain?: Record<string, number>; blocksCamp?: boolean; closes?: boolean; weather?: string[] }
/** A school with a ladder (sim/institutions.ts). `skill`: in Life-Sim, what each lesson trains a little, where the
 *  world has that skill; in the RPG, what five lessons make you trained in. `trait`: what six lessons give in Life-Sim
 *  when the world has no such skill. */
export interface InstitutionDef { id: string; name: string; place: string; ranks: string[]; tuition?: number; skill?: string; trait?: string; examEvery?: number; clubs?: string[]; desc?: string;
    /** Degrees you study for over terms (sim/degrees.ts). A school with degrees has no weekly exams or ladder to enroll in
     *  (someone already on the ladder keeps it until they choose a degree). */
    degrees?: DegreeDef[] }
/** A degree (sim/degrees.ts): modules (`Course.degree`) taken over `terms` terms of a season each, `perTerm` [least,
 *  most] at once, chosen each term; `credits` modules passed to graduate (missing: terms × least), every `core` one among
 *  them; a term's grade point average under `minGpa` is a weak term. `tuition` is paid each term (`aid` like a course's);
 *  the finals roll `skills` (the module's own skills first). `workCap`: shifts a week while enrolled. A distinguished
 *  degree (GPA 3.5 or better) starts you a rank up in the jobs in `gives.jobs`. */
export interface DegreeDef { id: string; name: string; desc?: string; terms?: number; perTerm?: [number, number]; credits?: number; minGpa?: number;
    tuition?: number; aid?: CourseAid[]; skills?: string[]; workCap?: number; gives?: { jobs?: string[] } }
export interface FactionDef { id: string; name: string; kind: string; desc?: string; hq?: string; region?: string; ranks: string[]; allies?: string[]; rivals?: string[]; beats?: string; dues?: number; quota?: number; jobs?: string[]; secret?: boolean; joinRep?: number }
export type Government = 'monarchy' | 'fractured' | 'empire' | 'republic' | 'theocracy' | 'council';
export type PowerAffinity = 'balanced' | 'military' | 'arcane' | 'trade' | 'faith';
export interface God { id: string; name: string; domain: string; symbol?: string; card?: string }
export interface RealmDef { /** the country (or kingdom) the world's cities belong to */ name?: string; government?: Government; leadership?: string; power?: PowerAffinity; pantheon?: God[]; tax?: number; /** what the AI is told about the realm, in place of the sentences made from the rest ('' for nothing) */ line?: string }
export interface PetDef { id: string; name: string; icon: string; price: number; desc?: string; follows?: boolean; familiar?: boolean; mood?: number; skill?: string; bonus?: number; where?: string[]; mount?: boolean; speed?: number; carry?: number }
export type WorldTag = 'lifesim' | 'rpg' | 'realistic' | 'fantasy';
export const WORLD_TAGS: { id: WorldTag; name: string; desc: string }[] = [
    { id: 'lifesim', name: 'Life-Sim', desc: 'can be played as a life: needs, work, home, people.' },
    { id: 'rpg', name: 'RPG', desc: 'can be played as an adventure: a class, checks, fights and quests.' },
    { id: 'realistic', name: 'Realistic', desc: 'no magic or gods: martial arts, technology, the street.' },
    { id: 'fantasy', name: 'Fantasy', desc: 'magic, gods, familiars and weapons with a soul.' },
];
// A world's tags; a world from before tags gets them from what it has (its RPG, its gods, its style).
export const worldTags = (w: WorldDef | null | undefined): WorldTag[] => (RPG_LOCKED ? allTags(w).filter(t => t !== 'rpg') : allTags(w));
export const allTags = (w: WorldDef | null | undefined): WorldTag[] => {
    if (!w) return [];
    if (w.tags?.length) return isScenario(w) ? w.tags.filter(t => t !== 'rpg') : w.tags;
    const t: WorldTag[] = [];
    if (w.mode !== 'rpg') t.push('lifesim');
    if (w.mode === 'rpg' || w.rpg?.classes?.length) t.push('rpg');
    t.push(styleOf(w) === 'modern' && !w.realm?.pantheon?.length ? 'realistic' : 'fantasy');
    return t;
};
export const madeFor = (w: WorldDef): 'lifesim' | 'rpg' => w.madeFor ?? (w.mode === 'rpg' ? 'rpg' : 'lifesim');
export const hasTag = (w: WorldDef | null | undefined, t: WorldTag) => worldTags(w).includes(t);
/** (adult industry) A kind of title: its name, the skill its scenes lean on, words for the word test against limits,
 *  the kinds of scene it has, what a label pays for it (×) and its scenes' difficulty. */
export interface GenreDef { id: string; name: string; skill?: string; words?: string[]; scenes?: string[]; pay?: number; dc?: number; adult?: boolean }
/** (adult industry) A label of the industry: its tier (1–3), pay (×), genres, its own set and director. */
export interface LabelDef { id: string; name: string; desc?: string; tier?: number; pay?: number; genres?: string[]; set?: string; director?: string }
/** (adult industry) Where titles are shot: a place or a home zone, the genres it suits, a fee, and a risk (the caught rules). */
export interface SetDef { id: string; name: string; place?: string; zone?: string; genres?: string[]; fee?: number; risk?: number }
/** (adult industry) A job-only performer: an ExampleCharacter's art and profile, never one of the world's people (in
 *  the cast only on a set), with a rank of their own (0–4), genres, the day they debut and the job stories about them. */
export interface RosterPerson extends ExampleCharacter { id: string; rank?: number; genres?: string[]; debut?: number; stories?: string[] }
/** (adult industry) A drawn picture of a scene: whose, for which genre or scene words, and the file. `with`: everyone
 *  drawn in it (the same ids as `who`), all of whom must be in the scene for it to show. */
export interface ScenePic { who: string; with?: string[]; genre?: string; words?: string[]; file: string }
/** (adult industry) The AV job as a system of its own (sim/industry.ts and beside it; core/industry.ts cleans it). */
export interface IndustryDef {
    /** the occupation on bookings */
    job: string;
    genres?: GenreDef[]; labels?: LabelDef[]; sets?: SetDef[]; roster?: RosterPerson[]; pictures?: ScenePic[];
    pay?: { share: number[] };
    sales?: { base: number; weeks: number; hot: number; cold: number };
    fame?: { titles: number; fade: number; places: Record<string, number> };
    covers?: { layout?: string };
    chart?: { names: string[] };
    /** the venture that is the player's own label (a VentureDef with track `label`) */
    label?: string;
}
export interface SystemDef { id: SystemId; name: string; desc: string; apps: string[]; blocks: string[]; needs?: SystemId; /** only in worlds with this tag */ tag?: WorldTag }
export const SYSTEMS: SystemDef[] = [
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
const placeIndex = new WeakMap<WorldDef, { list: Place[]; n: number; at: Map<string, number> }>();
export function placeById(w: WorldDef, id: string): Place | undefined {
    let k = placeIndex.get(w);
    if (!k || k.list !== w.places || k.n !== w.places.length) {
        const at = new Map<string, number>();
        w.places.forEach((p, i) => { if (!at.has(p.id)) at.set(p.id, i); });   // (the first of an id, as find gives)
        placeIndex.set(w, k = { list: w.places, n: w.places.length, at });
    }
    const i = k.at.get(id), p = i === undefined ? undefined : w.places[i];
    return p && p.id === id ? p : w.places.find(x => x.id === id);
}
export const systemOn = (w: WorldDef | null | undefined, id: SystemId): boolean => {
    if (!w) return true;
    if ((w.features as any)?.[id] === false) return false;
    if (isScenario(w) && SCENARIO_SYSTEMS_OFF.includes(id)) return false;
    const d = SYSTEMS.find(x => x.id === id);
    // a system made for another kind of world starts off, but the world can turn it on (anything can be in any world)
    if (RPG_LOCKED && d?.tag === 'rpg') return false;
    if (d?.tag && !hasTag(w, d.tag) && (w.features as any)?.[id] !== true) return false;
    return !d?.needs || systemOn(w, d.needs);
};
// The system that owns an app or a prompt block (none: always there).
export const appSystem = (app: string) => SYSTEMS.find(x => x.apps.includes(app))?.id;
export const blockSystem = (block: string) => SYSTEMS.find(x => x.blocks.includes(block))?.id;
export const styleOf = (w: WorldDef | null | undefined) => (w?.style ?? ((w?.kind || '').toLowerCase().includes('modern') ? 'modern' : (w?.kind || 'modern').toLowerCase()));

// Worlds made with the world creator: saved as a JSON file in SillyTavern's user files (user/files/), listed in
// Mundi's settings. Their pictures are files there too; built-in pictures they reuse are absolute URLs.
export interface CustomWorld { id: string; name: string; kind: string; file: string; updated: number }
export const customWorlds = (): CustomWorld[] => ((settings() as any).customWorlds ??= []);
export const isCustom = (id: string) => customWorlds().some(c => c.id === id);
export const builtInIds = () => BUILT_IN;
export function registerWorld(w: WorldDef) { registry.set(w.id, upgradeWorld(cleanData(w))); }   // numbers stay numbers, colors stay colors
export function forgetWorld(id: string) { registry.delete(id); }

// Loads a world: a bundled one (worlds/<id>/world.json, next to the extension) or one made with the creator.
export async function loadWorld(id: string): Promise<WorldDef> {
    const hit = registry.get(id);
    if (hit) return hit;
    const custom = customWorlds().find(c => c.id === id);
    if (custom) {
        const res = await fetch(`/${custom.file}?t=${custom.updated}`, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`World "${custom.name}" could not be loaded.`);
        const w = (await res.json()) as WorldDef;
        w.base = new URL('/', location.href).href;
        await syncHomeActions(w);
        w.i18n = {};
        registry.set(id, upgradeWorld(cleanData(w)));
        return w;
    }
    const base = new URL(`../../worlds/${id}/`, import.meta.url).href;
    const res = await fetch(`${base}world.json`);
    if (!res.ok) throw new Error(`World "${id}" could not be loaded.`);
    let w = (await res.json()) as WorldDef;
    w.base = base;
    w.i18n = {};
    w = await withOverlay(w);
    registry.set(id, upgradeWorld(cleanData(w)));
    return w;
}

// The bundled worlds loaded with an overlay this page load, and those whose overlay came in a pack (its pictures saved
// without folders: see `flatUrl()` in overlay.ts).
const FLAT = new Set<string>();
const OVERLAYS = new Map<string, { added: number; changed: number }>();
export const overlaysInUse = () => [...OVERLAYS].map(([id, r]) => ({ id, ...r }));
// The player's private overlay for a bundled world, if they have one (see core/overlay.ts): a file in SillyTavern's
// user files, so it never reaches the repository. No file is the usual case; a broken one is left out, with a warning.
async function withOverlay(w: WorldDef): Promise<WorldDef> {
    try {
        const res = await fetch(`/${overlayFile(w.id)}`, { cache: 'no-cache' });
        if (!res.ok) return w;
        const raw = await res.json();
        const r = applyOverlay(w, raw);
        console.info(`[Mundi] private overlay for ${w.id}: ${r.added} added, ${r.changed} changed`);
        if (raw.flatFiles === true) FLAT.add(w.id); else FLAT.delete(w.id);
        OVERLAYS.set(w.id, { added: r.added, changed: r.changed });
        return r.world;
    } catch (e) { console.warn(`[Mundi] the private overlay for ${w.id} was left out:`, e); return w; }
}

export const worlds = () => [...registry.values()];
/** How you fit in a scenario (chosen at the start instead of an origin). `custom`: your own premise, written by you or
 *  by your AI from lorebooks. `met`: you already know everyone; `bond`/`approval`: where they stand with you. */
export interface ScenarioStart { id: string; name: string; desc: string; premise: string; /** the premise as the player reads it */ you?: string; met?: boolean; bond?: number; approval?: number }
export const SCENARIO_STARTS: ScenarioStart[] = [
    { id: 'moved', name: 'You just moved in', desc: 'You needed a room and took the last free one. Nobody here knows you yet.', premise: '{{user}} has just moved in, renting the last free room; nobody in the house knows {{user}} yet.', you: 'You have just moved in, renting the last free room; nobody in the house knows you yet.' },
    { id: 'host', name: 'Your house, your guests', desc: 'The house is yours, and these people are staying with you.', premise: 'The house belongs to {{user}}; the others are staying there as {{user}}\'s guests, under {{user}}\'s roof and rules.', you: 'The house is yours; the others are staying as your guests, under your roof and rules.', met: true, bond: 30, approval: 20 },
    { id: 'longtime', name: 'Together for a long time', desc: 'You have shared this house with them for years: everyone knows you, for better or worse.', premise: '{{user}} has lived in this house with the others for a long time; they all know {{user}} well, habits, history and all.', you: 'You have lived in this house with the others for a long time; they all know you well, habits, history and all.', met: true, bond: 45, approval: 30 },
    { id: 'custom', name: 'Custom', desc: 'Write your own premise, or let your AI write it from one or more lorebooks.', premise: '' },
];
/** In a scenario every job happens off-screen: you leave the house for the shift and come back. */
export const offScreenWork = (w: WorldDef | null | undefined) => isScenario(w);
export const isScenario = (w: WorldDef | null | undefined) => !!w?.scenario;
export const loadAllWorlds = () => Promise.all([...BUILT_IN, ...customWorlds().map(c => c.id)].map(id => loadWorld(id).catch(e => console.warn('[Mundi] world', id, e))));
export const getWorld = (id: string) => registry.get(id) ?? null;
// A world's short description is only for choosing it (it is never sent to the AI): kept short so the cards line up.
export const WORLD_DESC_MAX = 160;
export const shortDesc = (s: string) => { const t = String(s ?? '').trim(); return t.length <= WORLD_DESC_MAX ? t : `${t.slice(0, WORLD_DESC_MAX - 1).trimEnd()}…`; };
// a world's picture or sound: always a safe address (it goes into style="" and url('…'))
export const worldFile = (w: WorldDef, file?: string) => { if (!file) return ''; try { return safeUrl(new URL(FLAT.has(w.id) ? flatUrl(file) : file, w.base).href); } catch { return ''; } };
/** An item's picture as an address ('' when it has none: show its icon): a keepsake, shop item, home fixture, reward or
 *  museum upgrade. A shop item that gives a keepsake and has no picture of its own shows the keepsake's. */
export function itemPic(w: WorldDef, it: { pic?: string; keepsake?: string } | null | undefined): string {
    if (!it) return '';
    const pic = typeof it.pic === 'string' && it.pic ? it.pic : it.keepsake ? w.keepsakes?.find(k => k.id === it.keepsake)?.pic : undefined;
    return typeof pic === 'string' ? worldFile(w, pic) : '';
}

// How this world's device, social app and messages work, and how its people write (from the world; its style's
// preset fills them in when missing, see core/presets.ts).
const kinds = (w: WorldDef | null | undefined) => (w ? presetOf(w) : PRESETS.modern).kinds;
export const deviceLook = (w: WorldDef | null | undefined): 'phone' | 'book' => ((w?.features as any)?.deviceLook ?? kinds(w).deviceLook);
export const socialKind = (w: WorldDef | null | undefined): 'feed' | 'board' => ((w?.features as any)?.socialKind ?? kinds(w).socialKind);
export const messageKind = (w: WorldDef | null | undefined): 'texts' | 'letters' => ((w?.features as any)?.messageKind ?? kinds(w).messageKind);
export const aiVoice = (w: WorldDef | null | undefined): string => String((w as any)?.ai?.voice ?? kinds(w).voice);
// A world that cannot be played yet (RPG worlds wait for the next update).
export const worldLocked = (w: WorldDef | null | undefined) => !!w && ((MEDIEVAL_LOCKED && styleOf(w) === 'medieval')
    || (((w.mode ?? 'lifesim') === 'rpg' || (RPG_LOCKED && w.madeFor === 'rpg')) && (RPG_LOCKED || !w.rpg?.classes?.length)));   // an RPG world without its RPG, or a style coming later
// What a locked world is waiting for (its "Soon" badge).
export const lockedFor = (w: WorldDef | null | undefined) => (MEDIEVAL_LOCKED && styleOf(w) === 'medieval' ? 'Medieval' : 'RPG mode');

// A Home made with the creator copied the built-in Home's actions when it was made. When it opens, it gets the ones
// added since (swimming at the pool, washing the car…) and loses built-in ones that no longer exist. Actions you made
// yourself (ids "act_…") are never touched, and a built-in one you removed stays removed (homeSync remembers what
// was already offered). The file is saved again only when something changed.
export async function syncHomeActions(w: WorldDef) {
    if (!isScenario(w)) return;
    try {
        const base = await loadWorld(styleOf(w) === 'medieval' ? 'manor' : 'house');
        const known = new Set<string>();
        for (const id of BUILT_IN) { try { (await loadWorld(id)).actions.forEach(a => known.add(a.id)); } catch { /* missing */ } }
        const offered = new Set<string>(((w as any).homeSync as string[] | undefined) ?? []);
        const before = JSON.stringify(w.actions.map(a => a.id));
        w.actions = w.actions.filter(a => /^act_/.test(a.id) || known.has(a.id));
        const have = new Set(w.actions.map(a => a.id));
        for (const a of base.actions) if (!have.has(a.id) && !offered.has(a.id)) w.actions.push(structuredClone(a));
        const firstTime = !(w as any).homeSync;
        (w as any).homeSync = base.actions.map(a => a.id);
        if (firstTime || JSON.stringify(w.actions.map(a => a.id)) !== before) {
            const copy = structuredClone({ ...w, base: undefined, i18n: undefined });
            void import('../sim/creator.js').then(m => m.saveWorldFile(copy as WorldDef)).catch(() => { /* kept in memory */ });
        }
    } catch { /* the built-in Home could not be read: leave it as it is */ }
}
