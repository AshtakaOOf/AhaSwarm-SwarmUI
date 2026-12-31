import { api, outputPrefix } from '../api/swarm';
import { cleanModelName, paramState } from './params.svelte';
import { gen } from './gen.svelte';
import { ui } from './ui.svelte';
import { fileName, parseMetadata } from '../util/metadata';
import { resolveUrl } from '../api/client';
import { selectModel } from './models';
import { prepareMetadataModels } from './modelMatch.svelte';
import { userSettings } from './usersettings.svelte';

export function historyPath(src: string): string | null {
    if (src.startsWith('data:')) {
        return null;
    }
    let s = src.replace(/^\/+/, '');
    const prefix = outputPrefix() + '/';
    if (s.startsWith(prefix)) {
        s = s.substring(prefix.length);
    }
    else if (s.startsWith('View/')) {
        s = s.split('/').slice(2).join('/');
    }
    else if (s.startsWith('Output/')) {
        s = s.substring('Output/'.length);
    }
    return decodeURIComponent(s.split('?')[0]);
}

// classic copy_current_image_params
export function reuseParams(metadata: string | null): void {
    const meta = parseMetadata(metadata);
    if (!meta || !Object.keys(meta.params).length) {
        ui.toast('No parameters to copy!', 'warning');
        return;
    }
    const apply = () => {
        const applied = paramState.reuseMetadata(meta.raw);
        if (paramState.values['model']) {
            selectModel(`${paramState.values['model']}`);
        }
        ui.toast(`Reused ${applied.length} parameters.`, 'success');
        ui.go('generate');
    };
    const pending = prepareMetadataModels(meta.raw);
    if (pending) void pending.then(apply);
    else apply();
}

async function toDataUrl(src: string): Promise<string> {
    if (src.startsWith('data:')) {
        return src;
    }
    const blob = await (await fetch(resolveUrl(src))).blob();
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
    });
}

function naturalSize(dataUrl: string): Promise<[number, number]> {
    return new Promise((resolve) => {
        if (dataUrl.startsWith('data:video')) {
            const v = document.createElement('video');
            v.onloadedmetadata = () => resolve([v.videoWidth, v.videoHeight]);
            v.onerror = () => resolve([0, 0]);
            v.src = dataUrl;
            return;
        }
        const img = new Image();
        img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
        img.onerror = () => resolve([0, 0]);
        img.src = dataUrl;
    });
}

export async function useAsInit(src: string): Promise<void> {
    const p = paramState.byId['initimage'];
    if (!p) {
        ui.toast('Init Image parameter not found (custom workflow?).', 'warning');
        return;
    }
    try {
        const data = await toDataUrl(src);
        const [w, h] = await naturalSize(data);
        paramState.values['initimage'] = { data, filename: fileName(src), resolution: w && h ? `${w}x${h}` : undefined };
        for (const g of paramState.groupChain(p.group)) {
            if (g.toggles) {
                paramState.groupToggles[g.id] = true;
            }
            paramState.groupOpen[g.id] = true;
        }
        if (p.toggleable) {
            paramState.toggles['initimage'] = true;
        }
        ui.toast('Set as init image.', 'success');
    }
    catch (e) {
        ui.error(e);
    }
}

export async function upscale2x(src: string): Promise<void> {
    try {
        const data = await toDataUrl(src);
        const [w, h] = await naturalSize(data);
        const overrides: Record<string, any> = { initimage: data, images: 1, aspectratio: 'Custom', width: w * 2, height: h * 2 };
        if (!paramState.isEnabled(paramState.byId['initimagecreativity'] ?? ({} as any))) {
            overrides['initimagecreativity'] = 0.4;
        }
        gen.generate(overrides);
    }
    catch (e) {
        ui.error(e);
    }
}

export function viewInHistory(src: string): void {
    const path = historyPath(src);
    if (!path) {
        return;
    }
    ui.historyPath = path.includes('/') ? path.substring(0, path.lastIndexOf('/')) : '';
    ui.go('generate', 'history');
}

const HISTORY_FILTER_KEYS: Record<string, string> = { 'Stable-Diffusion': 'Model', LoRA: 'LoRAs', Embedding: 'used_embeddings' };

export const canBrowseModelHistory = (subtype: string) => subtype in HISTORY_FILTER_KEYS;

export function browseModelHistory(subtype: string, modelName: string): void {
    const key = HISTORY_FILTER_KEYS[subtype];
    if (!key) {
        return;
    }
    ui.historyFilter = `${key}: ${cleanModelName(modelName)}`;
    ui.go('generate', 'history');
}

export async function confirmDelete(count = 1, shift = false): Promise<boolean> {
    const ask = `${userSettings.get('ui.checkifsurebeforedelete', true)}` !== 'false';
    if (!ask || shift) {
        return true;
    }
    const one = count === 1;
    const body = `${one ? 'The file is' : `All ${count} files are`} permanently deleted from disk. This cannot be undone.`;
    return ui.ask(one ? 'Delete this image?' : `Delete ${count} images?`, body, { confirmLabel: 'Delete', skipKey: ui.mobile ? undefined : 'Shift' });
}

export async function confirmAndDelete(src: string, shift = false): Promise<boolean> {
    if (!(await confirmDelete(1, shift))) {
        return false;
    }
    const behavior = `${userSettings.get('ui.deleteimagebehavior', 'next')}`;
    const idx = gen.ordered.findIndex(o => o.src === src);
    const ok = await deleteImage(src);
    if (ok && gen.current === null && behavior !== 'nothing' && idx !== -1 && gen.ordered.length) {
        gen.current = gen.ordered[Math.min(behavior === 'next' ? idx : Math.max(0, idx - 1), gen.ordered.length - 1)];
    }
    return ok;
}

