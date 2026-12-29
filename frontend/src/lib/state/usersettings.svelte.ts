import { api } from '../api/swarm';

function flatten(obj: Record<string, any>, prefix: string, out: Record<string, any>): void {
    for (const [k, v] of Object.entries(obj ?? {})) {
        if (v && typeof v === 'object' && 'value' in v) {
            if (v.type === 'group' && v.value && typeof v.value === 'object') {
                flatten(v.value, `${prefix}${k.toLowerCase()}.`, out);
            }
            else {
                out[`${prefix}${k.toLowerCase()}`] = v.value;
            }
        }
    }
}

class UserSettings {
    values = $state<Record<string, any>>({});
    tree = $state<Record<string, any> | null>(null);
    loaded = $state(false);

    async load(): Promise<void> {
        try {
            const res = await api.getUserSettings();
            const out: Record<string, any> = {};
            flatten(res.settings, '', out);
            this.values = out;
            if (JSON.stringify(this.tree) !== JSON.stringify(res.settings)) {
                this.tree = res.settings ?? {};
            }
            this.loaded = true;
        }
        catch {
        }
    }

    get<T>(id: string, def: T, ...legacyKeys: string[]): T {
        for (const key of [id, ...legacyKeys]) {
            const k = key.toLowerCase();
            if (k in this.values) {
                return this.values[k] as T;
            }
            const bare = k.startsWith('ui.') ? k.substring(3) : `ui.${k}`;
            if (bare in this.values) {
                return this.values[bare] as T;
            }
        }
        return def;
    }
}

export const userSettings = new UserSettings();
