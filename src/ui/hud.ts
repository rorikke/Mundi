import { lookPanelHtml } from './chatlook.js';
import { dialogUp } from './attention.js';
import { lex, appRef } from '../core/lexicon.js';
import { fmtClock, is12h } from '../core/fmt.js';
import { safeUrl } from '../core/safe.js';
import { interviewChance, interviewSkill, triedToday } from '../sim/skills.js';
import { skillName, trainedBy } from '../sim/hobbies.js';
import { courseRow } from './courses.js';
import { shopHereRows } from './shopui.js';
import { museumRows } from './museumui.js';
import { payOf, lockedOut, toGetBackIn } from '../sim/bills.js';
// The in-game HUD (the same layout for every style; skins only tint it). Glass panels around the scene:
//   top left    — you: portrait, bar needs (health, energy) and round needs (hunger, thirst, mood, hygiene)
//   top centre  — the clock: time, weekday, weather, part of the day and game day
//   top right   — the menu button, and the map button below it (money is on your card)
//   left        — the people with you in this scene (bond, and how long they stay with you)
//   right       — things to do here (only inside a scene)
//   bottom      — the dialogue box (scene.ts); bottom right: the phone, peeking up when it is closed
import { needWord } from '../sim/life.js';
import { needEffects } from '../sim/needfx.js';
import { tr } from '../core/tr.js';
import { lifeOverlays, lifeAskHtml, soloOf, playAsOn } from './lifeui.js';
import { finalsResultHtml } from './campus.js';
import { swapOf } from '../sim/playas.js';
import { clockWaitHtml, clockWaitBtn, waitGoHtml } from './waitgo.js';
import { game, esc, state, UI, settings, saveSettings, notify, nowAbs, clockMode, onPhone, toast, saveGame, residentsOf } from '../core/store.js';
import { getWorld, activeStatuses, systemOn, type StatusDef, type WorldDef, type ActionDef, deviceLook, offScreenWork, isScenario, HOME_NEEDS, homeNeedsOn } from '../core/world.js';
import { levelChip } from './rpgui.js';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
import type { Save } from '../core/store.js';
import { personaThumb, personaName, thumb, setPrompt } from '../st/bridge.js';
import { personaPickHtml } from './scene.js';
import { outingHtml } from './outing.js';
import { residentsHtml } from './residents.js';
import { guestDialogsHtml } from './guestsui.js';
import { isOuting } from '../sim/places.js';
import { money, actionsHere, canAfford } from '../sim/needs.js';
import { sceneAct } from '../sim/actions.js';
import { sceneActRow } from './sceneact.js';
import { placeOf, playerHomeId } from '../sim/places.js';
import { missingCourses } from '../sim/courses.js';
import { traitsOf, openJobs, offScreen, jobPlace, myJob, trackOf, noShifts } from '../sim/work.js';
import { banHere } from '../sim/caught.js';
import { approachOn, keepToMyself, setKeepToMyself } from '../sim/approach.js';
import { period, weekday, seasonOf, toNextPeriod, hm } from '../sim/time.js';
import { icon } from './icons.js';
import { featureOn } from '../sim/creator.js';
import { ACT } from './reg.js';
import { houseBar } from './house.js';
import { eventPanelHtml, moveCardHtml, stayOf } from './events.js';
const stayHere = (g: Save) => { const s = stayOf(g); return !!s && s.where === g.player.loc && s.where !== 'home:player'; };
import { customActionRow, customModalHtml } from './custom.js';
import { doingHtml } from './doing.js';
import { apptActions, apptReminderHtml, conflictHtml } from './appts.js';
import { social, isWith, withYou, giftable, giveKeepsake, keepsakesOf, giftsForSale, buyKeepsake, giftPrice } from '../sim/social.js';
import { sleepHere, bookedHere, nightPrice, napOffered, napWhy, sleepPlan, wakePlan, checkOut } from '../sim/stays.js';
import type { PlaceSleep } from '../core/world.js';
import { refreshPrompt } from '../sim/prompt.js';
import { bumpHtml } from './bump.js';
import { newPeopleHtml } from './newpeople.js';
import { P as phone, phoneUnread } from './phone.js';
import { facePlanHtml } from './plans.js';
import { relBar, workButton, doorbellHtml } from './relui.js';
import { openNow } from '../sim/daynight.js';
import { lastOrders } from '../sim/closing.js';
import { questsHere, doStep } from '../sim/quests.js';
import { weatherHere, crowdLevel, crowdWord, regionState, regionOf, moodWord, tensionWord } from '../sim/worldstate.js';
import { chanceOf } from '../sim/dice.js';
import { isRpg, sheetOf, focusMax, hpMax } from '../sim/rpg.js';
import { lifeActs, festivalChip, schoolActs } from './lifeplus.js';
import { ventureActs, ventureAskHtml } from './business.js';
import { trainActs, trainOfferHtml } from './trainui.js';
import { decideHtml, nudgeCardHtml } from './threadui.js';
import { factionActs } from './factionsui.js';
import { holdingsActs } from './holdingsui.js';
import { adventureActs } from './adventureui.js';
import { rpgOf } from '../core/rpgdef.js';
import { afterglow, DESIRE } from '../sim/drive.js';
import { toastLogHtml } from './toastlog.js';
import { roomsCard } from './homesui.js';
import { roomNow, sceneHere, elsewhereHere, outOfYourRoom } from '../sim/homerooms.js';
import { SECOND_HOME_ID } from '../sim/housing.js';
import { itemIco } from './itempic.js';
import { takeAskHtml } from './takeui.js';
import { nightTalkAskHtml } from './nighttalk.js';   // (after takeui: everything it imports is loaded by then, no module moves)

