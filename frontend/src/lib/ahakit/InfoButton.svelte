<script lang="ts">
  import type { Snippet } from 'svelte';
  import Info from '@lucide/svelte/icons/info';
  import LRotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import LCopy from '@lucide/svelte/icons/copy';
  import IconButton from './IconButton.svelte';
  import Button from './Button.svelte';
  import Popover from './Popover.svelte';
  import { escapeHtml, linkify } from './sanitize';
  import { keyParts, splitKeys } from './kbd';

  type Props = {
    label: string;
    text?: string;
    title?: string;
    placement?: 'top' | 'bottom';
    wide?: boolean;
    compact?: boolean;
    class?: string;
    open?: boolean;
    onreset?: () => void;
    resetDisabled?: boolean;
    copyId?: string;
    actions?: Snippet;
    children?: Snippet;
  };
  let { label, text, title = label, placement = 'bottom', wide = false, compact = false, class: cls = '', open = $bindable(false), onreset, resetDisabled = false, copyId, actions, children }: Props = $props();
  const hasActs = $derived(!!actions || !!onreset || copyId != null);
  const html = $derived.by(() => {
    if (!text) return '';
    let inLink = false;
    return linkify(text).split(/(<[^>]+>)/g).map(part => {
      if (part.startsWith('<')) {
        if (part.startsWith('<a ')) inLink = true;
        else if (part === '</a>') inLink = false;
        return part;
      }
      if (inLink) return part;
      return keyParts(part).map(p => {
        if (!p.key) return p.text;
        const keys = splitKeys(p.text).map(k => '<kbd class="kbd">' + escapeHtml(k) + '</kbd>');
        return keys.length === 1 ? keys[0] : '<span class="kbd-combo">' + keys.join('<span class="kbd-plus">+</span>') + '</span>';
      }).join('');
    }).join('');
  });
</script>

<Popover bind:open {title} label="{label} info" {placement} {wide} {compact} class={cls}>
  {#snippet trigger(p)}<IconButton {...p} icon={Info} label="About {label}" />{/snippet}
  {#if hasActs}
    <div class="ui-dense mb-2 flex flex-wrap gap-1">
      {#if actions}{@render actions()}{/if}
      {#if onreset}<Button icon={LRotateCcw} disabled={resetDisabled} onclick={() => { open = false; onreset(); }}>Reset</Button>{/if}
      {#if copyId != null}<Button icon={LCopy} onclick={() => { open = false; navigator.clipboard?.writeText(copyId); }}>Copy ID</Button>{/if}
    </div>
  {/if}
  {#if children}{@render children()}{:else if text}<p>{@html html}</p>{/if}
</Popover>

<style>
  p :global(a) { color: var(--color-link); }
</style>
