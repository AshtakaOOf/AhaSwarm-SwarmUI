<script lang="ts">
    import { ui } from '../../lib/state/ui.svelte';
    import { ConfirmDialog } from '../ui';
    function done(ok: boolean, option = false) {
        const r = ui.confirmReq;
        ui.confirmReq = null;
        r?.resolve(ok, option);
    }
</script>

{#if ui.confirmReq}
    {@const r = ui.confirmReq}
    {#key r}<ConfirmDialog title={r.title} message={r.message} confirmLabel={r.confirmLabel} danger={r.danger} size={r.size} optionLabel={r.optionLabel} skipKey={r.skipKey} onresult={done} />{/key}
{/if}