/* ---------- you ---------- */

// Health and energy are bars; the other needs are round badges. A world can choose with `hudKind`.
const isBar = (s: StatusDef) => ((s as any).hudKind ? (s as any).hudKind === 'bar' : ['life', 'health', 'energy'].includes(s.id));
const NEED_ICON: Record<string, string> = { life: 'pulse', health: 'pulse', energy: 'bolt', hunger: 'utensils', thirst: 'drop', mood: 'happy', hygiene: 'sparkles', desire: 'flame' };
const needIcon = (s: StatusDef) => (NEED_ICON[s.id] ? icon(NEED_ICON[s.id]) : `<i>${esc(s.icon)}</i>`);

// (adult) Desire at 70 or more: the afterglow (mood drains more slowly), shown on its ring.
const glowOn = (g: Save, w: WorldDef, s: StatusDef) => s.id === DESIRE && afterglow(g, w) > 0;
// A need's tooltip: its word, then what it does to you now (sim/needfx.ts), a line each. Translated here, line by line:
// the page's translator would read the lines as one text, and it doesn't look at `data-word`.
const needTip = (g: Save, w: WorldDef, s: StatusDef, head: string) => [head, ...needEffects(g, w, s)].map(t => tr(t)).join('\n');

function personaCard(g: Save, w: WorldDef) {
    const img = personaThumb();
    const shown = activeStatuses(w, g).filter(s => s.hud);
    const v = (s: StatusDef) => Math.round(g.player.stats[s.id] ?? s.start);
    // the card keeps one size: more bars (or more needs) only make the round badges smaller
    // RPG: the focus (mana, chakra…: the world names it) is a bar too, under health and energy
    const sh = isRpg(w) ? sheetOf(g) : null;
    const fName = rpgOf(w)?.focusName ?? 'Focus';
    const focusBar = sh ? (() => { const fv = Math.round((sh.focus / Math.max(1, focusMax(w, sh))) * 100); return `<div class="mh-bar ${fv <= 20 ? 'is-low' : ''}" data-stat="focus" data-word="${esc(`${sh.focus}/${focusMax(w, sh)}`)}" style="--c:#7b5cff;--v:${fv}">
                <span class="mh-bar-ic">${icon('sparkles')}</span><span class="mh-bar-name">${esc(fName)}</span><span class="mh-bar-track"><i></i></span></div>`; })() : '';
    const bars = shown.filter(isBar).length + (sh ? 1 : 0), rings = shown.length - shown.filter(isBar).length;
    const size = bars >= 3 || rings >= 6 ? 'is-tight' : bars === 2 || rings === 5 ? 'is-snug' : '';
    const bare = !shown.length && !sh;   // nothing to look after (needs off): the money goes under the name
    return `<aside class="mh-persona mh-glass ${size} ${bare ? 'no-needs' : ''}" aria-label="${esc(personaName())}">
        <button class="mh-face" data-act="pa-open" title="${playAsOn() || swapOf(g)?.avatar ? 'Play as…' : 'Your persona'}">${img ? `<img src="${esc(img)}" alt="">` : icon('user')}<i class="mh-face-swap">${icon('users')}</i></button>
        <div class="mh-needs">
            <div class="mh-who"><b>${esc(personaName())}</b>${levelChip()}${isScenario(w) ? '' : `<span class="mu-cash">${esc(money(w, g.player.money))}</span>`}</div>
            ${shown.filter(isBar).map(s => `<div class="mh-bar ${v(s) <= 20 ? 'is-low' : ''}" data-stat="${esc(s.id)}" data-word="${esc(needTip(g, w, s, sh && (s.id === 'life' || s.id === 'health') ? `${sh.hp}/${hpMax(w, sh)} HP` : needWord(s, v(s))))}" style="--c:${esc(s.color)};--v:${v(s)}">
                <span class="mh-bar-ic">${needIcon(s)}</span><span class="mh-bar-name">${esc(s.name)}</span><span class="mh-bar-track"><i></i></span></div>`).join('')}${focusBar}
            <div class="mh-rings">${shown.filter(s => !isBar(s)).map(s => `<div class="mh-ring ${v(s) <= 20 ? 'is-low' : ''} ${glowOn(g, w, s) ? 'is-glow' : ''}" data-stat="${esc(s.id)}" data-word="${esc(needTip(g, w, s, `${s.name}: ${needWord(s, v(s))}`))}" aria-label="${esc(s.name)}" style="--c:${esc(s.color)};--v:${v(s)}">
                <span class="mh-ring-ic">${needIcon(s)}</span><small>${esc(s.name)}</small></div>`).join('')}</div>
        </div></aside>`;
}

/* ---------- the clock ---------- */

export const clock12 = (m: number) => fmtClock(m, false);
export const ampm = (m: number) => (!is12h() ? '' : Math.floor(m / 60) % 24 < 12 ? 'AM' : 'PM');

