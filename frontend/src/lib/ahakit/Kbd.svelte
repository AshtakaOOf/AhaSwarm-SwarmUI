<script lang="ts">
  import Self from './Kbd.svelte';
  import { isPointerAction, keyParts, splitKeys } from './kbd';

  type Props = { keys?: string; text?: string; class?: string };
  let { keys = '', text, class: cls = '' }: Props = $props();
  const parts = $derived(splitKeys(keys));
</script>

{#if text !== undefined}{#each keyParts(text) as part, i (i)}{#if part.key}<Self keys={part.text} />{:else}{part.text}{/if}{/each}{:else if parts.length <= 1}<kbd class="kbd {cls}">{keys}</kbd>{:else}<span class="kbd-combo {cls}">{#each parts as part, i (i)}{#if i > 0}<span class="kbd-plus">+</span>{/if}{#if isPointerAction(part)}{part}{:else}<kbd class="kbd">{part}</kbd>{/if}{/each}</span>{/if}
