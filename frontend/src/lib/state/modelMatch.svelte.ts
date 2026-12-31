import { api } from '../api/swarm';
import { modelListings } from '../api/modelListings.svelte';
import type { ModelInfo } from '../api/types';
import { cleanModelName, paramState } from './params.svelte';

export type ModelMatch =
    | { status: 'found'; name: string; hashed?: boolean }
    | { status: 'missing' }
    | { status: 'ambiguous'; names: string[] }
    | { status: 'unknown'; needsHashes?: string };

const SPECIAL = new Set(['', 'none', 'automatic', '(none)', '(use base)', 'use base', '-----']);
const LORA_FIELDS = ['loraweights', 'loratencweights', 'lorasectionconfinement'];

const paramOf = (id: string) => paramState.byId[id] ?? paramState.byId[id.toLowerCase()];
const clean = (name: unknown): string => cleanModelName(`${name ?? ''}`.trim().replace(/\\/g, '/'));
const key = (name: unknown): string => clean(name).toLowerCase();
const hashOf = (v: unknown): string => typeof v === 'string' ? v.trim().toLowerCase().replace(/^0x/, '') : '';

export function isReusableModel(id: string): boolean {
    return id === 'loras' || id === 'model' || paramOf(id)?.type === 'model';
}

function subtypeOf(id: string): string | null {
    const p = paramOf(id), k = id.toLowerCase();
    if (k === 'loras') return 'LoRA';
    if (p && p.type !== 'model' && k !== 'model') return null;
    if (p?.subtype) return p.subtype;
    if (k.endsWith('vae')) return 'VAE';
    if (k.includes('embed')) return 'Embedding';
    if (k.includes('controlnet')) return 'ControlNet';
    return 'Stable-Diffusion';
}

export function metadataModelHash(raw: any, id: string, name: string): string | undefined {
    if (!Array.isArray(raw?.sui_models)) return undefined;
    const n = key(name);
    let fallback: string | undefined;
    for (const m of raw.sui_models) {
        if (!m || typeof m.name !== 'string' || key(m.name) !== n) continue;
        const h = hashOf(m.hash);
        if (!h) continue;
        const param = `${m.param ?? ''}`;
        if (param.toLowerCase() === id.toLowerCase()) return h;
        if (subtypeOf(param) === subtypeOf(id)) fallback ??= h;
    }
    return fallback;
}

interface NameIndex {
    exact: Map<string, string>;
    lower: Map<string, string>;
}
const nameIndexes = new WeakMap<object, NameIndex>();

function namesFor(models: [string, string][]): NameIndex {
    let index = nameIndexes.get(models);
    if (!index) {
        index = { exact: new Map(), lower: new Map() };
        for (const entry of models) {
            const name = clean(Array.isArray(entry) ? entry[0] : entry);
            if (!index.exact.has(name)) index.exact.set(name, name);
            if (!index.lower.has(name.toLowerCase())) index.lower.set(name.toLowerCase(), name);
        }
        nameIndexes.set(models, index);
    }
    return index;
}

const hashIndexes = new WeakMap<ModelInfo[], Map<string, string[]>>();

function hashesFor(files: ModelInfo[]): Map<string, string[]> {
    let index = hashIndexes.get(files);
    if (!index) {
        index = new Map();
        for (const m of files) {
            if (!m?.name) continue;
            const meta = m.metadata && typeof m.metadata === 'object' ? m.metadata : {};
            const hashes = new Set([m, meta].flatMap(o => [o.hash, o.hash_sha256, o.sha256, o['modelspec.hash_sha256']]).map(hashOf).filter(Boolean));
            for (const h of hashes) {
                const names = index.get(h);
                if (names) names.push(clean(m.name));
                else index.set(h, [clean(m.name)]);
            }
        }
        hashIndexes.set(files, index);
    }
    return index;
}

export function resolveMetadataModel(id: string, name: string, hash?: string): ModelMatch {
    const subtype = subtypeOf(id);
    if (SPECIAL.has(name.trim().toLowerCase()) || !subtype) return { status: 'found', name };
    if (!paramState.loaded) return { status: 'unknown' };
    const models = paramState.models[subtype];
    if (!models) return { status: 'found', name };
    const index = namesFor(models);
    const local = index.exact.get(clean(name)) ?? index.lower.get(key(name));
    if (local !== undefined) return { status: 'found', name: local };
    const h = hashOf(hash);
    if (h && models.length) {
        const listing = modelListings.entries[subtype];
        if (!listing?.files) return { status: 'unknown', needsHashes: subtype };
        const matches = [...new Set(hashesFor(listing.files).get(h)?.filter(n => index.exact.has(n)) ?? [])];
        if (matches.length === 1) return { status: 'found', name: matches[0], hashed: true };
        if (matches.length > 1) return { status: 'ambiguous', names: matches };
    }
    return { status: 'missing' };
}

