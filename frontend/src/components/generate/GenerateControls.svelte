<script lang="ts">
    import LChevronDown from '@lucide/svelte/icons/chevron-down';
    import LX from '@lucide/svelte/icons/x';
    import { gen } from '../../lib/state/gen.svelte';
    import { paramState } from '../../lib/state/params.svelte';
    import { toolState } from '../../lib/state/tools.svelte';
    import { hasPermission } from '../../lib/api/swarm';
    import { MOBILE_MQ } from '../../lib/state/ui.svelte';
    import { cancelSwipes } from '../../lib/util/swipe';
    import { Button, ButtonGroup, Menu, type MenuItem } from '../ui';
    import { longPress } from '$ahakit';

    // simple tab runs its own workflow; the button is otherwise the generate-tab control
    type Run = { ready: boolean; busy: boolean; pct: number; go: (force?: boolean) => void; stop: (all?: boolean) => void | Promise<unknown> };
    let { block = false, tall = false, run }: { block?: boolean; tall?: boolean; run?: Run } = $props();
    const queued = $derived(run ? (run.busy ? 1 : 0) : gen.running.length);
    const pct = $derived(run ? run.pct : (gen.progress ? Math.round(gen.progress.overall * 100) : 0));
    const toolLabel = $derived(toolState.runnable === 'grid' ? 'Generate Grid' : toolState.runnable === 'batch' ? 'Run Batch' : 'Generate');
    const stopping = $derived(run ? null : gen.forever ? 'forever' : gen.previews ? 'previews' : null);
    const label = $derived(stopping === 'forever' ? 'Stop Forever' : stopping === 'previews' ? 'Stop Previews' : queued ? `${queued} · ${pct}%` : toolLabel);
    const tone = $derived(stopping ? 'danger' as const : 'primary' as const);
    let genMenuOpen = $state(false);
    let menu: ReturnType<typeof Menu> | undefined = $state();
    const canGenerate = hasPermission('basic_image_generation');
    const genItems = $derived.by((): MenuItem[] => {
        const busy = queued > 0;
        const stop = () => run ? run.stop() : gen.interrupt();
        const stopAll = () => run ? run.stop(true) : gen.interrupt(true);
        const interrupts: MenuItem[] = [
            { label: 'Interrupt Current Session', icon: LX, danger: true, disabled: !busy, onselect: stop },
            { label: 'Interrupt All Sessions', icon: LX, danger: true, title: 'Interrupt generations from all your sessions', onselect: stopAll },
        ];
        if (!canGenerate) return interrupts;
        return [
            ...(run ? [] : [
                { label: 'Generate Forever', checked: gen.forever, title: 'Keep generating until stopped', onselect: () => gen.setForever(!gen.forever) },
                { label: 'Generate Previews', checked: gen.previews, title: 'Keep generating cheap previews (using a "Preview" preset) as you change parameters', onselect: () => gen.setPreviews(!gen.previews) },
            ] satisfies MenuItem[]),
            { label: 'Interrupt And Generate', danger: true, shortcut: 'Alt+Click', disabled: run ? !run.ready : false, onselect: () => { if (run) void Promise.resolve(run.stop()).then(() => run.go(true)); else void gen.interrupt().then(() => gen.generate()); } },
            { separator: true },
            ...interrupts,
        ];
    });

    // a hold on touch desktops must still click, so only listen on mobile
    let wrap = $state<HTMLElement>();
    $effect(() => {
        const node = wrap?.querySelector<HTMLElement>('.gen-btn');
        if (!node) return;
        const h = holdMenu(node);
        return () => h.destroy();
    });

    function holdMenu(node: HTMLElement) {
        const mq = matchMedia(MOBILE_MQ);
        let lp: ReturnType<typeof longPress> | undefined;
        const sync = () => {
            lp?.destroy();
            lp = mq.matches ? longPress(node, {
                onlong: () => { cancelSwipes(); genMenuOpen = true; },
                onholdmove: hoverItem,
                onholdend: releaseItem,
            }) : undefined;
        };
        sync();
        mq.addEventListener('change', sync);
        return { destroy() { mq.removeEventListener('change', sync); lp?.destroy(); } };
    }

    // the menu is portalled, so scope hits to its own items by label
    const ITEM = '[role="menuitem"], [role="menuitemcheckbox"]';
    const menuItems = () => [...document.querySelectorAll<HTMLElement>('.ui-menu[aria-label="Generate options"]')].flatMap((m) => [...m.querySelectorAll<HTMLElement>(ITEM)]);
    const itemAt = (x: number, y: number) => {
        const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>(ITEM);
        return hit && menuItems().includes(hit) ? hit : null;
    };
    function hoverItem(x: number, y: number) {
        const hit = itemAt(x, y);
        for (const n of menuItems()) if (n !== hit && document.activeElement === n) n.blur();
        hit?.focus();
    }
    function releaseItem(x: number, y: number) {
        const i = itemAt(x, y)?.dataset.i;
        const it = i === undefined ? undefined : genItems[Number(i)];
        if (!it || it.disabled || it.items?.length) return;
        genMenuOpen = false;
        it.onselect?.();
    }

    function onMain(e: MouseEvent) {
        if (run) {
            if (e.altKey) void Promise.resolve(run.stop()).then(() => run.go(true));
            else run.go();
            return;
        }
        if (stopping === 'forever') { gen.setForever(false); return; }
        if (stopping === 'previews') { gen.setPreviews(false); return; }
        const go = () => (toolState.runnable ? toolState.run() : gen.generate());
        if (e.altKey) { void gen.interrupt().then(go); } else { go(); }
    }
</script>

<div class="gc" class:block class:tall role="group" aria-label="Generate controls">
    <div class="btn" bind:this={wrap}>
        <ButtonGroup label="Generate">
            <Button variant="danger" icon={LX} iconOnly class="int-btn" size={tall ? 'hero' : 'md'} aria-label="Interrupt" title="Interrupt" disabled={!queued} onclick={() => (run ? run.stop() : gen.interrupt())} />
            {#if canGenerate}
                <Button variant={tone} class="gen-btn" size={tall ? 'hero' : 'md'} disabled={run ? !run.ready : (!stopping && !paramState.loaded)}
                    oncontextmenu={(e: MouseEvent) => { e.preventDefault(); menu?.openAt(e.clientX, e.clientY); }}
                    onclick={onMain}>
                    <span class="tabular-nums">{label}</span>
                </Button>
            {/if}
            <Menu bind:this={menu} items={genItems} label="Generate options" bind:open={genMenuOpen}>
                {#snippet trigger(p)}<Button {...p} variant={canGenerate ? tone : 'danger'} iconOnly class="chev" size={tall ? 'hero' : 'md'} aria-label="Generate options"><LChevronDown size={15} aria-hidden="true" /></Button>{/snippet}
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
    .gc.tall :global(.ctl) { height: var(--spacing-hero); }
    .gc.tall :global(.gen-btn) { padding: 0 16px; font-size: 14px; }
    .gc.tall :global(.ctl-icon),
    .gc.tall :global(.chev) { width: var(--spacing-hero); min-width: var(--spacing-hero); max-width: var(--spacing-hero); }
    .block, .block .btn, .block .btn :global(.ui-group-btns), .block .btn :global(.gen-btn) { flex: 1; }
    .gc :global(.int-btn:disabled),
    .gc :global(.int-btn[aria-disabled='true']) { opacity: 1; }
    .gc :global(.int-btn:disabled > *),
    .gc :global(.int-btn[aria-disabled='true'] > *) { opacity: 1; color: var(--color-ink-3); }
</style>
