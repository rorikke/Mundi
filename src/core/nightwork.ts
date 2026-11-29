// The night bars' world data made safe (plans/night-bars.md): a bar job's `night` (its earning lines, patrons, drawn
// people, roster guests, event nights, requests, ranking names, rules and risks) and the people's `visits`, from
// someone else's file. The format is in core/world.ts (NightDef); what plays it is sim/nightwork.ts and the files
// beside it. Fields are only cleaned where they already are, so a world that uses none of them comes out of
// upgradeWorld() exactly as before.
import type { WorldDef, NightDef, NightLine, NightVisit, PatronType, NightPerson, NightGuest, BarEventDef, BarSceneDef, RequestDef, Occupation, JobTrack, WeekdayId } from './world.js';

/** How many of each a bar may have (the save keeps per-bar records, so the lists stay small). */
export const NIGHT_MAX = { lines: 12, patrons: 40, people: 8, roster: 12, events: 12, scenes: 4, requests: 60, rules: 12, names: 30 };
/** The most a night line, a patron's visit or a request may pay. */
export const NIGHT_PAY_MAX = 1_000_000;

const DAYS: WeekdayId[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TAKES = ['night', 'event', 'after', 'day'] as const;
const ID = /^[^\s,;]+$/;
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const id = (v: unknown) => { const s = str(v); return s && ID.test(s) ? s : undefined; };
const strs = (v: unknown, max = 50) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim()))].slice(0, max) : []);
const ids = (v: unknown) => strs(v).filter(x => ID.test(x));
const when = (v: unknown) => (typeof v === 'string' ? (v.trim() || undefined) : v && typeof v === 'object' && !Array.isArray(v) ? v as any : undefined);
const num = (v: unknown, lo: number, hi: number, whole = true) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    const n = Math.max(lo, Math.min(hi, v));
    return whole ? Math.round(n) : n;
};
const obj = (v: unknown): any => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const uniq = <T extends { id: string }>(list: T[]) => { const seen = new Set<string>(); return list.filter(x => !seen.has(x.id) && !!seen.add(x.id)); };
const list = <T extends { id: string }>(v: unknown, f: (x: any) => T | null, max: number) => uniq((Array.isArray(v) ? v : []).map(f).filter(Boolean) as T[]).slice(0, max);
const set = <T extends object, K extends keyof T>(o: T, k: K, v: T[K] | undefined) => { if (v === undefined || (Array.isArray(v) && !v.length)) delete o[k]; else o[k] = v; };
const days = (v: unknown): WeekdayId[] | number | undefined => (typeof v === 'number' ? num(v, 1, 7) : Array.isArray(v) ? (x => (x.length ? x : undefined))(DAYS.filter(d => v.includes(d))) : undefined);