// listT2IParams only carries names; hashes come from the model browser's listing
export function loadModelHashes(subtype: string, retry = false): Promise<void> {
    const old = modelListings.entries[subtype];
    if (old?.pending) return old.pending;
    if (old?.files || (old?.failed && !retry)) return Promise.resolve();
    const generation = modelListings.generation;
    const pending = api.listModels(subtype, '', 20).then(res => {
        if (generation === modelListings.generation && !modelListings.entries[subtype]?.files) {
            modelListings.set(subtype, { files: res?.files ?? [] });
        }
    }).catch(() => {
        if (generation === modelListings.generation && !modelListings.entries[subtype]?.files) {
            modelListings.set(subtype, { failed: true });
        }
    });
    modelListings.set(subtype, { pending });
    return pending;
}

function toList(v: unknown): string[] {
    if (Array.isArray(v)) return v.map(x => `${x ?? ''}`.trim());
    if (v == null || v === '') return [];
    const s = `${v}`;
    if (s.trim().startsWith('[')) {
        try {
            const parsed = JSON.parse(s);
            if (Array.isArray(parsed)) return parsed.map(x => `${x ?? ''}`.trim());
        }
        catch {}
    }
    return s.split(',').map(x => x.trim());
}

const resolveReuse = (id: string, name: string, raw: any) => resolveMetadataModel(id, name, metadataModelHash(raw, id, name));

export function prepareMetadataModels(raw: any, only?: string, retry = true): Promise<void> | null {
    const metadata = raw?.sui_image_params ?? {};
    const needed = new Set<string>();
    for (const id of Object.keys(metadata)) {
        if ((only && id !== only) || !isReusableModel(id)) continue;
        const value = metadata[id];
        const names = id === 'loras' || Array.isArray(value) ? toList(value) : typeof value === 'string' ? [value] : [];
        for (const name of names) {
            const m = resolveReuse(id, name, raw);
            if (m.status === 'unknown' && m.needsHashes) needed.add(m.needsHashes);
        }
    }
    return needed.size ? Promise.all([...needed].map(s => loadModelHashes(s, retry))).then(() => {}) : null;
}

export function filterMetadataModel(id: string, value: any, raw: any): any {
    if (!isReusableModel(id) || value == null || value === '') return value;
    const resolve = (v: any): any => {
        const m = resolveReuse(id, `${v ?? ''}`, raw);
        if (m.status !== 'found') return undefined;
        return clean(v) === m.name ? v : m.name;
    };
    if (id === 'loras' || Array.isArray(value)) {
        const list = toList(value);
        const kept: string[] = [];
        let changed = false;
        for (const item of list) {
            if (!item && id === 'loras') {
                changed = true;
                continue;
            }
            const r = resolve(item);
            if (r === undefined || r !== item) changed = true;
            if (r !== undefined) kept.push(r);
        }
        if (!changed) return value;
        if (id !== 'loras' && !kept.length) return undefined;
        return Array.isArray(value) || id === 'loras' ? kept : kept.join(',');
    }
    return typeof value === 'string' ? resolve(value) : value;
}

export function filterMetadataModels(metadata: Record<string, any>, raw: any, exclude: string[] = []): void {
    for (const id of Object.keys(metadata)) {
        if (!isReusableModel(id) || exclude.includes(id)) continue;
        const value = metadata[id];
        if (value == null || value === '') continue;
        if (id === 'loras') {
            const list = toList(value);
            const keep: number[] = [];
            const names: string[] = [];
            let changed = false;
            list.forEach((name, i) => {
                const m = name ? resolveReuse(id, name, raw) : null;
                if (m?.status === 'found') {
                    keep.push(i);
                    names.push(clean(name) === m.name ? name : m.name);
                    if (names[names.length - 1] !== name) changed = true;
                }
                else {
                    changed = true;
                }
            });
            if (!changed) continue;
            metadata.loras = Array.isArray(value) ? names : names.length ? names.join(',') : [];
            for (const field of LORA_FIELDS) {
                const original = metadata[field];
                if (original == null || original === '') continue;
                const values = toList(original);
                const kept = keep.map(i => values[i] ?? '');
                metadata[field] = kept.length ? (Array.isArray(original) ? kept : kept.join(',')) : [];
            }
        }
        else {
            metadata[id] = filterMetadataModel(id, value, raw);
        }
    }
}