function clockCard(g: Save, w: WorldDef) {
    const wx = weatherHere(g, w);
    const here = placeOf(g, w, g.player.loc);
    const se = seasonOf(g);
    const room = roomNow(g, w);   // (homerooms) the room you're in, after the home's name
    const where = esc(g.player.loc === playerHomeId ? 'Home' : here?.name ?? '') + (room ? `<span class="mh-bar-room"> › ${esc(room.name)}</span>` : '');
    // how busy it is here, and the mood of the region (the living world)
    const reg = systemOn(w, 'living') && g.player.loc !== playerHomeId ? regionState(g, w, regionOf(g, w, g.player.loc)) : null;
    const shut = reg && !openNow(g, w, g.player.loc);
    const closing = reg && !shut ? lastOrders(g, w) : null;   // last orders: it closes within half an hour
    const crowd = shut ? `<small class="mh-crowd is-closed">${icon('lock')}<span>Closed</span></small>` : closing !== null ? `<small class="mh-crowd is-closed" title="Last orders">${icon('clock')}<span>${esc(`Closes ${fmtClock(closing % 1440)}`)}</span></small>` : reg ? `<small class="mh-crowd" title="${esc(`${cap(crowdWord(crowdLevel(g, w, g.player.loc)))} · Public mood: ${moodWord(reg.mood)} · People are ${tensionWord(reg.tension)}`)}">${icon('users')}<span>${esc(cap(crowdWord(crowdLevel(g, w, g.player.loc))))}</span>${reg.tension >= 50 ? '<i class="mh-tense">!</i>' : ''}</small>` : '';
    // inside a place: one bar across the top (time, day, part of the day, the place, weather and season)
    // (on a phone the clock stays a card beside yours, in a place too)
    if (state.view === 'scene' && !onPhone() && !isScenario(w)) return `<div class="mh-clock mh-glass is-bar" data-act="skip-ask" title="Let time pass" role="button">
        <div class="mh-time"><b data-clock>${clock12(g.minutes)}</b><small data-ampm>${ampm(g.minutes)}</small></div>
        <span class="mh-bar-day"><b data-weekday>${esc(weekday(g.day))}</b><small><span data-period>${esc(period(w, g.minutes).name)}</span> · Day ${g.day}</small></span>
        <span class="mh-bar-place">${icon('pin')}<span class="mh-bar-where"><b>${where}</b>${crowd}${festivalChip(g, w)}</span></span>
        <span class="mh-bar-sky"><span class="mh-weather" title="${esc(wx.name)}">${wx.icon}</span><small class="mh-season" title="Season">${se.name} ${se.icon}</small></span>
    </div>`;
    const home = isScenario(w) ? 'is-home' : '';   // Home: the clock sits at the top left (no card of yours there)
    return `<div class="mh-clock mh-glass ${home}" data-act="skip-ask" title="Let time pass" role="button">
        <div class="mh-clock-top"><div class="mh-time"><b data-clock>${clock12(g.minutes)}</b><small data-ampm>${ampm(g.minutes)}</small></div><span class="mh-sky"><span class="mh-weather" title="${esc(wx.name)}">${wx.icon}</span></span></div>
        <div class="mh-clock-row"><span class="mh-weekday" data-weekday>${esc(weekday(g.day))}</span><small class="mh-season" title="Season">${se.name} ${se.icon}</small></div>
        <div class="mh-clock-strip"><span data-period>${esc(period(w, g.minutes).name)}</span><span>Day ${g.day}</span></div>
        ${isScenario(w) && homeNeedsOn(g) ? clockNeeds(g, w) : ''}
    </div>
    <div class="mh-where ${home}" ${state.view === 'scene' ? '' : `data-act="to-scene" title="Back to the scene" role="button"`}>${icon('pin')}<span>${where}</span>${crowd}${festivalChip(g, w)}</div>`;
}

// Clicking the clock: let time pass (to the next part of the day), or until it's time to leave for the next thing
// you're going to (ui/waitgo.ts), after asking.
export const SKIP = { ask: false };
function skipAskHtml(g: Save, w: WorldDef) {
    if (!SKIP.ask) return '';
    const next = period(w, (g.minutes + toNextPeriod(w, g.minutes)) % 1440).name;
    return `<div class="mu-dlg-veil" data-act="skip-no"></div><div class="mu-panel mu-dlg mu-glassdlg mu-outback" role="dialog"><h3>Let time pass?</h3>
        <p class="mu-muted">Until the ${esc(next.toLowerCase())}.</p>${clockWaitHtml(g, w)}
        <div class="mu-row mu-dlg-btns"><button data-act="skip-no">Not now</button>${clockWaitBtn(g, w)}<button class="mu-primary" data-act="skip-yes">${icon('skip')}<span>Let time pass</span></button></div></div>`;
}

/* ---------- wallet, menu, map ---------- */

