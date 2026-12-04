<script lang="ts">
    import LChevronDown from '@lucide/svelte/icons/chevron-down';
    import LX from '@lucide/svelte/icons/x';
    import { gen } from '../../lib/state/gen.svelte';
    import { paramState } from '../../lib/state/params.svelte';
    import { toolState } from '../../lib/state/tools.svelte';
    import { hasPermission } from '../../lib/api/swarm';
    import { Button, ButtonGroup, Menu, type MenuItem } from '../ui';

    let { block = false }: { block?: boolean } = $props();
    const queued = $derived(gen.running.length);
    const pct = $derived(gen.progress ? Math.round(gen.progress.overall * 100) : 0);
    const toolLabel = $derived(toolState.runnable === 'grid' ? 'Generate Grid' : toolState.runnable === 'batch' ? 'Run Batch' : 'Generate');
    const stopping = $derived(gen.forever ? 'forever' : gen.previews ? 'previews' : null);
    const label = $derived(stopping === 'forever' ? 'Stop Forever' : stopping === 'previews' ? 'Stop Previews' : queued ? `${queued} · ${pct}%` : toolLabel);
    const tone = $derived(stopping ? 'danger' as const : 'primary' as const);
    let genMenuOpen = $state(false);
    let menu: ReturnType<typeof Menu> | undefined = $state();
    const canGenerate = hasPermission('basic_image_generation');
    const genItems = $derived<MenuItem[]>(canGenerate ? [
        { label: 'Generate Forever', checked: gen.forever, title: 'Keep generating until stopped', onselect: () => gen.setForever(!gen.forever) },
        { label: 'Generate Previews', checked: gen.previews, title: 'Keep generating cheap previews (using a "Preview" preset) as you change parameters', onselect: () => gen.setPreviews(!gen.previews) },
        { label: 'Interrupt And Generate', danger: true, shortcut: 'Alt+Click', onselect: () => gen.interrupt().then(() => gen.generate()) },
        { separator: true },
        { label: 'Interrupt Current Session', icon: LX, danger: true, disabled: !queued, onselect: () => gen.interrupt() },
        { label: 'Interrupt All Sessions', icon: LX, danger: true, title: 'Interrupt generations from all your sessions', onselect: () => gen.interrupt(true) },
    ] : [
        { label: 'Interrupt Current Session', icon: LX, danger: true, disabled: !queued, onselect: () => gen.interrupt() },
        { label: 'Interrupt All Sessions', icon: LX, danger: true, title: 'Interrupt generations from all your sessions', onselect: () => gen.interrupt(true) },
    ]);

    function onMain(e: MouseEvent) {
        if (stopping === 'forever') { gen.setForever(false); return; }
        if (stopping === 'previews') { gen.setPreviews(false); return; }
        const go = () => (toolState.runnable ? toolState.run() : gen.generate());
        if (e.altKey) { void gen.interrupt().then(go); } else { go(); }
    }
</script>

<div class="gc" class:block role="group" aria-label="Generate controls">
    <div class="btn">
        <ButtonGroup label="Generate">
            <Button variant="danger" icon={LX} iconOnly class="int-btn" aria-label="Interrupt" title="Interrupt" disabled={!queued} onclick={() => gen.interrupt()} />
            {#if canGenerate}
                <Button variant={tone} class="gen-btn" disabled={!stopping && !paramState.loaded}
                    oncontextmenu={(e: MouseEvent) => { e.preventDefault(); menu?.openAt(e.clientX, e.clientY); }}
                    onclick={onMain}>
                    <span class="tabular-nums">{label}</span>
                </Button>
            {/if}
            <Menu bind:this={menu} items={genItems} label="Generate options" bind:open={genMenuOpen}>
                {#snippet trigger(p)}<Button {...p} variant={canGenerate ? tone : 'danger'} iconOnly class="chev" aria-label="Generate options"><LChevronDown size={15} aria-hidden="true" /></Button>{/snippet}
            </Menu>
        </ButtonGroup>
    </div>
</div>

<style>
    .gc { display: flex; align-items: center; min-width: 0; }
    .btn { display: inline-flex; min-width: 0; }
    .btn :global(.ui-group-btns) { gap: 0; }
    .btn :global(.ui-group-btns > :not(:last-child)) { margin-right: 1px; }
    .btn :global(.chev) { width: var(--spacing-ctl-dense); min-width: var(--spacing-ctl-dense); max-width: var(--spacing-ctl-dense); flex: none; aspect-ratio: auto; padding: 0; display: grid; place-items: center; line-height: 0; }
    .gc :global(.gen-btn) { min-width: 120px; }
    .block, .block .btn, .block .btn :global(.ui-group-btns), .block .btn :global(.gen-btn) { flex: 1; }
    .gc :global(.int-btn:disabled),
    .gc :global(.int-btn[aria-disabled='true']) { opacity: 1; }
    .gc :global(.int-btn:disabled > *),
    .gc :global(.int-btn[aria-disabled='true'] > *) { opacity: 1; color: var(--color-ink-3); }
</style>