export function nightVisit(x: unknown): NightVisit | undefined {
    const v = obj(x); if (!v) return undefined;
    const out: NightVisit = {};
    set(out, 'days', days(v.days)); set(out, 'from', num(v.from, 0, 23)); set(out, 'to', num(v.to, 0, 24)); set(out, 'odds', num(v.odds, 0, 1, false));
    return out;
}
function line(x: any): NightLine | null {
    const l = obj(x); const i = id(l?.id), name = str(l?.name), per = num(l?.per, 0, NIGHT_PAY_MAX);
    if (!i || !name || per === undefined) return null;
    const out: NightLine = { id: i, name, per };
    set(out, 'skill', id(l.skill)); set(out, 'track', id(l.track));
    return out;
}
function patron(x: any): PatronType | null {
    const p = obj(x); const i = id(p?.id), name = str(p?.name);
    if (!i || !name) return null;
    const out: PatronType = { id: i, name };
    set(out, 'look', str(p.look)); set(out, 'spend', num(p.spend, 0, NIGHT_PAY_MAX)); set(out, 'wants', strs(p.wants));
    set(out, 'loyalty', num(p.loyalty, 0, 100)); set(out, 'beats', ids(p.beats)); set(out, 'bad', num(p.bad, 0, 1, false)); set(out, 'track', id(p.track));
    if (p.adult === true) out.adult = true;
    return out;
}
function person(x: any): NightPerson | null {
    const r = obj(x); const i = id(r?.id), name = str(r?.name);
    if (!i || !name) return null;
    if (typeof r.age === 'number' && r.age < 18) return null;   // never anyone under 18
    // the person's own fields (art, profile, words) are an ExampleCharacter's and are kept as written, as the industry's
    // roster's are: the cast's own cleaning (sim/gender.ts) reads them when the card is made
    const out: NightPerson = { ...r, id: i, name };
    set(out, 'type', id(r.type)); set(out, 'track', id(r.track)); set(out, 'comes', nightVisit(r.comes)); set(out, 'stories', ids(r.stories));
    return out;
}
function guest(x: any): NightGuest | null {
    const g = obj(x); const i = id(g?.id);
    if (!i) return null;
    const out: NightGuest = { id: i };
    set(out, 'comes', nightVisit(g.comes));
    return out;
}
function scene(x: any): BarSceneDef | null {
    const s = obj(x); const kind = str(s?.kind);
    if (!kind) return null;
    const out: BarSceneDef = { kind };
    set(out, 'words', strs(s.words)); set(out, 'skill', id(s.skill)); set(out, 'dc', num(s.dc, 1, 30));
    return out;
}
function barEvent(x: any): BarEventDef | null {
    const e = obj(x); const i = id(e?.id), name = str(e?.name);
    if (!i || !name) return null;
    const out: BarEventDef = { id: i, name };
    const d = days(e.days); if (Array.isArray(d)) out.days = d;
    set(out, 'every', num(e.every, 1, 52)); set(out, 'week', num(e.week, 0, 52));
    set(out, 'scenes', (Array.isArray(e.scenes) ? e.scenes : []).map(scene).filter(Boolean).slice(0, NIGHT_MAX.scenes) as BarSceneDef[]);
    set(out, 'wear', id(e.wear)); set(out, 'when', when(e.when));
    if (e.adult === true) out.adult = true;
    return out;
}
function request(x: any): RequestDef | null {
    const r = obj(x); const i = id(r?.id), name = str(r?.name);
    if (!i || !name) return null;
    const out: RequestDef = { id: i, name };
    set(out, 'who', id(r.who)); set(out, 'text', str(r.text)); set(out, 'when', when(r.when)); set(out, 'track', id(r.track));
    if (TAKES.includes(r.takes)) out.takes = r.takes;
    set(out, 'skill', id(r.skill)); set(out, 'dc', num(r.dc, 1, 30));
    const p = obj(r.pays);
    if (p) {
        const pays: NonNullable<RequestDef['pays']> = {};
        set(pays, 'money', num(p.money, 0, NIGHT_PAY_MAX)); set(pays, 'loyalty', num(p.loyalty, -100, 100)); set(pays, 'perf', num(p.perf, -5, 5)); set(pays, 'board', num(p.board, 0, 100));
        if (Object.keys(pays).length) out.pays = pays;
    }
    set(out, 'words', strs(r.words)); set(out, 'wear', id(r.wear)); set(out, 'again', id(r.again));
    if (r.adult === true) out.adult = true;
    return out;
}
/** A bar's night made safe; null when nothing is left of it. */
export function cleanNight(x: unknown): NightDef | null {
    const n = obj(x); if (!n) return null;
    const out: NightDef = {};
    set(out, 'lines', list(n.lines, line, NIGHT_MAX.lines));
    set(out, 'patrons', list(n.patrons, patron, NIGHT_MAX.patrons));
    set(out, 'people', list(n.people, person, NIGHT_MAX.people));
    set(out, 'roster', list(n.roster, guest, NIGHT_MAX.roster));
    set(out, 'events', list(n.events, barEvent, NIGHT_MAX.events));
    set(out, 'requests', list(n.requests, request, NIGHT_MAX.requests));
    const b = obj(n.board); if (b) { const names = strs(b.names, NIGHT_MAX.names); if (names.length) out.board = { names }; }
    set(out, 'rules', strs(n.rules, NIGHT_MAX.rules));
    const r = obj(n.risks); if (r) { const risks: NonNullable<NightDef['risks']> = {}; set(risks, 'inspect', num(r.inspect, 0, 1, false)); set(risks, 'raid', num(r.raid, 0, 1, false)); if (Object.keys(risks).length) out.risks = risks; }
    return Object.keys(out).length ? out : null;
}
// a job's or a track's night, cleaned only where it is
function jobNight(o: Occupation | JobTrack) {
    const x: any = o;
    if (!('night' in x)) return;
    const n = cleanNight(x.night);
    if (n) x.night = n; else delete x.night;
}

export function upgradeNight(w: WorldDef) {
    for (const o of w.occupations ?? []) { jobNight(o); for (const t of Object.values(o.tracks ?? {})) if (t) jobNight(t); }
    for (const ex of w.cast?.examples ?? []) {
        const x: any = ex;
        if (!('visits' in x)) continue;
        const out: Record<string, NightVisit> = {};
        for (const [k, v] of Object.entries(obj(x.visits) ?? {})) { const c = nightVisit(v); if (ID.test(k) && c) out[k] = c; }
        if (Object.keys(out).length) x.visits = out; else delete x.visits;
    }
}

/** The drawn people of a bar job (its own night's and its tracks'), by the job's id. */
export function nightPeopleOf(w: WorldDef, job: string): NightPerson[] {
    const o = (w.occupations ?? []).find(x => x.id === job);
    if (!o) return [];
    return [...(o.night?.people ?? []), ...Object.values(o.tracks ?? {}).flatMap(t => t?.night?.people ?? [])];
}