let menuOpen = false;
let lookOpen = false;
// Hide the interface, as in a visual novel: only the place and the people in it stay on screen until a click or a key
// brings the rest back. Only in a scene; leaving the scene shows the interface again.
let bare = false;
export function uiBare(): boolean { if (state.view !== 'scene') bare = false; return bare; }
export function showUi(): boolean { if (!bare) return false; bare = false; notify(); return true; }
// (on a phone the top row has no room for it, so it's in the menu)
const bareBtn = () => state.view === 'scene' && !onPhone() ? `<button class="mh-menu mh-glass mh-barebtn" data-act="hud-bare" title="${bare ? 'Show the interface' : 'Hide the interface'}" aria-pressed="${bare}">${icon(bare ? 'eye' : 'eyeOff')}</button>` : '';
function corner(g: Save, w: WorldDef) {
    return `<div class="mh-corner">
        <button class="mh-menu mh-glass ${menuOpen ? 'is-on' : ''}" data-act="hud-menu" title="Menu">${icon('menu')}</button>
        ${g.player.job && featureOn(w, 'jobs') && myJob(g, w) && !offScreen(w, myJob(g, w)) && !noShifts(g, w) && g.player.loc !== jobPlace(g, myJob(g, w)!) ? `<button class="mh-mapbtn mh-glass" data-act="go-work" title="Go to work">${icon('briefcase')}<span>Work</span></button>` : ''}
        ${isScenario(w) && isOuting(g.player.loc) ? `<button class="mh-mapbtn mh-glass" data-act="out-move" title="Go on to another place">${icon('map')}<span>Go somewhere else</span></button><button class="mh-mapbtn mh-glass" data-act="out-back" title="Go back home">${icon('home')}<span>Back home</span></button>` : state.view === 'scene' ? `<button class="mh-mapbtn mh-glass" data-act="to-map" title="${state.generating ? 'Wait until they finish speaking' : 'Map'}" ${state.generating ? 'aria-disabled="true"' : ''}>${icon(isScenario(w) ? 'home' : 'map')}<span>${isScenario(w) ? 'Rooms' : 'Map'}</span></button>${isScenario(w) && exitRoom(g, w) ? `<button class="mh-mapbtn mh-glass" data-act="out-open" title="Leave the house for a while">${icon('map')}<span>Go out</span></button>` : ''}` : `<button class="mh-mapbtn mh-glass" data-act="go-home" title="${isScenario(w) ? 'Go to my room' : 'Go home'}">${icon('home')}<span>${isScenario(w) ? 'My room' : 'Home'}</span></button>${isScenario(w) ? `<button class="mh-mapbtn mh-glass" data-act="out-open" title="Leave the house for a while">${icon('map')}<span>Go out</span></button>` : ''}`}
        ${bareBtn()}
        ${menuOpen ? `<nav class="mh-menu-pop mh-glass">
            <button data-act="open-world">${icon('globe')}<span>${isScenario(w) ? 'This Home' : 'This world'}</span></button>
            ${clockMode(g) === 'live' ? `<button data-act="speed">${icon('pause')}<span>Clock speed: ${g.speed ? `×${g.speed / 60}` : 'paused'}</span></button>` : ''}
            ${!isScenario(w) && g.player.loc !== playerHomeId ? `<button data-act="go-home">${icon('home')}<span>Go home</span></button>` : ''}
            ${isScenario(w) && isOuting(g.player.loc) ? `<button data-act="out-bg-open">${icon('image')}<span>Background</span></button>` : ''}
            ${isScenario(w) ? `<button data-act="res-open">${icon('users')}<span>Who lives here</span></button>` : ''}
            ${isScenario(w) ? `<button data-act="sc-open" data-v="persona"><span class="mh-drawer-mew"><img class="mh-drawer-me" src="${esc(personaThumb())}" alt=""></span><span>Your persona<small data-notr>${esc(personaName())}</small></span></button>` : ''}
            ${state.view === 'scene' && onPhone() ? `<button data-act="hud-bare">${icon('eyeOff')}<span>Hide the interface</span></button>` : ''}
            <button data-act="log-open">${icon('bell')}<span>Log</span></button>
            <button data-act="hud-look">${icon('palette')}<span>Chat look</span></button>
            <button data-act="open-settings">${icon('gear')}<span>Settings</span></button>
            <button data-act="to-menu" data-sfx="back">${icon('back')}<span>Main menu</span></button></nav>` : ''}
        ${lookOpen ? `<div class="mh-lookpop mh-glass" data-keep="look"><header><b>Chat look</b><button class="mu-ibtn mu-ghost" data-act="hud-look">${icon('x')}</button></header>${lookPanelHtml()}</div>` : ''}
    </div>`;
}

/* ---------- people with you ---------- */

// Their page in People is open on the phone (a face in Here or With you opens it).
const pageOpen = (avatar: string) => phone.open && phone.app === 'person' && phone.who === avatar;

// Your party: the people who came along with you (in the scene and on the map). Who is simply in this place is
// shown at the top ("Here").
function peopleColumn(g: Save, w: WorldDef) {
    const list = residentsOf(g).filter(r => isWith(g, r.avatar));
    if (!list.length) return '';
    const now = nowAbs(g);
    return `<aside class="mh-people mh-glass" aria-label="With you">${list.map(r => {
        const c = social(g).with.find(x => x.avatar === r.avatar);
        const left = c && !isScenario(w) ? Math.max(0, Math.min(100, ((c.until - now) / 240) * 100)) : null;   // Home: no timer
        return `<button class="mh-person ${pageOpen(r.avatar) ? 'is-on' : ''} ${c ? 'is-with' : ''} ${soloOf(g) === r.avatar ? 'is-solo' : ''}" data-act="pc-open" data-who="${esc(r.avatar)}" title="${esc(r.met ? r.name : 'Someone')}">
            <img src="${esc(thumb(r.avatar))}" alt=""><b data-notr>${esc(r.met ? r.name : '?')}</b>
            <span class="mh-mini-rel">${relBar(r.avatar, false)}</span>
            ${left !== null ? `<span class="mh-mini-time" title="${esc(timeLeftText(c!.until - now))}">${icon('clock')}<span class="mh-mini is-time"><i style="width:${left}%"></i></span></span>` : ''}</button>`;
    }).join('')}</aside>`;
}
// The clock bar's tooltip. Parties and trips keep people with you until they end (their timers run a day or more),
// so a countdown there would only confuse.
function timeLeftText(mins: number): string {
    if (mins > 16 * 60) return 'Time together: until you part.';
    const m = Math.max(1, Math.round(mins)), h = Math.floor(m / 60), rest = m % 60;
    const left = h ? (rest ? `${h} h ${rest} min` : `${h} h`) : `${m} min`;
    return `Time left together: about ${left}. When it runs out, they have to go.`;
}

