import LCopy from '@lucide/svelte/icons/copy';
import LDownload from '@lucide/svelte/icons/download';
import LExternalLink from '@lucide/svelte/icons/external-link';
import LEye from '@lucide/svelte/icons/eye';
import LFolder from '@lucide/svelte/icons/folder';
import LImageUp from '@lucide/svelte/icons/image-up';
import LImages from '@lucide/svelte/icons/images';
import LSend from '@lucide/svelte/icons/send';
import LStar from '@lucide/svelte/icons/star';
import LTrash2 from '@lucide/svelte/icons/trash-2';
import LWandSparkles from '@lucide/svelte/icons/wand-sparkles';
import LEraser from '@lucide/svelte/icons/eraser';
import { resolveUrl } from '../api/client';
import { hasPermission } from '../api/swarm';
import { fileName, mediaType, parseMetadata } from '../util/metadata';
import { copyText, menuGroup, type MenuItem } from '$ahakit';
import { editorState } from './editor.svelte';
import { compare } from './compare.svelte';
import { gen } from './gen.svelte';
import { paramState } from './params.svelte';
import { ui } from './ui.svelte';
import { confirmAndDelete, historyPath, openInFolder, refineImage, reuseParams, runSeedVR, toggleStar, upscale2x, useAsImagePrompt, useAsInit, viewInHistory } from './actions';

export interface ImageRef { src: string; metadata: string | null }

export const IMAGE_ACTIONS = [
    { id: 'useAsInit', label: 'Use As Init' },
    { id: 'star', label: 'Star' },
    { id: 'reuse', label: 'Reuse Parameters' },
    { id: 'useAsImagePrompt', label: 'Use As Image Prompt' },
    { id: 'edit', label: 'Edit Image' },
    { id: 'addAsLayer', label: 'Add To Editor As Layer' },
    { id: 'compare', label: 'Compare' },
    { id: 'upscale2x', label: 'Upscale 2x' },
    { id: 'refine', label: 'Refine Image' },
    { id: 'seedvr', label: 'Run SeedVR' },
    { id: 'viewInHistory', label: 'View In History' },
    { id: 'copyMetadata', label: 'Copy Raw Metadata' },
    { id: 'copyPath', label: 'Copy Path' },
    { id: 'openInFolder', label: 'Open In Folder' },
    { id: 'download', label: 'Download' },
    { id: 'openInNewTab', label: 'Open In New Tab' },
    { id: 'delete', label: 'Delete' },
    { id: 'clearCurrent', label: 'Clear current' },
    { id: 'clearFromBatch', label: 'Clear from batch' },
] as const;

export type ImageActionId = typeof IMAGE_ACTIONS[number]['id'];

export function imageActionOn(id: ImageActionId): boolean {
    return !ui.settings.hiddenImageActions.includes(id);
}

export function toggleImageAction(id: ImageActionId): void {
    const off = new Set(ui.settings.hiddenImageActions);
    if (off.has(id)) off.delete(id);
    else off.add(id);
    ui.settings.hiddenImageActions = IMAGE_ACTIONS.map(a => a.id).filter(x => off.has(x));
}

export function imageActionsSummary(): { text: string; dim?: boolean }[] {
    const hidden = IMAGE_ACTIONS.filter(a => !imageActionOn(a.id));
    if (!hidden.length) return [{ text: 'All' }];
    if (hidden.length <= 2) {
        const parts: { text: string; dim?: boolean }[] = [{ text: 'All except ' }];
        for (const [i, a] of hidden.entries()) {
            if (i) parts.push({ text: ', ' });
            parts.push({ text: a.label, dim: true });
        }
        return parts;
    }
    return [{ text: `${IMAGE_ACTIONS.length - hidden.length} of ${IMAGE_ACTIONS.length}` }];
}

export function imageViewMenu(items: MenuItem[]): MenuItem[] {
    return menuGroup('View', LEye, items);
}

export function compactMenuItems(items: MenuItem[]): MenuItem[] {
    const out: MenuItem[] = [];
    for (const it of items) {
        if (it.separator) {
            if (out.length && !out[out.length - 1].separator) out.push(it);
        }
        else out.push(it);
    }
    if (out[out.length - 1]?.separator) out.pop();
    return out;
}

function downloadImage(src: string): void {
    const a = document.createElement('a');
    a.href = resolveUrl(src);
    a.download = fileName(src) || 'image';
    a.click();
}

