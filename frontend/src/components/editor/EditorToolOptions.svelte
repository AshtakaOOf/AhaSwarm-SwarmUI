<script lang="ts">
    import LCheck from '@lucide/svelte/icons/check';
    import LContrast from '@lucide/svelte/icons/contrast';
    import LFlipH from '@lucide/svelte/icons/flip-horizontal-2';
    import LFlipV from '@lucide/svelte/icons/flip-vertical-2';
    import LPaintBucket from '@lucide/svelte/icons/paint-bucket';
    import LRotateCcw from '@lucide/svelte/icons/rotate-ccw';
    import LRotateCw from '@lucide/svelte/icons/rotate-cw';
    import LScaling from '@lucide/svelte/icons/scaling';
    import LSquareDashed from '@lucide/svelte/icons/square-dashed';
    import LSquareX from '@lucide/svelte/icons/square-x';
    import LTrash2 from '@lucide/svelte/icons/trash-2';
    import LX from '@lucide/svelte/icons/x';
    import type { Editor } from '../../lib/editor/editor.svelte';
    import type { BrushKind } from '../../lib/editor/brush';
    import { Button, Dropdown, IconButton, Slider, Toggle } from '../ui';

    let { editor }: { editor: Editor } = $props();

    const MESH = [{ value: '0', label: 'Off' }, ...[2, 3, 4, 5, 6].map(n => ({ value: `${n}`, label: `${n} × ${n} grid` }))];
    const meshCells = $derived(editor.xformRev >= 0 && editor.xform?.mesh ? `${editor.xform.cells}` : '0');

    const pct = (v: number) => Math.round(v * 100);
    const isBrush = $derived(editor.tool === 'brush' || editor.tool === 'airbrush' || editor.tool === 'eraser');
    const b = $derived(isBrush ? editor.brushes[editor.tool as BrushKind] : null);
    const selTool = $derived(editor.tool === 'rect' || editor.tool === 'ellipse' || editor.tool === 'lasso');
</script>

