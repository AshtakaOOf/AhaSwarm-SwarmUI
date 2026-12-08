import { api } from '../api/swarm';
import type { ModelInfo } from '../api/types';
import { paramState, cleanModelName } from './params.svelte';
import { ui } from './ui.svelte';
import { resolveUrl } from '../api/client';

export const SWARM_MODEL_PLACEHOLDER = 'imgs/model_placeholder.jpg';

export function hasModelPreview(path: string | null | undefined): path is string {
    return !!path && path.replace(/^\//, '') !== SWARM_MODEL_PLACEHOLDER;
}

export function modelPreviewSrc(path: string | null | undefined): string {
    if (hasModelPreview(path)) return resolveUrl(path);
    return ui.settings.modelPlaceholder === 'swarm' ? resolveUrl(SWARM_MODEL_PLACEHOLDER) : '';
}

export function modelToCurrent(m: ModelInfo): import('./params.svelte').CurrentModel {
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
    desired = name;
    // set the name immediately so the dropdown doesn't lag; class info follows
    paramState.setModel({ name, width: null, height: null, arch: null, compat: null, special: null, ...(paramState.model?.name === name ? paramState.model : {}) });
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
        return compat === cur;
    }
    return true;
}

function compatOfModel(name: string): string | null {
    const clean = cleanModelName(name);
    const hit = (paramState.models['Stable-Diffusion'] ?? []).find(([n]) => cleanModelName(n) === clean);
    return hit ? paramState.modelClasses[hit[1]]?.compat_class ?? null : null;
}

// classic greys sub-models (loras, vaes, embeddings, controlnets) that fit none of the enabled base-model params
export function isModelArchCorrect(m: ModelInfo): boolean {
    for (const p of paramState.params) {
        if (p.type !== 'model' || p.subtype !== 'Stable-Diffusion' || !paramState.isEnabled(p)) continue;
        const v = `${paramState.values[p.id] ?? ''}`;
        const compat = v ? compatOfModel(v) : null;
        if (compat && archCorrect(m, compat)) return true;
    }
    return archCorrect(m, paramState.model?.compat || null);
}
