<script lang="ts">
  import type { Snippet } from 'svelte';
  import SquareCheck from '@lucide/svelte/icons/square-check';
  import SquareCheckBig from '@lucide/svelte/icons/square-check-big';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Button from './Button.svelte';
  import Icon from './Icon.svelte';
  import Menu from './Menu.svelte';
  import type { MenuItem } from './types';

  type Props = {
    multi: boolean;
    count: number;
    // keep the actions' width when selection is off so the layout does not jump
    reserve?: boolean;
    more?: MenuItem[];
    moreLabel?: string;
    compact?: boolean;
    label?: string;
    class?: string;
    ontoggle?: () => void;
    actions?: Snippet;
  };
  let { multi, count, reserve = false, more, moreLabel = 'Bulk actions', compact = false, label = 'Selection', class: cls = '', ontoggle, actions }: Props = $props();
</script>

<div class="ui-selbar {cls}" class:compact role="group" aria-label={label}>
  <span class="actions" class:off={!multi} class:reserve inert={!multi} aria-hidden={!multi}>
    {@render actions?.()}
    {#if more}
      <Menu items={more} label={moreLabel}>
        {#snippet trigger(p)}
          <Button {...p} aria-label={moreLabel}>{#if !compact}<span class="ql">More</span> {/if}<Icon icon={ChevronDown} /></Button>
        {/snippet}
      </Menu>
    {/if}
  </span>
  <Button variant={multi ? 'primary' : 'default'} aria-pressed={multi} class="ui-selbar-btn" icon={multi ? SquareCheckBig : SquareCheck} onclick={() => ontoggle?.()}>{multi ? `${count} selected` : 'Select'}</Button>
</div>

<style>
  .ui-selbar {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .actions.off { display: none; }
  .actions.off.reserve { display: flex; visibility: hidden; }
  .ui-selbar :global(.ui-selbar-btn) { min-width: 108px; }
  .compact :global(.ui-selbar-btn) { min-width: 0; }
  @media (max-width: 768px), (max-height: 500px) {
    .actions.off.reserve { display: none; }
    .ui-selbar :global(.ui-selbar-btn) { min-width: 0; }
  }
</style>
