import LCopy from '@lucide/svelte/icons/copy';
import LDownload from '@lucide/svelte/icons/download';
import LExternalLink from '@lucide/svelte/icons/external-link';
import LFolder from '@lucide/svelte/icons/folder';
import LImage from '@lucide/svelte/icons/image';
import LStar from '@lucide/svelte/icons/star';
import LTrash2 from '@lucide/svelte/icons/trash-2';
import LEraser from '@lucide/svelte/icons/eraser';
import { resolveUrl } from '../api/client';
import { hasPermission } from '../api/swarm';
import { fileName, mediaType, parseMetadata } from '../util/metadata';
import { copyText, type MenuItem } from '$ahakit';
import { editorState } from './editor.svelte';
import { compare } from './compare.svelte';
import { gen } from './gen.svelte';
import { confirmAndDelete, historyPath, openInFolder, refineImage, reuseParams, toggleStar, upscale2x, useAsImagePrompt, useAsInit, viewInHistory } from './actions';

export interface ImageRef { src: string; metadata: string | null }

export function downloadImage(src: string): void {
    const a = document.createElement('a');
    a.href = resolveUrl(src);
    a.download = fileName(src) || 'image';
    a.click();
}

export function imageMoreItems(c: ImageRef, ondone?: () => void): MenuItem[] {
    const kind = mediaType(c.src);
    const isData = c.src.startsWith('data:');
    const go = (fn: () => void) => () => { fn(); ondone?.(); };
    const items: MenuItem[] = [];
    if (kind === 'image') {
        items.push({ label: 'Use As Image Prompt', title: 'Uses this image as an Image Prompt input', onselect: go(() => useAsImagePrompt(c.src)) });
        items.push({ label: 'Edit Image', title: 'Opens an Image Editor for this image', onselect: () => { void editorState.open(c.src).then(ok => { if (ok) ondone?.(); }); } });
        if (editorState.active) {
            items.push({ label: 'Add To Editor As Layer', title: 'Adds this image as a new layer in the open Image Editor', onselect: go(() => { void editorState.addLayerFrom(c.src); }) });
        }
    }
    if (kind === 'image' || kind === 'video') {
        items.push({ label: 'Compare', icon: LImage, title: 'Opens Image Compare with this image as Image 1', onselect: go(() => compare.open(c)) });
    }
    if (kind !== 'audio') {
        items.push({ label: 'Upscale 2x', title: 'Runs an instant generation with this image as the input and scale doubled', onselect: go(() => upscale2x(c.src)) });
    }
    if (kind === 'image') {
        items.push({ label: 'Refine Image', title: 'Runs an instant generation with Refine / Upscale turned on', onselect: go(() => refineImage(c.src, c.metadata)) });
    }
    if (!isData) {
        items.push({ label: 'View In History', icon: LFolder, title: 'Jumps the History browser to where this file is at.', onselect: go(() => viewInHistory(c.src)) });
    }
    items.push({ separator: true });
    if (c.metadata) {
        items.push({ label: 'Copy Raw Metadata', icon: LCopy, title: "Copies the raw form of the image's metadata to your clipboard (usually JSON text).", onselect: () => copyText(c.metadata!) });
    }
    if (!isData) {
        items.push({ label: 'Copy Path', title: 'Copies the relative file path of this image to your clipboard.', onselect: () => copyText(historyPath(c.src) ?? c.src) });
        if (hasPermission('local_image_folder')) {
            items.push({ label: 'Open In Folder', icon: LFolder, title: 'Opens the folder containing this image in your local PC file explorer.', onselect: () => openInFolder(c.src) });
        }
    }
    items.push({ label: 'Download', icon: LDownload, title: 'Downloads this image to your PC.', onselect: () => downloadImage(c.src) });
    items.push({ label: 'Open In New Tab', icon: LExternalLink, onselect: () => window.open(resolveUrl(c.src), '_blank', 'noopener') });
    if (!isData && hasPermission('user_delete_image')) {
        items.push({ separator: true });
        items.push({ label: 'Delete', icon: LTrash2, danger: true, title: 'Deletes this image from the server.', onselect: () => confirmAndDelete(c.src) });
    }
    return items;
}

export function imageMenuItems(c: ImageRef, starred = !!parseMetadata(c.metadata)?.raw?.is_starred): MenuItem[] {
    const kind = mediaType(c.src);
    const main: MenuItem[] = [];
    if (kind === 'image' || kind === 'video') {
        main.push({ label: 'Use As Init', icon: LImage, onselect: () => useAsInit(c.src) });
    }
    if (!c.src.startsWith('data:') && hasPermission('user_star_images')) {
        main.push({ label: starred ? 'Unstar' : 'Star', icon: LStar, fill: starred ? 'currentColor' : undefined, onselect: () => toggleStar(c.src) });
    }
    main.push({ label: 'Reuse Parameters', onselect: () => reuseParams(c.metadata) });
    return [...main, { separator: true }, ...imageMoreItems(c)];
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
