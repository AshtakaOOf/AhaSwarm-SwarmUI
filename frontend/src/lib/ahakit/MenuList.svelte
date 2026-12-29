<script lang="ts">
  import { tick, untrack } from 'svelte';
  import Self from './MenuList.svelte';
  import Kbd from './Kbd.svelte';
  import Check from '@lucide/svelte/icons/check';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import { clamp, placePopover, portal, reducedMotion, type RectLike } from './util';
  import { mediaQuery, MOBILE_MQ } from '../util/mediaQuery.svelte';
  import type { MenuItem } from './types';

  type Props = {
    items: MenuItem[];
    anchor: Element | RectLike;
    id: string;
    label?: string;
    labelledby?: string;
    sub?: boolean;
    path?: string;
    focusLast?: boolean;
    onpick: (item: MenuItem, e?: MouseEvent | KeyboardEvent) => void;
    onback: (all?: boolean) => void;
    onenter?: () => void;
    dense?: boolean;
  };
  let { items, anchor, id, label, labelledby, sub = false, path = '', focusLast = false, onpick, onback, onenter, dense = false }: Props = $props();

  const mobileQuery = mediaQuery(MOBILE_MQ);
  const mobile = $derived(mobileQuery.current);
  let el: HTMLDivElement | undefined = $state();
  let pos = $state('');
  let locked = $state('');
  let open = $state(-1);
  let stack = $state<number[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scrolls: number[] = [];

  const levels = $derived.by(() => {
    const out: MenuItem[] = [];
    let list = items;
    if (mobile) {
      for (const i of stack) {
        const it = list[i];
        if (!it?.items?.length) break;
        out.push(it);
        list = it.items;
      }
    }
    return out;
  });
  const parent = $derived(levels[levels.length - 1]);
  const view = $derived(parent?.items ?? items);
  const prefix = $derived(path + (levels.length ? stack.slice(0, levels.length).join('.') + '.' : ''));
  const leading = $derived(view.some((i) => i.icon || i.checked !== undefined));
  type Page = { items: MenuItem[]; parent?: MenuItem; prefix: string; leading: boolean };
  const current = $derived<Page>({ items: view, parent, prefix, leading });
  let page: HTMLDivElement | undefined = $state();
  let leavingEl: HTMLDivElement | undefined = $state();
  let leaving = $state.raw<(Page & { scroll: number }) | null>(null);
  let direction: 1 | -1 = 1;
  let sliding = $state(false);
  let animations: Animation[] = [];
  let motionObserver: MutationObserver | undefined;
  let navigation = 0;

  const nodes = () => Array.from((mobile ? page : el)?.querySelectorAll<HTMLElement>(':scope > [data-i]') ?? []);
  const usable = () => nodes().filter((n) => n.getAttribute('aria-disabled') !== 'true');
  const rowClass = 'flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2 whitespace-nowrap outline-none select-none hover:bg-hover focus:bg-active aria-disabled:cursor-not-allowed aria-disabled:opacity-45';

  function focusFirst(last = false, preventScroll = false) {
    const u = usable();
    const entries = u.filter((n) => n.dataset.i !== 'back');
    const checked = entries.find((n) => n.getAttribute('aria-checked') === 'true');
    const target = last ? u[u.length - 1] : (checked ?? entries[0] ?? u[0]);
    if (preventScroll) target?.focus({ preventScroll: true });
    else target?.focus();
  }

  function place() {
    if (!el) return;
    if (locked && mobile) {
      const width = Math.min(el.offsetWidth, innerWidth - 16);
      const left = clamp(parseFloat(el.style.left) || 0, 8, Math.max(8, innerWidth - width - 8));
      const top = clamp(parseFloat(el.style.top) || 0, 8, Math.max(8, innerHeight - 16));
      const max = Math.min(parseFloat(el.style.maxHeight) || innerHeight, innerHeight - top - 8);
      locked = `left:${left}px;top:${top}px;width:${width}px;min-width:${width}px;max-height:${max}px`;
    } else pos = placePopover(anchor, el, sub ? 'right' : 'bottom', !sub);
  }

  $effect(() => {
    if (!el) return;
    void anchor;
    void sub;
    void focusLast;
    untrack(() => {
      place();
      focusFirst(focusLast);
    });
    addEventListener('resize', place);
    return () => {
      removeEventListener('resize', place);
      clearTimeout(timer);
      stopSlide();
    };
  });

  let previousMobile = untrack(() => mobile);
  $effect(() => {
    if (mobile === previousMobile) return;
    previousMobile = mobile;
    untrack(() => {
      clearTimeout(timer);
      navigation++;
      stopSlide();
      open = -1;
      stack = [];
      locked = '';
      scrolls.length = 0;
      void tick().then(() => {
        if (!el) return;
        el.removeAttribute('style');
        const next = placePopover(anchor, el, sub ? 'right' : 'bottom', !sub);
        el.style.cssText = next;
        pos = next;
        focusFirst();
      });
    });
  });

  function move(d: number, abs?: number) {
    const u = usable();
    if (!u.length) return;
    const k = abs ?? (u.indexOf(document.activeElement as HTMLElement) + d + u.length) % u.length;
    u[k]?.focus();
  }

  function stopSlide() {
    for (const a of animations) {
      a.onfinish = null;
      a.cancel();
    }
    animations = [];
    motionObserver?.disconnect();
    motionObserver = undefined;
    leaving = null;
    sliding = false;
  }

  const offset = (n?: HTMLElement) => {
    const t = n ? getComputedStyle(n).transform : 'none';
    return t === 'none' ? 0 : new DOMMatrixReadOnly(t).m41;
  };

  function startSlide(dir: 1 | -1, change: () => void, done: () => void) {
    if (!el) return;
    const root = el;
    const animate = mobile && !reducedMotion();
    const height = root.getBoundingClientRect().height;
    const from = animate ? offset(page) : 0;
    const reverse = animate && !!leavingEl && direction !== dir ? offset(leavingEl) : null;
    const snapshot = animate ? { ...current, scroll: root.scrollTop } : null;
    stopSlide();
    leaving = snapshot;
    sliding = animate;
    direction = dir;
    const seq = ++navigation;
    change();
    void tick().then(() => {
      if (!el || seq !== navigation) return;
      done();
      const old = leavingEl?.firstElementChild as HTMLElement | null | undefined;
      if (!animate || reducedMotion() || !page || !leavingEl || !old || !snapshot) {
        stopSlide();
        return;
      }
      const next = root.getBoundingClientRect().height;
      leavingEl.style.top = `${root.scrollTop}px`;
      leavingEl.style.height = `${Math.max(height, next)}px`;
      old.style.top = `${-snapshot.scroll}px`;
      const distance = root.clientWidth;
      const easing = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
      const timing: KeyframeAnimationOptions = { duration: 200, easing, fill: 'both' };
      animations = [
        page.animate([
          { transform: `translateX(${reverse ?? dir * distance}px)` },
          { transform: 'translateX(0)' }
        ], timing),
        leavingEl.animate([
          { transform: `translateX(${from}px)` },
          { transform: `translateX(${-dir * distance}px)` }
        ], timing)
      ];
      if (Math.abs(height - next) > 1) {
        animations.push(root.animate([
          { height: `${height}px`, maxHeight: `${Math.max(height, next)}px` },
          { height: `${next}px`, maxHeight: `${Math.max(height, next)}px` }
        ], { duration: 200, easing }));
      }
      animations[0].onfinish = () => stopSlide();
      motionObserver = new MutationObserver(() => {
        if (reducedMotion()) stopSlide();
      });
      motionObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    });
  }

  function drill(i: number) {
    if (!el) return;
    const root = el;
    scrolls[levels.length] = el.scrollTop;
    startSlide(1, () => {
      if (!levels.length) {
        const p = new Map(pos.split(';').map((s) => {
          const k = s.indexOf(':');
          return [s.slice(0, k), s.slice(k + 1)] as const;
        }));
        const w = root.offsetWidth, h = root.offsetHeight;
        locked = `left:${p.get('left')};top:${p.get('top')};width:${w}px;min-width:${w}px;max-height:${h}px`;
      }
      stack = [...stack.slice(0, levels.length), i];
    }, () => {
      root.scrollTop = 0;
      focusFirst(false, true);
    });
  }

  function back() {
    const depth = levels.length - 1;
    if (depth < 0 || !el) return;
    const root = el;
    const i = stack[depth];
    startSlide(-1, () => {
      stack = stack.slice(0, depth);
      if (!stack.length) locked = '';
    }, () => {
      root.scrollTop = scrolls[depth] ?? 0;
      nodes().find((n) => n.dataset.i === String(i))?.focus({ preventScroll: true });
    });
  }

  function activate(i: number, e?: MouseEvent | KeyboardEvent) {
    const it = view[i];
    if (!it || it.disabled) return;
    clearTimeout(timer);
    if (it.items?.length) {
      if (mobile) void drill(i);
      else if (open === i) document.getElementById(`${id}-${i}-m`)?.querySelector<HTMLElement>(':scope > [data-i]:not([aria-disabled="true"])')?.focus();
      else open = i;
    } else onpick(it, e);
  }

  function hover(i: number, e: PointerEvent) {
    if (mobile || e.pointerType !== 'mouse') return;
    clearTimeout(timer);
    const row = e.currentTarget as HTMLElement;
    const next = view[i]?.items?.length && !view[i].disabled ? i : -1;
    if (open !== -1 && open !== i) {
      // give diagonal moves towards an open flyout time to cross neighbouring rows
      timer = setTimeout(() => {
        open = next;
        row.focus({ preventScroll: true });
      }, 250);
      return;
    }
    row.focus({ preventScroll: true });
    if (open === -1 && next !== -1) timer = setTimeout(() => (open = next), 120);
  }

  function key(e: KeyboardEvent, i: number | null) {
    const k = e.key;
    const it = i === null ? undefined : view[i];
    if (k === 'ArrowDown') move(1);
    else if (k === 'ArrowUp') move(-1);
    else if (k === 'Home') move(0, 0);
    else if (k === 'End') move(0, usable().length - 1);
    else if (k === 'Enter' || k === ' ' || (k === 'ArrowRight' && it?.items?.length)) {
      if (i === null) void back();
      else activate(i, e);
    }
    else if ((k === 'ArrowLeft' || k === 'Escape') && parent) void back();
    else if ((k === 'ArrowLeft' || k === 'Escape') && open !== -1) closeSub();
    else if (k === 'ArrowLeft' && sub) onback();
    else if (k === 'Escape') onback(false);
    else if (k === 'Tab') onback(true);
    else if (k.length === 1 && /\S/.test(k)) {
      const u = usable();
      const start = u.indexOf(document.activeElement as HTMLElement);
      const hit = [...u.slice(start + 1), ...u.slice(0, start + 1)].find((n) => n.textContent?.trim().toLowerCase().startsWith(k.toLowerCase()));
      hit?.focus();
    } else return;
    clearTimeout(timer);
    e.preventDefault();
    e.stopPropagation();
  }

  function closeSub(all?: boolean) {
    clearTimeout(timer);
    const i = open;
    open = -1;
    if (all) onback(true);
    else el?.querySelector<HTMLElement>(`:scope > [data-i="${i}"]`)?.focus();
  }
</script>

{#snippet contents(p: Page, ghost = false)}
  {#if p.parent}
    <div data-i={ghost ? undefined : 'back'} class="{rowClass} ui-menu-back" role={ghost ? undefined : 'menuitem'} tabindex="-1" onclick={ghost ? undefined : () => back()} onkeydown={ghost ? undefined : (e) => key(e, null)}>
      <span class="inline-flex w-[15px] shrink-0 text-ink-2"><ChevronLeft size={15} aria-hidden="true" /></span>
      <span class="min-w-0 flex-1 truncate">{p.parent.label}</span>
    </div>
    <div class="ui-menu-sep mx-1 my-1 h-px bg-hover" role="separator"></div>
  {/if}
  {#each p.items as it, i (it.id ?? i)}
    {#if it.separator}
      <div class="ui-menu-sep mx-1 my-1 h-px bg-hover" role="separator"></div>
    {:else if it.header}
      <div class="ui-menu-h px-2 pt-1.5 pb-0.5 text-[11px] font-medium tracking-wide text-ink-3 uppercase" role="presentation">{it.label}</div>
    {:else}
      <div
        data-i={ghost ? undefined : i}
        data-path={ghost ? undefined : `${p.prefix}${i}`}
        id={ghost ? undefined : `${id}-${i}`}
        class="{rowClass} { !mobile && open === i ? 'bg-active' : ''} {it.danger ? 'text-[var(--color-danger-text)]' : ''}"
        role={ghost ? undefined : it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={it.checked}
        aria-disabled={it.disabled || undefined}
        aria-haspopup={it.items?.length ? 'menu' : undefined}
        aria-expanded={it.items?.length ? (mobile ? false : open === i) : undefined}
        tabindex="-1"
        onclick={ghost ? undefined : (e) => activate(i, e)}
        onkeydown={ghost ? undefined : (e) => key(e, i)}
        onpointerenter={ghost ? undefined : (e) => hover(i, e)}
      >
        {#if p.leading}<span class="inline-flex w-[15px] shrink-0 {it.danger ? '' : 'text-ink-2'}">{#if it.checked}<Check size={15} aria-hidden="true" />{:else if it.icon}{@const I = it.icon}<I size={15} aria-hidden="true" fill={it.fill ?? 'none'} />{/if}</span>{/if}
        <span class="min-w-0 flex-1 truncate">{it.label}</span>
        {#if it.shortcut}<Kbd keys={it.shortcut} class="ml-2.5" />{/if}
        {#if it.items?.length}<ChevronRight size={15} class="ml-auto shrink-0 text-ink-3" aria-hidden="true" />{/if}
      </div>
      {#if !mobile && open === i && it.items && el}
        <Self items={it.items} anchor={el.querySelector(`:scope > [data-i="${i}"]`) ?? el} path={`${prefix}${i}.`} id="{id}-{i}-m" labelledby="{id}-{i}" sub focusLast={false} {onpick} onback={closeSub} onenter={() => clearTimeout(timer)} />
      {/if}
    {/if}
  {/each}
{/snippet}

<div bind:this={el} use:portal {id} class="ui-menu anim-dd fixed z-50 box-border min-w-[160px] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-ui bg-raised p-1 text-ui text-ink shadow-[var(--shadow-md)] outline-none {dense ? 'max-h-[calc(100dvh-var(--app-top,0px)-24px)]' : 'max-h-[60vh]'}" class:dense role="menu" aria-label={label} aria-labelledby={labelledby} tabindex="-1" class:sliding style={mobile && locked ? locked : pos} onpointerenter={(e) => { if (!mobile && e.pointerType === 'mouse') onenter?.(); }}>
  {#if mobile}
    <div bind:this={page} class="ui-menu-page" class:dense>{@render contents(current)}</div>
    {#if leaving}
      <div bind:this={leavingEl} class="ui-menu-leaving" inert aria-hidden="true">
        <div class="ui-menu-page ui-menu-previous" class:dense>{@render contents(leaving, true)}</div>
      </div>
    {/if}
  {:else}
    {@render contents(current)}
  {/if}
</div>

<style>
  .ui-menu.dense {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-content: start;
    gap: 0 6px;
    min-width: min(280px, calc(100vw - 16px));
    max-height: calc(100dvh - var(--app-top, 0px) - 24px);
    padding: 8px;
  }
  .ui-menu.dense .ui-menu-h,
  .ui-menu.dense .ui-menu-sep,
  .ui-menu.dense .ui-menu-back {
    grid-column: 1 / -1;
  }
  .ui-menu.dense .ui-menu-h {
    padding: 6px 8px 2px;
    font-size: 11px;
  }
  .ui-menu.dense [data-i] {
    min-height: 30px;
    padding-left: 8px;
    padding-right: 8px;
  }

  .ui-menu.sliding {
    overflow: hidden;
    scrollbar-width: none;
  }
  .ui-menu.sliding::-webkit-scrollbar {
    display: none;
  }
  .ui-menu.dense > .ui-menu-page {
    grid-column: 1 / -1;
  }
  .ui-menu-page.dense {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-content: start;
    gap: 0 6px;
  }
  .ui-menu-leaving {
    position: absolute;
    left: 0;
    right: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .ui-menu-previous {
    position: absolute;
    left: 0;
    right: 0;
    box-sizing: border-box;
    padding: 4px;
  }
  .ui-menu-previous.dense {
    padding: 8px;
  }
</style>
