import { api } from '../api/swarm';
import { ui } from './ui.svelte';
import { userSettings } from './usersettings.svelte';

const THROTTLE_MS = 10_000;
const POLL_MS = 20_000;

let inflight: Promise<void> | null = null;
let lastCheck = 0;

export async function noteSettingsSaved(): Promise<void> {
    try {
        const { rev } = await api.ahaGetSettingsRev();
        if (rev) {
            ui.accountRev = rev;
        }
    }
    catch { /* keep the last known rev */ }
}

async function pullIfStale(): Promise<void> {
    const { rev } = await api.ahaGetSettingsRev();
    if (!rev || rev === ui.accountRev) {
        if (rev) {
            ui.accountRev = rev;
        }
        return;
    }
    await Promise.all([
        ui.refreshSettings(),
        userSettings.load(),
    ]);
    ui.accountRev = rev;
}

/** check the cheap per-user rev, then fetch full settings only when it changed */
export function checkSettingsRev(): Promise<void> {
    if (inflight) {
        return inflight;
    }
    const now = Date.now();
    if (now - lastCheck < THROTTLE_MS) {
        return Promise.resolve();
    }
    lastCheck = now;
    inflight = pullIfStale().catch(e => console.warn('AhaGetSettingsRev failed', e)).finally(() => { inflight = null; });
    return inflight;
}

export function startSettingsSync(): () => void {
    lastCheck = Date.now();
    const onVis = () => { if (!document.hidden) void checkSettingsRev(); };
    window.addEventListener('focus', onVis);
    document.addEventListener('visibilitychange', onVis);
    const iv = setInterval(() => {
        if (document.hidden || ui.page !== 'settings') {
            return;
        }
        void checkSettingsRev();
    }, POLL_MS);
    return () => {
        window.removeEventListener('focus', onVis);
        document.removeEventListener('visibilitychange', onVis);
        clearInterval(iv);
    };
}