// Who is in this place (not in your party): their pictures under the place's name; a click opens their page in People.
function hereBar(g: Save, w: WorldDef) {
    if (state.view !== 'scene') return '';
    const list = sceneHere(g, w);   // everyone in the place (in your room, at a home with rooms), the people who came with you too
    const bell = doorbellHtml(g, w);   // (plans) someone come to stay is at the door
    if (!list.length) return bell;
    const mine = new Set(withYou(g, w));   // (marked: who is with you now, sim/social.ts; the others are only around)
    return `<nav class="mh-here mh-glass" aria-label="Who is here"><small>Here</small>${list.map(r => `<button class="mh-here-p ${pageOpen(r.avatar) ? 'is-on' : ''} ${soloOf(g) === r.avatar ? 'is-solo' : ''} ${isWith(g, r.avatar) || mine.has(r.avatar) ? 'is-with' : ''}" data-act="pc-open" data-who="${esc(r.avatar)}" title="${esc(r.met ? r.name : 'Someone')}"><img src="${esc(thumb(r.avatar))}" alt=""><b data-notr>${esc(r.met ? r.name : '?')}</b></button>`).join('')}</nav>${bell}`;
}

/* ---------- things to do (inside a scene) ---------- */

function actsColumn(g: Save, w: WorldDef) {
    if (state.view !== 'scene') return '';
    const going = sceneAct(g)?.a.id;   // (E14.6) an action going on in the scene has its own row
    const acts = actionsHere(g, w).filter(a => a.id !== going);
    const mates = acts.some(a => a.together) ? withYou(g, w) : [];
    const jobsOn = featureOn(w, 'jobs');
    const jobs = jobsOn && !g.player.job && !offScreenWork(w) ? openJobs(g, w).filter(o => o.place === g.player.loc).map(o => trackOf(g, o)) : [];   // a scenario: apply on the phone; on your track
    const atHome = g.player.loc === playerHomeId;
    const bed = !outOfYourRoom(g, w);   // (homerooms) you sleep and nap in your own room, not the kitchen
    const ban = banHere(g);   // (adult) caught here: what's private, risky or paid for is left out, and this says why
    const rows = [
        ...(ban ? [`<div class="mh-act mh-glass is-warn mh-ban" role="note"><i>${icon('lock')}</i><b>${esc(ban.text)}</b><small>${esc(ban.days === 1 ? '1 more day' : `${ban.days} more days`)}</small></div>`] : []),
        sceneActRow(g, w),
        roomsCard(g, w),   // (homerooms, housing) where you can walk inside the home: one row, first
        keepRow(g, w),
        ...apptActions(g, w),
        lifeActs(g, w) + trainActs(g, w),   // (one row: the count above counts rows)
        schoolActs(g, w),
        factionActs(g, w),
        holdingsActs(g, w),
        ventureActs(g, w),
        adventureActs(g, w),
        ...questsHere(g).map(q => `<button class="mh-act is-quest mh-glass" data-act="quest-step" data-id="${esc(q.id)}"><i>📜</i><b>${esc(q.steps[q.step].what)}</b><small>${esc(q.title)}</small></button>`),
        ...(jobsOn ? [workButton(g, w)] : []),
        ...jobs.map(o => `<button class="mh-act mh-glass" data-act="apply" data-id="${esc(o.id)}" ${missingCourses(g, w, o).length || triedToday(g, o.id, o, traitsOf(g)) || !interviewChance(g, o, traitsOf(g)) ? 'aria-disabled="true"' : ''}><i>${icon('briefcase')}</i><b>Apply: ${esc(o.name)}</b><small>${missingCourses(g, w, o).length ? `${lex(w, 'needsCourse')}: ${esc(missingCourses(g, w, o).join(', '))}` : `${money(w, payOf(g, o.ranks[0].pay))}/h · ${interviewChance(g, o, traitsOf(g)) ? `interview 🎲 ${interviewChance(g, o, traitsOf(g))}%` : 'out of your reach for now'}${(() => { const s = interviewSkill(g, o); return s ? ` · ${esc(skillName(w, s.id))} ${s.level} helps` : ''; })()}`}</small></button>`),
        ...(atHome && lockedOut(g) ? [`<button class="mh-act mh-glass is-warn" data-act="ph-open-bills"><i>${icon('home')}</i><b>${lex(w, 'lockedOutShort')}</b><small>${lex(w, 'lockedOutHint', appRef(w, 'homes'), money(w, toGetBackIn(g, w, 'rent')))}</small></button>`] : []),
        ...(bed && ((atHome && !lockedOut(g)) || g.player.loc === SECOND_HOME_ID || stayHere(g)) ? [`<button class="mh-act mh-glass" data-act="sleep"><i>${icon('moon')}</i><b>${sleepTitle(g, w, null)}</b><small>${atHome || g.player.loc === SECOND_HOME_ID ? 'Rest' : 'Staying the night here'} · ${wakeText(g, w, null)}</small></button>`] : []),
        ...(bed && ((atHome && !lockedOut(g)) || g.player.loc === SECOND_HOME_ID) && napOffered(g, w) ? [napRow(g, w)] : []),
        ...innRows(g, w, atHome),
        ...acts.map(a => `<button class="mh-act mh-glass ${a.outing ? 'is-outing' : ''}" data-act="do" data-id="${esc(a.id)}" ${canAfford(g, a) ? '' : 'aria-disabled="true" title="Not enough money"'}><i>${a.icon ?? ''}</i><b>${esc(a.label)}</b><small>${isScenario(w) ? '' : `${a.cost < 0 ? `+${money(w, -a.cost)}` : a.cost ? money(w, a.cost) : 'Free'} · `}${a.minutes} min${a.roll && !isScenario(w) ? ` · 🎲 ${chanceOf(g, a)}% chance` : ''}${trainedSkill(w, a)}${a.together && mates.length ? ` · with <span data-notr>${esc(mates.map(m => g.cast[m]?.name ?? '').join(', '))}</span>` : ''}</small></button>`),
        ...shopHereRows(g, w),
        ...museumRows(g, w),
        ...buyRows(g, w),
        ...giftRows(g, w),
    ];
    { const cr = courseRow(g, w); if (cr) rows.splice(rows.length, 0, cr); }
    if (settings().customAction) rows.push(customActionRow());   // an action you name yourself (Settings → Game)
    const open = actsOpen(), html = rows.join('');
    return `<aside class="mh-acts ${open ? '' : 'is-closed'}" aria-label="Things to do">
        <button class="mh-acts-head mh-glass" data-act="dock-toggle">${icon(open ? 'up' : 'down')}<span>Things to do</span>${onPhone() ? `<em>${shownRows(html)}</em>` : ''}</button>
        ${open ? `<div class="mh-acts-list" data-keep="dock">${html}</div>` : ''}</aside>`;
}

