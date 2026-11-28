// Courses (a window in the middle of the screen, like Help) and the phone's Profile app: what you know, the courses
// you took, your life goals and your career, like a professional profile page.
import { hobbiesHtml } from './cityui.js';
import { trainingHtml } from './trainui.js';
import { lex, appRef } from '../core/lexicon.js';
import { esc, game, notify, saveGame, toast, adultOn, type Save } from '../core/store.js';
import { getWorld, systemOn, type WorldDef, type Course } from '../core/world.js';
import { personaName, personaThumb } from '../st/bridge.js';
import { money } from '../sim/needs.js';
import { priceOf } from '../sim/bills.js';
import { weekday } from '../sim/time.js';
import { skillName } from '../sim/hobbies.js';
import { freeOf, capOf, offeredOf, courseOf, learning, enroll, dropCourse, payDue, canStudyHere, ownCourses, ownCount, stateOf, planFor, needsText, perSeason, extraWhileTwo, clashCount, aidText, scheduleWords, whereWords, windowText, classWindow, courseWarnings, classWord, courseGains, type CourseState } from '../sim/courses.js';
import { nudgesFor, aheadCourse } from '../sim/coursenudge.js';
import { countOf } from '../sim/skills.js';
import { jobDef, rankOf, careerOf } from '../sim/work.js';
import { isAdultTrait } from '../sim/traits.js';
import { yourLikes, yourNotInto, setYourLikes } from '../sim/private.js';
import { refreshPrompt } from '../sim/prompt.js';
import { lifeOf } from '../sim/life.js';
import { goalsState } from '../sim/goals.js';
import { perksListHtml } from './goalsui.js';
import { icon } from './icons.js';
import { ACT, INPUT } from './reg.js';

const CS = { open: false, area: '', drop: '' };
export const openCourses = () => { CS.open = true; CS.drop = ''; notify(); };

// "Things to do": take a course, or how the ones you take are going (the study buttons are in the list).
export function courseRow(g: Save, w: WorldDef): string {
    const mine = ownCourses(g, w);
    if (!offeredOf(w, g).length && !mine.length) return '';
    if (!canStudyHere(g, w) && !mine.some(c => c.at === g.player.loc)) return '';
    if (mine.length) {
        const lines = mine.map(c => { const s = stateOf(g, w, c)!; return `<span data-notr>${esc(c.name)}</span>: class ${s.attended} of ${s.of}${s.studied ? ' · studied today' : ''}${s.paused ? ' · on hold' : ''}`; });
        return `<button class="mh-act mh-glass ${courseWarnings(g, w).length ? 'is-warn' : ''}" data-act="course-open"><i>${esc(mine[0].icon || '🎓')}</i><b>${lex(w, 'courses')} · ${mine.length} of 2</b><small>${lines.join(' · ')}</small></button>`;
    }
    return `<button class="mh-act mh-glass" data-act="course-open"><i>🎓</i><b>${lex(w, 'takeCourse')}</b><small>Learn a skill over a few weeks</small></button>`;
}

// A day as words: today, tomorrow, or the weekday.
const dayWords = (g: Save, d: number) => (d === g.day ? 'today' : d === g.day + 1 ? 'tomorrow' : `${weekday(d)} (in ${d - g.day} days)`);
// A course's skills as your levels would change ("Japanese 5 → 6"): a skill it wouldn't raise is shown dim. A finished
// course shows what it taught ("Japanese 4").
const skillChips = (g: Save, w: WorldDef, c: Course, done = false) => done
    ? Object.entries(c.skills ?? {}).map(([id, n]) => `<span class="mu-chip">${esc(skillName(w, id))} ${esc(String(n))}</span>`).join('')
    : courseGains(g, c).map(x => `<span class="mu-chip ${x.to > x.from ? 'is-on' : ''}">${esc(skillName(w, x.id))} ${esc(String(x.from))} → ${esc(String(x.to))}</span>`).join('');
const pctOf = (s: CourseState) => Math.max(0, Math.min(100, Math.round((s.credit / s.n) * 100)));
const warnOf = (g: Save, w: WorldDef, c: Course, s: CourseState) => (s.warn ? courseWarnings(g, w).find(t => t.startsWith(`${c.name}:`)) ?? '' : '');

