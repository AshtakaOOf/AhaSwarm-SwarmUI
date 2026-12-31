import { load, save } from '../util/storage';
import { MOBILE_MQ } from '../util/mediaQuery.svelte';
import { api, hasPermission } from '../api/swarm';
import { canOpenPage, subFromHash, subHash, subPages } from '../nav';
import { toast as uiToast, dismiss as uiDismiss, THEMES, type ContrastMode, type MotionMode } from '$ahakit';
import { pwa } from '../pwa.svelte';

function migrate(s: LocalSettings): LocalSettings {
    // one global accent before themes had their own palettes: it becomes the dark and light themes' choice
    const old = s as LocalSettings & { accent?: string };
    if (typeof old.accent === 'string') {
        if (old.accent) {
            s.accents = { dark: old.accent, light: old.accent, ...s.accents };
        }
        delete old.accent;
    }
    s.accents = { ...s.accents };
    // the default dark theme was 'default' before every theme had its own file
    if (s.theme === 'default') {
        s.theme = 'dark';
    }
    if ('default' in s.accents) {
        s.accents = { dark: s.accents['default'], ...s.accents };
        delete s.accents['default'];
    }
    if (!THEMES.some(t => t.id === s.theme)) {
        s.theme = 'dark';
    }
    delete (s as LocalSettings & { highContrast?: unknown }).highContrast;
    if (s.output) {
        delete (s.output as OutputOptions & { imageSize?: unknown }).imageSize;
    }
    if (!['auto', 'on', 'off'].includes(s.contrast)) {
        s.contrast = 'auto';
    }
    if (!['auto', 'on', 'off'].includes(s.motion)) {
        s.motion = 'auto';
    }
    if (![80, 104, 160, 240].includes(s.historyThumbSize)) {
        s.historyThumbSize = defaults.historyThumbSize;
    }
    if (!Array.isArray(s.hiddenImageActions)) {
        s.hiddenImageActions = [...defaults.hiddenImageActions];
    }
    return s;
}

// history thumb size and output image size stay in this browser
function forServer(s: LocalSettings): Record<string, unknown> {
    const snap = { ...$state.snapshot(s) } as Record<string, unknown>;
    delete snap.historyThumbSize;
    if (snap.output && typeof snap.output === 'object') {
        delete (snap.output as { imageSize?: unknown }).imageSize;
    }
    return snap;
}

