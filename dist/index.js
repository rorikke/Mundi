// Mundi: an open-world RPG creator for SillyTavern. Entry point: waits for SillyTavern, mounts the screen,
// adds the launcher and follows SillyTavern's events (generation, streaming, chat changes).
import { ctx, on, scenarioOpen, openChatRef, chat, deleteMessageAt } from './st/bridge.js';
import { settings, saveSettings, state, notify, game, toast } from './core/store.js';
import { loadAllWorlds } from './core/world.js';
import { setLang } from './core/tr.js';
import './core/saves.js'; // save safety: migrations, backups and repairs when a save is opened
import { mount, openApp, closeApp } from './ui/app.js';
import { patchLastLine } from './ui/scene.js';
import { installSfx } from './ui/sfx.js';
import { refreshPrompt, clearPrompt } from './sim/prompt.js';
import { applyGameLore } from './sim/lore.js';
import { schedule as reconcileSoon, ledger } from './sim/msglog.js';
// A reply that came back empty (the prompt did not fit the model's context, or the reply ran out of tokens while the
// model was still thinking) is removed, so it does not pile up in the story, and Mundi says why.
let emptyWarned = 0;
function emptyReply() {
    if (!state.open)
        return;
    const list = chat();
    const m = list.at(-1);
    if (!m || m.is_user || m.is_system)
        return;
    if (String(m.mes ?? '').replace(/<[^>]+>/g, '').trim())
        return;
    if (!(Array.isArray(m.swipes) && m.swipes.filter((x) => String(x ?? '').trim()).length))
        void deleteMessageAt(list.length - 1);
    if (Date.now() - emptyWarned < 20000)
        return;
    emptyWarned = Date.now();
    const cc = ctx().chatCompletionSettings ?? {};
    if (ctx().mainApi === 'openai' && Number(cc.openai_max_context) > 262144) {
        toast(`${m.name ?? 'The AI'} sent an empty reply. SillyTavern's Context Size is set to ${Number(cc.openai_max_context).toLocaleString('en-US')} tokens, so the whole chat is sent and does not fit your model. In AI Response Configuration, set Context Size to the context your model was loaded with (for example 8192).`, 'warn');
        return;
    }
    toast(`${m.name ?? 'The AI'} sent an empty reply. Usually the prompt is bigger than the model's context size, or the reply ran out of tokens while the model was thinking. Raise the context size in your backend (and match it in SillyTavern), or raise the response length.`, 'warn');
}
// screens register their actions when imported
import './ui/menu.js';
import './ui/newgame.js';
import './ui/settings.js';
import './ui/map.js';
import './ui/tools.js';
import './sim/onset.js'; // (adult industry) the set, loaded after everything it reads (its actions reach sim/actions.ts through hooks)
import './sim/label.js'; // (adult industry) a label of your own: its earnings through the ventures' hook, loaded after everything it reads
import './sim/nightlife.js'; // (night bars) life outside the bars: the night seat's stances, a name at the bars, the law, burnout
import './sim/photocall.js'; // (adult industry and photography) a performer's photo call: `setLink.visit`, after the set it seats her beside
import './sim/barnights.js'; // (night bars) event nights and requests: their actions reach sim/actions.ts through `nightLink`
import './sim/barventure.js'; // (night bars) a bar of your own: its nights through the ventures' hook, loaded after the bars and the ventures it reads
function addLauncher() {
    const menu = document.getElementById('extensionsMenu');
    if (menu && !document.getElementById('mundi-launch')) {
        const item = document.createElement('div');
        item.id = 'mundi-launch';
        item.className = 'list-group-item flex-container flexGap5';
        item.innerHTML = '<div class="fa-solid fa-earth-americas extensionsMenuExtensionButton"></div><span>Mundi</span>';
        item.addEventListener('click', () => openApp());
        menu.appendChild(item);
    }
}
// Mundi's own block in SillyTavern's Extensions panel: open Mundi, and open it when SillyTavern starts.
function addSettingsBlock() {
    const host = document.getElementById('extensions_settings') ?? document.getElementById('extensions_settings2'); // the left column (the right one is usually longer)
    if (!host || document.getElementById('mundi-settings-block'))
        return;
    const box = document.createElement('div');
    box.id = 'mundi-settings-block';
    box.className = 'extension_container';
    box.innerHTML = `<div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header"><b>Mundi</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
        <div class="inline-drawer-content">
            <div class="flex-container flexGap5" style="margin:6px 0"><div id="mundi-open-btn" class="menu_button menu_button_icon"><i class="fa-solid fa-earth-americas"></i><span>Open Mundi</span></div></div>
            <label class="checkbox_label" for="mundi-open-start"><input id="mundi-open-start" type="checkbox"><span>Open Mundi when SillyTavern starts</span></label>
        </div></div>`;
    host.appendChild(box);
    const chk = box.querySelector('#mundi-open-start');
    chk.checked = !!settings().openOnStart;
    chk.addEventListener('change', () => { settings().openOnStart = chk.checked; saveSettings(); if (state.open)
        notify(); });
    box.querySelector('#mundi-open-btn').addEventListener('click', () => openApp());
    // the same choice in Mundi's Settings keeps this box in step
    setInterval(() => { if (chk.checked !== !!settings().openOnStart)
        chk.checked = !!settings().openOnStart; }, 1500);
}
function follow() {
    const redraw = () => { if (state.open)
        notify(); };
    // The kind of generation running, as SillyTavern names it ('normal', 'swipe', 'continue', 'impersonate', 'quiet'…).
    // A 'quiet' one is a call outside the scene (the Expressions classifier in Full Context mode, a summary, /gen):
    // nobody in the scene is answering, so its end must not answer a question (or count as ignoring it).
    // A dry run only measures the prompt, and says nothing of what's running.
    let running = '';
    on('GENERATION_STARTED', (type, _opts, dryRun) => { if (dryRun)
        return; running = String(type ?? ''); state.generating = true; redraw(); });
    // a reply in the scene ended: an empty one is removed, and whatever waits for an answer looks for it
    const replied = () => {
        emptyReply();
        void import('./ui/relui.js').then(m => m.checkAsk());
        void import('./ui/trainui.js').then(m => m.checkTrain());
        void import('./ui/events.js').then(m => m.checkEventEnd());
    };
    const done = () => {
        state.generating = false;
        if (state.impersonating) { // the AI wrote the player's line into SillyTavern's box: bring it to Mundi's composer
            state.impersonating = false;
            const field = document.getElementById('send_textarea');
            if (field?.value) {
                state.composer = field.value;
                field.value = '';
            }
        }
        redraw();
    };
    on('GENERATION_ENDED', () => {
        const kind = running;
        running = '';
        if (kind !== 'quiet')
            replied();
        done();
    });
    on('GENERATION_STOPPED', done);
    on('GROUP_WRAPPER_FINISHED', done);
    on('STREAM_TOKEN_RECEIVED', () => { if (state.open && state.view === 'scene')
        patchLastLine(); });
    on('MESSAGE_SENT', (id) => { const m = globalThis.SillyTavern?.getContext?.().chat?.[id]; if (m?.is_user) {
        void import('./ui/relui.js').then(x => { x.detectAsk(String(m.mes ?? '')); void x.checkReverse(); });
        void import('./ui/trainui.js').then(x => x.detectTrain(String(m.mes ?? '')));
    } });
    // A line you send moves the clock: (E14.6) an action played out in the scene moves its own clock and may end
    // (ui/sceneact.ts); otherwise the line is a few minutes, added once the reply is done (sim/chattime.ts). One
    // handler, so a line that ends the action isn't also counted as talk. Minutes still waiting from a reply that
    // never ended pass first.
    on('MESSAGE_SENT', async (id) => {
        const m = globalThis.SillyTavern?.getContext?.().chat?.[id];
        if (!m?.is_user || m.is_system)
            return;
        const { game } = await import('./core/store.js');
        const { sceneAct } = await import('./sim/actions.js');
        const { chatSent, chatSettle } = await import('./sim/chattime.js');
        if (await chatSettle())
            redraw();
        const g = game();
        if (!g)
            return;
        if (sceneAct(g)) {
            const { sceneActTick } = await import('./ui/sceneact.js');
            if (await sceneActTick(m))
                redraw();
        }
        else
            chatSent(g, m);
    });
    // the reply to your line is done (all of the group's answers, or stopped): its minutes pass
    const settle = () => void import('./sim/chattime.js').then(async (x) => { if (await x.chatSettle())
        redraw(); });
    on('GROUP_WRAPPER_FINISHED', settle);
    on('GENERATION_STOPPED', settle);
    // someone answered you in the scene: you're talking (they're with you for a while, sim/social.ts), and someone you
    // did not know is now someone you know. A reply you stopped counts for neither: you cut it off.
    on('MESSAGE_RECEIVED', async (id) => {
        const { game, saveGame } = await import('./core/store.js');
        const g = game();
        const m = globalThis.SillyTavern?.getContext?.().chat?.[id];
        if (!g || !m || m.is_user || m.is_system)
            return;
        const { speakerOf, replyStopped } = await import('./st/bridge.js');
        const who = speakerOf(m);
        if (!who || replyStopped() || !String(m.mes ?? '').trim())
            return;
        const { markMet } = await import('./sim/game.js');
        const { talkedWith } = await import('./sim/social.js');
        talkedWith(g, who);
        if (markMet(g, who))
            redraw();
        saveGame();
        (await import('./sim/prompt.js')).refreshPrompt(); // (who is with you is in the scene's focus)
    });
    for (const ev of ['MESSAGE_RECEIVED', 'MESSAGE_SENT', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_UPDATED'])
        on(ev, redraw);
    // feelings follow the messages: after any change to the chat, the records of what each message changed are
    // compared with the chat (sim/msglog.ts; it waits for a reply being written to finish)
    for (const ev of ['MESSAGE_RECEIVED', 'MESSAGE_SENT', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_UPDATED', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'GROUP_WRAPPER_FINISHED', 'CHAT_CHANGED'])
        on(ev, () => reconcileSoon());
    on('CHAT_CHANGED', () => {
        // "Continue" opens what was last played in Mundi: a world save or a scenario chat
        if (state.open) {
            const ref = openChatRef();
            if (ref && game() && ref.group)
                settings().last = { kind: 'world', group: ref.group, chatId: ref.chatId };
            else if (ref && scenarioOpen())
                settings().last = { kind: 'chat', ...ref };
            saveSettings();
        }
        // the chat was switched (maybe from SillyTavern's own list): the game follows the open chat
        // the world state follows the chat: a Mundi save keeps it even when played in SillyTavern's own chat
        void applyGameLore(); // the lorebooks this game uses go on (and the previous game's go off)
        if (game())
            refreshPrompt();
        else {
            clearPrompt();
            if (state.view === 'map' || state.view === 'scene')
                state.view = scenarioOpen() ? 'chat' : 'menu';
        }
        if (state.view === 'chat' && !scenarioOpen())
            state.view = game() ? 'scene' : 'menu';
        redraw();
    });
}
async function init() {
    settings();
    await Promise.all([loadAllWorlds(), setLang(settings().uiLang ?? 'en')]);
    mount();
    installSfx();
    addLauncher();
    addSettingsBlock();
    follow();
    if (game())
        refreshPrompt();
    else
        clearPrompt();
    if (settings().openOnStart)
        openApp();
}
const c = ctx();
c.eventSource.on(c.eventTypes.APP_READY, () => { init().catch(e => console.error('[Mundi] init', e)); });
// `Mundi.ledger()` in the console: what the open messages changed (one row per message)
globalThis.Mundi = { open: openApp, close: closeApp, ledger: () => console.table(ledger()) };