// The day's nap at home (sim/stays.ts): shown while one is allowed, greyed out when you aren't tired.
function napRow(g: Save, w: WorldDef): string {
    const why = napWhy(g, w);
    return `<button class="mh-act mh-glass" data-act="nap" ${why ? `aria-disabled="true" title="${esc(why)}"` : ''}><i>${icon('moon')}</i><b>Take a nap</b><small>${why ? 'Not tired enough' : '90 min · once a day'}</small></button>`;
}

// The rows a player sees: a slot with nothing to offer is empty and one slot may hold several rows, so the list's
// length isn't the count; a gift's sub-rows (shown while its list is unfolded) belong to the row above them.
function shownRows(html: string): number {
    return (html.match(/class="mh-act [^"]*"/g) ?? []).filter(c => !/\bis-sub\b/.test(c)).length;
}

// "Keep to myself": the people here rarely come over while you get things done (sim/approach.ts). Shown when someone
// is here, or (homerooms) someone awake is elsewhere in the house and could come to find you, or while it's on wherever
// you are.
function keepRow(g: Save, w: WorldDef): string {
    if (!approachOn(w)) return '';
    const on = keepToMyself(g), house = !sceneHere(g, w).length && elsewhereHere(g, w).some(x => !x.asleep);
    if (!on && !sceneHere(g, w).length && !house) return '';
    const small = house ? (on ? 'On · only friends come to find you, and rarely' : 'Off · housemates may come to find you') : on ? 'On · only friends come over, and rarely' : 'Off · people here may come over';
    return `<button class="mh-act mh-glass mh-keep ${on ? 'is-on' : ''}" data-act="keep-toggle" aria-pressed="${on}"><i>${icon(on ? 'lock' : 'users')}</i><b>Keep to myself</b><small>${small}</small></button>`;
}

// When the night (sim/stays.ts's `wakePlan`) wakes you, for what when it's early, and for how long: "Wake at 14:30 ·
// 7 h 30 min", "Wake at 9:35 for class · 4 h 35 min" (whole sentences, so each is translated whole).
function wakeText(g: Save, w: WorldDef, inn: PlaceSleep | null): string {
    const { mins, due } = wakePlan(g, w, inn), h = Math.floor(mins / 60), m = mins % 60, at = hm(g.minutes + mins);
    const when = due?.what === 'work' ? `Wake at ${at} for work` : due?.what === 'class' ? `Wake at ${at} for class` : due?.what === 'event' ? `Wake at ${at} for the event` : `Wake at ${at}`;
    return `${when} · ${h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`}`;
}
// "Sleep until morning" when the night ends at the usual hour or the check-out, "Sleep" when it ends when you're rested.
const sleepTitle = (g: Save, w: WorldDef, inn: PlaceSleep | null) => {
    const at = (g.minutes + sleepPlan(g, w, inn)) % 1440;
    return at === w.sleep.until || (inn && at === checkOut(w, inn)) ? 'Sleep until morning' : 'Sleep';
};

// (E6) A place you can sleep at: book the night (when it includes things to do first) and sleep in your room.
const REST_WORD: Record<string, string> = { poor: 'Poor rest', fair: 'Fair rest', good: 'Good rest', great: 'Great rest' };
function innRows(g: Save, w: WorldDef, atHome: boolean): string[] {
    const inn = !atHome && !stayHere(g) ? sleepHere(g, w) : null;
    if (!inn) return [];
    const booked = bookedHere(g, w), price = nightPrice(g, inn, w), poor = !booked && g.player.money < price;
    const cost = price ? money(w, price) : 'Free';
    return [
        ...(!booked && inn.includes?.length ? [`<button class="mh-act mh-glass" data-act="book-night" ${poor ? 'aria-disabled="true" title="Not enough money"' : ''}><i>🛎️</i><b>Book the night</b><small>${cost} · what the night includes is free</small></button>`] : []),
        `<button class="mh-act mh-glass" data-act="sleep" ${poor ? 'aria-disabled="true" title="Not enough money"' : ''}><i>${icon('moon')}</i><b>${booked ? sleepTitle(g, w, inn) : 'Sleep here'}</b><small>${booked ? 'Your night is booked' : cost} · ${REST_WORD[inn.rest] ?? REST_WORD.fair} · ${wakeText(g, w, inn)}</small></button>`,
    ];
}
// (E35) Keepsakes you can give to someone you know who is here (one row; open it to pick what and to whom).
let giveOpen = false;
function giftRows(g: Save, w: WorldDef): string[] {
    const have = giftable(g, w), people = sceneHere(g, w).filter(r => r.met);
    if (!have.length || !people.length) return [];
    return [`<button class="mh-act mh-glass" data-act="give-open"><i>🎁</i><b>Give a keepsake</b><small>${have.length} to give</small></button>`,
        ...(giveOpen ? have.flatMap(k => people.map(r => `<button class="mh-act mh-glass is-sub" data-act="give" data-id="${esc(k.id)}" data-who="${esc(r.avatar)}">${itemIco(w, k)}<b><span data-notr>${esc(k.name)}</span> → <span data-notr>${esc(r.name)}</span></b><small>× ${esc(String(keepsakesOf(g)[k.id] ?? 0))}</small></button>`)) : [])];
}
// Gifts sold here (a keepsake's `at` and `price`): one row; open it to see them with their prices.
let buyOpen = false;
function buyRows(g: Save, w: WorldDef): string[] {
    const list = giftsForSale(g, w);
    if (!list.length) return [];
    return [`<button class="mh-act mh-glass" data-act="buy-open"><i>🛍️</i><b>Buy a gift</b><small>${list.length} for sale</small></button>`,
        ...(buyOpen ? list.map(k => { const poor = g.player.money < giftPrice(g, w, k); return `<button class="mh-act mh-glass is-sub" data-act="buy-gift" data-id="${esc(k.id)}" ${poor ? 'aria-disabled="true" title="Not enough money"' : ''}>${itemIco(w, k)}<b data-notr>${esc(k.name)}</b><small>${esc(money(w, giftPrice(g, w, k)))}${k.desc ? ` · <span data-notr>${esc(k.desc)}</span>` : ''}</small></button>`; }) : [])];
}
Object.assign(ACT, {
    'buy-open': () => { buyOpen = !buyOpen; notify(); },
    'buy-gift': (el) => {
        const g = game(); const w = g && getWorld(g.world); if (!g || !w) return;
        const r = buyKeepsake(g, w, el.dataset.id!);
        toast(r.text, r.ok ? 'success' : 'info');
        if (r.ok) saveGame();
        notify();
    },
    'give-open': () => { giveOpen = !giveOpen; notify(); },
    give: (el) => {
        const g = game(); const w = g && getWorld(g.world); if (!g || !w) return;
        const r = giveKeepsake(g, w, el.dataset.id!, el.dataset.who!);
        giveOpen = false;
        if (r.text) toast(r.text, r.ok && !r.back && r.first && (r.fit === 'loves' || r.fit === 'fits') ? 'success' : 'info');
        if (r.ok && r.ai && state.view === 'scene') setPrompt('mundi_roll', r.ai);
        if (r.ok) { saveGame(); refreshPrompt(); }
        notify();
    },
});

// The skill an action trains, on its button, so you can find practice by looking around.
const trainedSkill = (w: WorldDef, a: ActionDef) => { const k = trainedBy(w, a); return k ? ` · ${esc(k.icon ?? '⭐')} ${esc(k.name)}` : ''; };

// On a phone the list is a sheet over the scene: closed until you open it, and it closes again after a choice.
let actsPhone = false;
const actsOpen = () => (onPhone() ? actsPhone : (UI() as any).actsOpen !== false);

/* ---------- the phone (or the journal), closed ---------- */

function phoneButton(w: WorldDef) {
    if (!w.features?.phone || phone.open) return '';
    const n = phoneUnread();
    if (deviceLook(w) === 'book') return `<button class="mh-bookbtn mh-glass" data-act="phone" title="${esc(w.features.device ?? 'Journal')}">${icon('book')}${n ? `<em>${n}</em>` : ''}</button>`;
    // the phone as it looks open, peeking up: no frame, the time in its status bar, your wallpaper, frosted icons
    // (in the left corner when the phone was moved to the left, so it opens where it closed)
    const g = game(), bg = String((settings() as any).phoneBg ?? ''), left = !!(settings() as any).phoneLeft;
    return `<button class="mh-peek ${bg ? 'has-bg' : ''} ${left ? 'is-left' : ''}" data-act="phone" title="${esc(w.features.device ?? 'Phone')}" style="${bg ? `--ph-bg:url(&quot;${esc(safeUrl(bg))}&quot;)` : ''}"><span class="mh-peek-ic">${icon('phone')}</span><span class="mh-peek-screen">
        <b class="mh-peek-bar">${g ? esc(fmtClock(g.minutes % 1440)) : ''}</b>
        <i style="--c:#34c759">${icon('chat')}</i><i style="--c:#ff9f0a">${icon('users')}</i><i style="--c:#0a84ff">${icon('briefcase')}</i>
        <i style="--c:#5e5ce6">${icon('wallet')}</i><i style="--c:#ff9500">${icon('calendar')}</i><i style="--c:#ff4f6d">${icon('flame')}</i></span>${n ? `<em>${n}</em>` : ''}</button>`;
}

// The cards that come to you and wait for an answer all sit in one place under the top bar, so only one shows at a
// time; the others wait their turn. A plan coming up goes first (it can't wait), then a storyline's deciding card, what
// is happening here, a fan who recognized you or the talk about your work (adult industry), then the talk about your night work (the
// night bars: its own source, after the AV card so the two never show at once), a text waiting for your
// answer (a storyline's last chance), and a chance meeting last (it stays until you answer it or leave).
// (one at a time, and none while a dialog has the screen: ui/attention.ts)
const askCard = (g: Save, w: WorldDef) => dialogUp() ? '' : apptReminderHtml(g, w) || decideHtml(g, w) || lifeAskHtml(g, w) || takeAskHtml(g, w) || nightTalkAskHtml(g, w) || ventureAskHtml(g, w) || trainOfferHtml(g, w) || nudgeCardHtml(g, w) || bumpHtml() || newPeopleHtml();

// (adult) Someone making the move: their card stands in for the event's panel until you answer.
export function hudHtml() {
    const g = game(); const w = g && getWorld(g.world);
    if (!g || !w) return '';
    // Home: no card of your own (no money, no needs); your persona is in the menu, as in a chat
    return `${isScenario(w) ? '' : personaCard(g, w)}${houseBar(g, w)}${clockCard(g, w)}${corner(g, w)}${(dialogUp() ? '' : moveCardHtml(g, w)) || eventPanelHtml(g, w)}${hereBar(g, w)}${peopleColumn(g, w)}${actsColumn(g, w)}${phoneButton(w)}${askCard(g, w)}${conflictHtml(g, w)}${facePlanHtml()}${customModalHtml()}${finalsResultHtml(g, w)}${skipAskHtml(g, w)}${waitGoHtml()}${personaPickHtml()}${isScenario(w) ? `${outingHtml()}${residentsHtml()}${guestDialogsHtml()}` : ''}${doingHtml()}${lifeOverlays()}${toastLogHtml()}${uiBare() ? '<div class="mh-bare-veil" data-act="hud-bare" title="Show the interface"></div>' : ''}`;
}

Object.assign(ACT, {
    'quest-step': (el) => {
        const g = game(); const w = g && getWorld(g.world); if (!g || !w) return;
        const r = doStep(g, w, el.dataset.id!); if (!r) return;
        if (r.check) setPrompt('mundi_roll', `[Rules — a ${r.check.skill} check for a quest: d20 ${r.check.d20} ${r.check.bonus >= 0 ? '+' : '−'} ${Math.abs(r.check.bonus)} = ${r.check.total} vs DC ${r.check.dc}: ${r.check.grade.replace('-', ' ')}. Narrate {{user}} ${r.check.grade.includes('success') ? 'succeeding' : 'failing'} at it.]`, 0);
        toast(r.text, r.done ? 'success' : r.fight ? 'warn' : 'info'); r.msgs.forEach(m => toast(m, 'success'));
        saveGame(); notify();
    },
});
Object.assign(ACT, {
    'keep-toggle': () => {
        const g = game(); if (!g) return;
        setKeepToMyself(g, !keepToMyself(g));
        toast(keepToMyself(g) ? 'You keep to yourself: people rarely come over.' : 'People here may come over to you again.', 'info');
        saveGame(); refreshPrompt(); notify();
    },
    'dock-toggle': () => { if (onPhone()) { actsPhone = !actsPhone; notify(); return; } (UI() as any).actsOpen = (UI() as any).actsOpen === false; saveSettings(); notify(); },
    'hud-bare': () => { bare = !bare; menuOpen = lookOpen = false; notify(); },
    'hud-menu': () => { menuOpen = !menuOpen; lookOpen = false; notify(); },   // the menu replaces Chat look
    'hud-look': () => { lookOpen = !lookOpen; notify(); },
    'skip-ask': () => { if (state.generating) { toast('Wait until they finish speaking.', 'info'); return; } SKIP.ask = true; notify(); },
    'skip-no': () => { SKIP.ask = false; notify(); },
    'skip-yes': async () => { SKIP.ask = false; notify(); await ACT.skip?.(document.body, undefined as any); },
});
// the menu closes after a choice in it, or a click anywhere else
document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (actsPhone && onPhone() && !t.closest?.('.mh-acts-head') && (t.closest?.('.mh-acts-list button') || !t.closest?.('.mh-acts'))) { actsPhone = false; setTimeout(notify, 0); }
    if (!menuOpen) return;
    if ((e.target as HTMLElement).closest?.('[data-act="hud-menu"]')) return;
    menuOpen = false;
    setTimeout(notify, 0);
}, true);

// Home: the garage and the front door are where you leave the house from (Go out there too, not only on the plan).
function exitRoom(g: Save, w: WorldDef): boolean {
    const p = placeOf(g, w, g.player.loc);
    return !!p && !p.link && /garage|garagem|garaje|entrance|entry|front ?yard|foyer|porch|vestib|entrada|recibidor/i.test(`${p.id} ${p.name}`);
}

// Home with needs on: their icons under the clock, each a ring that empties as it drops (the word on hover).
function clockNeeds(g: Save, w: WorldDef): string {
    const list = activeStatuses(w, g).filter(s => HOME_NEEDS.includes(s.id));
    return `<div class="mh-clock-needs" data-act="needs-info">${list.map(s => { const v = Math.round(g.player.stats[s.id] ?? s.start); return `<span class="mh-cneed ${v <= 20 ? 'is-low' : ''}" title="${esc(needTip(g, w, s, `${s.name}: ${needWord(s, v)}`))}" style="--c:${esc(s.color)};--v:${Math.max(0, Math.min(100, v))}">${needIcon(s)}</span>`; }).join('')}</div>`;
}
Object.assign(ACT, { 'needs-info': () => { /* (the needs under the clock: a tap does not let time pass) */ } });
