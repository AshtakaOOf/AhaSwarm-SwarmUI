import { api } from '../api/swarm';
import type { ModelInfo } from '../api/types';
import { paramState, cleanModelName } from './params.svelte';
import { ui } from './ui.svelte';
import { presetState } from './presets.svelte';
import { promptHasWildcard, toggleWildcardInPrompt } from '../util/wildcard';
import { resolveUrl } from '../api/client';

const SWARM_MODEL_PLACEHOLDER = 'imgs/model_placeholder.jpg';

export function hasModelPreview(path: string | null | undefined): path is string {
    return !!path && path.replace(/^\//, '') !== SWARM_MODEL_PLACEHOLDER;
}

export function modelPreviewSrc(path: string | null | undefined): string {
    if (hasModelPreview(path)) return resolveUrl(path);
    return ui.settings.modelPlaceholder === 'swarm' ? resolveUrl(SWARM_MODEL_PLACEHOLDER) : '';
}

function modelToCurrent(m: ModelInfo): import('./params.svelte').CurrentModel {
    const any = m as any;
    return {
        name: cleanModelName(m.name),
        width: any.standard_width ?? null,
        height: any.standard_height ?? null,
        arch: m.architecture ?? null,
        compat: any.compat_class ?? null,
        special: any.special_format ?? null,
    };
}

let desired: string | null = null;

export async function selectModel(name: string, known?: ModelInfo): Promise<void> {
    if (!name) {
        return;
    }
    if (known) {
        paramState.setModel(modelToCurrent(known));
        return;
    }
    const cur = paramState.model;
    const same = !!cur?.name && cleanModelName(cur.name) === cleanModelName(name);
    // classic skips reloading when the desired model is already current, ignoring the file extension
    if (same && cur && cur.width != null) {
        return;
    }
    desired = name;
    // set the name immediately so the dropdown doesn't lag; class info follows
    paramState.setModel({ name, width: null, height: null, arch: null, compat: null, special: null, ...(same && cur ? cur : {}), ...(same ? { name } : {}) });
    try {
        const res = await api.describeModel(name);
        if (desired !== name) {
            return;
        }
        paramState.setModel(modelToCurrent(res.model));
    }
    catch (e) {
        ui.error(e);
    }
}

export async function ensureCurrentModel(): Promise<void> {
    if (paramState.model?.name) {
        if (paramState.model.width == null) {
            await selectModel(paramState.model.name);
        }
        return;
    }
    try {
        const res = await api.listLoadedModels();
        if (res.models?.length) {
            paramState.setModel(modelToCurrent(res.models[0]));
        }
    }
    catch { }
}

// classic isModelArchCorrect for one current compat class; base models (no '/' in architecture) are never incompatible
function archCorrect(m: ModelInfo, cur: string | null): boolean {
    const arch = m.architecture ?? '', compat = m.compat_class;
    if (compat && cur && arch.includes('/')) {
        if (arch.endsWith('/vae') && compat.startsWith('stable-diffusion-v3') && cur.startsWith('stable-diffusion-v3')) return true;
        if (arch.endsWith('/vae') && compat.startsWith('flux-1') && cur.startsWith('hidream-i1')) return true;
        if (arch.endsWith('/lora') && compat.startsWith('flux-1') && cur.startsWith('chroma')) return true;
        if (arch.endsWith('/lora') && compat === 'minimax-h3' && cur === 'minimax-h3-image') return true;
        return compat === cur;
    }
    return true;
}

const archIndexes = new WeakMap<[string, string][], Map<string, string>>();
function archOfModel(subtype: string, name: string): string | null {
    const list = paramState.models[subtype];
    if (!list) return null;
    let index = archIndexes.get(list);
    if (!index) {
        index = new Map();
        for (const [n, arch] of list) {
            const clean = cleanModelName(n);
            if (!index.has(clean)) index.set(clean, arch);
        }
        archIndexes.set(list, index);
    }
    return index.get(cleanModelName(name)) ?? null;
}

function compatOfModel(name: string): string | null {
    const arch = archOfModel('Stable-Diffusion', name);
    return arch ? paramState.modelClasses[arch]?.compat_class ?? null : null;
}

const NONE = new Set(['', 'none', '(none)', 'automatic']);
const PROMPT_TAG = /<(lora|embedding|embed):([^>:]+)/gi;

// sub-models in use: enabled loras, vae and controlnet params, plus <lora:>/<embed:> tags in the prompts
function enabledSubModels(): ModelInfo[] {
    const out: ModelInfo[] = [];
    const add = (subtype: string, name: string) => {
        const architecture = archOfModel(subtype, name);
        if (architecture) out.push({ name: cleanModelName(name), architecture, compat_class: paramState.modelClasses[architecture]?.compat_class });
    };
    for (const l of paramState.byId['loras'] ? paramState.loras : []) add('LoRA', l.name);
    for (const p of paramState.params) {
        if (p.type !== 'model' || (p.subtype !== 'VAE' && p.subtype !== 'ControlNet') || !paramState.isEnabled(p)) continue;
        const v = `${paramState.values[p.id] ?? ''}`.trim();
        if (!NONE.has(v.toLowerCase())) add(p.subtype, v);
    }
    for (const key of ['prompt', 'negativeprompt']) {
        for (const [, kind, name] of `${paramState.values[key] ?? ''}`.matchAll(PROMPT_TAG)) {
            add(kind.toLowerCase() === 'lora' ? 'LoRA' : 'Embedding', name.trim());
        }
    }
    return out;
}

// warn when the user enables an incompatible sub-model, or switches the main model while incompatible ones are enabled
let compatWatch: { main: string; bad: Set<string> } | null = null;
export function checkIncompatibleEnabled(): void {
    const main = paramState.model?.name ?? '';
    // skip until loaded, and while the main model's class info is still being fetched
    const m = paramState.model;
    if (!paramState.loaded || (main && m?.width == null && m?.arch == null && m?.compat == null)) return;
    const bad = new Set(enabledSubModels().filter(m => !isModelArchCorrect(m)).map(m => m.name));
    const prev = compatWatch;
    compatWatch = { main, bad };
    if (!prev) return; // initial load
    const fresh = [...bad].filter(n => prev.main !== main || !prev.bad.has(n));
    if (!fresh.length) return;
    const names = fresh.map(n => n.split('/').pop()).join(', ');
    ui.toast(`${names} ${fresh.length > 1 ? "aren't" : "isn't"} compatible with ${main || 'the current model'}`, 'warning');
}

// classic greys sub-models (loras, vaes, embeddings, controlnets) that fit none of the enabled base-model params
export function modelArchChecker(): (m: ModelInfo) => boolean {
    const compats: string[] = [];
    for (const p of paramState.params) {
        if (p.type !== 'model' || p.subtype !== 'Stable-Diffusion' || !paramState.isEnabled(p)) continue;
        const v = `${paramState.values[p.id] ?? ''}`;
        const compat = v ? compatOfModel(v) : null;
        if (compat) compats.push(compat);
    }
    const main = paramState.model?.compat || null;
    return (m) => compats.some((compat) => archCorrect(m, compat)) || archCorrect(m, main);
}

export function isModelArchCorrect(m: ModelInfo): boolean {
    return modelArchChecker()(m);
}

// shared by the models browser and the model selector's right-click info modal
export const modelFoldersOf = (files: { name: string }[]) =>
    [...new Set(files.map(f => f.name.includes('/') ? f.name.substring(0, f.name.lastIndexOf('/')) : ''))].filter(Boolean).sort();

export const isModelStarred = (subtype: string, m: ModelInfo) => (presetState.userData?.starred_models?.[subtype] ?? []).includes(m.name);

export async function toggleModelStar(subtype: string, m: ModelInfo): Promise<void> {
    const all: Record<string, string[]> = JSON.parse(JSON.stringify(presetState.userData?.starred_models ?? {}));
    const list = (all[subtype] ?? []).filter(n => n !== m.name);
    if (!isModelStarred(subtype, m)) {
        list.push(m.name);
    }
    if (list.length) {
        all[subtype] = list;
    }
    else {
        delete all[subtype];
    }
    if (presetState.userData) {
        presetState.userData.starred_models = all;
    }
    try {
        await api.setStarredModels(all);
    }
    catch (e) {
        ui.error(e);
    }
}

const embedChunk = (m: ModelInfo) => `<embed:${cleanModelName(m.name)}>`;

export function isModelActive(subtype: string, m: ModelInfo): boolean {
    switch (subtype) {
        case 'Stable-Diffusion':
        case 'VAE': {
            const v = subtype === 'Stable-Diffusion' ? paramState.values['model'] : paramState.values['vae'];
            return v === cleanModelName(m.name) || v === m.name;
        }
        case 'LoRA': return paramState.loras.some(l => l.name === cleanModelName(m.name));
        case 'Embedding': return `${paramState.values['prompt'] ?? ''} ${paramState.values['negativeprompt'] ?? ''}`.includes(embedChunk(m));
        case 'Wildcards': return promptHasWildcard(`${paramState.values['prompt'] ?? ''}`, m.name);
        default: return false;
    }
}

export function modelActionLabel(subtype: string, m: ModelInfo): string {
    switch (subtype) {
        case 'Stable-Diffusion': return 'Use model';
        case 'VAE': return 'Use VAE';
        case 'LoRA': return isModelActive(subtype, m) ? 'Remove LoRA' : 'Add LoRA';
        case 'Embedding': return isModelActive(subtype, m) ? 'Remove from prompt' : (m.is_negative_embedding ? 'Add to negative' : 'Add to prompt');
        case 'Wildcards': return isModelActive(subtype, m) ? 'Remove wildcard' : 'Add wildcard';
        default: return '';
    }
}

// classic browser click callbacks; false if the subtype has no action
export function useBrowserModel(subtype: string, m: ModelInfo): boolean {
    switch (subtype) {
        case 'Stable-Diffusion':
            selectModel(cleanModelName(m.name), { ...m, name: cleanModelName(m.name) });
            return true;
        case 'VAE':
            paramState.set('vae', cleanModelName(m.name));
            return true;
        case 'LoRA':
            paramState.toggleLora(m.name, m as any);
            return true;
        case 'Embedding': {
            const key = m.is_negative_embedding ? 'negativeprompt' : 'prompt';
            const chunk = embedChunk(m);
            const cur = `${paramState.values[key] ?? ''}`;
            paramState.set(key, cur.endsWith(chunk) ? cur.slice(0, -chunk.length).trim() : `${cur} ${chunk}`.trim());
            return true;
        }
        case 'Wildcards':
            toggleWildcardInPrompt(m.name); // classic wildcardHelpers.selectWildcard
            return true;
        default:
            return false;
    }
}
