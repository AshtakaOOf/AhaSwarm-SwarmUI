import { cleanModelName, paramState } from './params.svelte';
import { selectModel } from './models';
import { metadataModelHash, resolveMetadataModel } from './modelMatch.svelte';

export interface MetaModelRef {
    id: string;
    param: string;
    name: string;
    hash?: string;
}

export interface MetaLoraRef {
    name: string;
    hash?: string;
    weight: number;
    confinement: number;
}

export type ExtraKind = 'vae' | 'embedding' | 'controlnet';

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v ? v.split(',') : []).map(s => s.trim());

const prettyModelParam = (id: string) => id.replace(/vae$/i, ' VAE').replace(/model$/i, ' Model').replace(/_/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase()).replace(/ +/g, ' ');

const SKIP_MODEL = new Set(['none', 'automatic', '(none)']);

const paramOf = (id: string) => paramState.byId[id] ?? paramState.byId[id.toLowerCase()];

const modelNames = (v: unknown): string[] => {
    if (typeof v === 'string') return v ? [v] : [];
    if (Array.isArray(v)) return v.flatMap(modelNames);
    if (v && typeof v === 'object' && typeof (v as any).name === 'string') return [(v as any).name];
    return [];
};

const isModelParam = (id: string, p?: { type?: string } | null) => {
    const k = id.toLowerCase();
    if (k === 'automaticvae' || k === 'loras' || k === 'loraweights' || k === 'lorasectionconfinement') return false;
    return k === 'model' || p?.type === 'model' || /(?:model|vae)$/i.test(id) || /embed/i.test(id);
};

function extraKind(id: string, p?: { subtype?: string | null } | null): ExtraKind | null {
    const k = id.toLowerCase().replace(/[^a-z]/g, '');
    const sub = `${p?.subtype ?? ''}`.toLowerCase().replace(/[^a-z]/g, '');
    if (sub === 'vae' || k === 'vae' || k.endsWith('vae')) return 'vae';
    if (sub === 'embedding' || k.includes('embed')) return 'embedding';
    if (sub === 'controlnet' || k.includes('controlnet')) return 'controlnet';
    return null;
}

export const isExtraModel = (id: string) => extraKind(id, paramOf(id)) != null;

const EXTRA_LABEL: Record<ExtraKind, [string, string]> = {
    vae: ['VAE', 'VAEs'],
    embedding: ['Embedding', 'Embeddings'],
    controlnet: ['ControlNet', 'ControlNets'],
};

export function extrasLabel(refs: MetaModelRef[]): string {
    const kinds = [...new Set(refs.map(r => extraKind(r.id, paramOf(r.id))).filter((k): k is ExtraKind => !!k))];
    if (kinds.length === 1) {
        const [one, many] = EXTRA_LABEL[kinds[0]];
        return refs.length > 1 ? many : one;
    }
    return 'Other';
}

const absorb = (into: Record<string, any>, id: string, v: unknown) => {
    const add = modelNames(v).filter(n => !SKIP_MODEL.has(n.toLowerCase()));
    if (!id || !add.length) return;
    const cur = modelNames(into[id]);
    const have = new Set(cur.map(n => cleanModelName(n).toLowerCase()));
    const more = add.filter(n => !have.has(cleanModelName(n).toLowerCase()));
    if (!more.length) return;
    const all = [...cur, ...more];
    into[id] = all.length === 1 ? all[0] : all;
};

// pull model names from sui_image_params, sui_models, and extra data (embeddings live there)
export function metadataModels(params: Record<string, any>, raw?: any, extra?: Record<string, any>): MetaModelRef[] {
    const merged: Record<string, any> = { ...params };
    if (Array.isArray(raw?.sui_models)) {
        for (const m of raw.sui_models) absorb(merged, `${m?.param ?? ''}`, m?.name);
    }
    for (const [id, v] of Object.entries(extra ?? raw?.sui_extra_data ?? {})) {
        if (isModelParam(id, paramOf(id))) absorb(merged, id, v);
    }
    const out: MetaModelRef[] = [];
    for (const [id, v] of Object.entries(merged)) {
        const p = paramOf(id);
        if (!isModelParam(id, p)) continue;
        for (const name of modelNames(v)) {
            if (SKIP_MODEL.has(name.toLowerCase())) continue;
            out.push({ id: p?.id ?? id, param: p?.name ?? prettyModelParam(id), name: cleanModelName(name), hash: metadataModelHash(raw, id, name) });
        }
    }
    const order: Record<string, number> = { vae: 1, embedding: 2, controlnet: 3 };
    return out.sort((a, b) => {
        const ea = isExtraModel(a.id), eb = isExtraModel(b.id);
        if (a.id === 'model' || b.id === 'model') return Number(b.id === 'model') - Number(a.id === 'model');
        if (ea !== eb) return Number(ea) - Number(eb);
        return (order[extraKind(a.id, paramOf(a.id)) ?? ''] ?? 0) - (order[extraKind(b.id, paramOf(b.id)) ?? ''] ?? 0);
    });
}

export function metadataLoras(params: Record<string, any>, raw?: any): MetaLoraRef[] {
    const weights = list(params['loraweights']), conf = list(params['lorasectionconfinement']);
    return list(params['loras']).filter(Boolean).map((name, i) => ({
        name: cleanModelName(name),
        hash: metadataModelHash(raw, 'loras', name),
        weight: weights[i] ? Number(weights[i]) : 1,
        confinement: conf[i] ? Number(conf[i]) : 0,
    }));
}

export const matchModelRef = (r: MetaModelRef) => resolveMetadataModel(r.id, r.name, r.hash);
export const matchLoraRef = (r: MetaLoraRef) => resolveMetadataModel('loras', r.name, r.hash);

export function isModelRefActive(r: MetaModelRef): boolean {
    const m = matchModelRef(r);
    return m.status === 'found' && cleanModelName(`${paramState.values[r.id] ?? ''}`) === m.name;
}

export function useModelRef(r: MetaModelRef): void {
    const m = matchModelRef(r);
    if (m.status !== 'found') return;
    if (r.id === 'model') {
        selectModel(m.name);
    }
    else {
        paramState.set(r.id, m.name);
    }
}

export function isLoraRefActive(r: MetaLoraRef): boolean {
    const m = matchLoraRef(r);
    return m.status === 'found' && paramState.loras.some(l => l.name === m.name);
}

export function toggleLoraRef(r: MetaLoraRef): void {
    const m = matchLoraRef(r);
    if (m.status !== 'found') return;
    if (paramState.loras.some(l => l.name === m.name)) {
        paramState.toggleLora(m.name);
    }
    else {
        paramState.addLora(m.name, r.weight, r.confinement);
    }
}
