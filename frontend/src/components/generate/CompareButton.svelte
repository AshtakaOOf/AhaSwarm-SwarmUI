<script lang="ts">
    import LImages from '@lucide/svelte/icons/images';
    import { compare } from '../../lib/state/compare.svelte';
    import { mediaType } from '../../lib/util/metadata';
    import { Button } from '../ui';

    let { icon = false, src, metadata = null, ondone }: { icon?: boolean; src?: string; metadata?: string | null; ondone?: () => void } = $props();

    function go() {
        const prefill = src && mediaType(src) !== 'audio' ? { src, metadata } : undefined;
        compare.open(prefill);
        ondone?.();
    }
</script>

<Button icon={icon ? LImages : undefined} variant={compare.visible ? 'primary' : 'default'} onclick={go}>Compare</Button>
