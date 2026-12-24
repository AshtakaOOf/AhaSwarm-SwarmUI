<script lang="ts">
    import ParamPanel from '../params/ParamPanel.svelte';
    import CurrentImage from './CurrentImage.svelte';
    import BatchPanel from './BatchPanel.svelte';
    import BottomBar from './BottomBar.svelte';
    import ImageEditorModal from '../editor/ImageEditorModal.svelte';
    import ImageCompareModal from '../compare/ImageCompareModal.svelte';
    import ScreenPanel from '../layout/ScreenPanel.svelte';
    import EdgeToggle from '../layout/EdgeToggle.svelte';
    import { ui } from '../../lib/state/ui.svelte';
    import { gen } from '../../lib/state/gen.svelte';
    import { Splitter, reducedMotion } from '../ui';
    import { swipe, type SwipeDir, type SwipeInfo } from '../../lib/util/swipe';
    import { onMount, untrack } from 'svelte';
    import { onGenerateKeys } from '../../lib/util/keys';

    let browserCollapsed = $state(false);
    let browserSize = $state<number>();
    let mobileBrowserSize = $state<number>();
    let browserPreview = $state<number | null>(null);
    function expandBrowser() {
        if (snapDrawer) {
            if (browserCollapsed) {
                mobileBrowserSize = stripPct;
                browserPreview = stripPct;
            }
            browserAnimating = true;
            browserCollapsed = false;
            ui.bottomOpen = true;
            lerpSize(drawerOpenSize);
            return;
        }
        browserCollapsed = false;
        ui.bottomOpen = false;
    }
    function collapseBrowser() {
        browserCollapsed = true;
        ui.bottomOpen = false;
        browserAnimating = false;
    }
    function animateCollapse() {
        if (browserCollapsed) {
            return;
        }
        if (snapDrawer && !reduce()) {
            lerpSize(stripPct, collapseBrowser);
            return;
        }
        collapseBrowser();
    }
    let seenOpenReq = ui.bottomOpenReq;
    $effect(() => {
        const req = ui.bottomOpenReq;
        if (req !== seenOpenReq) {
            seenOpenReq = req;
            untrack(expandBrowser);
        }
    });
    // the browser pane collapses to the model bar + tab row instead of hiding them
    let genEl = $state<HTMLDivElement>();
    let stripEl = $state<HTMLDivElement>();
    let stripPct = $state(0);
    let stripH = $state(0);
    let genH = $state(0);
    const browserMax = $derived(genH > 4 ? ((genH - 4) / genH) * 100 : 99);
    const atTop = $derived(!browserCollapsed && (mobileBrowserSize ?? 0) >= browserMax - 0.5);
    const hasImage = $derived(!!gen.current);

    // phones and tablets snap the bottom drawer fully open or closed
    const snapDrawer = $derived(ui.mobile || ui.tablet);
    const DESKTOP_DRAWER_MAX = 85;
    // tablet opens to desktop's max drawer height; phone opens almost full height
    const drawerOpenSize = $derived(ui.mobile ? browserMax : DESKTOP_DRAWER_MAX);
    $effect(() => {
        const g = genEl, strip = stripEl;
        if (!g || !strip) {
            return;
        }
        const update = () => {
            const h = g.clientHeight;
            genH = h;
            stripPct = h > 0 ? (strip.offsetHeight / h) * 100 : 0;
            stripH = strip.offsetHeight;
            document.documentElement.style.setProperty('--strip-h', `${strip.offsetHeight}px`);
        };
        const ro = new ResizeObserver(update);
        ro.observe(g);
        ro.observe(strip);
        update();
        return () => {
            ro.disconnect();
            document.documentElement.style.removeProperty('--strip-h');
        };
    });
    const AVOID = '.panel, aside.batch';
    let mobileInited = false;
    $effect(() => {
        if (!ui.mobile || ui.page !== 'generate') {
            untrack(() => {
                ui.paramsOpen = false;
                ui.batchOpen = false;
            });
        }
        // only the first time we enter mobile, so a rotate does not close the drawer
        if (ui.mobile && !mobileInited) {
            mobileInited = true;
            untrack(collapseBrowser);
        }
    });

    $effect(() => {
        if (ui.mobile && !ui.bottomOpen && !browserCollapsed) {
            untrack(animateCollapse);
        }
    });

    // tablet: the drawer starts open like desktop, so only follow ui.bottomOpen when it changes (back button)
    let seenBottomOpen = ui.bottomOpen;
    $effect(() => {
        const open = ui.bottomOpen;
        if (open === seenBottomOpen) {
            return;
        }
        seenBottomOpen = open;
        if (ui.tablet && !open && !untrack(() => browserCollapsed)) {
            untrack(animateCollapse);
        }
    });
    // tablet drawers are either fully open (85%) or closed, even if desktop saved a smaller height
    $effect(() => {
        if (ui.tablet && !browserCollapsed && browserSize !== DESKTOP_DRAWER_MAX) {
            browserSize = DESKTOP_DRAWER_MAX;
        }
    });

    let sheetWarm = $state(false);
    $effect(() => {
        if (!ui.mobile || ui.page !== 'generate') {
            return;
        }
        const go = () => { sheetWarm = true; };
        if (typeof requestIdleCallback === 'function') {
            const id = requestIdleCallback(go);
            return () => cancelIdleCallback(id);
        }
        const t = setTimeout(go, 200);
        return () => clearTimeout(t);
    });

    function closeOthers(keep: 'params' | 'batch' | 'bottom') {
        if (keep !== 'params') {
            ui.paramsOpen = false;
        }
        if (keep !== 'batch') {
            ui.batchOpen = false;
        }
        if (keep !== 'bottom') {
            animateCollapse();
        }
    }

    const SNAP = 180;
    const FLING = 0.3;
    const SNAP_PX = 40;
    const SNAP_FRAC = 0.15;
    const reduce = reducedMotion;

    type Sheet = 'params' | 'batch' | 'bottom';
    let midAxis = $state<Sheet | null>(null);
    let sheetWhich = $state<'params' | 'batch' | null>(null);
    let sheetShift = $state<number | null>(null);
    let sheetDrag = $state(false);
    let bottomFrom = 0;
    let bottomDragging = $state(false);
    let browserAnimating = $state(false);
    let splitAnimating = $state(false);
    let snapTimer = 0;
    let sizeRaf = 0;
    const openPaneH = $derived(genH > 4 ? (browserMax / 100) * genH : 0);
    const drawerBusy = $derived(bottomDragging || browserAnimating || splitAnimating);

    function sheetOff(which: 'params' | 'batch') {
        return which === 'params' ? -100 : 100;
    }

    function panelW() {
        return document.documentElement.clientWidth || window.innerWidth;
    }

    function wantOpen(progress: number, vOpen: number, startedOpen = false) {
        if (Math.abs(vOpen) >= FLING) {
            return vOpen > 0;
        }
        const w = panelW();
        const movedPx = (progress - (startedOpen ? 1 : 0)) * w;
        const need = Math.min(SNAP_PX, w * SNAP_FRAC);
        if (Math.abs(movedPx) >= need) {
            return movedPx > 0;
        }
        return startedOpen;
    }

    function currentSize() {
        return browserPreview ?? (ui.mobile ? mobileBrowserSize : browserSize) ?? (ui.mobile ? stripPct : drawerOpenSize);
    }

    function lerpSize(to: number, done?: () => void) {
        cancelAnimationFrame(sizeRaf);
        const from = currentSize();
        if (reduce()) {
            setDrawerSize(to);
            done?.();
            browserPreview = null;
            browserAnimating = false;
            return;
        }
        browserAnimating = true;
        browserPreview = from;
        const t0 = performance.now();
        const tick = (now: number) => {
            const t = Math.min(1, (now - t0) / SNAP);
            const e = 1 - (1 - t) ** 3;
            browserPreview = from + (to - from) * e;
            if (t < 1) {
                sizeRaf = requestAnimationFrame(tick);
            }
            else {
                setDrawerSize(to);
                done?.();
                browserPreview = null;
                browserAnimating = false;
            }
        };
        sizeRaf = requestAnimationFrame(tick);
    }

    function setDrawerSize(to: number) {
        if (ui.mobile) {
            mobileBrowserSize = to;
        }
        else if (ui.tablet && to >= drawerOpenSize - 0.5) {
            browserSize = drawerOpenSize;
        }
    }

    function beginBottom() {
        cancelAnimationFrame(sizeRaf);
        browserAnimating = false;
        bottomDragging = true;
        closeOthers('bottom');
        if (browserCollapsed) {
            browserPreview = stripPct;
            setDrawerSize(stripPct);
            browserCollapsed = false;
        }
        else if (browserPreview == null) {
            browserPreview = (ui.mobile ? mobileBrowserSize : browserSize) ?? drawerOpenSize;
        }
        ui.bottomOpen = true;
        bottomFrom = currentSize();
    }

    function rubber(v: number, lo: number, hi: number) {
        const span = Math.max(6, (hi - lo) * 0.25);
        if (v < lo) {
            const extra = lo - v;
            return lo - extra * span / (span + extra);
        }
        if (v > hi) {
            const extra = v - hi;
            return hi + extra * span / (span + extra);
        }
        return v;
    }

    function onBottomMove(info: SwipeInfo) {
        if (reduce()) {
            return;
        }
        if (!bottomDragging) {
            beginBottom();
        }
        const delta = (info.dy / (genH || 1)) * 100;
        browserPreview = rubber(bottomFrom - delta, stripPct, drawerOpenSize);
    }

    function onBottomEnd(info: SwipeInfo) {
        const h = genH || 1;
        const from = bottomDragging ? bottomFrom : currentSize();
        bottomDragging = false;
        const travel = Math.max(1, ((drawerOpenSize - stripPct) / 100) * h);
        const need = Math.min(SNAP_PX, travel * SNAP_FRAC);
        const movedPx = -info.dy;
        const startedOpen = (from - stripPct) > (drawerOpenSize - stripPct) * 0.5;
        const vOpen = -info.vy;
        let open: boolean;
        if (Math.abs(vOpen) >= FLING) {
            open = vOpen > 0;
        }
        else if (Math.abs(movedPx) >= need) {
            open = movedPx > 0;
        }
        else {
            open = startedOpen;
        }
        if (open) {
            ui.bottomOpen = true;
            browserCollapsed = false;
            lerpSize(drawerOpenSize);
        }
        else {
            lerpSize(stripPct, () => collapseBrowser());
        }
    }

    function beginSheet(which: 'params' | 'batch') {
        sheetWhich = which;
        if (which === 'params') {
            ui.paramsOpen = true;
            ui.batchOpen = false;
        }
        else {
            ui.batchOpen = true;
            ui.paramsOpen = false;
        }
        sheetDrag = true;
    }

    function progressOf(which: 'params' | 'batch', dx: number) {
        const w = panelW();
        return which === 'params'
            ? Math.min(1, Math.max(0, dx / w))
            : Math.min(1, Math.max(0, -dx / w));
    }

    function shiftOf(which: 'params' | 'batch', progress: number) {
        return sheetOff(which) * (1 - progress);
    }

    function settleSheet(which: 'params' | 'batch', progress: number, vOpen: number, startedOpen = false) {
        sheetWhich = which;
        sheetDrag = false;
        const open = wantOpen(progress, vOpen, startedOpen);
        if (reduce()) {
            sheetShift = null;
            sheetWhich = null;
            if (which === 'params') {
                ui.paramsOpen = open;
            }
            else {
                ui.batchOpen = open;
            }
            if (open) {
                closeOthers(which);
            }
            return;
        }
        if (open) {
            sheetShift = 0;
            if (which === 'params') {
                ui.paramsOpen = true;
            }
            else {
                ui.batchOpen = true;
            }
            closeOthers(which);
        }
        else {
            sheetShift = sheetOff(which);
        }
        clearTimeout(snapTimer);
        snapTimer = window.setTimeout(() => {
            if (!open) {
                if (which === 'params') {
                    ui.paramsOpen = false;
                }
                else {
                    ui.batchOpen = false;
                }
            }
            sheetShift = null;
            sheetWhich = null;
        }, SNAP);
    }

    function onMidMove(info: SwipeInfo) {
        if (!midAxis) {
            if (info.dir === 'right') {
                midAxis = 'params';
            }
            else if (info.dir === 'left') {
                midAxis = 'batch';
            }
            else if (info.dir === 'up') {
                midAxis = 'bottom';
            }
            else if (info.dir === 'down' && !browserCollapsed) {
                midAxis = 'bottom';
            }
            else {
                return;
            }
        }
        if (midAxis === 'bottom') {
            onBottomMove(info);
            return;
        }
        if (reduce()) {
            return;
        }
        beginSheet(midAxis);
        sheetShift = shiftOf(midAxis, progressOf(midAxis, info.dx));
    }

    function onMidEnd(info: SwipeInfo) {
        const which = midAxis;
        midAxis = null;
        if (!which) {
            return;
        }
        if (which === 'bottom') {
            onBottomEnd(info);
            return;
        }
        const progress = progressOf(which, info.dx);
        const vOpen = which === 'params' ? info.vx : -info.vx;
        settleSheet(which, progress, vOpen);
    }

    function onParamsDrag(info: SwipeInfo) {
        if (reduce()) {
            return;
        }
        sheetWhich = 'params';
        sheetDrag = true;
        const p = Math.min(1, Math.max(0, 1 + info.dx / panelW()));
        sheetShift = shiftOf('params', p);
    }

    function onParamsDragEnd(info: SwipeInfo) {
        settleSheet('params', Math.min(1, Math.max(0, 1 + info.dx / panelW())), info.vx, true);
    }

    function onBatchDrag(info: SwipeInfo) {
        if (reduce()) {
            return;
        }
        sheetWhich = 'batch';
        sheetDrag = true;
        const p = Math.min(1, Math.max(0, 1 - info.dx / panelW()));
        sheetShift = shiftOf('batch', p);
    }

    function onBatchDragEnd(info: SwipeInfo) {
        settleSheet('batch', Math.min(1, Math.max(0, 1 - info.dx / panelW())), -info.vx, true);
    }

    let paramsCollapsed = $state(false);
    let paramsAnim = $state(false);
    let batchCollapsed = $state(false);
    let batchAnim = $state(false);

    // match the splitter toggle animation, which clears its own animating flag after 210ms
    function pulse(set: (v: boolean) => void) {
        set(true);
        setTimeout(() => set(false), 220);
    }

    function onParamsSwipe(d: SwipeDir) {
        if (d === 'left' && !paramsCollapsed) {
            paramsCollapsed = true;
            pulse((v) => (paramsAnim = v));
        }
    }

    function onBatchSwipe(d: SwipeDir) {
        if (d === 'right' && !batchCollapsed) {
            batchCollapsed = true;
            pulse((v) => (batchAnim = v));
        }
    }

    function onImageSwipe(d: SwipeDir) {
        if (d === 'right' && paramsCollapsed) {
            paramsCollapsed = false;
            pulse((v) => (paramsAnim = v));
        }
        else if (d === 'left' && batchCollapsed) {
            batchCollapsed = false;
            pulse((v) => (batchAnim = v));
        }
    }

    // classic currentimagehandler: arrows step the batch, ctrl+enter generates
    onMount(() => {
        const onKey = (e: KeyboardEvent) => onGenerateKeys(e, { generate: () => gen.generate(), fullscreen: !!ui.fullView });
        addEventListener('keydown', onKey);
        return () => removeEventListener('keydown', onKey);
    });
