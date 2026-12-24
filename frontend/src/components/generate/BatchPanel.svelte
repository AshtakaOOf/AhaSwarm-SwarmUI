<script lang="ts">
    import { onMount } from 'svelte';
    import LEraser from '@lucide/svelte/icons/eraser';
    import LSettings from '@lucide/svelte/icons/settings-2';
    import LEllipsis from '@lucide/svelte/icons/ellipsis';
    import LStar from '@lucide/svelte/icons/star';
    import LTrash2 from '@lucide/svelte/icons/trash-2';
    import LImages from '@lucide/svelte/icons/images';
    import { gen, type OutputImage, type Slot } from '../../lib/state/gen.svelte';
    import { BATCH_OPTIONS, BATCH_SIZE, batchSettings } from '../../lib/state/batch.svelte';
    import { resolveUrl } from '../../lib/api/client';
    import { hasPermission } from '../../lib/api/swarm';
    import { mediaType, parseMetadata } from '../../lib/util/metadata';
    import { ui } from '../../lib/state/ui.svelte';
    import { deleteImage, toggleStar } from '../../lib/state/actions';
    import { clearItem, compactMenuItems, imageActionOn, imageMenuItems } from '../../lib/state/imageMenu';
    import { compare } from '../../lib/state/compare.svelte';
    import { userSettings } from '../../lib/state/usersettings.svelte';
    import { typingIn } from '../../lib/util/keys';
    import { eachKeys } from '../../lib/util/eachKeys';
    import { GalleryCard, IconButton, Menu, Popover, SelectionBar, Slider, SwitchRow, Toolbar, multiSelect, type MenuItem } from '../ui';

    const opts = $derived(batchSettings.values);
    type Pending = { slot: Slot; ratio?: string };
    const pendingOf = (j: (typeof gen.jobs)[number]): Pending[] =>
        Object.values(j.slots).filter(s => !s.done).sort((a, b) => b.index - a.index).map(slot => ({ slot, ratio: j.ratio }));
    const pending = $derived(gen.running.flatMap(pendingOf));
    const groups = $derived.by(() => {
        const list = gen.batchGroups.map(g => ({ ...g, pending: [] as Pending[] }));
        if (!opts.separateBatches) {
            if (pending.length) {
                if (!list.length) list.push({ jobId: 0, sets: [], pending: [] });
                list[0].pending = pending;
            }
            return list;
        }
        for (const j of gen.running) {
            const p = pendingOf(j);
            if (!p.length) continue;
            let g = list.find(x => x.jobId === j.id);
            if (!g) {
                g = { jobId: j.id, sets: [], pending: [] };
                const at = list.findIndex(x => x.jobId < j.id);
                list.splice(at < 0 ? list.length : at, 0, g);
            }
            g.pending = p;
        }
        return list;
    });
    const setKeys = $derived(new Map(groups.map(g => [g, eachKeys(g.sets, s => s[0].set ?? s[0].src + s[0].jobId)])));
    const vis = $derived(groups.flatMap(g => g.sets.flat()));
    const empty = $derived(!pending.length && !gen.outputs.length);
    let settingsOpen = $state(false);

    let multi = $state(false);
    let selected = $state<Set<string>>(new Set());
    let anchor = -1;
    const canStar = $derived(hasPermission('user_star_images') && imageActionOn('star'));
    const canDelete = $derived(hasPermission('user_delete_image') && imageActionOn('delete'));
    const selOuts = $derived(vis.filter(o => selected.has(o.src)));
    const canCompare = $derived(selOuts.length === 2 && selOuts.every(o => {
        const k = mediaType(o.src);
        return k === 'image' || k === 'video';
    }));
    const isStarred = (o: OutputImage) => !!parseMetadata(o.metadata)?.raw?.is_starred;
    function setMulti(on: boolean) {
        multi = on;
        if (!on) {
            selected = new Set();
            anchor = -1;
        }
    }
    function clickOut(o: OutputImage, e: MouseEvent) {
        const keys = vis.map(x => x.src);
        const r = multiSelect(keys, selected, anchor, keys.indexOf(o.src), e, multi);
        if (r) {
            selected = r.selected;
            anchor = r.anchor;
            multi = true;
            return;
        }
        pick(o);
    }
    function startCompare() {
        if (selOuts.length !== 2) {
            ui.toast('Compare only supports exactly 2 selected items.', 'error');
            return;
        }
        compare.show(
            { src: selOuts[0].src, metadata: selOuts[0].metadata },
            { src: selOuts[1].src, metadata: selOuts[1].metadata },
        );
    }
    async function bulkStar(on: boolean) {
        for (const o of selOuts) {
            if (isStarred(o) !== on) {
                await toggleStar(o.src);
            }
        }
    }
    async function bulkDelete(e?: KeyboardEvent | MouseEvent) {
        const n = selOuts.length;
        const ask = `${userSettings.get('ui.checkifsurebeforedelete', true)}` !== 'false';
        if (ask && !(e && 'shiftKey' in e && e.shiftKey) && !(await ui.ask(`Delete ${n} image${n === 1 ? '' : 's'}?`, 'Hold shift to bypass.', { confirmLabel: 'Delete' }))) {
            return;
        }
        for (const o of selOuts) {
            await deleteImage(o.src);
        }
        setMulti(false);
    }
    const bulkItems = $derived<MenuItem[]>(compactMenuItems([
        { label: 'Select All', onselect: () => (selected = new Set(vis.map(o => o.src))) },
        { label: 'Clear Selection', disabled: !selected.size, onselect: () => (selected = new Set()) },
        { separator: true },
        ...(imageActionOn('compare') ? [{ label: 'Compare', icon: LImages, title: 'Compare 2 images or 2 videos', disabled: !canCompare, onselect: startCompare }] : []),
        ...(canStar ? [
            { separator: true },
            { label: 'Enable Starred', icon: LStar, disabled: !selected.size, title: 'Marks all selected images as starred if they are not already', onselect: () => bulkStar(true) },
            { label: 'Disable Starred', disabled: !selected.size, title: 'Marks all selected images as NOT starred if they are currently starred', onselect: () => bulkStar(false) },
        ] : []),
        ...(canDelete ? [
            { separator: true },
            { label: 'Delete', icon: LTrash2, danger: true, disabled: !selected.size, title: 'Deletes the selected images from the server', onselect: () => bulkDelete() },
        ] : []),
        ...(imageActionOn('clearFromBatch') ? [clearItem('batch', selOuts.map(o => o.src), () => setMulti(false))] : []),
    ]));

    let menu: Menu | undefined = $state();
    let menuItems = $state<MenuItem[]>([]);
    function openMenu(o: OutputImage, x: number, y: number) {
        menuItems = compactMenuItems([
            { label: selected.has(o.src) ? 'Deselect' : 'Select', onselect: () => clickOut(o, { ctrlKey: true } as MouseEvent) },
            { label: 'Magnify', title: 'Opens this image full screen without selecting it', onselect: () => (ui.fullView = { src: o.src, metadata: o.metadata }) },
            { separator: true },
            ...imageMenuItems(o),
            ...(imageActionOn('clearFromBatch') ? [clearItem('batch', [o.src])] : []),
        ]);
        menu?.openAt(x, y);
    }
    // mobile option: go to the current image after picking one
    function showCurrent() {
        if (ui.mobile && opts.switchToCurrent) {
            ui.batchOpen = false;
        }
    }
    function pickPreview(jobId: number, index: number) {
        const p = gen.previewPick;
        if (p?.jobId === jobId && p.index === index) {
            const src = gen.pickedPreview?.src;
            if (src) {
                ui.fullView = { src, metadata: null }; // second click opens it, like finished images
            }
            return;
        }
        gen.pickPreview(jobId, index);
        showCurrent();
    }
    function pick(o: OutputImage) {
        gen.previewPick = null;
        showCurrent();
        if (gen.current?.src === o.src) {
            ui.fullView = { src: o.src, metadata: o.metadata }; // classic clickImageInBatch: a second click opens it
        }
        else {
            gen.current = o;
        }
    }

    function clear() {
        gen.outputs = [];
        gen.clearQueueHistory();
        setMulti(false);
    }

    onMount(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && multi && !typingIn(e)) {
                e.preventDefault();
                setMulti(false);
            }
        };
        addEventListener('keydown', onKey);
        return () => removeEventListener('keydown', onKey);
    });
