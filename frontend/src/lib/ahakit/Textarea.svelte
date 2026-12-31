<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';
  import Field from './Field.svelte';
  import { autosizeTextarea, uid } from './util';

  type Props = Omit<HTMLTextareaAttributes, 'value' | 'oninput' | 'onchange'> & {
    value?: string;
    label?: string;
    hint?: string;
    autosize?: boolean;
    grow?: boolean;
    resizable?: boolean;
    mono?: boolean;
    maxRows?: number;
    oninput?: (value: string) => void;
    onchange?: (value: string) => void;
    onsubmit?: (value: string) => void;
    ref?: HTMLTextAreaElement;
  };
  let {
    value = $bindable(''),
    label,
    hint,
    title,
    autosize = true,
    grow = false,
    resizable = false,
    mono = false,
    rows = 2,
    maxRows = 12,
    id = uid('ta'),
    class: cls = '',
    oninput,
    onchange,
    onsubmit,
    onkeydown,
    ref = $bindable(),
    ...rest
  }: Props = $props();

  let el: HTMLTextAreaElement | undefined = $state();
  $effect(() => {
    ref = el;
  });

  $effect(() => {
    if (!el) return;
    if (!autosize) {
      if (!resizable) return;
      const node = el;
      const cs = getComputedStyle(node);
      const lh = parseFloat(cs.lineHeight) || 18;
      const extra = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
      node.style.height = `${(rows || 1) * lh + extra}px`;
      node.style.overflowY = 'auto';
      return () => {
        node.style.removeProperty('height');
        node.style.removeProperty('overflow-y');
      };
    }
    const box = autosizeTextarea(el, { maxRows, grow, resizable });
    $effect(() => {
      void value;
      box.fit();
    });
    return () => box.destroy();
  });

  function keydown(e: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
    onkeydown?.(e);
    if (onsubmit && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onsubmit(value);
    }
  }
</script>

<Field {label} {hint} {title} forId={id}>
  <textarea
    {...rest}
    bind:this={el}
    bind:value
    {id}
    {rows}
    {title}
    class="ui-ta block w-full rounded-ui bg-[var(--color-field,var(--color-raised))] px-2.5 py-[6.5px] text-ui leading-[19px] placeholder:text-ink-3 hover:bg-hover focus:bg-hover disabled:opacity-45 {autosize && !grow && !resizable ? 'resize-none overflow-y-hidden' : 'resize-y'} {mono ? 'font-mono' : ''} {cls}"
    oninput={() => oninput?.(value)}
    onchange={() => onchange?.(value)}
    onkeydown={keydown}
  ></textarea>
</Field>
