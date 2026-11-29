/** shared pan/zoom used by the image editor, image compare, and image viewer */

export type Pt = { x: number; y: number };

export const MIN_ZOOM = 0.02, MAX_ZOOM = 32;

export type Viewport = {
    zoom: number;
    panX: number;
    panY: number;
    viewW: number;
    viewH: number;
    width: number;
    height: number;
};

export type PanZoomOpts = {
    enabled?: () => boolean;
    accept?: (e: PointerEvent) => boolean;
    point?: (e: { clientX: number; clientY: number }) => Pt;
    min?: number;
    max?: number;
    canPan?: (v: Viewport) => boolean;
    constrain?: (v: Viewport) => void;
    /** 'default' = trackpad pan + wheel zoom; 'zoom' = always zoom (viewer). */
    wheel?: 'default' | 'zoom';
    onStart?: (e: PointerEvent) => void;
    onChange?: (e: Event) => void;
    onEnd?: (e: PointerEvent) => void;
};

export function localPoint(el: Element, e: { clientX: number; clientY: number }): Pt {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
}

/** pointer position relative to the element's center (viewer transform origin). */
export function centerPoint(el: Element, e: { clientX: number; clientY: number }): Pt {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
}

export function toDoc(v: Viewport, p: Pt): Pt {
    return { x: (p.x - v.panX) / v.zoom, y: (p.y - v.panY) / v.zoom };
}

export function panBy(v: Viewport, dx: number, dy: number): void {
    v.panX += dx;
    v.panY += dy;
}

export function resetView(v: Viewport): void {
    v.zoom = 1;
    v.panX = 0;
    v.panY = 0;
}

export function fit(v: Viewport, pad = 16, cap = 8): void {
    if (!v.viewW || !v.width) {
        return;
    }
    v.zoom = Math.min((v.viewW - pad * 2) / v.width, (v.viewH - pad * 2) / v.height, cap);
    v.panX = (v.viewW - v.width * v.zoom) / 2;
    v.panY = (v.viewH - v.height * v.zoom) / 2;
}

export function zoomBy(v: Viewport, factor: number, at?: Pt, min = MIN_ZOOM, max = MAX_ZOOM): void {
    const p = at ?? { x: v.viewW / 2, y: v.viewH / 2 };
    const z = Math.max(min, Math.min(max, v.zoom * factor));
    v.panX = p.x - ((p.x - v.panX) * z) / v.zoom;
    v.panY = p.y - ((p.y - v.panY) * z) / v.zoom;
    v.zoom = z;
}

export function setZoom(v: Viewport, z: number, at?: Pt, min = MIN_ZOOM, max = MAX_ZOOM): void {
    zoomBy(v, z / v.zoom, at, min, max);
}

export function applyWheel(v: Viewport, e: WheelEvent, at: Pt, min?: number, max?: number): void {
    // trackpad two-finger scroll pans; ctrl+wheel (also trackpad pinch) and plain mouse wheel zoom
    if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaX) > 0) {
        v.panX -= e.deltaX;
        v.panY -= e.deltaY;
        return;
    }
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomBy(v, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), at, min, max);
}

export function pinchUpdate(v: Viewport, a: { dist: number; mid: Pt }, touches: [Pt, Pt], min?: number, max?: number): void {
    const dist = Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y);
    const mid = { x: (touches[0].x + touches[1].x) / 2, y: (touches[0].y + touches[1].y) / 2 };
    v.panX += mid.x - a.mid.x;
    v.panY += mid.y - a.mid.y;
    if (a.dist > 0 && dist > 0) {
        zoomBy(v, dist / a.dist, mid, min, max);
    }
    a.dist = dist;
    a.mid = mid;
}

/** pan, pinch, and wheel on an element, sharing the editor's viewport math */
export function attachPanZoom(el: HTMLElement, v: Viewport, opts?: PanZoomOpts): () => void {
    const pointers = new Map<number, Pt & { type: string }>();
    let action: { kind: 'pan'; last: Pt } | { kind: 'pinch'; dist: number; mid: Pt } | null = null;
    const evOpts = { passive: false } as AddEventListenerOptions;
    const live = () => !opts?.enabled || opts.enabled();
    const at = (e: { clientX: number; clientY: number }) => opts?.point?.(e) ?? localPoint(el, e);
    const min = opts?.min, max = opts?.max;
    const apply = (e?: Event) => {
        opts?.constrain?.(v);
        if (e) opts?.onChange?.(e);
    };

    const down = (e: PointerEvent) => {
        if (!live() || (e.button && e.button !== 0) || (opts?.accept && !opts.accept(e))) {
            return;
        }
        e.preventDefault();
        try {
            el.setPointerCapture(e.pointerId);
        }
        catch {
            // synthetic or already-released pointers can't be captured
        }
        const p = at(e);
        pointers.set(e.pointerId, { ...p, type: e.pointerType });
        opts?.onStart?.(e);
        const touches = [...pointers.values()].filter(q => q.type === 'touch');
        if (e.pointerType === 'touch' && touches.length >= 2) {
            if (action?.kind === 'pan') {
                action = null;
            }
            if (!action) {
                const [a, b] = touches;
                action = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
            }
            return;
        }
        if (action) {
            return;
        }
        if (opts?.canPan && !opts.canPan(v)) {
            return;
        }
        action = { kind: 'pan', last: p };
    };
    const move = (e: PointerEvent) => {
        const p = at(e);
        if (pointers.has(e.pointerId)) {
            pointers.set(e.pointerId, { ...p, type: e.pointerType });
        }
        if (!action) {
            return;
        }
        e.preventDefault();
        if (action.kind === 'pinch') {
            const t = [...pointers.values()].filter(q => q.type === 'touch');
            if (t.length >= 2) {
                pinchUpdate(v, action, [t[0], t[1]], min, max);
                apply(e);
            }
            return;
        }
        if (opts?.canPan && !opts.canPan(v)) {
            return;
        }
        panBy(v, p.x - action.last.x, p.y - action.last.y);
        action.last = p;
        apply(e);
    };
    const up = (e: PointerEvent) => {
        pointers.delete(e.pointerId);
        if (action?.kind === 'pinch') {
            const left = [...pointers.entries()];
            if (left.length === 1) {
                action = { kind: 'pan', last: { x: left[0][1].x, y: left[0][1].y } };
            }
            else if (!left.some(([, q]) => q.type === 'touch')) {
                action = null;
            }
            opts?.onEnd?.(e);
            return;
        }
        if (action?.kind === 'pan') {
            action = null;
        }
        opts?.onEnd?.(e);
    };
    const wheel = (e: WheelEvent) => {
        if (!live()) {
            return;
        }
        e.preventDefault();
        if (opts?.wheel === 'zoom') {
            zoomBy(v, Math.exp(-e.deltaY * 0.0015), at(e), min, max);
        }
        else {
            applyWheel(v, e, at(e), min, max);
        }
        apply(e);
    };
    el.addEventListener('pointerdown', down, evOpts);
    el.addEventListener('pointermove', move, evOpts);
    el.addEventListener('pointerup', up, evOpts);
    el.addEventListener('pointercancel', up, evOpts);
    el.addEventListener('wheel', wheel, evOpts);
    return () => {
        el.removeEventListener('pointerdown', down);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        el.removeEventListener('wheel', wheel);
    };
}
