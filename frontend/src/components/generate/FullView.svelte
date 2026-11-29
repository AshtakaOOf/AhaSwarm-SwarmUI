<script lang="ts">
    import LX from '@lucide/svelte/icons/x';
    import LChevronLeft from '@lucide/svelte/icons/chevron-left';
    import LChevronRight from '@lucide/svelte/icons/chevron-right';
    import { ui } from '../../lib/state/ui.svelte';
    import { gen } from '../../lib/state/gen.svelte';
    import { resolveUrl } from '../../lib/api/client';
    import { fileName, mediaType } from '../../lib/util/metadata';
    import { attachPanZoom, centerPoint, resetView, setZoom, type Viewport } from '../../lib/util/viewport';
    import { portal, VideoPlayer } from '../ui';
    import ImageActions from './ImageActions.svelte';

    const item = $derived(ui.fullView);
    const idx = $derived(item ? gen.ordered.findIndex(o => o.src === item.src) : -1);
    let img: HTMLImageElement | undefined = $state();
    let stage: HTMLDivElement | undefined = $state();
    const v: Viewport = $state({ zoom: 1, panX: 0, panY: 0, viewW: 0, viewH: 0, width: 0, height: 0 });
    let anim = $state(false), moved = false, tap = 0, start = { x: 0, y: 0 };

    function reset() { resetView(v); }
    function close() { ui.fullView = null; }
    function constrain() {
        if (!img || !stage) return;
        if (v.zoom <= 1) { reset(); return; }
        const lx = Math.max(0, (img.offsetWidth * v.zoom - stage.clientWidth) / 2);
        const ly = Math.max(0, (img.offsetHeight * v.zoom - stage.clientHeight) / 2);
        v.panX = Math.max(-lx, Math.min(lx, v.panX));
        v.panY = Math.max(-ly, Math.min(ly, v.panY));
    }
    function toggleZoom(e: { clientX: number; clientY: number }) {
        if (!stage) return;
        anim = true;
        if (v.zoom > 1) reset();
        else { setZoom(v, 2.5, centerPoint(stage, e), 1, 6); constrain(); }
    }
    function step(d: number) {
        const next = gen.ordered[idx + d];
        if (next) { gen.current = next; ui.fullView = { src: next.src, metadata: next.metadata }; reset(); }
    }

    $effect(() => {
        const el = stage;
        if (!item || !el) return;
        return attachPanZoom(el, v, {
            point: e => centerPoint(el, e),
            min: 1,
            max: 6,
            canPan: vis => vis.zoom > 1,
            constrain,
            wheel: 'zoom',
            onStart: e => { anim = false; moved = false; start = { x: e.clientX, y: e.clientY }; },
            onChange: e => {
                if (e instanceof WheelEvent) anim = false;
                else if (e instanceof PointerEvent && Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 6) moved = true;
            },
        });
    });
    $effect(() => {
        if (!item || !stage) return;
        const k = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); close(); }
            else if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && idx > 0) step(-1);
            else if ((e.key === 'ArrowRight' || e.key === 'ArrowDown') && idx !== -1) step(1);
        };
        addEventListener('keydown', k, true);
        return () => removeEventListener('keydown', k, true);
    });
    $effect(() => { void item?.src; reset(); });
</script>

{#if item}
    {@const it = item}
    <div use:portal class="viewer" role="dialog" aria-modal="true" aria-label="Image viewer: {fileName(it.src)}">
        <div class="backdrop"></div>
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <div bind:this={stage} class="stage" class:zoomed={v.zoom > 1} role="presentation"
            onpointerup={(e: PointerEvent) => {
                if (moved || e.pointerType === 'mouse') return;
                if (e.timeStamp - tap < 300) { tap = 0; toggleZoom(e); }
                else tap = e.timeStamp;
            }}
            ondblclick={(e: MouseEvent) => toggleZoom(e)}
            onclick={(e: MouseEvent) => { if (!moved && e.target === stage) close(); }}>
            {#if mediaType(it.src) === 'video'}
                <VideoPlayer src={resolveUrl(it.src)} label={fileName(it.src)} />
            {:else}
                <img bind:this={img} src={resolveUrl(it.src)} alt={fileName(it.src)} draggable="false" class:anim style="transform: translate({v.panX}px, {v.panY}px) scale({v.zoom})" />
            {/if}
        </div>
        <div class="top">
            <div class="acts-wrap">
                <ImageActions item={it} ondone={close} />
            </div>
            <button class="ctl ctl-icon btn" onclick={close} aria-label="Close (Esc)" title="Close (Esc)"><LX size={20} aria-hidden="true" /></button>
        </div>
        {#if idx !== -1}
            {#if idx > 0}<button class="ctl ctl-icon btn nav prev" onclick={() => step(-1)} aria-label="Previous image (←)" title="Previous image (←)"><LChevronLeft size={20} aria-hidden="true" /></button>{/if}
            {#if idx < gen.ordered.length - 1}<button class="ctl ctl-icon btn nav next" onclick={() => step(1)} aria-label="Next image (→)" title="Next image (→)"><LChevronRight size={20} aria-hidden="true" /></button>{/if}
        {/if}
    </div>
{/if}

<style>
    .viewer { position: fixed; inset: 0; z-index: 45; isolation: isolate; display: flex; flex-direction: column; animation: vin 160ms ease-out; }
    @keyframes vin { from { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .viewer { animation: none; } }
    .backdrop { position: absolute; inset: 0; background: var(--color-backdrop-strong); }
    .stage { position: relative; flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 5vh; touch-action: none; user-select: none; cursor: zoom-in; }
    .stage.zoomed { cursor: grab; }
    .stage img, .stage :global(.ui-video) { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: var(--radius-ui); box-shadow: var(--shadow-media); }
    .stage img.anim { transition: transform 200ms ease-out; }
    .top { position: absolute; z-index: 2; inset: 0 0 auto 0; display: flex; flex-wrap: nowrap; align-items: flex-start; gap: var(--space-2); padding: var(--space-3); pointer-events: none; }
    .top > :global(*) { pointer-events: auto; }
    .acts-wrap { flex: 1; min-width: 0; }
    .btn { z-index: 2; flex: none; flex-shrink: 0; aspect-ratio: 1; background: var(--color-raised); color: var(--color-ink); border-radius: var(--radius-ui); box-shadow: var(--shadow-float-strong); }
    .btn:hover:not(:active) { background: var(--color-hover); }
    .nav { position: absolute; top: 50%; margin-top: -16px; }
    .prev { left: var(--space-3); }
    .next { right: var(--space-3); }
    @media (max-width: 768px) { .btn { width: 44px; height: 44px; min-width: 44px; min-height: 44px; } }
    @media (pointer: coarse) { .btn { width: 44px; height: 44px; min-width: 44px; min-height: 44px; } .stage { padding: 0; } }
</style>
