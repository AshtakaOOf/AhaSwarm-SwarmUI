<script lang="ts">
    import { api, hasPermission } from '../../lib/api/swarm';
    import type { ModelInfo } from '../../lib/api/types';
    import { ui, type BottomTab } from '../../lib/state/ui.svelte';
    import { swipe, type SwipeInfo } from '../../lib/util/swipe';
    import { toolState } from '../../lib/state/tools.svelte';
    import { cleanModelName, paramState } from '../../lib/state/params.svelte';
    import { presetState } from '../../lib/state/presets.svelte';
    import { selectModel } from '../../lib/state/models';
    import LMenu from '@lucide/svelte/icons/menu';
    import LImage from '@lucide/svelte/icons/image';
    import { Tabs, Dropdown, Chip, Menu, Button, IconButton, reducedMotion, type MenuItem } from '../ui';
    import LoraBar from './LoraBar.svelte';
    import GenerateControls from './GenerateControls.svelte';
    import ToolsPanel from './ToolsPanel.svelte';
    import { untrack } from 'svelte';
    import { lazy } from '../../lib/util/lazy';

    const loadHistory = lazy(() => import('../history/HistoryPage.svelte'));
    const loadPresets = lazy(() => import('../presets/PresetsPage.svelte'));
    const loadModels = lazy(() => import('../models/ModelsPage.svelte'));
    const loadModelInfo = lazy(() => import('../models/ModelInfoDialog.svelte'));
    let modelInfo = $state<ModelInfo | null>(null);
    let lorasEl = $state<HTMLDivElement>();
    let loraFade = $state(false);
    function syncLoraFade() {
        const el = lorasEl;
        loraFade = !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    }
    $effect(() => {
        const el = lorasEl;
        if (!el) return;
        const ro = new ResizeObserver(syncLoraFade);
        ro.observe(el);
        if (el.firstElementChild) ro.observe(el.firstElementChild);
        syncLoraFade();
        return () => ro.disconnect();
    });
    $effect(() => {
        paramState.loras.length;
        queueMicrotask(syncLoraFade);
    });
    // right-click the model selector: same info modal as the models browser
    async function openModelInfo(e: MouseEvent) {
        e.preventDefault();
        const name = paramState.values['model'];
        if (!name) {
            return;
        }
        try {
            modelInfo = (await api.describeModel(name)).model;
        }
        catch (e) {
            ui.error(e);
        }
    }
    $effect(() => {
        if (ui.page !== 'generate') return;
        const go = () => { loadHistory(); loadPresets(); loadModels(); };
        if (typeof requestIdleCallback === 'function') {
            const id = requestIdleCallback(go, { timeout: 1500 });
            return () => cancelIdleCallback(id);
        }
        const t = window.setTimeout(go, 400);
        return () => clearTimeout(t);
    });

    // hide Wildcards when the server has none and this user cannot create one
    const showHistory = $derived(hasPermission('view_image_history'));
    const showModels = $derived(hasPermission('fundamental_model_access'));
    const showWildcards = $derived((paramState.wildcards?.length ?? 0) > 0 || hasPermission('edit_wildcards'));
    const showTools = $derived(toolState.available().length > 0);
    const tabs = $derived<{ id: BottomTab; label: string }[]>([
        ...(showHistory ? [{ id: 'history' as const, label: 'History' }] : []),
        { id: 'presets', label: 'Presets' },
        ...(showModels ? [
            { id: 'Stable-Diffusion' as const, label: 'Models' },
            { id: 'VAE' as const, label: 'VAEs' },
            { id: 'LoRA' as const, label: 'LoRAs' },
            { id: 'Embedding' as const, label: 'Embeddings' },
            { id: 'ControlNet' as const, label: 'ControlNets' },
        ] : []),
        ...(showWildcards ? [{ id: 'Wildcards' as const, label: 'Wildcards' }] : []),
        ...(showTools ? [{ id: 'tools' as const, label: 'Tools' }] : []),
    ]);
    $effect(() => {
        if (!tabs.some(t => t.id === ui.bottomTab)) {
            ui.showBottom(tabs[0]?.id ?? 'presets');
        }
    });
    // bottom region order: model bar (Model / presets / LoRAs / Generate) → tab row → content
    let { onopen, onclose, ondrag, ondragend, open = false, dragging = false, openHeight = 0, stripEl = $bindable() }: { onopen?: () => void; onclose?: () => void; ondrag?: (info: SwipeInfo) => void; ondragend?: (info: SwipeInfo) => void; open?: boolean; dragging?: boolean; openHeight?: number; stripEl?: HTMLDivElement } = $props();

    // keep the current tab and the previous one
    let held = $state<BottomTab[]>([]);
    let opened = false;
    let wasClosed = false;
    function hold(tab: BottomTab) {
        held = [tab, ...held.filter((t) => t !== tab)].slice(0, 2);
    }
    const OPEN_ANIM_MS = 210;
    let sawBusy = false;
    function afterOpen(fn: () => void) {
        const ms = reducedMotion() ? 0 : OPEN_ANIM_MS;
        let raf = 0;
        const to = window.setTimeout(() => {
            raf = requestAnimationFrame(fn);
        }, ms);
        return () => {
            clearTimeout(to);
            cancelAnimationFrame(raf);
        };
    }
    // mobile: mount the current tab while closed (hidden) once idle, so the first open doesn't build it
    let warm = $state(false);
    $effect(() => {
        if (!(ui.mobile || ui.tablet) || ui.page !== 'generate') return;
        const go = () => (warm = true);
        if (typeof requestIdleCallback === 'function') {
            const id = requestIdleCallback(go, { timeout: 3000 });
            return () => cancelIdleCallback(id);
        }
        const t = window.setTimeout(go, 800);
        return () => clearTimeout(t);
    });
    $effect(() => {
        const tab = ui.bottomTab;
        const isOpen = open;
        const defer = ui.mobile;
        const busy = dragging;
        const warmed = warm;
        return untrack(() => {
            if (!isOpen) {
                opened = false;
                wasClosed = true;
                sawBusy = false;
                if (defer && warmed && !held.includes(tab)) hold(tab);
                return;
            }
            if (held.includes(tab)) {
                opened = true;
                return;
            }
            if ((defer || wasClosed) && busy) {
                sawBusy = true;
                return;
            }
            // desktop starts open, so only defer mounting after the drawer has been closed
            if (opened || !(defer || wasClosed) || sawBusy) {
                hold(tab);
                opened = true;
                sawBusy = false;
                return;
            }
            return afterOpen(() => {
                if (!open || dragging) {
                    return;
                }
                hold(tab);
                opened = true;
            });
        });
    });
    function onYEnd(info: SwipeInfo, allowOpen = false) {
        if (ondragend) {
            ondragend(info);
        }
        else if (info.dir === 'down') {
            onclose?.();
        }
        else if (allowOpen && info.dir === 'up') {
            onopen?.();
        }
    }
    const currentMenu = $derived(tabs.find(t => t.id === ui.bottomTab)?.label ?? 'Browsers');
    const modelOpts = $derived((paramState.models['Stable-Diffusion'] ?? []).map(([name]) => ({ value: cleanModelName(name), label: cleanModelName(name) })));
    const drawerItems = $derived<MenuItem[]>([
        { id: 'current', label: 'Current', icon: LImage, checked: !ui.paramsOpen && !ui.batchOpen && !open, onselect: () => { onclose?.(); ui.paramsOpen = false; ui.batchOpen = false; } },
        { id: 'params', label: 'Parameters', checked: ui.paramsOpen, onselect: () => { onclose?.(); ui.batchOpen = false; ui.paramsOpen = true; } },
        { id: 'output', label: 'Output', checked: ui.batchOpen, onselect: () => { onclose?.(); ui.paramsOpen = false; ui.batchOpen = true; } },
        { separator: true },
        ...tabs.map(t => ({
            id: t.id,
            label: t.label,
            checked: open && !ui.paramsOpen && !ui.batchOpen && ui.bottomTab === t.id,
            onselect: () => {
                if (t.id === ui.bottomTab && open) {
                    onclose?.();
                }
                else {
                    ui.showBottom(t.id);
                    onopen?.();
                }
            },
        })),
    ]);