// One course you are taking: where it stands, what is next, what missing classes would cost.
function takingCard(g: Save, w: WorldDef, c: Course, s: CourseState): string {
    const l = learning(g), a = l.aid[c.id];
    const win = s.next !== null ? classWindow(g, w, c, s.next) : null;
    const warn = warnOf(g, w, c, s);
    return `<article class="mu-course is-on">
        <header><i>${esc(c.icon)}</i><span><b>${esc(c.name)}</b><small>${esc(c.area)} · class ${esc(String(s.attended))} of ${esc(String(s.of))}${s.toGo ? ` · about ${esc(String(s.toGo))} to go` : ''}</small></span></header>
        <span class="mu-bond"><i style="width:${pctOf(s)}%"></i></span>
        ${c.skills && Object.keys(c.skills).length ? `<div class="mu-chips">${skillChips(g, w, c)}</div>` : ''}
        <small>${s.sched ? `${s.next !== null ? `Next class: ${esc(dayWords(g, s.next))}${win ? `, ${esc(windowText(win))}` : ''}.` : 'No class coming up.'} ${esc(scheduleWords(c))}` : `Five classes a week, any days, one a day (${esc(whereWords(g, w, c))}).`}</small>
        <small>Missed ${esc(String(s.missed))}${s.behind ? ` (and ${esc(String(s.behind))} more that won't fit in the ${esc(String(s.daysLeft))} days left)` : ''}: ${esc(String(s.freeLeft))} free left · make-up classes ${esc(String(s.makeups))} of ${esc(String(s.cap))}</small>
        ${warn ? `<small class="mu-bad">${esc(warn)}</small>` : ''}
        ${s.paused ? `<small class="mu-bad">On hold: ${esc(money(w, s.due))} is unpaid. ${g.player.money >= s.due ? '' : 'Earn it first.'}</small><button class="mu-primary" data-act="course-pay" data-id="${esc(c.id)}" ${g.player.money >= s.due ? '' : 'aria-disabled="true"'}>Pay ${esc(money(w, s.due))}</button>` : ''}
        ${ownCount(g, w) > 1 ? `<small class="mu-muted">While you take two, each class counts ${esc(String(Math.round(s.worth * 100) / 100))}${s.extra ? ` (+${esc(classWord(s.extra))})` : ''}.</small>` : ''}
        ${a ? `<small class="mu-good">${esc(a.name)}: ${esc(String(Math.round(a.share * 100)))}% ${a.pays === 'finish' ? 'back at the end' : 'paid for you'}${a.stay ? ', and you stay a season after' : ''}.</small>` : ''}
        ${CS.drop === c.id ? `<small class="mu-bad">Drop it? What you paid is gone. Enroll again within a year and half your classes count (once).</small><div class="mu-row"><button class="mu-danger" data-act="course-drop" data-id="${esc(c.id)}">Yes, drop it</button><button class="mu-ghost" data-act="course-keep">Keep it</button></div>`
            : `<button class="mu-ghost" data-act="course-ask-drop" data-id="${esc(c.id)}">Drop it</button>`}
    </article>`;
}

export function coursesHtml(): string {
    const g = game(); const w = g && getWorld(g.world);
    if (!CS.open || !g || !w) return '';
    const l = learning(g), all = offeredOf(w, g), mine = ownCourses(g, w);
    const areas = [...new Set(all.map(c => c.area))];
    const list = all.filter(c => !CS.area || c.area === CS.area);
    const forJobs = (id: string) => w.occupations.filter(o => ((o as any).courses ?? []).includes(id) || [...o.ranks, ...(o.branches ?? []).flatMap(b => b.options.flatMap(x => x.ranks))].some(r => r.course === id)).map(o => o.name);
    const top = mine.length
        ? `<div class="mu-course-top"><p class="mu-course-now">Taking ${mine.length} of 2. ${ownCount(g, w) > 1 ? 'Two at once is slower: each class counts less. ' : ''}One class a day for each, ${esc(lex(w, 'studyWhere'))}.</p><div class="mu-course-grid">${mine.map(c => takingCard(g, w, c, stateOf(g, w, c)!)).join('')}</div></div>`
        : `<div class="mu-course-top"><p class="mu-muted">Pay, then go to class: a course lasts weeks and has a set number of classes (2 h each, ${esc(lex(w, 'studyWhere'))}). Every class teaches you a little of its skills, and finishing gives you their levels for good. You can miss a few classes; miss too many and the course runs long, or you fail. Some jobs ask for a course first.</p></div>`;
    return `<div class="mu-recap-veil mu-help-veil" data-act="course-bg"><section class="mu-recap mh-glass mu-help mu-courses" role="dialog" aria-label="${esc(lex(w, 'courses'))}">
        <header class="mu-row"><div><small>${lex(w, 'courses')}</small><h3>What do you want to learn?</h3></div><button class="mu-ibtn mu-ghost mu-right" data-act="course-close" aria-label="Close">${icon('x')}</button></header>
        ${top}
        <div class="mu-chips">${['', ...areas].map(a => `<button class="mu-chip ${CS.area === a ? 'is-on' : ''}" data-act="course-area" data-v="${esc(a)}">${esc(a || 'All')}</button>`).join('')}</div>
        <div class="mu-course-grid">${list.map(c => {
            const done = l.done.includes(c.id), on = l.taking.includes(c.id), jobs = forJobs(c.id);
            const price = priceOf(g, c.cost), p = planFor(g, w, c), seasonal = perSeason(g, w, c);
            const needs = needsText(g, w, c), clash = clashCount(g, w, c), aid = aidText(g, w, c), when = scheduleWords(c);
            const block = on ? '' : ownCount(g, w) >= 2 ? 'You can take two courses at most. Finish or drop one first.' : needs ? `Asks for ${needs} first.` : g.player.money < price ? 'Not enough money' : '';
            return `<article class="mu-course ${done ? 'is-done' : ''} ${on ? 'is-on' : ''}">
                <header><i>${esc(c.icon)}</i><span><b>${esc(c.name)}</b><small>${esc(c.area)} · ${esc(classWord(p.n))} · about ${esc(String(p.span))} day${p.span === 1 ? '' : 's'} · ${esc(money(w, price))}${seasonal ? ' a season' : ''}</small></span></header>
                <p>${esc(c.desc)}</p>
                <small>${esc(whereWords(g, w, c))}${when ? ` · ${esc(when)}` : ' · any five days a week'}</small>
                ${seasonal ? '<small class="mu-muted">Paid when you enroll and at the start of each season; unpaid, the course waits.</small>' : ''}
                ${c.needs ? `<small class="${needs ? 'mu-bad' : 'mu-good'}">Needs: ${esc(needs || 'you have it')}${needs ? '' : ' ✓'}</small>` : ''}
                ${clash.clashes ? `<small class="mu-bad">${esc(String(clash.clashes))} of ${esc(String(clash.of))} classes clash with your shifts (a missed class: no excuse for work).${clash.clashes > freeOf(clash.of) + capOf(clash.of) ? ' That is more than it lets you miss: with these shifts you would fail it. Take days off, or pick a course at another time.' : ''}</small>` : ''}
                <small class="mu-muted">With two courses at once, each class counts less: about ${esc(classWord(extraWhileTwo(g, w, p.n)))} more.</small>
                ${aid ? `<small class="mu-good">${esc(aid)}</small>` : ''}
                ${jobs.length ? `<small class="mu-muted">${lex(w, 'neededFor')}: ${esc(jobs.join(', '))}</small>` : ''}
                <div class="mu-chips">${skillChips(g, w, c, done)}${(c.grants ?? []).map(t => `<span class="mu-chip is-on">+ ${esc(t)}</span>`).join('')}</div>
                ${done ? '<em>✓ Finished</em>' : on ? '<em>Taking it</em>'
                    : `<button class="mu-primary" data-act="course-enroll" data-id="${esc(c.id)}" ${block ? 'aria-disabled="true"' : ''} title="${esc(block)}">Enroll · ${esc(money(w, price))}</button>`}
            </article>`;
        }).join('')}</div>
    </section></div>`;
}

// The courses you take, for the profile page.
export function takingRows(g: Save, w: WorldDef): string {
    return ownCourses(g, w).map(c => {
        const s = stateOf(g, w, c)!, warn = warnOf(g, w, c, s);
        return `<div class="mu-pf-row"><b>${esc(c.icon)} ${esc(c.name)}</b><small>In progress · class ${esc(String(s.attended))} of ${esc(String(s.of))}${s.studied ? ' · studied today' : ''}${s.paused ? ' · on hold' : ''}</small><span class="mu-bond"><i style="width:${pctOf(s)}%"></i></span>${warn ? `<small class="mu-bad">${esc(warn)}</small>` : ''}</div>`;
    }).join('');
}
// The job page's course lines: the boss's message, and a course two ranks ahead.
export function jobCourseHtml(g: Save, w: WorldDef, jobId: string): string {
    const o = jobDef(w, jobId); if (!o) return '';
    const msg = nudgesFor(g, jobId)[0], ahead = aheadCourse(g, w, o);
    return (msg ? `<small class="mu-good"><b data-notr>${esc(msg.from)}</b> (day ${esc(String(msg.day))}): <span data-notr>${esc(msg.text)}</span></small><small class="mu-muted">${esc(msg.facts)}</small>` : '') +
        (ahead ? `<small class="mu-muted">Two ranks ahead, ${esc(ahead.rank)} asks for the course ${esc(ahead.course.name)} (${esc(whereWords(g, w, ahead.course))}).</small>` : '');
}

/* ---------- the Profile app ---------- */

// Who you are, then what a world's other groups hold (a proficiency its world didn't turn into skills, what courses or schools gave).
const TRAIT_GROUPS = (w: WorldDef): [string, string][] => [['personality', 'Personality'], ['interests', 'Interests'],
    ...(w.sheet?.traits ?? []).filter(x => !['personality', 'interests'].includes(x.id)).map(x => [x.id, x.label] as [string, string]),
    ['learned', lex(w, 'learnedIn')], ['earned', 'Earned with life goals'], ['school', 'From school'], ['education', 'Education']];
// What a finished course taught: its skills ("Japanese 4"), or the traits an older world's course grants.
const taught = (w: WorldDef, c: { skills?: Record<string, number>; grants?: string[] }) => Object.entries(c.skills ?? {}).map(([id, n]) => `${skillName(w, id)} ${n}`).join(', ') || (c.grants ?? []).join(', ');
// The Profile, in tabs under who you are (the top card: its counts open their tab): You (experience, who you are, what
// you like, activity), Skills (and training together), Courses, Perks, Reputation (the Reputation app's page, given by
// the phone: `rep`, its name and body, or none). A tab only where this world has it. Unfolded (`wide`), like Messages:
// the top card and the tabs as a list on the left, the open tab on the right.
export const PF = { tab: 'you' as 'you' | 'skills' | 'courses' | 'perks' | 'reputation' };
const TAB_ICONS: Record<typeof PF.tab, string> = { you: 'user', skills: 'star', courses: 'cap', perks: 'heart', reputation: 'crown' };
export function profileApp(g: Save, w: WorldDef, head: string, wide = false, rep?: { name: string; html: string }): string {
    const l = learning(g); const life = lifeOf(g);
    // the traits that count in this game: adult ones (In bed, the Drive…) only with adult content on
    const t = Object.fromEntries(Object.entries((g.player.traits ?? {}) as Record<string, string[]>).map(([k, v]) => [k, (v ?? []).filter(x => adultOn(g) || !isAdultTrait(w, x))]));
    const j = g.player.job; const o = j && jobDef(w, j.id);
    const seen = new Set<string>();
    const groups = TRAIT_GROUPS(w).filter(([k]) => { if (seen.has(k)) return false; seen.add(k); return (t[k] ?? []).length > 0; });
    const other = Object.keys(t).filter(k => !seen.has(k) && (t[k] ?? []).length);
    // life goals finished (old saves' aspirations were carried over into this list); nothing with the `goals` system off
    const goalsOn = systemOn(w, 'goals'), goals = goalsOn ? goalsState(g).done.length : 0;
    const nTraits = Object.values(t).flat().length, nShifts = Math.round(countOf(g, 'shifts'));
    const taking = takingRows(g, w);
    const skills = hobbiesHtml(g, w) + trainingHtml(g, w);
    const tabs: [typeof PF.tab, string][] = [['you', 'You'], ...(skills ? [['skills', w.skills?.length ? 'Skills' : 'Hobbies'] as [typeof PF.tab, string]] : []), ['courses', lex(w, 'courses')], ...(goalsOn ? [['perks', 'Perks'] as [typeof PF.tab, string]] : []), ...(rep?.html ? [['reputation', rep.name] as [typeof PF.tab, string]] : [])];
    const tab = tabs.some(x => x[0] === PF.tab) ? PF.tab : 'you';
    const stat = (n: number | string, word: string, to: typeof PF.tab) => `<button class="mu-pf-stat" data-act="pf-tab" data-v="${to}"><b>${esc(String(n))}</b><small>${word}</small></button>`;
    const you = `<section><h4>${icon('briefcase')} Experience</h4>${o ? `<div class="mu-pf-row"><b>${esc(o.name)}</b><small>${esc(rankOf(g, o).name)} · rank ${j!.rank + 1} of ${careerOf(g, o).ranks.length + (careerOf(g, o).open ? 1 : 0)}</small></div>` : `<p class="mu-muted">${lex(w, 'noJobYet', appRef(w, 'jobs'))}</p>`}</section>
        <section><h4>${icon('star')} Who you are</h4><p class="mu-muted">Your personality nudges small things, your interests lift your mood when you do them, and your skills are in their own tab.</p>
            ${[...groups, ...other.map(k => [k, k[0].toUpperCase() + k.slice(1)] as [string, string])].map(([k, name]) => `<div class="mu-pf-group"><small>${esc(name)}</small><div class="mu-chips">${(t[k] ?? []).map(x => `<span class="mu-chip ${k === 'learned' || k === 'earned' ? 'is-on' : ''}" ${w.traitInfo?.[x]?.desc ? `title="${esc(w.traitInfo[x].desc!)}"` : ''}>${esc(x)}</span>`).join('')}</div>
                ${(t[k] ?? []).filter(x => w.traitInfo?.[x]?.desc).map(x => `<small class="mu-muted"><b data-notr>${esc(x)}:</b> ${esc(w.traitInfo![x].desc!)}</small>`).join('')}</div>`).join('') || '<p class="mu-muted">No traits yet.</p>'}
        </section>
        ${yourLikesHtml(g)}
        <section><h4>${icon('bolt')} Activity</h4><small class="mu-muted">Fitness ${life.fitness}/100 · ${countOf(g, 'meals')} meals cooked · ${countOf(g, 'workouts')} good workouts · ${countOf(g, 'parties')} parties</small></section>`;
    const courses = `<section>
            ${taking}
            ${l.done.map(id => courseOf(w, id)).filter(Boolean).map(c => `<div class="mu-pf-row"><b>${esc(c!.icon)} ${esc(c!.name)}</b><small>✓ Finished${taught(w, c!) ? ` · ${esc(taught(w, c!))}` : ''}</small></div>`).join('')}
            ${!taking && !l.done.length ? `<p class="mu-muted">${lex(w, 'noCourses')}</p>` : ''}
            <button class="mu-primary" data-act="course-open">${icon('plus')}<span>${lex(w, 'browseCourses')}</span></button></section>`;
    const perks = `<section class="mu-pf-perks"><h4>${icon('heart')} Your perks</h4><p class="mu-muted">What your finished life goals give you, for good. A perk is not a trait: it changes numbers in the game.</p>${perksListHtml(g, w)}</section>`;
    const top = `<section class="mu-pf-top"><div class="mu-pf-cover"></div><img src="${esc(personaThumb())}" alt=""><b data-notr>${esc(personaName())}</b>
            <small>${o ? `${esc(rankOf(g, o).name)} · ${esc(o.name)}` : lex(w, 'openToWork')}</small>
            <span class="mu-pf-stats">${stat(nTraits, nTraits === 1 ? 'trait' : 'traits', 'you')}${stat(l.done.length, lex(w, 'coursesShort'), 'courses')}${goalsOn ? stat(goals, goals === 1 ? 'goal' : 'goals', 'perks') : ''}${stat(nShifts, nShifts === 1 ? 'shift' : 'shifts', 'you')}</span></section>`;
    const body = tab === 'skills' ? skills : tab === 'courses' ? courses : tab === 'perks' ? perks : tab === 'reputation' ? rep!.html : you;
    if (wide) {
        // the right pane's key changes with the tab, so each opens at its top
        const rows = tabs.map(([id, name]) => `<button class="mu-pf-row-tab ${id === tab ? 'is-on' : ''}" data-act="pf-tab" data-v="${id}" aria-pressed="${id === tab}">${icon(TAB_ICONS[id])}<b>${esc(name)}</b></button>`).join('');
        return `${head}<div class="mu-ph-split mu-pf-split"><div class="mu-ph-pane is-list" data-keep="pf-pane-list"><div class="mu-ph-body mu-profile">${top}<nav class="mu-pf-rows">${rows}</nav></div></div>
            <div class="mu-ph-pane is-open" data-keep="pf-pane-${tab}"><div class="mu-ph-body mu-profile">${body}</div></div></div>`;
    }
    return `${head}<div class="mu-ph-body mu-profile">${top}
        ${tabs.length > 1 ? `<nav class="mu-pf-tabs">${tabs.map(([id, name]) => `<button class="${id === tab ? 'is-on' : ''}" data-act="pf-tab" data-v="${id}" aria-pressed="${id === tab}">${esc(name)}</button>`).join('')}</nav>` : ''}
        ${body}
    </div>`;
}

// (adult) Your own likes and things you're not into, for your character only: they never hide, block or filter anything,
// and the AI isn't told them as limits. A like you share with someone helps a private moment that matches it and counts
// on the dating app; one you're not into gives less mood; people who've been with you know your likes.
function yourLikesHtml(g: Save): string {
    if (!adultOn(g)) return '';
    const box = (k: 'likes' | 'not', label: string, v: string[], hint: string) => `<label class="mu-field"><span>${label}</span><textarea rows="3" data-input="pf-likes" data-k="${k}" data-focus="pf-likes-${k}" placeholder="${esc(hint)}">${esc(v.join('\n'))}</textarea></label>`;
    return `<section class="mu-pf-likes"><h4>${icon('flame')} In bed</h4><p class="mu-muted">One per line. Only for your character: nothing is ever hidden or stopped because of these. A like you share helps when a moment matches it; one you're not into gives you less of a lift.</p>
        ${box('likes', 'What you like', yourLikes(g), 'slow and tender\nbeing teased')}
        ${box('not', "What you're not into", yourNotInto(g), 'being filmed')}</section>`;
}
Object.assign(INPUT, {
    // kept as typed (no redraw while typing)
    'pf-likes': (el) => {
        const g = game(); if (!g) return;
        const lines = (el as HTMLTextAreaElement).value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 12);
        if (el.dataset.k === 'likes') setYourLikes(g, lines, yourNotInto(g)); else setYourLikes(g, yourLikes(g), lines);
        saveGame(); refreshPrompt();
    },
});

Object.assign(ACT, {
    'pf-tab': (el) => { PF.tab = (el.dataset.v as typeof PF.tab) || 'you'; notify(); },
    'course-open': () => openCourses(),
    'course-close': () => { CS.open = false; notify(); },
    'course-bg': (el, e) => { if (e.target === el) { CS.open = false; notify(); } },
    'course-area': (el) => { CS.area = el.dataset.v ?? ''; notify(); },
    'course-enroll': (el) => {
        const g = game(); const w = g && getWorld(g.world); if (!g || !w) return;
        const id = el.dataset.id!, err = enroll(g, w, id);
        if (err) { toast(err, 'warn'); return; }
        const c = courseOf(w, id)!, p = learning(g).plan[id];
        toast(`Enrolled: ${c.name}. ${p ? `${classWord(p.n)} over about ${p.span} day${p.span === 1 ? '' : 's'}. ` : ''}One class a day at most, ${p?.sched ? scheduleWords(c) : lex(w, 'studyWhere')}.`, 'success');
        saveGame(); notify();
    },
    'course-ask-drop': (el) => { CS.drop = el.dataset.id ?? ''; notify(); },
    'course-keep': () => { CS.drop = ''; notify(); },
    'course-drop': (el) => { const g = game(); if (!g) return; dropCourse(g, el.dataset.id); CS.drop = ''; toast('You dropped the course. Enroll again within a year and half your classes count (once).', 'info'); saveGame(); notify(); },
    'course-pay': (el) => { const g = game(); const w = g && getWorld(g.world); if (!g || !w) return; const t = payDue(g, w, el.dataset.id!); toast(t || 'Nothing to pay.', t.startsWith('Not') ? 'warn' : 'success'); saveGame(); notify(); },
});
