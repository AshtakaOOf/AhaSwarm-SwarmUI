<script lang="ts">
    import LImages from '@lucide/svelte/icons/images';
    import LImage from '@lucide/svelte/icons/image';
    import LUpload from '@lucide/svelte/icons/upload';

    import LColumns2 from '@lucide/svelte/icons/columns-2';
    import LFlipHorizontal from '@lucide/svelte/icons/flip-horizontal';
    import LFlipVertical from '@lucide/svelte/icons/flip-vertical';
    import LLayers from '@lucide/svelte/icons/layers';
    import LSquare from '@lucide/svelte/icons/square';
    import LArrowLR from '@lucide/svelte/icons/arrow-left-right';
    import LTable from '@lucide/svelte/icons/table';
    import LZoomIn from '@lucide/svelte/icons/zoom-in';
    import LZoomOut from '@lucide/svelte/icons/zoom-out';
    import LSlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
    import LX from '@lucide/svelte/icons/x';
    import { tick } from 'svelte';
    import { resolveUrl } from '../../lib/api/client';
    import { gen } from '../../lib/state/gen.svelte';
    import { compare, type CompareMode, type ComparePick } from '../../lib/state/compare.svelte';
    import { fileName, fileToDataUrl, mediaType } from '../../lib/util/metadata';
    import { formatMetadataEntries, type MetaEntry } from '../../lib/util/metadataFormat';
    import { applyWheel, localPoint, panBy, pinchUpdate, zoomBy, type Pt } from '../../lib/util/viewport';
    import { paramState } from '../../lib/state/params.svelte';
    import { Button, EmptyState, FileInput, IconButton, Popover, SegmentedControl, Slider, Splitter, Toolbar } from '../ui';

    const ACCEPT = 'image/*,video/*,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mov,.mkv';
    const MODES = [
        { value: 'side', label: 'Side', icon: LColumns2 },
        { value: 'slide_horizontal', label: 'Slide H', icon: LFlipHorizontal },
        { value: 'slide_vertical', label: 'Slide V', icon: LFlipVertical },
        { value: 'transparency', label: 'Overlay', icon: LLayers },
        { value: 'single', label: 'Single', icon: LSquare },
    ];

    const mqBar = typeof matchMedia === 'function' ? matchMedia('(max-width: 760px)') : null;
    const mqSide = typeof matchMedia === 'function' ? matchMedia('(max-width: 900px)') : null;
    let narrow = $state(mqBar?.matches ?? false);
    let stackSide = $state(mqSide?.matches ?? false);
    $effect(() => {
        const offs: (() => void)[] = [];
        if (mqBar) {
            const on = (e: MediaQueryListEvent) => (narrow = e.matches);
            mqBar.addEventListener('change', on);
            offs.push(() => mqBar.removeEventListener('change', on));
        }
        if (mqSide) {
            const on = (e: MediaQueryListEvent) => (stackSide = e.matches);
            mqSide.addEventListener('change', on);
            offs.push(() => mqSide.removeEventListener('change', on));
        }
        return () => offs.forEach(fn => fn());
    });

    const curOk = $derived(!!gen.current && mediaType(gen.current.src) !== 'audio');
    const slide = $derived(compare.mode === 'slide_horizontal' || compare.mode === 'slide_vertical');
    const overlay = $derived(slide || compare.mode === 'transparency');
    const v = compare.view;

    type Row = { id: string; key: string; left: string; right: string; same: boolean };
    function flatten(meta: string | null): { id: string; key: string; value: string }[] {
        const { entries } = formatMetadataEntries(meta, id => paramState.byId[id]);
        const rows: { id: string; key: string; value: string }[] = [];
        const walk = (e: MetaEntry) => {
            if (e.nested?.length) e.nested.forEach(walk);
            else rows.push({ id: e.id, key: e.key, value: e.value });
        };
        entries.forEach(walk);
        return rows;
    }
    const metaRows = $derived.by((): Row[] => {
        if (!compare.left || !compare.right) return [];
        const a = flatten(compare.left.metadata), b = flatten(compare.right.metadata);
        const mapB = new Map(b.map(r => [r.id, r]));
        const seen = new Set<string>();
        const out: Row[] = [];
        for (const r of a) {
            seen.add(r.id);
            const o = mapB.get(r.id);
            out.push({ id: r.id, key: r.key, left: r.value, right: o?.value ?? '', same: !!o && o.value === r.value });
        }
        for (const r of b) {
            if (seen.has(r.id)) continue;
            out.push({ id: r.id, key: r.key, left: '', right: r.value, same: false });
        }
        return out;
    });

    const SIDES = ['left', 'right'] as const;
    let rootEl = $state<HTMLElement>();
    let stageEl = $state<HTMLDivElement>();
    let overlayEl = $state<HTMLDivElement>();
    let nats = $state<{ left?: { w: number; h: number }; right?: { w: number; h: number } }>({});
    let srcKey = { left: '', right: '' };
    let optsOpen = $state(false);

    $effect(() => { rootEl?.focus({ preventScroll: true }); });
    $effect(() => {
        const l = compare.left?.src ?? '', r = compare.right?.src ?? '';
        if (l === srcKey.left && r === srcKey.right) return;
        nats = { left: l === srcKey.left ? nats.left : undefined, right: r === srcKey.right ? nats.right : undefined };
        srcKey = { left: l, right: r };
    });

    type Align = 'left' | 'right' | 'center';
    function alignFor(side: 'left' | 'right'): Align {
        if (compare.mode !== 'side' || stackSide) return 'center';
        return side === 'left' ? 'right' : 'left';
    }
    function mediaLayout(container: HTMLElement, natW: number, natH: number, align: Align) {
        const rect = container.getBoundingClientRect();
        if (!rect.width || !rect.height || !natW || !natH) return null;
        const aspect = natW / natH;
        let mediaWidth = rect.height * aspect, mediaHeight = rect.height;
        if (mediaWidth > rect.width) {
            mediaWidth = rect.width;
            mediaHeight = rect.width / aspect;
        }
        let baseLeft = 0;
        if (align === 'center') baseLeft = (rect.width - mediaWidth) / 2;
        else if (align === 'right') baseLeft = rect.width - mediaWidth;
        return { mediaWidth, mediaHeight, baseLeft, baseTop: (rect.height - mediaHeight) / 2, rect };
    }
    function applyView() {
        if (!stageEl) return;
        for (const el of stageEl.querySelectorAll<HTMLElement>('.media')) {
            const side = el.dataset.side as 'left' | 'right';
            const nat = nats[side];
            const container = el.parentElement;
            if (!nat || !container) continue;
            const layout = mediaLayout(container, nat.w, nat.h, alignFor(side));
            if (!layout) continue;
            el.style.position = 'absolute';
            el.style.left = `${layout.baseLeft + v.panX}px`;
            el.style.top = `${layout.baseTop + v.panY}px`;
            el.style.width = `${layout.mediaWidth * v.zoom}px`;
            el.style.height = `${layout.mediaHeight * v.zoom}px`;
            el.style.maxWidth = 'none';
            el.style.maxHeight = 'none';
            el.style.objectFit = 'unset';
            el.style.margin = '0';
        }
    }
    $effect(() => {
        compare.mode; compare.left; compare.right; v.zoom; v.panX; v.panY; nats; stackSide;
        void tick().then(applyView);
    });
    $effect(() => {
        const el = stageEl;
        if (!el) return;
        const ro = new ResizeObserver(() => applyView());
        ro.observe(el);
        return () => ro.disconnect();
    });

    function refLayout(): { container: HTMLElement; layout: NonNullable<ReturnType<typeof mediaLayout>> } | null {
        const el = stageEl?.querySelector<HTMLElement>('.media[data-side="left"], .media');
        const container = el?.parentElement;
        const side = (el?.dataset.side as 'left' | 'right') || 'left';
        const nat = nats[side];
        if (!el || !container || !nat) return null;
        const layout = mediaLayout(container, nat.w, nat.h, alignFor(side));
        return layout ? { container, layout } : null;
    }
    function viewPoint(e: { clientX: number; clientY: number }): Pt | undefined {
        const ref = refLayout();
        if (!ref) return;
        const p = localPoint(ref.container, e);
        return { x: p.x - ref.layout.baseLeft, y: p.y - ref.layout.baseTop };
    }

    function setSplit(clientX: number, clientY: number) {
        const r = overlayEl?.getBoundingClientRect();
        if (!r?.width || !r.height) return;
        const t = compare.mode === 'slide_vertical' ? (clientY - r.top) / r.height : (clientX - r.left) / r.width;
        compare.split = Math.max(2, Math.min(98, t * 100));
    }

    let splitting = false;
    const pointers = new Map<number, Pt & { type: string }>();
    let action: { kind: 'pan'; last: Pt } | { kind: 'pinch'; dist: number; mid: Pt } | null = null;

    function onDown(e: PointerEvent) {
        if (e.button && e.button !== 0) return;
        const t = e.target as Element | null;
        if (t?.closest?.('.divr')) {
            splitting = true;
            action = null;
            try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* already released */ }
            setSplit(e.clientX, e.clientY);
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        if (!stageEl || !(compare.left || compare.right)) return;
        const p = viewPoint(e) ?? localPoint(stageEl, e);
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* already released */ }
        pointers.set(e.pointerId, { ...p, type: e.pointerType });
        const touches = [...pointers.values()].filter(q => q.type === 'touch');
        if (e.pointerType === 'touch' && touches.length >= 2) {
            action = { kind: 'pinch', dist: Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y), mid: { x: (touches[0].x + touches[1].x) / 2, y: (touches[0].y + touches[1].y) / 2 } };
            e.preventDefault();
            return;
        }
        if (!action) action = { kind: 'pan', last: p };
        e.preventDefault();
    }
    function onMove(e: PointerEvent) {
        if (splitting) {
            setSplit(e.clientX, e.clientY);
            e.preventDefault();
            return;
        }
        const p = viewPoint(e) ?? (stageEl ? localPoint(stageEl, e) : null);
        if (!p) return;
        if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { ...p, type: e.pointerType });
        if (!action) return;
        e.preventDefault();
        if (action.kind === 'pinch') {
            const ts = [...pointers.values()].filter(q => q.type === 'touch');
            if (ts.length >= 2) pinchUpdate(v, action, [ts[0], ts[1]]);
            return;
        }
        panBy(v, p.x - action.last.x, p.y - action.last.y);
        action.last = p;
    }
    function onUp(e: PointerEvent) {
        pointers.delete(e.pointerId);
        if (splitting) { splitting = false; return; }
        if (action?.kind === 'pinch') {
            if (![...pointers.values()].some(q => q.type === 'touch')) action = null;
            return;
        }
        action = null;
    }
    $effect(() => {
        const el = stageEl;
        if (!el) return;
        const wheel = (e: WheelEvent) => {
            if (!(compare.left || compare.right)) return;
            const at = viewPoint(e);
            if (!at) return;
            e.preventDefault();
            applyWheel(v, e, at);
        };
        el.addEventListener('wheel', wheel, { passive: false });
        return () => el.removeEventListener('wheel', wheel);
    });

    function zoomCenter(factor: number) {
        const ref = refLayout();
        if (!ref) { zoomBy(v, factor); return; }
        const { layout } = ref;
        zoomBy(v, factor, { x: layout.rect.width / 2 - layout.baseLeft, y: layout.rect.height / 2 - layout.baseTop });
    }
    function onKey(e: KeyboardEvent) {
        if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
        const k = e.key;
        if ((e.ctrlKey || e.metaKey) && k === '0') { e.preventDefault(); v.reset(); }
        else if (k === '+' || k === '=') { e.preventDefault(); zoomCenter(1.25); }
        else if (k === '-') { e.preventDefault(); zoomCenter(0.8); }
    }

    function mediaSize(el: HTMLImageElement | HTMLVideoElement) {
        return el instanceof HTMLVideoElement ? { w: el.videoWidth, h: el.videoHeight } : { w: el.naturalWidth, h: el.naturalHeight };
    }
    function onMedia(el: HTMLImageElement | HTMLVideoElement, side: 'left' | 'right') {
        const { w, h } = mediaSize(el);
        if (!w || !h) return;
        nats = { ...nats, [side]: { w, h } };
    }

    async function fromFiles(side: 'left' | 'right', files: File[]) {
        const f = files[0];
        if (!f) return;
        const src = await fileToDataUrl(f);
        if (mediaType(src) === 'audio' || mediaType(f.name) === 'audio') return;
        compare.set(side, { src, metadata: null });
    }
    function browse(side: 'left' | 'right') {
        const input = document.querySelector<HTMLInputElement>(`input.pick-file[data-side="${side}"]`);
        input?.click();
    }
    function fromCurrent(side: 'left' | 'right') {
        if (!gen.current || mediaType(gen.current.src) === 'audio') return;
        compare.set(side, { src: gen.current.src, metadata: gen.current.metadata });
    }
    function labelOf(item: ComparePick): string {
        const n = fileName(item.src);
        return n && !n.startsWith('data:') ? n : (item.kind === 'video' ? 'Video' : 'Image');
    }