</script>

{#snippet center()}
    {#if ui.tablet}
        <div class="image" use:swipe={{ only: 'x', enabled: ui.tablet, onswipe: onImageSwipe }}><CurrentImage /></div>
    {:else}
        <div class="image"><CurrentImage /></div>
    {/if}
{/snippet}

{#snippet top()}
    {#if ui.mobile}
        <div class="mid" use:swipe={{ onmove: onMidMove, onend: onMidEnd, enabled: ui.mobile }}>
            {@render center()}
        </div>
    {:else}
        <Splitter persistKey="ahaswarm.split.params" label="Resize parameters panel" defaultSize={448} min={240} max={816} unit="px" collapsible bind:collapsed={paramsCollapsed} bind:animating={paramsAnim}>
            {#snippet first()}
                {#if ui.tablet}
                    <div class="side" use:swipe={{ only: 'x', enabled: ui.tablet, onswipe: onParamsSwipe }}><ParamPanel /></div>
                {:else}
                    <ParamPanel />
                {/if}
            {/snippet}
            {#snippet second()}
                <Splitter persistKey="ahaswarm.split.batch" label="Resize batch panel" reverse defaultSize={336} min={120} max={900} unit="px" collapsible bind:collapsed={batchCollapsed} bind:animating={batchAnim}>
                    {#snippet first()}{@render center()}{/snippet}
                    {#snippet second()}
                        {#if ui.tablet}
                            <div class="side" use:swipe={{ only: 'x', enabled: ui.tablet, onswipe: onBatchSwipe }}><BatchPanel /></div>
                        {:else}
                            <BatchPanel />
                        {/if}
                    {/snippet}
                </Splitter>
            {/snippet}
        </Splitter>
    {/if}
{/snippet}

<!-- bottom region: edge → model bar → tabs → content -->
<div class="gen" bind:this={genEl} style:--strip-h="{stripH}px">
    {#if ui.mobile}
        <Splitter class="mob-browser" direction="vertical" persistKey="ahaswarm.split.browser.mobile" label="Resize browser panel" inertHandle dragFloor={stripH} reverse defaultSize={browserMax} min={Math.max(10, stripPct + 5)} max={browserMax} unit="%" collapsible collapseTo={stripPct} paneOverflow="hidden" toggleAlign="start" hideToggle={atTop || hasImage} expandTo={browserMax} bind:size={mobileBrowserSize} bind:collapsed={browserCollapsed} bind:preview={browserPreview} bind:animating={splitAnimating} oncollapse={(c) => { ui.bottomOpen = !c; }} onYMove={onBottomMove} onYEnd={onBottomEnd} avoid={AVOID}>
            {#snippet first()}{@render top()}{/snippet}
            {#snippet second()}<BottomBar bind:stripEl open={!browserCollapsed} dragging={drawerBusy} openHeight={openPaneH} onopen={() => { closeOthers('bottom'); expandBrowser(); }} onclose={animateCollapse} ondrag={onBottomMove} ondragend={onBottomEnd} />{/snippet}
        </Splitter>
    {:else}
        <Splitter direction="vertical" persistKey="ahaswarm.split.browser" label="Resize browser panel" dragFloor={36} reverse defaultSize={45} min={Math.max(10, stripPct + 5)} max={DESKTOP_DRAWER_MAX} unit="%" collapsible collapseTo={stripPct} expandTo={ui.tablet ? DESKTOP_DRAWER_MAX : undefined} paneOverflow="hidden" bind:size={browserSize} bind:collapsed={browserCollapsed} bind:preview={browserPreview} bind:animating={splitAnimating} oncollapse={(c) => { if (ui.tablet) ui.bottomOpen = !c; }} onYMove={ui.tablet ? onBottomMove : undefined} onYEnd={ui.tablet ? onBottomEnd : undefined} avoid={AVOID}>
            {#snippet first()}{@render top()}{/snippet}
            {#snippet second()}<BottomBar bind:stripEl open={!browserCollapsed} dragging={ui.tablet && drawerBusy} openHeight={ui.tablet ? Math.round((genH * DESKTOP_DRAWER_MAX) / 100) : 0} onopen={expandBrowser} onclose={ui.tablet ? animateCollapse : collapseBrowser} ondrag={ui.tablet ? onBottomMove : undefined} ondragend={ui.tablet ? onBottomEnd : undefined} />{/snippet}
        </Splitter>
    {/if}
</div>

{#if ui.mobile}
    {#if ui.page === 'generate' && !ui.paramsOpen && !ui.batchOpen && !ui.bottomOpen && !hasImage}
        <EdgeToggle side="left" open={false} label="parameters panel" onclick={() => { closeOthers('params'); ui.paramsOpen = true; }} />
        <EdgeToggle side="right" open={false} label="batch panel" onclick={() => { closeOthers('batch'); ui.batchOpen = true; }} />
    {/if}
    <ScreenPanel bind:open={ui.paramsOpen} title="Parameters" side="left" prewarm={sheetWarm} shift={sheetWhich === 'params' ? sheetShift : null} dragging={sheetDrag && sheetWhich === 'params'} ondrag={onParamsDrag} ondragend={onParamsDragEnd}>
        <ParamPanel />
    </ScreenPanel>
    <ScreenPanel bind:open={ui.batchOpen} title="Output" side="right" prewarm={sheetWarm} shift={sheetWhich === 'batch' ? sheetShift : null} dragging={sheetDrag && sheetWhich === 'batch'} ondrag={onBatchDrag} ondragend={onBatchDragEnd}>
        <BatchPanel />
    </ScreenPanel>
{/if}

<ImageEditorModal />
<ImageCompareModal />

<style>
    .gen { height: 100%; min-height: 0; display: flex; flex-direction: column; }
    .gen > :global(.ui-splitter) { flex: 1; min-height: 0; }
    .image { height: 100%; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
    .side { height: 100%; min-height: 0; }
    .mid { height: 100%; min-height: 0; display: flex; flex-direction: column; touch-action: pan-x pan-y; }
    .mid .image { flex: 1; min-height: 0; }
    .gen > :global(.mob-browser) { --size-split-hit: 44px; }
</style>