function sameVal(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

// apply remote account settings, skipping keys this browser has edited since lastSynced
function applyRemote(dest: Record<string, any>, incoming: Record<string, any>, last: Record<string, any>, cur: Record<string, any>): { changed: boolean; last: Record<string, unknown> } {
    const nextLast: Record<string, unknown> = JSON.parse(JSON.stringify(last));
    let changed = false;
    const walk = (d: Record<string, any>, inc: Record<string, any>, l: Record<string, any>, c: Record<string, any>, nl: Record<string, any>) => {
        for (const k of Object.keys(inc)) {
            const iv = inc[k];
            if (iv && typeof iv === 'object' && !Array.isArray(iv)) {
                if (typeof d[k] !== 'object' || !d[k]) {
                    d[k] = { ...(c[k] ?? {}) };
                }
                if (typeof nl[k] !== 'object' || !nl[k]) {
                    nl[k] = { ...(l[k] ?? {}) };
                }
                walk(d[k], iv, l[k] ?? {}, c[k] ?? {}, nl[k] as Record<string, any>);
                continue;
            }
            if (!sameVal(c[k], l[k])) {
                continue;
            }
            nl[k] = iv;
            if (!sameVal(c[k], iv)) {
                d[k] = iv;
                changed = true;
            }
        }
    };
    walk(dest, incoming, last, cur, nextLast);
    return { changed, last: nextLast };
}

const PORTRAIT_MQ = '(max-width: 768px) and (orientation: portrait)';
const COARSE_MQ = '(pointer: coarse)';

export type Page = 'generate' | 'simple' | 'utilities' | 'history' | 'models' | 'presets' | 'server' | 'settings';
// Classic-style bottom bar tabs on the Generate page
export type BottomTab = 'history' | 'presets' | 'Stable-Diffusion' | 'VAE' | 'LoRA' | 'Embedding' | 'ControlNet' | 'Wildcards' | 'tools';
const BOTTOM_PAGES: Record<string, BottomTab> = { history: 'history', presets: 'presets', models: 'Stable-Diffusion' };

export interface OutputOptions {
    autoClear: boolean;
    autoSwapPreviews: boolean;
    autoSwapImages: boolean;
    showSpinners: boolean;
    separateBatches: boolean;
    playVideos: boolean;
    switchToCurrent: boolean;
}

interface LocalSettings {
    showAdvanced: boolean;
    imageFit: 'contain' | 'cover';
    browserFit: 'contain' | 'cover';
    theme: string;
    contrast: ContrastMode;
    motion: MotionMode;
    hideClassicButton: boolean;
    hideTitle: boolean;
    hideFolderDepth: boolean;
    keepTabAwake: boolean;
    accents: Record<string, string>;
    lastCustomAccent: string;
    historyThumbSize: number;
    ctrlEnterGenerates: boolean;
    promptResize: number;
    showPromptTokens: boolean;
    queueMode: 'client' | 'server';
    editorDisable: 'none' | 'refiner' | 'segment' | 'both';
    skipHighResWarning: boolean;
    modelPlaceholder: 'icon' | 'swarm';
    imageActions: 'overlay' | 'above-metadata';
    hiddenImageActions: string[];
    // output gear; absent until the user file or this browser has saved it
    output?: OutputOptions;
}

const defaults: LocalSettings = {
    showAdvanced: false,
    imageFit: 'contain',
    browserFit: 'contain',
    theme: 'dark',
    contrast: 'auto',
    motion: 'auto',
    accents: {},
    lastCustomAccent: '',
    hideClassicButton: false,
    hideTitle: false,
    hideFolderDepth: true,
    keepTabAwake: false,
    historyThumbSize: 104,
    ctrlEnterGenerates: true,
    promptResize: 6,
    showPromptTokens: true,
    queueMode: 'server',
    editorDisable: 'both',
    skipHighResWarning: false,
    modelPlaceholder: 'icon',
    imageActions: 'overlay',
    hiddenImageActions: ['upscale2x'],
};

// classic hash: #<bottom tab>,<top tab>[,<sub tab or simple workflow>]
const TOP_HASH: Record<'generate' | 'simple' | 'utilities' | 'server' | 'settings', string> = {
    generate: 'Text2Image', simple: 'Simple', utilities: 'utilities_tab', server: 'server_tab', settings: 'user_tab',
};
const BOTTOM_HASH: Record<BottomTab, string> = {
    history: 'Image-History-Tab', presets: 'Presets-Tab', 'Stable-Diffusion': 'Models-Tab', VAE: 'Vaes-Tab', LoRA: 'Loras-Tab',
    Embedding: 'Embeddings-Tab', ControlNet: 'ControlNets-Tab', Wildcards: 'Wildcards-Tab', tools: 'Tools-Tab',
};
type SubOwner = 'utilities' | 'server' | 'settings';
type HashState = { page: Page; bottom?: BottomTab; sub?: [SubOwner, string]; simple?: string };
const keyOf = <K extends string>(map: Record<K, string>, v: string) => (Object.keys(map) as K[]).find(k => map[k] === v);

// an installed PWA has no address bar and must not create history entries
const HASH_KEY = 'ahaswarm.pwa.hash';
function currentHash(): string {
    return pwa.installed ? (localStorage.getItem(HASH_KEY) ?? location.hash) : location.hash;
}

function parseHash(): HashState {
    const raw = currentHash().replace('#', '');
    if (!raw.includes(',')) {
        // older aha hashes: #server, #history, #simple/<workflow>
        const [h, rest] = raw.split(/\/(.*)/);
        if (h === 'server' || h === 'settings' || h === 'utilities') {
            return { page: h };
        }
        if (h === 'simple') {
            return { page: 'simple', simple: rest ? decodeURIComponent(rest) : undefined };
        }
        return { page: 'generate', bottom: BOTTOM_PAGES[h] };
    }
    const [b, t, s] = raw.split(',');
    const out: HashState = { page: keyOf(TOP_HASH, t) ?? 'generate', bottom: keyOf(BOTTOM_HASH, b) };
    if (t === 'server_tab' && s === 'Settings-Server') {
        // classic keeps server settings in the server tab; aha has them under settings
        out.page = 'settings';
        out.sub = ['settings', 'server'];
    }
    else if (out.page === 'simple' && s) {
        out.simple = decodeURIComponent(s);
    }
    else if (s && (out.page === 'utilities' || out.page === 'server' || out.page === 'settings')) {
        const id = subFromHash(out.page, s);
        if (id) {
            out.sub = [out.page, id];
        }
    }
    return out;
}

class UiState {
    page = $state<Page>('generate');
    simpleTarget = $state<string | null>(null);
    bottomTab = $state<BottomTab>(load<BottomTab>('bottomTab', 'history'));
    settings = $state<LocalSettings>(migrate({ ...defaults, ...load<Partial<LocalSettings>>('settings', {}) }));
    paramsOpen = $state(false);
    batchOpen = $state(false);
    bottomOpen = $state(false);
    mobile = $state(typeof matchMedia === 'function' && matchMedia(MOBILE_MQ).matches);
    portrait = $state(typeof matchMedia === 'function' && matchMedia(PORTRAIT_MQ).matches);
    // touch device wider than a phone: desktop layout with touch gestures
    tablet = $state(typeof matchMedia === 'function' && !matchMedia(MOBILE_MQ).matches && matchMedia(COARSE_MQ).matches);
    historyPath = $state<string | null>(null);
    historyFilter = $state<string | null>(null);
    confirmReq = $state<{ title: string; message: string; confirmLabel: string; danger: boolean; size: 'sm' | 'md'; optionLabel?: string; skipKey?: string; resolve: (ok: boolean, option?: boolean) => void } | null>(null);
    private highResAsking = false;
    // Promise-based confirm modal (AhaKit ConfirmDialog), used instead of window.confirm
    ask(title: string, message: string, opts: { confirmLabel?: string; danger?: boolean; size?: 'sm' | 'md'; optionLabel?: string; skipKey?: string } = {}): Promise<boolean> {
        return this.askOption(title, message, opts).then(r => r.ok);
    }
    private askOption(title: string, message: string, opts: { confirmLabel?: string; danger?: boolean; size?: 'sm' | 'md'; optionLabel?: string; skipKey?: string }): Promise<{ ok: boolean; option: boolean }> {
        this.confirmReq?.resolve(false);
        return new Promise(resolve => {
            this.confirmReq = { title, message, confirmLabel: opts.confirmLabel ?? 'Confirm', danger: opts.danger ?? true, size: opts.size ?? 'sm', optionLabel: opts.optionLabel, skipKey: opts.skipKey, resolve: (ok, option) => resolve({ ok, option: !!option }) };
        });
    }

    // side length is sqrt(width * height), as in SwarmUI
    async confirmHighRes(input: Record<string, any>): Promise<boolean> {
        const w = Number(input['width']), h = Number(input['height']);
        const side = w > 0 && h > 0 ? Math.round(Math.sqrt(w * h)) : Number(input['sidelength']) || 0;
        if (side <= 2048 || this.settings.skipHighResWarning) {
            return true;
        }
        if (this.highResAsking) {
            return false;
        }
        this.highResAsking = true;
        try {
            const size = w > 0 && h > 0 ? w + '×' + h + ' (side length ' + side + ')' : 'side length ' + side;
            const r = await this.askOption('High resolution', 'Generating at ' + size + ". This is dangerous if you don't have a lot of VRAM.", { confirmLabel: 'Generate', danger: true, optionLabel: "Don't remind me again" });
            if (r.ok && r.option) {
                this.settings.skipHighResWarning = true;
                this.saveSettings();
            }
            return r.ok;
        }
        finally {
            this.highResAsking = false;
        }
    }
    sub = $state<Record<string, string>>({
        utilities: localStorage.getItem('ahaswarm.util.tab') ?? 'info',
        server: localStorage.getItem('ahaswarm.server.tab') ?? 'info',
        settings: localStorage.getItem('ahaswarm.settings.sub') ?? (localStorage.getItem('ahaswarm.settings.mode') === 'swarm' ? 'user' : 'aha'),
    });
    setSub(page: 'utilities' | 'server' | 'settings', id: string): void {
        const ids = subPages(page).map(s => s.id);
        if (ids.length && !ids.includes(id)) id = ids[0];
        this.sub[page] = id;
        localStorage.setItem(page === 'utilities' ? 'ahaswarm.util.tab' : page === 'server' ? 'ahaswarm.server.tab' : 'ahaswarm.settings.sub', id);
        this.syncHash();
    }
    // drop a hash or leftover tab the current user is not allowed to open
    clampAccess(): void {
        let changed = false;
        if (!canOpenPage(this.page)) {
            this.page = 'generate';
            changed = true;
        }
        for (const p of ['utilities', 'server', 'settings'] as const) {
            const ids = subPages(p).map(s => s.id);
            if (ids.length && !ids.includes(this.sub[p])) {
                this.sub[p] = ids[0];
                changed = true;
            }
        }
        if (changed) this.syncHash();
    }
    setSimpleTarget(name: string | null): void {
        this.simpleTarget = name;
        this.syncHash();
    }

    private applying = false;
    // open whatever the url hash points at (boot, back/forward, edited hash)
    applyHash(): void {
        const h = parseHash();
        this.applying = true;
        if (h.bottom) {
            this.showBottom(h.bottom);
        }
        if (h.sub) {
            this.setSub(h.sub[0], h.sub[1]);
        }
        this.simpleTarget = h.simple ?? null;
        this.page = h.page;
        this.applying = false;
        this.clampAccess();
    }
    hash(): string {
        const top = this.page as keyof typeof TOP_HASH;
        let h = `#${BOTTOM_HASH[this.bottomTab] ?? ''},${TOP_HASH[top] ?? TOP_HASH.generate}`;
        if (top === 'simple' && this.simpleTarget) {
            h += `,${encodeURIComponent(this.simpleTarget)}`;
        }
        else if (top === 'utilities' || top === 'server' || top === 'settings') {
            const s = subHash(top, this.sub[top]);
            if (s) {
                h += `,${s}`;
            }
        }
        return h;
    }
    // classic updateHash pushes a history entry per tab switch; a PWA keeps it in storage instead
    syncHash(): void {
        if (this.applying) {
            return;
        }
        const h = this.hash();
        if (pwa.installed) {
            localStorage.setItem(HASH_KEY, h);
            return;
        }
        if (location.hash !== h) {
            history.pushState(null, '', h);
        }
    }
    tokenizeText = $state<string | null>(null);
    fullView = $state<{ src: string; metadata: string | null } | null>(null);

    go(page: Page, bottom?: BottomTab): void {
        if (page in BOTTOM_PAGES) {
            this.showBottom(bottom ?? BOTTOM_PAGES[page]);
            page = 'generate';
        }
        if (!canOpenPage(page)) page = 'generate';
        this.page = page;
        this.syncHash();
    }

    showBottom(tab: BottomTab): void {
        this.bottomTab = tab;
        save('bottomTab', tab);
        this.syncHash();
    }

    // bumped by openBottom; the generate page expands its browser pane on change
    bottomOpenReq = $state(0);
    // switch the bottom browser to a tab and expand it if collapsed
    openBottom(tab: BottomTab): void {
        this.showBottom(tab);
        this.bottomOpenReq++;
    }

    private settingsTimer: ReturnType<typeof setTimeout> | undefined;
    private lastSynced: string | null = null;
    // cheap server-side revision of account-synced settings (AhaSwarm file + Swarm user settings)
    accountRev: string | null = null;

    private markSynced(rev?: string | null): void {
        if (rev) {
            this.accountRev = rev;
        }
        this.lastSynced = JSON.stringify(forServer(this.settings));
    }

    async loadSettings(): Promise<void> {
        try {
            const { settings, rev } = await api.ahaGetSettings();
            // this browser's output options, seeded before the request, if the user file has none yet
            const seeded = this.settings.output;
            const thumb = this.settings.historyThumbSize;
            if (settings && Object.keys(settings).length) {
                const remote = settings as Partial<LocalSettings> & { historyThumbSize?: unknown; output?: OutputOptions & { imageSize?: unknown } };
                const remoteOutput = remote.output && typeof remote.output === 'object' ? remote.output : undefined;
                const strip = 'historyThumbSize' in remote || !!(remoteOutput && 'imageSize' in remoteOutput);
                this.settings = migrate({ ...defaults, ...remote, historyThumbSize: thumb, output: remoteOutput ?? seeded });
                const snap = $state.snapshot(this.settings);
                save('settings', snap);
                if (strip || (!remoteOutput && snap.output)) {
                    if (hasPermission('edit_user_settings')) {
                        const r = await api.ahaSaveSettings(forServer(this.settings));
                        this.markSynced(r?.rev ?? rev);
                        return;
                    }
                }
            }
            else if (hasPermission('edit_user_settings')) {
                const r = await api.ahaSaveSettings(forServer(this.settings));
                this.markSynced(r?.rev ?? rev);
                return;
            }
            this.markSynced(rev);
        }
        finally {
            settingsApplied?.();
        }
    }

    // pull account settings without writing them back or overwriting a local edit in progress
    async refreshSettings(): Promise<void> {
        const { settings, rev } = await api.ahaGetSettings();
        if (rev) {
            this.accountRev = rev;
        }
        if (!settings || !Object.keys(settings).length) {
            return;
        }
        const remote = settings as Partial<LocalSettings> & { output?: OutputOptions };
        const cur = forServer(this.settings);
        const last = this.lastSynced ? JSON.parse(this.lastSynced) as Record<string, any> : cur;
        const incoming = forServer(migrate({
            ...defaults,
            ...remote,
            historyThumbSize: this.settings.historyThumbSize,
            output: { ...(this.settings.output ?? {}), ...(remote.output && typeof remote.output === 'object' ? remote.output : {}) } as OutputOptions,
        }));
        const dest = { ...$state.snapshot(this.settings) } as LocalSettings;
        const result = applyRemote(dest as unknown as Record<string, any>, incoming, last, cur);
        if (result.changed) {
            this.settings = migrate(dest);
            save('settings', $state.snapshot(this.settings));
        }
        this.lastSynced = JSON.stringify(result.last);
    }

    saveSettings(): void {
        const snap = $state.snapshot(this.settings);
        save('settings', snap);
        clearTimeout(this.settingsTimer);
        if (!hasPermission('edit_user_settings')) {
            return;
        }
        this.settingsTimer = setTimeout(() => {
            this.settingsTimer = undefined;
            const sent = forServer(this.settings);
            api.ahaSaveSettings(sent).then(r => {
                this.lastSynced = JSON.stringify(sent);
                if (r?.rev) {
                    this.accountRev = r.rev;
                }
            }).catch(e => console.warn('AhaSaveSettings failed', e));
        }, 600);
    }

    toast(message: string, kind: 'info' | 'success' | 'warning' | 'error' = 'info', timeout?: number): number {
        return uiToast(message, { kind, ...(timeout !== undefined ? { timeout } : {}) });
    }

    dismissToast(id: number): void {
        uiDismiss(id);
    }

    error(e: unknown): void {
        const msg = e instanceof Error ? e.message : String(e);
        this.toast(msg, 'error');
    }
}

let settingsApplied: (() => void) | undefined;
export function afterSettingsLoad(fn: () => void): void {
    settingsApplied = fn;
}

export const ui = new UiState();
ui.applyHash();

// css reads the device mode from the root, so it follows ui instead of repeating media queries
function syncRootMode() {
    const root = document.documentElement;
    root.toggleAttribute('data-mobile', ui.mobile);
    root.toggleAttribute('data-tablet', ui.tablet);
    root.toggleAttribute('data-portrait', ui.portrait);
}
syncRootMode();

if (typeof matchMedia === 'function') {
    const mq = matchMedia(MOBILE_MQ);
    mq.addEventListener('change', () => {
        ui.mobile = mq.matches;
        syncRootMode();
        if (!mq.matches) {
            ui.paramsOpen = false;
            ui.batchOpen = false;
        }
    });
    const cq = matchMedia(COARSE_MQ);
    const syncTablet = () => {
        ui.tablet = !mq.matches && cq.matches;
        syncRootMode();
    };
    mq.addEventListener('change', syncTablet);
    cq.addEventListener('change', syncTablet);
    const pq = matchMedia(PORTRAIT_MQ);
    pq.addEventListener('change', () => {
        ui.portrait = pq.matches;
        syncRootMode();
    });
}
