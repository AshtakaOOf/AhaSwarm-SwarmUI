<script lang="ts">
    import { compare } from '../../lib/state/compare.svelte';
    import { Modal } from '../ui';
    import type ImageCompareType from './ImageCompare.svelte';

    let ImageCompare = $state<typeof ImageCompareType | null>(null);

    $effect(() => {
        if (compare.visible && !ImageCompare) {
            import('./ImageCompare.svelte').then(m => { ImageCompare = m.default; });
        }
    });
</script>

{#if compare.visible}
    <Modal open sheet={false} dismissable={false} backdropClose size="xl" tone="clear" fullscreen="auto" onclose={() => compare.hide()}>
        {#if ImageCompare}
            <ImageCompare />
        {/if}
    </Modal>
{/if}
