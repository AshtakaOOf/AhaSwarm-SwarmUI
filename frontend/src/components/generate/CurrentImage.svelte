<script lang="ts">
    import LImage from '@lucide/svelte/icons/image';
    import { gen } from '../../lib/state/gen.svelte';
    import { editorState } from '../../lib/state/editor.svelte';
    import { batchSettings } from '../../lib/state/batch.svelte';
    import { ui } from '../../lib/state/ui.svelte';
    import { imageActionOn } from '../../lib/state/imageMenu';
    import { resolveUrl } from '../../lib/api/client';
    import { mediaType, fileName } from '../../lib/util/metadata';
    import { readFileMetadata } from '../../lib/util/fileMeta';
    import { fileToDataUrl } from '../../lib/util/metadata';
    import { EmptyState, VideoPlayer, AudioPlayer, linkify } from '../ui';
    import { classicDoc } from '../../lib/api/classicPage';
    import MetadataView from './MetadataView.svelte';
    import ImageActions from './ImageActions.svelte';
    import EditorButton from './EditorButton.svelte';
    import CompareButton from './CompareButton.svelte';

    const cur = $derived(gen.current);
    const src = $derived(cur ? resolveUrl(cur.src) : '');
    const kind = $derived(cur ? mediaType(cur.src) : 'image');
    const isData = $derived(!!cur?.src?.startsWith('data:'));
    const picked = $derived(gen.previewPick ? gen.pickedPreview : null);
    const showPreview = $derived(!!picked || (!!gen.livePreview && gen.running.length > 0 && (batchSettings.values.autoSwapPreviews || !gen.current)));
    // a picked preview that has no frame yet shows the model placeholder, like a classic placeholder block
    const previewSrc = $derived(picked ? (picked.src ?? resolveUrl('imgs/model_placeholder.jpg')) : gen.livePreview);
    const actionsAbove = $derived(ui.settings.imageActions === 'above-metadata');
    // classic renders the server's welcome override (or version/experimental notice) into #welcome_message
    let welcome = $state('');
    // classic inserts #extra_welcome_message (ExtraWelcomeInfo plus the admin-set-password warning) into its automatic welcome
    let extraWelcome = $state('');
    const defaultMessage = 'Select a model in the Models tab below, write a prompt and press Generate.';
    classicDoc().then(d => {
        welcome = d.getElementById('welcome_message')?.innerHTML.trim() ?? '';
        extraWelcome = d.getElementById('extra_welcome_message')?.innerHTML.trim() ?? '';
    }).catch(() => {});
    let dropping = $state(false);
    let ar = $state(1), sw = $state(0), sh = $state(0);
    const side = $derived(ar <= 1.2);
    const ov = $derived.by(() => {
        const P = 4, w = Math.max(0, sw - 2 * P), h = Math.max(0, sh - 2 * P);
        if (!w || !h || ui.mobile || ui.tablet || ui.settings.imageFit === 'cover' || kind !== 'image') return `left:${P + 4}px;top:${P + 4}px;max-width:calc(100% - ${2 * (P + 4)}px)`;
        const dw = Math.min(w, h * ar), dh = Math.min(h, w / ar);
        return `left:${Math.round(P + (w - dw) / 2 + 6)}px;top:${Math.round(P + (h - dh) / 2 + 6)}px;max-width:${Math.round(dw - 12)}px`;
    });
    async function ondrop(e: DragEvent) {
        dropping = false;
        e.preventDefault();
        e.stopPropagation();
        const file = e.dataTransfer?.files?.[0];
        if (!file) {
            return;
        }
        const isJson = file.name.endsWith('.json') || file.type === 'application/json';
        if (!isJson && !/^(image|video|audio)\//.test(file.type)) {
            return;
        }
        const metadata = file.type.startsWith('image/') || isJson ? await readFileMetadata(file) : null;
        if (isJson) {
            if (!metadata) {
                ui.toast('That JSON file has no SwarmUI metadata.', 'warning');
                return;
            }
            gen.setCurrent('imgs/model_placeholder.jpg', metadata, 'dropped');
            return;
        }
        gen.setCurrent(await fileToDataUrl(file), metadata, 'dropped');
        if (file.type.startsWith('image/') && !metadata) {
            ui.toast('No SwarmUI metadata found in that image.', 'info');
        }
    }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<section class="cur" class:dropping data-img-nav aria-label="Current image" {ondrop}
    ondragover={(e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); dropping = true; } }} ondragleave={() => (dropping = false)}>
    <div class="body" class:side>
        <div class="stage" class:cover={ui.settings.imageFit === 'cover'} class:idle={!cur && !showPreview} bind:clientWidth={sw} bind:clientHeight={sh}>
            {#if showPreview}
                <img src={previewSrc} alt="Live preview" />
            {:else if cur}
                {#if kind === 'video'}
                    <VideoPlayer {src} muted label={fileName(cur.src)} />
                {:else if kind === 'audio'}
                    <AudioPlayer {src} label={fileName(cur.src)} />
                {:else}
                    <button class="imgbtn" onclick={() => (ui.fullView = { src: cur.src, metadata: cur.metadata })}>
                        <img src={src} alt={fileName(cur.src)} onload={(e) => { const i = e.currentTarget as HTMLImageElement; if (i.naturalWidth && i.naturalHeight) ar = i.naturalWidth / i.naturalHeight; }} />
                    </button>
                {/if}
            {/if}
            {#if cur && !showPreview && !actionsAbove}<div class="over" style={ov}><ImageActions item={cur} /></div>{/if}
            {#if (!cur || showPreview) && (editorState.active || (!cur && (imageActionOn('edit') || imageActionOn('compare'))))}
                <div class="edit">{#if editorState.active || (!cur && imageActionOn('edit'))}<EditorButton icon />{/if}{#if !cur && imageActionOn('compare')}<CompareButton icon />{/if}</div>
            {/if}
            {#if !cur && !showPreview}
                {#if welcome}
                    <EmptyState icon={LImage} title=""><div class="welcome">{@html linkify(welcome)}</div></EmptyState>
                {:else}
                    <EmptyState icon={LImage} title={extraWelcome ? '' : 'Ready to generate'} message={extraWelcome ? '' : defaultMessage}>
                        {#if extraWelcome}
                            <div class="extra flex basis-full flex-col items-center">
                                <div class="welcome">{@html linkify(extraWelcome)}</div>
                                <p class="text-body text-ink">Ready to generate</p>
                                <p class="mt-1 text-ui leading-[19px]">{defaultMessage}</p>
                            </div>
                        {/if}
                        {#if ui.mobile}<p>Swipe right for Parameters, left for Output, or up to open the bottom drawer.</p>
                        {:else if ui.tablet}<p>Swipe right for Parameters or left for Output. Swipe up on the bottom bar to open it.</p>{/if}
                    </EmptyState>
                {/if}
            {/if}
        </div>
        {#if cur && !showPreview}
            <div class="extras">
                {#if editorState.active}<EditorButton icon />{/if}
                {#if actionsAbove}<ImageActions item={cur} rail={ui.mobile} />{/if}
                <div class="meta"><MetadataView metadata={cur.metadata} /></div>
            </div>
        {/if}
    </div>
</section>

<style>
    .cur { height: 100%; display: flex; flex-direction: column; min-height: 0; container-type: size; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; overscroll-behavior-x: none; touch-action: pan-y; }
    .cur:has(.stage.idle) { overflow: hidden; }
    .body { flex: 1 0 auto; min-height: 100%; display: flex; flex-direction: column; }
    .body:has(.stage.idle) { flex: 1 1 0; height: 100%; min-height: 0; }
    .stage { position: relative; flex: none; height: auto; min-height: 0; display: flex; align-items: center; justify-content: center; padding: var(--space-1); overflow: visible; }
    .stage:only-child { flex: 1 1 auto; }
    .stage.idle > :global(.mx-auto) { position: absolute; top: 50%; left: 50%; width: max-content; max-width: calc(100% - 2 * var(--space-4)); transform: translate(-50%, -50%); margin-top: 0; }
    .imgbtn { all: unset; display: block; width: 100%; height: auto; cursor: zoom-in; }
    .imgbtn:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-offset); }
    .stage img, .stage :global(.ui-video) { width: 100%; height: auto; max-height: calc(60cqh - 2 * var(--space-1)); object-fit: contain; display: block; }
    .stage:only-child img, .stage:only-child :global(.ui-video) { max-height: calc(100cqh - 2 * var(--space-1)); }
    .stage { --vp-clear-x: 30px; --vp-clear-b: 30px; }
    .stage :global(.ui-audio) { max-width: calc(100% - 60px); }
    .stage.cover img { object-fit: cover; }
    .extras { flex: none; min-height: 0; max-height: none; display: flex; flex-direction: column; gap: var(--space-1); padding: 0 var(--space-2) var(--space-1); overflow: visible; }
    .over { position: absolute; z-index: 2; }
    .edit { position: absolute; z-index: 2; top: var(--space-2); right: var(--space-2); display: flex; align-items: center; gap: var(--space-1); }
    .dropping { background: var(--color-control-active); }
    .welcome { white-space: pre-wrap; }
    .welcome :global(a) { color: var(--color-link); }
    .meta { min-height: 0; overflow: visible; }
    /* portrait / square image and room for it: metadata column to the right; otherwise (landscape or narrow) below */
    @container (min-width: 600px) {
        .body.side { flex: 1 1 0; flex-direction: row; height: 100%; min-height: 0; overflow: hidden; }
        .body.side .stage { flex: 1 1 auto; min-height: 120px; overflow: hidden; }
        .body.side .imgbtn { height: 100%; }
        .body.side .stage img, .body.side .stage :global(.ui-video) { height: 100%; max-height: none; }
        .body.side .extras { flex: 0 0 clamp(260px, 36%, 420px); max-height: none; padding: var(--space-2); overflow: hidden; }
        .body.side .meta { overflow: auto; }
    }
    :global(:where(:root[data-mobile])) .body.side { flex: 1 0 auto; flex-direction: column; height: auto; min-height: 100%; overflow: visible; }
    :global(:where(:root[data-mobile])) .body.side .stage { flex: none; min-height: 0; overflow: visible; }
    :global(:where(:root[data-mobile])) .body.side .stage.idle { flex: 1 1 auto; }
    :global(:where(:root[data-mobile])) .body.side .imgbtn { height: auto; }
    :global(:where(:root[data-mobile])) .stage img, :global(:where(:root[data-mobile])) .stage :global(.ui-video), :global(:where(:root[data-mobile])) .body.side .stage img, :global(:where(:root[data-mobile])) .body.side .stage :global(.ui-video) { height: auto; max-height: none; }
    :global(:where(:root[data-mobile])) .body.side .extras { flex: none; max-height: none; padding: 0 var(--space-2) var(--space-1); overflow: visible; width: 100%; }
    :global(:where(:root[data-mobile])) .body.side .meta { overflow: visible; }
</style>
