// Life and society on screen: the Reputation app (how each town sees you, your alter ego, your studies), the Animals
// app, help for a friend's letter, and the HUD's festival and school buttons. (Training together, which took the place
// of apprentices, is ui/trainui.ts.)
import { esc, game, notify, saveGame, toast } from '../core/store.js';
import { getWorld, systemOn, appsOf } from '../core/world.js';
import { lex } from '../core/lexicon.js';
import { ACT } from './reg.js';
import { money } from '../sim/needs.js';
import { advance } from '../sim/time.js';
import { reputationList, repWord, identityOf, disguised, setAlias, toggleDisguise, addRep } from '../sim/standing.js';
import { petsOf, petDef, petsAvailable, soldHere, buyPet, feedPet, playWithPet, releasePet, petWord, MAX_PETS } from '../sim/pets.js';
import { helpAsked, sendHelp } from '../sim/letters.js';
import { canCelebrate, celebrate, festivalOn } from '../sim/festivals.js';
import { eventChip } from './cityui.js';
import { campusActs } from './campus.js';
import { schoolOf, instDef, instAt, enroll, drop, attend, examDue, sitExam, joinClub, clubMeeting, faculty, LESSON_MINUTES, CLUB_MINUTES } from '../sim/institutions.js';
import { setPrompt } from '../st/bridge.js';
const UIS = { alias: '', petName: '' };
const bar = (v, cls = '') => `<span class="mu-lp-bar ${cls}"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></span>`;
const repBar = (v) => `<span class="mu-lp-rep"><i style="${v >= 0 ? `left:50%;width:${v / 2}%` : `right:50%;width:${-v / 2}%`}" class="${v >= 0 ? 'is-good' : 'is-bad'}"></i></span>`;
/* ---------- Reputation ---------- */
export function standingApp(g, w, head) {
    return `${head}<div class="mu-ph-body mu-lp">${standingHtml(g, w) || '<p class="mu-muted">Nothing here in this world.</p>'}</div>`;
}
/** The Reputation page's body ('' when this world has nothing for it): how each town sees you, your alter ego, your
 *  studies. The Profile shows it as its Reputation tab. */