function imageMoreItems(c: ImageRef, ondone?: () => void): MenuItem[] {
    const kind = mediaType(c.src);
    const isData = c.src.startsWith('data:');
    const go = (fn: () => void) => () => { fn(); ondone?.(); };
    const items: MenuItem[] = [];
    const enhance: MenuItem[] = [], copies: MenuItem[] = [], opens: MenuItem[] = [];
    if (kind === 'image') {
        if (editorState.active && imageActionOn('addAsLayer')) {
            items.push({ label: 'Add To Editor As Layer', title: 'Adds this image as a new layer in the open Image Editor', onselect: go(() => { void editorState.addLayerFrom(c.src); }) });
        }
    }
    if ((kind === 'image' || kind === 'video') && imageActionOn('compare')) {
        items.push({ label: 'Compare', icon: LImages, title: 'Opens Image Compare with this image as Image 1', onselect: go(() => compare.open(c)) });
    }
    if (kind !== 'audio' && imageActionOn('upscale2x')) {
        enhance.push({ label: 'Upscale 2x', title: 'Runs an instant generation with this image as the input and scale doubled', onselect: go(() => upscale2x(c.src)) });
    }
    if (kind === 'image' && imageActionOn('refine')) {
        enhance.push({ label: 'Refine Image', title: 'Runs an instant generation with Refine / Upscale turned on', onselect: go(() => refineImage(c.src, c.metadata)) });
    }
    if ((kind === 'image' || kind === 'video') && paramState.byId['seedvrmodel'] && imageActionOn('seedvr')) {
        enhance.push({ label: 'Run SeedVR', title: 'Runs SeedVR on this image or video with the current SeedVR settings', onselect: go(() => runSeedVR(c.src, c.metadata)) });
    }
    if (!isData && imageActionOn('viewInHistory')) {
        opens.push({ label: 'View In History', icon: LFolder, title: 'Jumps the History browser to where this file is at.', onselect: go(() => viewInHistory(c.src)) });
    }
    if (c.metadata && imageActionOn('copyMetadata')) {
        copies.push({ label: 'Copy Raw Metadata', icon: LCopy, title: "Copies the raw form of the image's metadata to your clipboard (usually JSON text).", onselect: () => copyText(c.metadata!) });
    }
    if (!isData) {
        if (imageActionOn('copyPath')) copies.push({ label: 'Copy Path', title: 'Copies the relative file path of this image to your clipboard.', onselect: () => copyText(historyPath(c.src) ?? c.src) });
        if (hasPermission('local_image_folder') && imageActionOn('openInFolder')) {
            opens.push({ label: 'Open In Folder', icon: imageActionOn('viewInHistory') ? undefined : LFolder, title: 'Opens the folder containing this image in your local PC file explorer.', onselect: () => openInFolder(c.src) });
        }
    }
    if (imageActionOn('openInNewTab')) opens.push({ label: 'Open In New Tab', icon: LExternalLink, onselect: () => window.open(resolveUrl(c.src), '_blank', 'noopener') });
    items.push(...menuGroup('Upscale and Refine', LWandSparkles, enhance));
    items.push({ separator: true });
    if (imageActionOn('download')) items.push({ label: 'Download', icon: LDownload, title: 'Downloads this image to your PC.', onselect: () => downloadImage(c.src) });
    items.push(...menuGroup('Copy', LCopy, copies));
    items.push(...menuGroup('Open', LExternalLink, opens));
    if (!isData && hasPermission('user_delete_image') && imageActionOn('delete')) {
        items.push({ separator: true });
        items.push({ label: 'Delete', icon: LTrash2, danger: true, title: 'Deletes this image from the server.', onselect: (e) => confirmAndDelete(c.src, !ui.mobile && !!e?.shiftKey) });
    }
    return compactMenuItems(items);
}

function imageUseItems(c: ImageRef, current = false, ondone?: () => void): MenuItem[] {
    const kind = mediaType(c.src);
    const go = (fn: () => void) => () => { fn(); ondone?.(); };
    const use: MenuItem[] = [];
    if ((kind === 'image' || kind === 'video') && imageActionOn('useAsInit')) {
        use.push({ label: 'Use As Init', icon: LImageUp, onselect: current ? go(() => useAsInit(c.src)) : () => useAsInit(c.src) });
    }
    if (kind === 'image') {
        if (imageActionOn('useAsImagePrompt')) use.push({ label: 'Use As Image Prompt', title: 'Uses this image as an Image Prompt input', onselect: go(() => useAsImagePrompt(c.src)) });
        if (imageActionOn('edit')) use.push({ label: 'Edit Image', title: 'Opens an Image Editor for this image', onselect: () => { void editorState.open(c.src).then(ok => { if (ok) ondone?.(); }); } });
    }
    return menuGroup('Use Image', LSend, use);
}

export function imageMenuItems(c: ImageRef, starred = !!parseMetadata(c.metadata)?.raw?.is_starred): MenuItem[] {
    const main: MenuItem[] = [...imageUseItems(c)];
    if (!c.src.startsWith('data:') && hasPermission('user_star_images') && imageActionOn('star')) {
        main.push({ label: starred ? 'Unstar' : 'Star', icon: LStar, fill: starred ? 'currentColor' : undefined, onselect: () => toggleStar(c.src) });
    }
    if (imageActionOn('reuse')) main.push({ label: 'Reuse Parameters', onselect: () => reuseParams(c.metadata) });
    return compactMenuItems([...main, { separator: true }, ...imageMoreItems(c)]);
}

export function imageCurrentMoreItems(c: ImageRef, ondone?: () => void): MenuItem[] {
    const items: MenuItem[] = [...imageUseItems(c, true, ondone)];
    items.push(...imageMoreItems(c, ondone));
    if (imageActionOn('clearCurrent')) items.push(clearItem('current', [], ondone));
    return compactMenuItems(items);
}

export function clearItem(where: 'current' | 'batch', srcs: string[] = [], ondone?: () => void): MenuItem {
    const batch = where === 'batch';
    const n = srcs.length;
    return {
        label: batch ? 'Clear from batch' : 'Clear current',
        icon: LEraser,
        disabled: batch && !n,
        title: batch
            ? (n === 1
                ? 'Clears this image from the batch. It stays in history.'
                : 'Clears these images from the batch. They stay in history.')
            : 'Clears this image from the current area. It stays in the batch and history.',
        onselect: () => {
            if (batch) gen.clearFromBatch(srcs);
            else gen.clearCurrent();
            ondone?.();
        },
    };
}
