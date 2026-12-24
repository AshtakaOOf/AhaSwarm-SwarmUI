import { toast, dismiss } from './ahakit/toasts.svelte';
import { api } from './api/swarm';
import { onSession, swarmRoot } from './api/client';
import type { SessionInfo } from './api/types';
import { suppressAppVersionToast, updateAndReload } from './pwa.svelte';

let reloadShown = false;
let paramToast: number | null = null;
let version: string | null = null;
let baseline: Set<string> | null = null;
let checking: Promise<void> | null = null;
let lastCheck = 0;

// dev mode appends a per-start .DEV stamp
const commit = (v: string) => v.replace(/\.DEV\d*$/, '');

function suggestReload(): void {
    if (reloadShown) return;
    reloadShown = true;
    suppressAppVersionToast();
    if (paramToast != null) {
        dismiss(paramToast);
        paramToast = null;
    }
    toast('SwarmUI has updated since you opened the page.', {
        kind: 'warning',
        timeout: 0,
        action: { label: 'Reload', onclick: () => { void updateAndReload(); } },
    });
}

function suggestParamReload(): void {
    if (paramToast != null || reloadShown) return;
    paramToast = toast('New parameters are available.', {
        kind: 'info',
        timeout: 0,
        action: {
            label: 'Reload params',
            onclick: () => {
                void import('./state/params.svelte').then(m => m.paramState.load()).catch(() => {});
            },
        },
    });
}

export function noteParamIds(ids: string[]): void {
    baseline = new Set(ids);
    if (paramToast != null) {
        dismiss(paramToast);
        paramToast = null;
    }
}

function noteVersion(v: string | null | undefined): void {
    if (!v) return;
    if (version == null) {
        version = v;
    }
    else if (commit(v) !== commit(version)) {
        suggestReload();
    }
}

function onNewSession(s: SessionInfo): void {
    noteVersion(s.version);
}

async function servedSwarmVersion(): Promise<string | null> {
    const res = await fetch(`${swarmRoot}Text2Image`, { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return null;
    return (await res.text()).match(/[?&]vary=([^"'\s&]+)/)?.[1] ?? null;
}

export function checkSwarmUpdates(force = false): Promise<void> {
    if (checking) return checking;
    if (version == null || document.hidden) return Promise.resolve();
    if (!force && Date.now() - lastCheck < 10_000) return Promise.resolve();
    lastCheck = Date.now();
    checking = (async () => {
        try {
            noteVersion(await servedSwarmVersion());
        }
        catch {}
        try {
            if (baseline && !reloadShown) {
                const d = await api.listT2IParams();
                if (baseline && d.list.some((p: { id: string }) => !baseline!.has(p.id))) {
                    suggestParamReload();
                }
            }
        }
        catch {}
    })().finally(() => { checking = null; });
    return checking;
}

export function watchSwarmUpdates(): void {
    onSession(onNewSession);
}