export function standingHtml(g, w) {
    const parts = [];
    if (systemOn(w, 'reputation')) {
        const list = reputationList(g, w);
        parts.push(`<section><h4>Reputation</h4>${list.length ? list.map(r => `<div class="mu-lp-row"><b>${esc(r.name)}</b><small>${esc(repWord(r.v))} (${r.v > 0 ? '+' : ''}${r.v})</small>${repBar(r.v)}</div>`).join('')
            : '<p class="mu-muted">Nobody talks about you yet. Deeds (quests, promotions, festivals, fights…) build a name in each town; without news, it fades.</p>'}</section>`);
    }
    if (systemOn(w, 'identity')) {
        const id = identityOf(g);
        const on = disguised(g, w);
        parts.push(`<section class="mu-ph-card"><h4>${esc(lex(w, 'alias'))}</h4>
            ${id.alias ? `<p><b data-notr>${esc(id.alias)}</b> ${on ? '<em class="mu-good">· you are in disguise</em>' : ''}</p><small>Suspicion ${id.suspicion}%</small>${bar(id.suspicion, 'is-sus')}
                ${reputationList(g, w, true).map(r => `<div class="mu-lp-row"><b>${esc(r.name)}</b><small>${esc(id.alias)}: ${esc(repWord(r.v))}</small>${repBar(r.v)}</div>`).join('')}
                <button class="${on ? 'mu-ghost' : 'mu-primary'}" data-act="lp-disguise">${on ? 'Take off the disguise' : 'Put on the disguise'}</button>`
            : '<p class="mu-muted">A second name to live a second life: what you do in disguise is told about that name. People who know you well may see through it.</p>'}
            ${on ? '' : `<div class="mu-row"><input type="text" maxlength="40" placeholder="Name of your alter ego" data-input="lp-alias" data-focus="lp-alias" value="${esc(UIS.alias)}"><button class="mu-ghost" data-act="lp-alias">${id.alias ? 'Rename' : 'Create'}</button></div>`}</section>`);
    }
    const studies = Object.entries(schoolOf(g)).map(([id, e]) => ({ d: instDef(w, id), e })).filter(x => x.d);
    if (studies.length)
        parts.push(`<section><h4>Studies</h4>${studies.map(({ d, e }) => {
            const f = faculty(g, w, d);
            return `<div class="mu-lp-row"><b>${esc(d.name)}</b><small>${esc(d.ranks[e.rank] ?? '')} · ${e.lessons} lessons · ${e.exams} exams passed${e.fails ? ' · one more failure and you are out' : ''}${f.head ? ` · ${esc(d.ranks.at(-1) ?? '')}: ${esc(f.head.name)}` : ''}</small>
        ${(d.clubs ?? []).length && !e.club ? `<div class="mu-row">${d.clubs.map(cl => `<button class="mu-ghost" data-act="lp-club" data-id="${esc(d.id)}" data-v="${esc(cl)}">Join the ${esc(cl)}</button>`).join('')}</div>` : e.club ? `<small>Club: ${esc(e.club)}</small>` : ''}
        <button class="mu-ghost mu-danger-text" data-act="lp-drop-school" data-id="${esc(d.id)}">Leave the school</button></div>`;
        }).join('')}</section>`);
    return parts.length ? `<div class="mu-lp">${parts.join('')}</div>` : '';
}
/* ---------- Animals ---------- */
export function petsApp(g, w, head) {
    const mine = petsOf(g);
    const sold = petsAvailable(w).filter(p => soldHere(g, w, p));
    return `${head}<div class="mu-ph-body mu-lp">
        <section><h4>Your animals</h4>${mine.length ? mine.map(p => {
        const d = petDef(w, p.kind);
        return `<article class="mu-lp-pet"><i>${esc(d?.icon ?? '🐾')}</i><div><b data-notr>${esc(p.name)}</b><small>${esc(d?.name ?? '')} · ${esc(petWord(p))}${p.bound ? ' · soul-bound' : ''}${d?.skill ? ` · +${d.bonus ?? 1} ${esc(d.skill)}` : ''}</small>
            <small>Fed</small>${bar(p.hunger, 'is-food')}<small>Affection</small>${bar(p.love, 'is-love')}
            <div class="mu-row"><button class="mu-primary" data-act="lp-feed" data-id="${esc(p.id)}">Feed (${esc(money(w, 2))})</button><button class="mu-ghost" data-act="lp-play" data-id="${esc(p.id)}">Play · ${PLAY_MIN} min</button><button class="mu-ghost mu-danger-text" data-act="lp-release" data-id="${esc(p.id)}">Let go</button></div></div></article>`;
    }).join('')
        : '<p class="mu-muted">No animals yet. Markets and exotic dealers sell them.</p>'}</section>
        ${sold.length ? `<section><h4>For sale here</h4><input type="text" maxlength="24" placeholder="A name for it" data-input="lp-petname" data-focus="lp-petname" value="${esc(UIS.petName)}">
            ${sold.map(p => `<div class="mu-ph-job"><i class="mu-lp-icon">${esc(p.icon)}</i><span><b>${esc(p.name)}</b><small>${esc(money(w, p.price))} · ${esc(p.desc ?? '')}</small></span><button class="mu-primary" data-act="lp-buy" data-id="${esc(p.id)}" ${mine.length >= MAX_PETS || g.player.money < p.price ? 'aria-disabled="true"' : ''}>Buy</button></div>`).join('')}</section>` : ''}
    </div>`;
}
/* ---------- on a person's page, in a letter, on the HUD ---------- */
export function helpBtn(g, w, avatar) {
    const l = helpAsked(g, avatar);
    return l ? `<button data-act="lp-help" data-who="${esc(avatar)}">${esc(`Send ${money(w, l.ask ?? 0)}`)}</button>` : '';
}
// How long these take (the buttons say it, the actions pass it).
const FEST_MIN = 60, PLAY_MIN = 15, EXAM_MIN = 60;
export function lifeActs(g, w) {
    const out = [];
    const f = canCelebrate(g, w);
    if (f)
        out.push(`<button class="mh-act mh-glass is-quest" data-act="lp-celebrate"><i>🎉</i><b>Celebrate</b><small>${esc(f.name)} · Free · ${FEST_MIN} min</small></button>`);
    return out.join('');
}
export function schoolActs(g, w) {
    return instAt(w, g.player.loc).map(d => {
        const e = schoolOf(g)[d.id];
        // a school with degrees: the Campus app (no ladder to enroll in)
        if (!e && (d.degrees ?? []).length)
            return campusActs(g, w) + `<button class="mh-act mh-glass" data-act="ph-open-campus"><i>🎓</i><b>${esc(appsOf(w).find(a => a.id === 'campus')?.name ?? 'Campus')}</b><small>${esc(d.name)} · degrees</small></button>`;
        if (!e)
            return `<button class="mh-act mh-glass" data-act="lp-enroll" data-id="${esc(d.id)}"><i>🎓</i><b>Enroll</b><small>${esc(d.name)}${d.tuition ? ` · ${esc(money(w, d.tuition))}/week` : ''}</small></button>`;
        return [e.last !== g.day ? `<button class="mh-act mh-glass" data-act="lp-attend" data-id="${esc(d.id)}"><i>📚</i><b>Attend class</b><small>${esc(d.name)} · ${LESSON_MINUTES} min</small></button>` : '',
            examDue(g, w, d.id) ? `<button class="mh-act mh-glass is-quest" data-act="lp-exam" data-id="${esc(d.id)}"><i>📝</i><b>Sit the exam</b><small>${esc(d.ranks[e.rank] ?? '')} · ${EXAM_MIN} min</small></button>` : '',
            e.club ? `<button class="mh-act mh-glass" data-act="lp-meet" data-id="${esc(d.id)}"><i>🎭</i><b>Club meeting</b><small>${esc(e.club)} · ${CLUB_MINUTES} min</small></button>` : ''].join('');
    }).join('');
}
export const festivalChip = (g, w) => { const f = festivalOn(g, w); return (f ? `<small class="mh-crowd mh-fest" title="${esc(f.desc ?? '')}">🎉<span>${esc(f.name)}</span></small>` : '') + eventChip(g, w); };
const S = () => { const g = game(); const w = g && getWorld(g.world); return g && w ? { g, w } : null; };
const done = (m, kind = 'success') => { if (m)
    toast(m, kind); saveGame(); notify(); };
