<script lang="ts">
  import type { Snippet } from 'svelte';
  import IconButton from './IconButton.svelte';
  import X from '@lucide/svelte/icons/x';
  import ListRow from './ListRow.svelte';
  import Tooltip from './Tooltip.svelte';
  import StatusDot from './StatusDot.svelte';
  import type { Status } from './types';

  type Props = {
    title: string;
    meta?: string;
    detail?: string;
    thumb?: string;
    status?: Status;
    progress?: number | null;
    selected?: boolean;
    onclick?: (e: MouseEvent) => void;
    oncancel?: () => void;
    cancelDisabled?: boolean;
    dot?: boolean;
    heading?: Snippet;
    actions?: Snippet;
  };
  let { title, meta, detail, thumb, status = 'queued', progress, selected = false, onclick, oncancel, dot = true, heading, actions: actionsProp, cancelDisabled = false }: Props = $props();
  const shown = $derived(progress !== undefined ? progress : status === 'running' ? null : undefined);
</script>

<ListRow {title} {meta} {detail} {heading} {thumb} {selected} {onclick} progress={status === 'running' || status === 'queued' ? shown : undefined}>
  {#snippet actions()}
    {#if dot}<StatusDot {status} />{/if}
    {@render actionsProp?.()}
    {#if oncancel && (status === 'queued' || status === 'running')}{#if cancelDisabled}<Tooltip text="Can't cancel a single generation with server-side queue, use the interrupt button or switch to client-side queue in settings"><span class="tip-off"><IconButton variant="danger" icon={X} label="Cancel {title}" disabled onclick={oncancel} /></span></Tooltip>{:else}<IconButton variant="danger" icon={X} label="Cancel {title}" onclick={oncancel} />{/if}{/if}
  {/snippet}
</ListRow>

<style>
  /* disabled buttons swallow hover, so the wrapper gets it */
  .tip-off { display: inline-flex; }
  .tip-off > :global(button) { pointer-events: none; }
</style>
