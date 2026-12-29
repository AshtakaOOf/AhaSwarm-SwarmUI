<script lang="ts">
  import type { Snippet } from 'svelte';
  import MenuList from './MenuList.svelte';
  import { longPress, menuItemFrom, onOutside, pointRect, uid, type RectLike } from './util';
  import type { MenuItem, MenuTriggerProps } from './types';

  type Props = {
    items: MenuItem[];
    open?: boolean;
    label?: string;
    id?: string;
    context?: boolean;
    target?: HTMLElement | null;
    trigger?: Snippet<[MenuTriggerProps]>;
    onselect?: (item: MenuItem) => void;
    dense?: boolean;
    holdOpen?: boolean;
    stayOpen?: boolean;
  };
  let { items, open = $bindable(false), label, id = uid('menu'), context = false, target, trigger, onselect, dense = false, holdOpen = false, stayOpen = false }: Props = $props();
  let wrap: HTMLSpanElement | undefined = $state();
  let last = $state(false);
  let point = $state<RectLike | null>(null);
  let restore: HTMLElement | null = null;
  const anchor = () => (wrap?.firstElementChild as HTMLElement | null) ?? wrap;

  export function openAt(x: number, y: number) {
    if (!open) restore = document.activeElement as HTMLElement | null;
    point = pointRect(x, y);
    last = false;
    open = true;
  }
  function close(refocus = true) {
    open = false;
    if (refocus) (point ? restore : anchor())?.focus?.();
    point = null;
  }
  function pick(it: MenuItem, e?: MouseEvent | KeyboardEvent) {
    if (!(stayOpen && it.checked !== undefined && !it.items?.length)) close();
    it.onselect?.(e);
    onselect?.(it);
  }
  $effect(() => {
    if (!open) return;
    return onOutside(() => [wrap, ...document.querySelectorAll('.ui-menu')], () => close(false));
  });
  $effect(() => {
    const t = target ?? (context ? anchor() : null);
    if (!t || !context) return;
    const ctx = (e: MouseEvent) => {
      e.preventDefault();
      const r = t.getBoundingClientRect();
      if (!e.clientX && !e.clientY) openAt(r.left, r.bottom);
      else openAt(e.clientX, e.clientY);
    };
    t.addEventListener('contextmenu', ctx);
    const lp = longPress(t, { onlong: openAt });
    return () => {
      t.removeEventListener('contextmenu', ctx);
      lp.destroy();
    };
  });

  // hold the trigger, slide onto an item, release to choose it
  let heldAt = 0;
  $effect(() => {
    if (!holdOpen || !trigger) return;
    const t = anchor();
    if (!t) return;
    const itemAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]');
    const lp = longPress(t, {
      ms: 350,
      onlong: (x, y) => {
        heldAt = Date.now();
        openAt(x, y);
      },
      onholdmove: (x, y) => {
        const hit = itemAt(x, y);
        for (const n of document.querySelectorAll<HTMLElement>('.ui-menu [role="menuitem"], .ui-menu [role="menuitemcheckbox"]')) {
          if (n !== hit && document.activeElement === n) n.blur();
        }
        hit?.focus();
      },
      onholdend: (x, y) => {
        const hit = itemAt(x, y);
        const it = menuItemFrom(items, hit);
        if (hit?.dataset.i === 'back' || (it?.items?.length && !it.disabled)) hit?.click();
        else if (it && !it.disabled) pick(it);
      },
    });
    return () => lp.destroy();
  });

  const tp: MenuTriggerProps = $derived({
    id: `${id}-t`,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? id : undefined,
    onclick: () => {
      if (Date.now() - heldAt < 600) return;
      last = false;
      point = null;
      open = !open;
    },
    onkeydown: (e: KeyboardEvent) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      last = e.key === 'ArrowUp';
      point = null;
      open = true;
    },
  });
  const at = $derived(point ?? anchor());
</script>

{#if trigger}<span class="inline-flex" bind:this={wrap}>{@render trigger(tp)}</span>{/if}
{#if open && at}
  {#key point}
    <MenuList {items} anchor={at} {id} {label} labelledby={label || !trigger ? undefined : `${id}-t`} focusLast={last} {dense} onpick={pick} onback={() => close()} />
  {/key}
{/if}

