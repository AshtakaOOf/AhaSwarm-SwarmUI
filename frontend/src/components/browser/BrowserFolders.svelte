<script lang="ts">
    import type { Snippet } from 'svelte';
    import LX from '@lucide/svelte/icons/x';
    import { ui } from '../../lib/state/ui.svelte';
    import { IconButton, Splitter, Toggle, Tree, type TreeItem } from '../ui';
    import { swipe } from '../../lib/util/swipe';

    let {
        persistKey,
        label,
        items,
        selected,
        expanded = $bindable(),
        reverse = $bindable(),
        open = $bindable(false),
        loadChildren,
        onselect,
        children,
    }: {
        persistKey: string;
        label: string;
        items: TreeItem[];
        selected: string;
        expanded: TreeItem['id'][];
        reverse: boolean;
        open?: boolean;
        loadChildren?: (item: TreeItem) => Promise<TreeItem[]>;
        onselect: (item: TreeItem) => void;
        children: Snippet;
    } = $props();
</script>

{#snippet folderTree()}
    <nav class="tree" aria-label={label}>
        <div class="tree-ctl"><Toggle label="Reverse" bind:checked={reverse} /></div>
        <div class="tree-body">
            <Tree {label} {items} bind:expanded {selected} {loadChildren} {onselect} />
        </div>
    </nav>
{/snippet}

<div class="page" use:swipe={{ enabled: ui.mobile && !open, only: 'x', onswipe: (d) => { if (d === 'right') open = true; } }}>
<Splitter {persistKey} label="Resize folder tree" defaultSize={200} min={140} max={480} unit="px" collapsible>
    {#snippet first()}
    {#if !ui.mobile}{@render folderTree()}{/if}
    {/snippet}
    {#snippet second()}
    {@render children()}
    {/snippet}
</Splitter>
{#if ui.mobile && open}
    <div class="tree-pop" use:swipe={{ enabled: true, only: 'x', onswipe: (d) => { if (d === 'left' || d === 'right') open = false; } }}>
        <div class="tree-bar"><span>Folders</span><IconButton icon={LX} label="Close folders" onclick={() => (open = false)} /></div>
        {@render folderTree()}
    </div>
{/if}
</div>

<style>
    .page { position: relative; isolation: isolate; display: flex; height: 100%; min-height: 0; }
    .tree-pop { position: absolute; inset: 0; z-index: 20; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; background: var(--color-panel); animation: tree-in 180ms cubic-bezier(0.2, 0.8, 0.2, 1); }
    @keyframes tree-in { from { transform: translateX(-100%); } }
    .tree-bar { flex: none; display: flex; align-items: center; gap: var(--space-2); padding: var(--space-1) var(--space-1) var(--space-1) var(--space-2); }
    .tree-bar span { flex: 1; font-weight: 600; }
    .tree-pop .tree { flex: 1; min-height: 0; height: auto; }
    .tree { height: 100%; min-height: 0; display: flex; flex-direction: column; }
    .tree-ctl { flex: none; display: flex; align-items: center; padding: var(--space-1) var(--space-2); }
    .tree-body { flex: 1; min-height: 0; overflow: auto; padding: var(--space-1); }
    :global(:where(:root[data-mobile])) .page :global(.ui-splitter > .pane:first-child), :global(:where(:root[data-mobile])) .page :global(.ui-splitter > .ui-split-wrap) { display: none; }
    :global(:where(:root[data-mobile])) .page, :global(:where(:root[data-mobile])) :global(.main), :global(:where(:root[data-mobile])) :global(.list), :global(:where(:root[data-mobile])) .tree, :global(:where(:root[data-mobile])) .tree-body { min-width: 0; overflow-x: hidden; overscroll-behavior-x: none; }
    :global(:where(:root[data-mobile])) :global(.list) { touch-action: pan-y; }
</style>