const imageDeletedListeners = new Set<(path: string) => void>();

export function onImageDeleted(fn: (path: string) => void): () => void {
    imageDeletedListeners.add(fn);
    return () => {
        imageDeletedListeners.delete(fn);
    };
}

export async function deleteImage(src: string): Promise<boolean> {
    const path = historyPath(src);
    if (!path) {
        return false;
    }
    try {
        await api.deleteImage(path);
        gen.outputs = gen.outputs.filter(o => o.src !== src);
        if (gen.current?.src === src) {
            gen.current = null;
        }
        if (ui.fullView?.src === src) {
            ui.fullView = null;
        }
        for (const fn of imageDeletedListeners) {
            fn(path);
        }
        ui.toast('Image deleted.', 'success');
        return true;
    }
    catch (e) {
        ui.error(e);
        return false;
    }
}

export async function toggleStar(src: string): Promise<boolean | null> {
    const path = historyPath(src);
    if (!path) {
        return null;
    }
    try {
        const res = await api.toggleImageStarred(path);
        ui.toast(res.new_state ? 'Starred.' : 'Unstarred.', 'success');
        return res.new_state;
    }
    catch (e) {
        ui.error(e);
        return null;
    }
}

export async function refineImage(src: string, metadata: string | null): Promise<void> {
    if (!paramState.groups['refineupscale']) {
        ui.toast('Refine / Upscale group not found (custom workflow?).', 'warning');
        return;
    }
    try {
        const data = await toDataUrl(src);
        const overrides: Record<string, any> = { initimage: data, initimagecreativity: 0, images: 1 };
        // classic user setting RefineImageStartSize
        const startSize = `${userSettings.get('ui.refineimagestartsize', 'Image Aspect, User Size')}`;
        if (startSize !== 'User Size' && paramState.byId['width'] && paramState.byId['height']) {
            let [w, h] = await naturalSize(data);
            if (w && h) {
                if (startSize === 'Image Aspect, User Size') {
                    const scale = Math.sqrt(Number(paramState.values['width']) * Number(paramState.values['height']) / (w * h));
                    w *= scale;
                    h *= scale;
                }
                const precision = paramState.resolutionPrecision();
                overrides['aspectratio'] = 'Custom';
                overrides['width'] = Math.round(w / precision) * precision;
                overrides['height'] = Math.round(h / precision) * precision;
            }
        }
        const params = parseMetadata(metadata)?.params ?? {};
        if ('seed' in params && !('refinercontrolpercentage' in params)) {
            overrides['seed'] = params['seed'];
        }
        const initOrig = paramState.groupToggles['initimage'];
        const refineOrig = paramState.groupToggles['refineupscale'];
        if ('initimage' in paramState.groupToggles) {
            paramState.groupToggles['initimage'] = false;
        }
        paramState.groupToggles['refineupscale'] = true;
        try {
            gen.generate(overrides);
        }
        finally {
            if (initOrig !== undefined) {
                paramState.groupToggles['initimage'] = initOrig;
            }
            paramState.groupToggles['refineupscale'] = refineOrig;
        }
    }
    catch (e) {
        ui.error(e);
    }
}

// classic "Run SeedVR": only the SeedVR group's params (plus a few always kept) go to the server
export async function runSeedVR(src: string, metadata: string | null): Promise<void> {
    const model = paramState.values['seedvrmodel'];
    if (!model || model === 'None') {
        ui.toast('Select a SeedVR Model before using SeedVR.', 'error');
        return;
    }
    try {
        const data = await toDataUrl(src);
        const [width, height] = await naturalSize(data);
        const overrides: Record<string, any> = { model, seedvronly: true, noloadmodels: true, images: 1, width, height, initimage: data };
        const source = parseMetadata(metadata)?.params;
        overrides['prompt'] = source?.['prompt'] ?? '';
        overrides['negativeprompt'] = source?.['negativeprompt'] ?? '';
        if (source?.['seed'] != null && !('seedvrmodel' in source)) {
            overrides['seed'] = source['seed'];
        }
        const retained = new Set([...Object.keys(overrides), 'prompt', 'negativeprompt', 'seed', 'videoformat', 'colordepth', 'preferreddtype', 'modelattentionbackend', 'vaetilesize', 'vaetileoverlap', 'vaetemporaltilesize', 'vaetemporaltileoverlap']);
        for (const p of Object.values(paramState.byId)) {
            if (p.always_retain || paramState.groupChain((p as any).original_group || p.group).some(g => g.id === 'seedvr')) {
                retained.add(p.id);
            }
        }
        const original = paramState.groupToggles['seedvr'];
        paramState.groupToggles['seedvr'] = true;
        try {
            gen.generate(overrides, true, (input) => {
                for (const key of Object.keys(input)) {
                    if (!retained.has(key)) {
                        delete input[key];
                    }
                }
                if (source) {
                    input['extra_metadata'] = { seedvr_source_metadata: metadata };
                }
            });
        }
        finally {
            paramState.groupToggles['seedvr'] = original;
        }
    }
    catch (e) {
        ui.error(e);
    }
}

export async function useAsImagePrompt(src: string): Promise<void> {
    if (!paramState.byId['promptimages']) {
        ui.toast('Image prompting is not available.', 'warning');
        return;
    }
    try {
        const data = await toDataUrl(src);
        paramState.values['promptimages'] = [...(paramState.values['promptimages'] ?? []), { data, filename: fileName(src) }];
        ui.toast('Added as an image prompt.', 'success');
    }
    catch (e) {
        ui.error(e);
    }
}

export async function openInFolder(src: string): Promise<void> {
    const path = historyPath(src);
    if (path) {
        try {
            await api.openImageFolder(path);
        }
        catch (e) {
            ui.error(e);
        }
    }
}