</script>

{#snippet selectors()}
    <span class="lbl">Model:</span>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="model" oncontextmenu={openModelInfo}>
        <Dropdown searchable id="model-select" ariaLabel="Model" options={modelOpts} value={paramState.values['model']} placeholder="Select a model…"
            onchange={(v: string) => selectModel(v)} />
    </div>
    {#if presetState.current.length}
        <div class="chips" role="group" aria-label="Current presets">
            {#each presetState.current as title (title)}
                <Chip label={title} removeLabel="Remove preset {title}" onremove={() => presetState.toggle(title)} />
            {/each}
        </div>
    {/if}
    <div class="loras" class:fade={loraFade} bind:this={lorasEl} onscroll={syncLoraFade}><LoraBar /></div>
{/snippet}

{#if modelInfo}
    {#await loadModelInfo() then ModelInfoDialog}<ModelInfoDialog model={modelInfo} subtype="Stable-Diffusion" onclose={() => (modelInfo = null)} />{/await}
{/if}


<section class="bottom" class:open style:min-height={(open || held.length > 0) && openHeight > 0 ? `${openHeight}px` : undefined} aria-label="Browsers">
    {#if ui.mobile}
        <div class="strip mob" bind:this={stripEl} use:swipe={{ only: 'y', onmove: ondrag, onend: (info) => onYEnd(info, true) }}>
            <div class="rail" role="group" aria-label="Model and presets">{@render selectors()}</div>
            <div class="gen-row">
                <Menu items={drawerItems} label="Browsers" holdOpen>
                    {#snippet trigger(p)}<Button {...p} variant="ghost" icon={LMenu} aria-label="Browsers: {currentMenu}" title="Browsers: {currentMenu}" aria-pressed={open} data-no-swipe class="menu-btn">{currentMenu}</Button>{/snippet}
                </Menu>
                <div class="gen"><GenerateControls block /></div>
            </div>
        </div>
    {:else}
        <div class="strip" bind:this={stripEl} use:swipe={{ only: 'y', onmove: ondrag, onend: (info) => onYEnd(info, true), enabled: ui.tablet }}>
            <div class="strip-main">
                <div class="info" role="group" aria-label="Model and presets">{@render selectors()}</div>
                <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (clicks bubble from the tabs, which have their own keyboard handling) -->
                <div class="tabs" onclick={(e) => {
                    // only a tab toggles the drawer: clicks on the bar's empty space do nothing
                    const tab = (e.target as HTMLElement | null)?.closest('[role=tab]');
                    if (!tab) return;
                    if (tab.getAttribute('aria-selected') === 'true' && open) { onclose?.(); } else { onopen?.(); }
                }}><Tabs {tabs} value={ui.bottomTab} onchange={(id: string) => { ui.showBottom(id as BottomTab); onopen?.(); }} label="Browser" /></div>
            </div>
            <div class="gen"><GenerateControls /></div>
        </div>
    {/if}
    <div class="content" use:swipe={{ only: 'y', overscroll: 'top', onmove: ondrag, onend: (info) => onYEnd(info), enabled: open && (ui.mobile || ui.tablet) }} inert={!open}>
        {#each held as tab (tab)}
            <div class="hold" class:on={tab === ui.bottomTab} inert={tab !== ui.bottomTab || !open}>
                {#if tab === 'history'}
                    {#await loadHistory() then HistoryPage}<HistoryPage />{/await}
                {:else if tab === 'presets'}
                    {#await loadPresets() then PresetsPage}<PresetsPage />{/await}
                {:else if tab === 'tools'}
                    <ToolsPanel />
                {:else}
                    {#await loadModels() then ModelsPage}<ModelsPage subtype={tab} />{/await}
                {/if}
            </div>
        {/each}
    </div>
</section>

<style>
    .bottom { display: flex; flex-direction: column; height: 100%; min-height: 0; }
    .strip { flex: none; display: flex; align-items: stretch; }
    .strip-main { flex: 1 1 auto; min-width: 0; }
    .info { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); padding: var(--space-1) var(--space-2); }
    .model { width: 260px; max-width: 100%; }
    .lbl { white-space: nowrap; font-size: var(--font-size-sm); }
    .chips { display: flex; flex-wrap: wrap; gap: var(--space-1); }
    .loras { flex: 1 1 140px; min-width: 0; }
    .info .loras { overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; scrollbar-width: none; }
    .info .loras.fade { -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent); }
    .info .loras > :global(.loras) { flex-wrap: nowrap; }
    .info .loras :global(.lora) { flex: none; max-width: none; }
    .gen { flex: none; display: flex; align-items: stretch; padding: var(--space-1) var(--space-2) var(--space-1) 0; }
    .gen :global(.gc) { height: 100%; }
    .gen :global(.gc .btn), .gen :global(.gc .ui-group-btns), .gen :global(.gc .ctl) { height: 100%; }
    .gen :global(.gc .int-btn) { width: var(--spacing-hero); }
    .tabs { padding: 0 var(--space-2) var(--space-1); }
    .content { flex: 1; min-height: 0; min-width: 0; overflow: hidden; overscroll-behavior-x: none; position: relative; }
    .hold { height: 100%; min-height: 0; min-width: 0; overflow: hidden; }
    .hold:not(.on) { visibility: hidden; position: absolute; inset: 0; pointer-events: none; content-visibility: hidden; }
    .bottom:not(.open) .content { content-visibility: hidden; }
    :global(:where(:root[data-mobile])) .bottom { height: 100%; min-height: 0; }
    :global(:where(:root[data-mobile])) .bottom:not(.open) .content { visibility: hidden; pointer-events: none; content-visibility: hidden; }
    :global(:where(:root[data-mobile])) .bottom.open { padding-bottom: env(safe-area-inset-bottom); }
    :global(:where(:root[data-mobile])) .bottom:not(.open) .strip.mob { padding-bottom: env(safe-area-inset-bottom); }
    :global(:where(:root[data-mobile])) .bottom.open .content { min-height: 0; background: var(--color-panel); overflow-x: hidden; overscroll-behavior: contain; overscroll-behavior-x: none; touch-action: pan-y; }
    :global(:where(:root[data-mobile])) .bottom.open .content :global(.list), :global(:where(:root[data-mobile])) .bottom.open .content :global(.tree) { overflow-x: hidden; overscroll-behavior-x: none; }
    :global(:where(:root[data-mobile])) .strip.mob { flex-direction: column; align-items: stretch; }
    :global(:where(:root[data-mobile])) .rail { display: flex; flex-wrap: nowrap; align-items: center; gap: var(--space-1) var(--space-2); min-width: 0; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; padding: var(--space-1) var(--space-2); }
    :global(:where(:root[data-mobile])) .rail .model { width: auto; min-width: 160px; max-width: none; flex: none; }
    :global(:where(:root[data-mobile])) .rail .chips { flex: none; flex-wrap: nowrap; }
    :global(:where(:root[data-mobile])) .rail :global(.loras) { flex: none; flex-wrap: nowrap; }
    :global(:where(:root[data-mobile])) .gen-row { display: flex; align-items: center; gap: var(--space-1); padding: 0 var(--space-2) var(--space-4); }
    :global(:where(:root[data-mobile])) .gen-row > :global(.inline-flex) > :global(.menu-btn) { flex: none; max-width: 130px; }
    :global(:where(:root[data-mobile])) .gen-row .gen { flex: 1; min-width: 0; align-items: stretch; align-self: auto; padding: 0; }
    :global(:where(:root[data-mobile])) .gen-row :global(.gc), :global(:where(:root[data-mobile])) .gen-row :global(.gc .btn), :global(:where(:root[data-mobile])) .gen-row :global(.gc .ui-group-btns), :global(:where(:root[data-mobile])) .gen-row :global(.gc .ctl) { height: var(--size-control); }
    :global(:where(:root[data-mobile])) .gen-row :global(.gc .int-btn) { width: var(--size-control); }
    :global(:where(:root[data-mobile])) .gen-row :global(.gc.block), :global(:where(:root[data-mobile])) .gen-row :global(.gc.block .btn) { flex: 1; width: 100%; min-width: 0; }
</style>
