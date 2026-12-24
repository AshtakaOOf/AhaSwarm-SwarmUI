import { toast } from './ahakit/toasts.svelte';
import { api } from './api/swarm';
import { onSession } from './api/client';
import type { SessionInfo } from './api/types';

let shown = false;
let version: string | null = null;
let serverId: string | null = null;
let baseline: Set<string> | null = null;

// dev mode appends a per-start .DEV stamp
const commit = (v: string) => v.replace(/\.DEV\d*$/, '');

function suggestReload(): void {
    if (shown) return;
    shown = true;
    toast('SwarmUI has updated since you opened the page.', {
        kind: 'warning',
        timeout: 0,
        action: { label: 'Reload', onclick: () => location.reload() },
    });
}

export function noteParamIds(ids: string[]): void {
    if (!baseline) {
        baseline = new Set(ids);
    }
    else if (ids.some(id => !baseline!.has(id))) {
        suggestReload();
    }
}

function onNewSession(s: SessionInfo): void {
    if (version == null) {
        version = s.version ?? '';
        serverId = s.server_id ?? '';
        return;
    }
    const commitChanged = !!s.version && commit(s.version) !== commit(version);
    const restarted = !!s.server_id && s.server_id !== serverId;
    version = s.version || version;
    serverId = s.server_id || serverId;
    if (commitChanged) {
        suggestReload();
    }
    else if (restarted && !shown && baseline) {
        api.listT2IParams().then(d => noteParamIds(d.list.map(p => p.id))).catch(() => {});
    }
}

export function watchSwarmUpdates(): void {
    onSession(onNewSession);
}
