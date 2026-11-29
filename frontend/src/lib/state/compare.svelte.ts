import { mediaType } from '../util/metadata';
import { type Viewport } from '../util/viewport';
import type { ImageRef } from './imageMenu';
import { ui } from './ui.svelte';

export type CompareMode = 'side' | 'slide_horizontal' | 'slide_vertical' | 'transparency' | 'single';

export type ComparePick = ImageRef & { kind: 'image' | 'video' };

function asPick(c: ImageRef): ComparePick {
    return { src: c.src, metadata: c.metadata, kind: mediaType(c.src) === 'video' ? 'video' : 'image' };
}

class CompareView implements Viewport {
    zoom = $state(1);
    panX = $state(0);
    panY = $state(0);
    viewW = $state(0);
    viewH = $state(0);
    width = $state(0);
    height = $state(0);

    clear(): void {
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
        this.viewW = 0;
        this.viewH = 0;
        this.width = 0;
        this.height = 0;
    }

    reset(): void {
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
    }
}

class CompareState {
    visible = $state(false);
    left: ComparePick | null = $state(null);
    right: ComparePick | null = $state(null);
    mode: CompareMode = $state('side');
    split = $state(50);
    opacity = $state(50);
    showMeta = $state(false);
    view = new CompareView();

    get ready(): boolean {
        return !!(this.left && this.right);
    }

    evaluate(items: ImageRef[]): { ok: true } | { ok: false; reason: string } {
        if (items.length !== 2) {
            return { ok: false, reason: 'Compare only supports exactly 2 selected items.' };
        }
        if (items.some(i => {
            const k = mediaType(i.src);
            return k !== 'image' && k !== 'video';
        })) {
            return { ok: false, reason: 'Compare only supports images and videos.' };
        }
        return { ok: true };
    }

    set(side: 'left' | 'right', c: ImageRef | null): void {
        this[side] = c ? asPick(c) : null;
        this.view.reset();
    }

    swap(): void {
        if (!this.left || !this.right) {
            return;
        }
        [this.left, this.right] = [this.right, this.left];
    }

    open(prefill?: ImageRef | null): void {
        if (prefill && mediaType(prefill.src) !== 'audio') {
            const pick = asPick(prefill);
            if (this.left?.src !== pick.src) {
                this.left = pick;
                this.view.reset();
            }
        }
        this.visible = true;
        if (ui.page !== 'generate') {
            ui.go('generate');
        }
    }

    show(a: ImageRef, b: ImageRef): boolean {
        const ev = this.evaluate([a, b]);
        if (!ev.ok) {
            ui.toast(ev.reason, 'error');
            return false;
        }
        this.left = asPick(a);
        this.right = asPick(b);
        this.view.reset();
        this.visible = true;
        if (ui.page !== 'generate') {
            ui.go('generate');
        }
        return true;
    }

    hide(): void {
        this.visible = false;
    }
}

export const compare = new CompareState();