</script>

{#snippet output(o: OutputImage)}
    <GalleryCard src={resolveUrl(o.src)} video={mediaType(o.src) === 'video'} autoplay={opts.playVideos} aspect="auto" ratio={o.ratio} rowHeight={ui.portrait ? undefined : 'var(--batch-row)'}
        alt={o.intermediate ? 'Intermediate output' : o.grid ? 'Grid' : `Output ${o.batch}`} badge={o.intermediate ? 'Intermediate' : o.grid ? 'Grid' : undefined}
        selectable={multi} selecting={multi} checked={selected.has(o.src)} selected={!multi && !gen.previewPick && gen.current?.src === o.src}
        onclick={(e: MouseEvent) => clickOut(o, e)}
        oncheck={(_c: boolean, e: MouseEvent) => clickOut(o, { shiftKey: e.shiftKey, ctrlKey: true, metaKey: false } as MouseEvent)}
        oncontextmenu={(e: MouseEvent) => { if (e.shiftKey || e.ctrlKey) return; e.preventDefault(); openMenu(o, e.clientX, e.clientY); }}>
        {#snippet overlay()}
            {#if !multi}
                <IconButton size="sm" icon={LEllipsis} label="Image actions"
                    onclick={(e: MouseEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); openMenu(o, r.left, r.bottom); }} />
            {/if}
        {/snippet}
    </GalleryCard>
{/snippet}

<aside class="batch" data-img-nav aria-label="Current batch" style:--batch-row="{batchSettings.imageSize}px">
    <Toolbar label="Current batch">
        <h3 class="title text-small font-normal text-ink-3 uppercase">Output</h3>
        <span class="spacer"></span>
        <SelectionBar compact reserve multi={multi} count={selOuts.length} more={bulkItems} ontoggle={() => setMulti(!multi)} />
        <Popover bind:open={settingsOpen} title="Output options" label="Output options" compact>
            {#snippet trigger(p)}<IconButton {...p} icon={LSettings} label="Output options" pressed={settingsOpen} />{/snippet}
            <div class="opts ui-dense">
                <div class="size">
                    <Slider label="Image size" info="Height of the images in the Output section, in pixels. Each image keeps its own aspect ratio." min={BATCH_SIZE.min} max={BATCH_SIZE.max} step={BATCH_SIZE.step} defaultValue={BATCH_SIZE.default}
                        value={batchSettings.imageSize} oninput={(v) => batchSettings.setImageSize(v)} onchange={(v) => batchSettings.setImageSize(v)} />
                </div>
                {#each BATCH_OPTIONS as o (o.key)}
                    {#if !o.mobileOnly || ui.mobile}
                        <SwitchRow label={o.label} info={o.description} checked={opts[o.key]} onchange={(v) => batchSettings.set(o.key, v)} />
                    {/if}
                {/each}
            </div>
        </Popover>
        <!-- classic clear_batch_button: clears without asking -->
        <IconButton variant="danger" icon={LEraser} label="Clear batch" disabled={!gen.outputs.length && !gen.jobs.length} onclick={clear} />
    </Toolbar>
    <div class="list">
        {#if empty}
            <p class="hint">Generated images appear here.</p>
        {/if}
        {#each groups as g (g.jobId)}
            <div class="grid" class:sep={opts.separateBatches} class:cols-2={ui.portrait && batchSettings.imageSize >= 160}>
                {#each g.pending as p (p.slot.key)}
                    {@const jobId = Number(p.slot.key.split('-')[0])}
                    <GalleryCard src={p.slot.preview ?? ''} live busy={opts.showSpinners} alt="Generating" aspect="auto" ratio={p.ratio} rowHeight={ui.portrait ? undefined : 'var(--batch-row)'} badge="{Math.round(p.slot.overall * 100)}%"
                        selected={!multi && gen.previewPick?.jobId === jobId && gen.previewPick?.index === p.slot.index} onclick={() => { if (!multi) pickPreview(jobId, p.slot.index); }} />
                {/each}
                {#each g.sets as s, si (setKeys.get(g)![si])}
                    {#if s.length > 1}
                        <div class="set" role="group" aria-label="Image {s[0].batch} and its intermediates">
                            {#each s as o, oi (eachKeys(s, x => x.src + x.jobId + x.batch)[oi])}{@render output(o)}{/each}
                        </div>
                    {:else}{@render output(s[0])}{/if}
                {/each}
            </div>
        {/each}
    </div>
    <Menu bind:this={menu} items={menuItems} label="Image actions" />
</aside>

<style>
    .batch { flex: 1; width: 100%; height: 100%; min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; overscroll-behavior: contain; container-type: inline-size; }
    .batch > :global(.ui-toolbar) { min-width: 0; max-width: 100%; min-height: var(--size-control); padding: var(--space-2) var(--space-2) 0; box-sizing: content-box; gap: var(--space-1); }
    .spacer { flex: 1; min-width: 0; }
    .batch > :global(.ui-selbar) { flex: 0 1 auto; }
    .title { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .list { flex: 1; min-height: 0; min-width: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; overscroll-behavior-x: none; touch-action: pan-y; padding-bottom: var(--space-2); }
    :global(:where(:root[data-mobile])) .list { padding-bottom: var(--space-6); }
    .grid { display: flex; flex-wrap: wrap; align-content: flex-start; gap: var(--space-1); padding: var(--space-1) var(--space-2) 0; }
    .grid.sep + .grid.sep { margin-top: var(--space-1); border-top: 1px solid var(--color-hover); padding-top: var(--space-2); }
    .set { flex: 1 0 100%; box-sizing: border-box; display: flex; flex-wrap: wrap; align-content: flex-start; gap: var(--space-1);
        padding: var(--space-1); margin: 0 calc(-1 * var(--space-1)); border-radius: var(--radius-ui); background: var(--color-veil); box-shadow: inset 0 0 0 1px var(--color-border); }
    .set + .set { margin-top: var(--space-1); }
    :global(:where(:root[data-portrait])) .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-content: start; }
    :global(:where(:root[data-portrait])) .grid.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        /* flex row + absolute image: the card's max-content width is 0 */
    :global(:where(:root[data-portrait])) .set { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
    :global(:where(:root[data-portrait])) .grid.cols-2 .set { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    :global(:where(:root[data-portrait])) .grid :global(.card) { width: 100%; }
    .hint { margin: 2px 0; padding: 0 var(--space-2); font-size: var(--text-mini, 11px); color: var(--color-ink-3); opacity: 0.7; }
    .opts { display: flex; flex-direction: column; gap: 2px; width: 230px; max-width: 100%; }
    .size { display: flex; flex-direction: column; gap: 1px; padding-left: var(--space-0); margin-bottom: var(--space-1); }
    .opts :global(.ui-switch-row) { gap: var(--space-2); padding-left: var(--space-0); }
</style>