Object.assign(ACT, {
    'lp-alias': () => { const c = S(); if (!c)
        return; const why = setAlias(c.g, UIS.alias); if (!why)
        UIS.alias = ''; done(why || 'Your alter ego is ready.', why ? 'warn' : 'success'); },
    'lp-disguise': () => { const c = S(); if (c) {
        const m = toggleDisguise(c.g, c.w);
        done(m, /Not in|first/.test(m) ? 'warn' : 'info');
    } },
    'lp-buy': (el) => { const c = S(); if (!c)
        return; const m = buyPet(c.g, c.w, el.dataset.id, UIS.petName); if (/yours/.test(m))
        UIS.petName = ''; done(m, /yours/.test(m) ? 'success' : 'warn'); },
    'lp-feed': (el) => { const c = S(); if (c)
        done(feedPet(c.g, c.w, el.dataset.id), 'info'); },
    'lp-play': (el) => { const c = S(); if (!c)
        return; const m = playWithPet(c.g, c.w, el.dataset.id); if (/You play/.test(m))
        advance(c.g, c.w, PLAY_MIN).forEach(m => toast(m, 'info')); done(m, 'info'); },
    'lp-release': (el) => { const c = S(); if (c) {
        releasePet(c.g, el.dataset.id);
        done('You let it go.', 'info');
    } },
    'lp-help': (el) => { const c = S(); if (c) {
        const m = sendHelp(c.g, c.w, el.dataset.who);
        done(m, /sent/.test(m) ? 'success' : 'warn');
    } },
    'lp-enroll': (el) => { const c = S(); if (c) {
        const m = enroll(c.g, c.w, el.dataset.id);
        done(m, /now/.test(m) ? 'success' : 'warn');
    } },
    'lp-attend': (el) => { const c = S(); if (!c)
        return; const r = attend(c.g, c.w, el.dataset.id); if (r.minutes)
        advance(c.g, c.w, r.minutes).forEach(m => toast(m, 'info')); r.msgs.forEach(m => toast(m, 'success')); done(r.text, r.minutes ? 'success' : 'warn'); },
    'lp-exam': (el) => { const c = S(); if (!c)
        return; const r = sitExam(c.g, c.w, el.dataset.id); if (r.text)
        setPrompt('mundi_roll', `[Rules — {{user}} sat an exam at ${instDef(c.w, el.dataset.id)?.name}: ${r.text} Narrate it.]`, 0); advance(c.g, c.w, EXAM_MIN).forEach(m => toast(m, 'info')); r.msgs.forEach(m => toast(m, 'success')); done(r.text, r.passed ? 'success' : 'warn'); },
    'lp-meet': (el) => { const c = S(); if (!c)
        return; const r = clubMeeting(c.g, c.w, el.dataset.id); if (r.minutes)
        advance(c.g, c.w, r.minutes).forEach(m => toast(m, 'info')); done(r.text, r.minutes ? 'success' : 'info'); },
    'lp-club': (el) => { const c = S(); if (c)
        done(joinClub(c.g, c.w, el.dataset.id, el.dataset.v)); },
    'lp-drop-school': (el) => { const c = S(); if (c) {
        drop(c.g, el.dataset.id);
        done('You left the school.', 'info');
    } },
    'lp-celebrate': () => { const c = S(); if (!c)
        return; const m = celebrate(c.g, c.w, d => { const x = addRep(c.g, c.w, d, 'festival'); if (x)
        toast(x, 'success'); }); const later = m ? advance(c.g, c.w, FEST_MIN) : []; done(m); later.forEach(x => toast(x, 'info')); },
});
// text fields
document.addEventListener('input', (e) => {
    const t = e.target;
    const k = t?.dataset?.input;
    if (!k)
        return;
    if (k === 'lp-alias')
        UIS.alias = t.value;
    else if (k === 'lp-petname')
        UIS.petName = t.value;
});
