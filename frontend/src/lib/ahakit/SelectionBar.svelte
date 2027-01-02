<script lang="ts">
  import type { Snippet } from 'svelte';
  import SquareCheck from '@lucide/svelte/icons/square-check';
  import SquareCheckBig from '@lucide/svelte/icons/square-check-big';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Button from './Button.svelte';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';
  import Menu from './Menu.svelte';
  import type { MenuItem } from './types';

  type Props = {
    multi: boolean;
    disabled?: boolean;
    count: number;
    // keep the actions' width when selection is off so the layout does not jump
    reserve?: boolean;
    more?: MenuItem[];
    moreLabel?: string;
    // 32px icon Select (count in the button when on), icon More on the same row; wraps when the container is tight
    compact?: boolean;
    label?: string;
    class?: string;
    ontoggle?: () => void;
    actions?: Snippet;
  };
  let { multi, count, disabled = false, reserve = false, more, moreLabel = 'Bulk actions', compact = false, label = 'Selection', class: cls = '', ontoggle, actions }: Props = $props();
</script>

<div class="ui-selbar {cls}" class:compact role="group" aria-label={label}>
  <span class="actions" class:off={!multi} class:reserve={reserve} inert={!multi} aria-hidden={!multi}>
    {@render actions?.()}
    {#if more}
      <Menu items={more} label={moreLabel}>
        {#snippet trigger(p)}
          {#if compact}
            <IconButton {...p} icon={ChevronDown} label={moreLabel} />
          {:else}
            <Button {...p} aria-label={moreLabel}><span class="ql">More</span> <Icon icon={ChevronDown} /></Button>
          {/if}
        {/snippet}
      </Menu>
    {/if}
  </span>
  {#if compact && multi}
    <Button variant="primary" iconOnly aria-pressed={true} class="tabular-nums" title="{count} selected" aria-label="{count} selected" aria-live="polite" {disabled} onclick={() => ontoggle?.()}>{count}</Button>
  {:else if compact}
    <IconButton icon={SquareCheck} label="Select" {disabled} onclick={() => ontoggle?.()} />
  {:else}
    <Button variant={multi ? 'primary' : 'default'} aria-pressed={multi} class="ui-selbar-btn" icon={multi ? SquareCheckBig : SquareCheck} {disabled} onclick={() => ontoggle?.()}>{multi ? `${count} selected` : 'Select'}</Button>
  {/if}
</div>

<style>
  .ui-selbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-1);
    min-width: 0;
  }
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .actions.off { display: none; }
  .actions.off.reserve { display: flex; visibility: hidden; flex-wrap: nowrap; }
  .ui-selbar :global(.ui-selbar-btn) { min-width: 108px; }
  /* join the parent toolbar so More can sit left of Select, or wrap to the next line when tight */
  .compact { display: contents; }
  @container (max-width: 240px) {
    .compact .actions { flex: 1 0 100%; justify-content: flex-end; order: 1; }
    .compact .actions.off.reserve { display: none; }
  }
  @media (max-width: 768px), (max-height: 500px) {
    .ui-selbar:not(.compact) .actions.off.reserve { display: none; }
    .ui-selbar :global(.ui-selbar-btn) { min-width: 0; }
  }
</style>