</script>

{#snippet media(item: ComparePick, side: 'left' | 'right')}
    {#if item.kind === 'video'}
        <video class="media" data-side={side} src={resolveUrl(item.src)} autoplay loop muted playsinline
            onloadedmetadata={(e) => onMedia(e.currentTarget as HTMLVideoElement, side)}></video>
    {:else}
        <img class="media" data-side={side} src={resolveUrl(item.src)} alt="" draggable="false"
            onload={(e) => onMedia(e.currentTarget as HTMLImageElement, side)} />
    {/if}
{/snippet}

{#snippet opacityOpts()}
    <div class="opts ui-dense">
        <div class="sl"><span class="lbl">Opacity</span>
            <Slider ariaLabel="Overlay opacity" min={0} max={100} step={1} value={compare.opacity}
                oninput={(n: number) => (compare.opacity = n)} onchange={(n: number) => (compare.opacity = n)} />
        </div>
    </div>
{/snippet}

<svelte:window onkeydown={onKey} />
<!-- svelte-ignore a11y_autofocus -->
<section class="ed" class:narrow aria-label="Image compare" bind:this={rootEl} tabindex="-1" autofocus>
    {#snippet modeControl()}
        <SegmentedControl label="Compare mode" options={MODES} value={compare.mode} onchange={(id: string) => (compare.mode = id as CompareMode)} />
    {/snippet}
    {#snippet barActions()}
        <Button icon={LArrowLR} disabled={!compare.ready} onclick={() => compare.swap()} title="Switch Image">Switch</Button>
        <Button icon={LTable} disabled={!compare.ready} aria-pressed={compare.showMeta} onclick={() => (compare.showMeta = !compare.showMeta)} title="Toggle Metadata">Metadata</Button>
        {#if compare.mode === 'transparency' && !narrow}
            {@render opacityOpts()}
        {/if}
    {/snippet}
    {#snippet opacityBtn()}
        <Popover bind:open={optsOpen} title="Overlay opacity" label="Overlay opacity" compact>
            {#snippet trigger(p)}<IconButton {...p} icon={LSlidersHorizontal} label="Overlay opacity" pressed={optsOpen} />{/snippet}
            <div class="pop-opts">{@render opacityOpts()}</div>
        </Popover>
    {/snippet}
    {#snippet zoomClose()}
        <span class="zoom">
            <IconButton icon={LZoomOut} label="Zoom out (-)" onclick={() => zoomCenter(0.8)} />
            <button type="button" class="zpct" title="Zoom level: click to fit the view (Ctrl+0)" onclick={() => v.reset()}>{Math.round(v.zoom * 100)}%</button>
            <IconButton icon={LZoomIn} label="Zoom in (+)" onclick={() => zoomCenter(1.25)} />
        </span>
        <IconButton icon={LX} label="Close" onclick={() => compare.hide()} />
    {/snippet}

    <header class="bar" class:narrow>
        {#if narrow}
            <div class="tools">
                <div class="tools-main">{@render barActions()}</div>
                {#if compare.mode === 'transparency'}{@render opacityBtn()}{/if}
                {@render zoomClose()}
            </div>
            <Toolbar label="Compare mode" wrap={false}>{@render modeControl()}</Toolbar>
        {:else}
            {@render modeControl()}
            {@render barActions()}
            <span class="grow"></span>
            {@render zoomClose()}
        {/if}
    </header>

    <div class="picks" class:narrow>
        {#each SIDES as side, i (side)}
            {@const item = side === 'left' ? compare.left : compare.right}
            <div class="pick">
                {#if narrow}
                    <span class="plab">{i + 1}</span>
                    {#if item}
                        <div class="thumb">
                            {#if item.kind === 'video'}
                                <video src={resolveUrl(item.src)} muted playsinline></video>
                            {:else}
                                <img src={resolveUrl(item.src)} alt="" />
                            {/if}
                        </div>
                    {/if}
                    <input class="pick-file" data-side={side} type="file" accept={ACCEPT} hidden aria-hidden="true"
                        onchange={(e) => { const el = e.currentTarget; void fromFiles(side, Array.from(el.files ?? [])); el.value = ''; }} />
                    <IconButton icon={LUpload} label={item ? `Replace image ${i + 1}` : `Browse for image ${i + 1}`} onclick={() => browse(side)} />
                    <IconButton icon={LImage} label="Use current as image {i + 1}" disabled={!curOk} onclick={() => fromCurrent(side)} />
                    {#if item}
                        <IconButton class="pclear" icon={LX} label="Clear image {i + 1}" onclick={() => compare.set(side, null)} />
                    {/if}
                {:else}
                    <div class="phead">
                        <span class="plab">Image {i + 1}</span>
                        {#if item}
                            <div class="thumb">
                                {#if item.kind === 'video'}
                                    <video src={resolveUrl(item.src)} muted playsinline></video>
                                {:else}
                                    <img src={resolveUrl(item.src)} alt="" />
                                {/if}
                            </div>
                            <span class="pname" title={labelOf(item)}>{labelOf(item)}</span>
                            <IconButton icon={LX} label="Clear image {i + 1}" onclick={() => compare.set(side, null)} />
                        {/if}
                    </div>
                    <div class="pacts">
                        <FileInput accept={ACCEPT} compact label={item ? 'Replace' : 'Drop or browse'} onfiles={(files) => void fromFiles(side, files)} />
                        <Button disabled={!curOk} onclick={() => fromCurrent(side)}>Use current</Button>
                    </div>
                {/if}
            </div>
        {/each}
    </div>

    {#snippet stage()}
        <div class="stage" class:side={compare.mode === 'side' && compare.ready} class:single={compare.mode === 'single' || !compare.ready} class:overlay={overlay && compare.ready} class:fade={compare.mode === 'transparency' && compare.ready} class:vslide={compare.mode === 'slide_vertical' && compare.ready}
            bind:this={stageEl} role="application" aria-label="Image compare"
            onpointerdown={onDown} onpointermove={onMove} onpointerup={onUp} onpointercancel={onUp}>
            {#if overlay && compare.left && compare.right}
                <div class="ov" bind:this={overlayEl} style="--split:{compare.split}%; --op:{compare.opacity / 100}">
                    <div class="layer left">{@render media(compare.left, 'left')}</div>
                    <div class="layer right">{@render media(compare.right, 'right')}</div>
                    {#if slide}
                        <div class="divr" role="slider" tabindex="0" aria-label="Comparison split" aria-valuemin={2} aria-valuemax={98} aria-valuenow={compare.split} aria-orientation={compare.mode === 'slide_vertical' ? 'vertical' : 'horizontal'}></div>
                    {/if}
                </div>
            {:else if compare.mode === 'single' || !compare.right || !compare.left}
                {@const only = compare.left ?? compare.right!}
                {@const side = compare.left ? 'left' : 'right'}
                <div class="slot">{@render media(only, side)}</div>
            {:else}
                <div class="slot">{@render media(compare.left, 'left')}</div>
                <div class="slot">{@render media(compare.right, 'right')}</div>
            {/if}
        </div>
    {/snippet}

    {#snippet meta()}
        <div class="meta aha-tbl-wrap">
            {#if !metaRows.length}
                <p class="aha-muted">No metadata.</p>
            {:else}
                <table class="aha-tbl">
                    <thead><tr><th>Parameter</th><th>Image 1</th><th>Image 2</th></tr></thead>
                    <tbody>
                        {#each metaRows as r (r.id)}
                            <tr class:same={r.same}><td title={r.id}>{r.key}</td><td>{r.left}</td><td>{r.right}</td></tr>
                        {/each}
                    </tbody>
                </table>
            {/if}
        </div>
    {/snippet}

    <div class="main">
        {#if compare.left || compare.right}
            {#if compare.showMeta && compare.ready}
                <Splitter direction={narrow ? 'vertical' : 'horizontal'} persistKey={narrow ? 'ahaswarm.split.compare.meta.mobile' : 'ahaswarm.split.compare.meta'} label="Resize metadata panel" reverse defaultSize={narrow ? 220 : 352} min={narrow ? 100 : 180} max={narrow ? 480 : 720} unit="px">
                    {#snippet first()}{@render stage()}{/snippet}
                    {#snippet second()}{@render meta()}{/snippet}
                </Splitter>
            {:else}
                {@render stage()}
            {/if}
        {:else}
            <EmptyState icon={LImages} title="Pick two images or videos to compare" message="Use the current image, drop or browse files, or select two items in History and choose Compare." />
        {/if}
    </div>
</section>

<style>
    .ed:focus { outline: none; }
    .ed { flex: 1; height: 100%; min-height: 0; display: flex; flex-direction: column; }
    .bar { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2); background: var(--color-panel); flex-wrap: wrap; }
    .bar.narrow { flex-direction: column; align-items: stretch; flex-wrap: nowrap; gap: var(--space-1); padding: var(--space-1); overflow: visible; }
    .tools { display: flex; align-items: center; gap: var(--space-1); flex-wrap: nowrap; min-width: 0; width: 100%; }
    .tools-main { display: flex; align-items: center; gap: var(--space-1); flex: 1; min-width: 0; overflow-x: auto; flex-wrap: nowrap; overscroll-behavior-x: contain; touch-action: pan-x; scrollbar-width: none; }
    .tools-main > :global(*) { flex: none; }
    .tools .zoom, .tools > :global(.ctl-icon), .tools > :global(.inline-flex) { flex: none; }
    .bar.narrow .zpct { display: none; }
    .bar.narrow :global(.ui-toolbar) { min-width: 0; width: 100%; overscroll-behavior-x: contain; touch-action: pan-x; }
    .grow { flex: 1; }
    .zoom { display: inline-flex; align-items: center; }
    .zpct { all: unset; min-width: 46px; text-align: center; font-variant-numeric: tabular-nums; font-size: var(--text-small); color: var(--color-ink-2); cursor: pointer; border-radius: var(--radius-sm); padding: 2px 4px; }
    .zpct:hover:not(:active) { background: var(--color-hover); }
    .zpct:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-offset); }
    .opts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-4); min-width: 0; }
    .sl { display: flex; align-items: center; gap: var(--space-2); width: 230px; }
    .sl > :global(*:last-child) { flex: 1; min-width: 0; }
    .lbl { flex: none; font-size: var(--text-small); color: var(--color-ink-2); white-space: nowrap; }
    .pop-opts { max-width: min(92vw, 420px); }
    .pop-opts .sl { width: auto; }
    .picks { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); padding: var(--space-2); background: var(--color-panel); }
    .pick { display: flex; align-items: center; gap: var(--space-2); min-width: 0; padding: var(--space-1) var(--space-2); background: var(--color-raised); border-radius: var(--radius-md); }
    .phead { display: flex; align-items: center; gap: var(--space-2); min-width: 0; flex: 1; }
    .plab { flex: none; color: var(--color-ink-3); font-size: var(--text-small, 12px); }
    .thumb { flex: none; width: 40px; height: 40px; display: grid; place-items: center; overflow: hidden; border-radius: var(--radius-sm); background: var(--color-panel); }
    .thumb img, .thumb video { max-width: 100%; max-height: 100%; object-fit: contain; }
    .pname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--text-ui, 13px); }
    .pacts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); margin-left: auto; }
    .picks.narrow { gap: var(--space-1); padding: var(--space-1); }
    .picks.narrow .pick { flex-wrap: nowrap; align-items: center; justify-content: flex-start; gap: var(--space-1); padding: 0 var(--space-1); overflow: visible; }
    .picks.narrow .thumb { width: var(--size-control); height: var(--size-control); flex: none; }
    .picks.narrow :global(.ctl) { flex: none; }
    .picks.narrow :global(.pclear) { margin-left: auto; }
    .main { flex: 1; min-height: 0; display: flex; }
    .main > :global(.ui-splitter) { flex: 1; min-width: 0; min-height: 0; }
    .stage { flex: 1; width: 100%; height: 100%; min-width: 0; min-height: 0; position: relative; overflow: hidden; background: color-mix(in srgb, var(--color-base) 55%, transparent); touch-action: none; cursor: grab; }
    .stage:active { cursor: grabbing; }
    .stage.side { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); }
    .stage.single { display: block; }
    .slot, .ov, .layer { position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; }
    .media { position: absolute; left: 0; top: 0; user-select: none; -webkit-user-drag: none; pointer-events: none; }
    .layer { position: absolute; inset: 0; pointer-events: none; }
    .layer.left { clip-path: inset(0 calc(100% - var(--split, 50%)) 0 0); }
    .layer.right { clip-path: inset(0 0 0 var(--split, 50%)); }
    .stage.vslide .layer.left { clip-path: inset(0 0 calc(100% - var(--split, 50%)) 0); }
    .stage.vslide .layer.right { clip-path: inset(var(--split, 50%) 0 0 0); }
    .stage.fade .layer { clip-path: none; }
    .stage.fade .layer.right { opacity: var(--op, 0.5); }
    .divr { position: absolute; top: 0; bottom: 0; left: var(--split, 50%); width: 44px; transform: translateX(-50%); cursor: ew-resize; z-index: 2; touch-action: none; pointer-events: auto; }
    .stage.vslide .divr { top: var(--split, 50%); left: 0; right: 0; width: auto; height: 44px; transform: translateY(-50%); cursor: ns-resize; }
    .divr::before { content: ''; position: absolute; top: 0; bottom: 0; left: calc(50% - 1px); width: 2px; background: var(--color-accent); }
    .stage.vslide .divr::before { top: calc(50% - 1px); left: 0; right: 0; width: auto; height: 2px; }
    .divr::after { content: ''; position: absolute; top: 50%; left: 50%; width: 12px; height: 12px; border-radius: 50%; transform: translate(-50%, -50%); background: var(--color-accent); }
    .meta { width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: auto; background: var(--color-panel); padding: var(--space-2); color: var(--color-ink); }
    .meta :global(.aha-tbl th) { color: var(--color-ink-2); }
    .meta :global(.aha-tbl td) { color: var(--color-ink); vertical-align: top; overflow-wrap: anywhere; }
    .meta .same, .meta .same :global(td) { color: var(--color-ink-2); }
    @media (max-width: 900px) {
        .stage.side { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; }
    }
</style>
