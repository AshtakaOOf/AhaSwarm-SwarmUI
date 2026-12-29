<script lang="ts">
  import X from '@lucide/svelte/icons/x';
  import Modal from './Modal.svelte';
  import Button from './Button.svelte';
  import Toggle from './Toggle.svelte';
  import Kbd from './Kbd.svelte';
  type Props = { title: string; message: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; size?: 'sm' | 'md'; optionLabel?: string; skipKey?: string; onresult: (ok: boolean, option?: boolean) => void };
  let { title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = true, size = 'sm', optionLabel, skipKey, onresult }: Props = $props();
  let open = $state(true);
  let option = $state(false);
</script>

<Modal bind:open {title} {size} sheet={false} onclose={() => onresult(false)}>
  <p class="msg"><Kbd text={message} /></p>
  {#if skipKey}<p class="skip">Hold <Kbd keys={skipKey} /> to skip this prompt.</p>{/if}
  {#if optionLabel}<div class="opt"><Toggle label={optionLabel} bind:checked={option} /></div>{/if}
  {#snippet footer()}
    <Button icon={X} onclick={() => onresult(false)}>{cancelLabel}</Button>
    <Button variant={danger ? 'danger' : 'primary'} onclick={() => onresult(true, option)}>{confirmLabel}</Button>
  {/snippet}
</Modal>

<style>
  .msg { margin: 0; white-space: pre-wrap; color: var(--color-ink-2); }
  .skip { margin: var(--space-3) 0 0; color: var(--color-ink-3); font-size: var(--text-ui); }
  .opt { margin-top: var(--space-3); margin-bottom: -10px; }
</style>