<div class="opts">
    {#if editor.xform}
        <div class="sel">
            <IconButton icon={LFlipH} label="Flip horizontal" onclick={() => editor.xformFlip(true)} />
            <IconButton icon={LFlipV} label="Flip vertical" onclick={() => editor.xformFlip(false)} />
            <IconButton icon={LRotateCcw} label="Rotate 90° left" onclick={() => editor.xformRotate90(-1)} />
            <IconButton icon={LRotateCw} label="Rotate 90° right" onclick={() => editor.xformRotate90(1)} />
        </div>
        <div class="warp"><span class="lbl">Warp</span><Dropdown ariaLabel="Warp grid" options={MESH} value={meshCells} onchange={(v: string) => editor.xformMesh(Number(v) || null)} /></div>
        <span class="hint">{meshCells !== '0' ? 'Drag the points to warp.' : 'Drag handles to resize (Shift keeps proportions), outside the box to rotate.'}</span>
        <div class="sel">
            <Button icon={LX} onclick={() => editor.cancelTransform()}>Cancel</Button>
            <Button variant="primary" icon={LCheck} onclick={() => editor.applyTransform()}>Apply</Button>
        </div>
    {:else if editor.tool === 'text'}
        {#if editor.editingText === null}
            <span class="hint">Click the canvas to add text, or click existing text to edit or drag it. The outline uses the secondary colour.</span>
        {/if}
    {:else if b}
        <div class="sl"><span class="lbl">Size</span><Slider ariaLabel="Size" min={1} max={1000} viewMax={300} step={1} scale="pot" value={b.size} oninput={(v: number) => (b.size = v)} onchange={(v: number) => (b.size = v)} /></div>
        <div class="sl"><span class="lbl">Opacity</span><Slider ariaLabel="Opacity" min={1} max={100} step={1} value={pct(b.opacity)} oninput={(v: number) => (b.opacity = v / 100)} onchange={(v: number) => (b.opacity = v / 100)} /></div>
        {#if editor.tool === 'airbrush'}
            <div class="sl"><span class="lbl">Flow</span><Slider ariaLabel="Flow" min={1} max={100} step={1} value={pct(b.flow)} oninput={(v: number) => (b.flow = v / 100)} onchange={(v: number) => (b.flow = v / 100)} /></div>
            <Toggle size="sm" label="Pressure → flow" checked={b.pressureFlow} onchange={(v: boolean) => (b.pressureFlow = v)} />
        {:else}
            <div class="sl"><span class="lbl">Hardness</span><Slider ariaLabel="Hardness" min={0} max={100} step={1} value={pct(b.hardness)} oninput={(v: number) => (b.hardness = v / 100)} onchange={(v: number) => (b.hardness = v / 100)} /></div>
            <Toggle size="sm" label="Pen pressure" checked={b.pressureSize} onchange={(v: boolean) => (b.pressureSize = v)} />
        {/if}
    {:else if editor.tool === 'fill'}
        <div class="sl"><span class="lbl">Tolerance</span><Slider ariaLabel="Tolerance" min={0} max={255} step={1} value={editor.fill.tolerance} oninput={(v: number) => (editor.fill.tolerance = v)} onchange={(v: number) => (editor.fill.tolerance = v)} /></div>
        <div class="sl"><span class="lbl">Expand</span><Slider ariaLabel="Expand" min={0} max={10} step={1} value={editor.fill.expand} oninput={(v: number) => (editor.fill.expand = v)} onchange={(v: number) => (editor.fill.expand = v)} /></div>
        <Toggle size="sm" label="Sample all layers" checked={editor.fill.allLayers} onchange={(v: boolean) => (editor.fill.allLayers = v)} />
    {:else if editor.tool === 'liquify'}
        <div class="sl"><span class="lbl">Size</span><Slider ariaLabel="Size" min={4} max={600} step={1} value={editor.liquify.size} oninput={(v: number) => (editor.liquify.size = v)} onchange={(v: number) => (editor.liquify.size = v)} /></div>
        <div class="sl"><span class="lbl">Strength</span><Slider ariaLabel="Strength" min={1} max={100} step={1} value={pct(editor.liquify.strength)} oninput={(v: number) => (editor.liquify.strength = v / 100)} onchange={(v: number) => (editor.liquify.strength = v / 100)} /></div>
    {:else if editor.tool === 'lassofill'}
        <span class="hint">Draw a shape to fill it with the primary colour.</span>
    {:else if editor.tool === 'move'}
        <span class="hint">{editor.hasSelection ? 'Drag to move the selected pixels.' : 'Drag to move the layer.'} Shift locks the direction.</span>
        <Button icon={LScaling} onclick={() => editor.startTransform()}>Transform</Button>
    {:else if editor.tool === 'eyedropper'}
        <span class="hint">Click to pick a colour. Alt + click works with any tool.</span>
    {:else if editor.tool === 'hand'}
        <span class="hint">Drag to pan. Space + drag, middle mouse or two fingers work with any tool.</span>
    {/if}
    {#if !editor.xform && (selTool || editor.hasSelection)}
        <div class="sel">
            {#if selTool}<Button icon={LSquareDashed} onclick={() => editor.selectAll()}>All</Button>{/if}
            <Button icon={LSquareX} disabled={!editor.hasSelection} onclick={() => editor.deselect()}>Deselect</Button>
            <Button icon={LContrast} disabled={!editor.hasSelection} onclick={() => editor.invertSelection()}>Invert</Button>
            <Button icon={LScaling} disabled={!editor.hasSelection} onclick={() => editor.startTransform()}>Transform</Button>
            <Button icon={LPaintBucket} disabled={!editor.hasSelection} onclick={() => editor.fillSelected()}>Fill</Button>
            <Button variant="danger" icon={LTrash2} disabled={!editor.hasSelection} onclick={() => editor.clearSelected()}>Clear</Button>
        </div>
    {/if}
</div>

<style>
    .opts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-4); min-width: 0; }
    .sl { display: flex; align-items: center; gap: var(--space-2); width: 230px; }
    .warp { display: flex; flex-flow: row nowrap; align-items: center; gap: var(--space-2); width: max-content; max-width: 100%; }
    .warp :global(button) { width: max-content; flex: none; }
    .sl > :global(*:last-child) { flex: 1; min-width: 0; }
    .lbl { flex: none; font-size: var(--text-small); color: var(--color-ink-2); white-space: nowrap; }
    .hint { color: var(--color-ink-3); font-size: var(--text-small); }
    .sel { display: flex; gap: var(--space-1); flex-wrap: wrap; align-items: center; }
</style>
