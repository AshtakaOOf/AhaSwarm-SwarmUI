<script lang="ts">
  import X from '@lucide/svelte/icons/x';
  import Modal from './Modal.svelte';
  import Button from './Button.svelte';
  import Toggle from './Toggle.svelte';
  type Props = { title: string; message: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; size?: 'sm' | 'md'; optionLabel?: string; onresult: (ok: boolean, option?: boolean) => void };
  let { title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = true, size = 'sm', optionLabel, onresult }: Props = $props();
  let open = $state(true);
  let option = $state(false);
</script>

<Modal bind:open {title} {size} sheet={false} onclose={() => onresult(false)}>
  <p class="msg">{message}</p>
  {#if optionLabel}<div class="opt"><Toggle label={optionLabel} bind:checked={option} /></div>{/if}
  {#snippet footer()}
    <Button icon={X} onclick={() => onresult(false)}>{cancelLabel}</Button>
    <Button variant={danger ? 'danger' : 'primary'} onclick={() => onresult(true, option)}>{confirmLabel}</Button>
  {/snippet}
</Modal>

<style>
  .msg { margin: 0; white-space: pre-wrap; color: var(--color-ink-2); }
  .opt { margin-top: var(--space-3); margin-bottom: -10px; }
</style>
