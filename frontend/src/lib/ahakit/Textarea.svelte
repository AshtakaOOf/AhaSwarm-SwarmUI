<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';
  import { untrack } from 'svelte';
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
    layoutKey?: unknown;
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
    layoutKey,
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
      const padding = () => {
        const c = getComputedStyle(node);
        return parseFloat(c.paddingTop) + parseFloat(c.paddingBottom) + parseFloat(c.borderTopWidth) + parseFloat(c.borderBottomWidth);
      };
      let extra = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
      $effect(() => {
        void layoutKey;
        untrack(() => {
          const next = padding();
          const h = parseFloat(node.style.height);
          if (next !== extra && Number.isFinite(h)) node.style.height = h + next - extra + 'px';
          extra = next;
        });
      });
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
      void layoutKey;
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
