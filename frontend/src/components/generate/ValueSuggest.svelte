<script lang="ts">
    import { tick } from 'svelte';
    import { Suggestions } from '../ui';

    // classic grid_gen.js value popover: matches the comma or || separated entry around the cursor
    let { options }: { options: string[] | null } = $props();

    let host: HTMLSpanElement | undefined = $state();
    const el = $derived((host?.parentElement?.querySelector('input') ?? null) as HTMLInputElement | null);
    let open = $state(false);
    let idx = $state(0);
    let items = $state<{ id: number; label: string; value: string }[]>([]);
    let area = { pre: '', post: '' };

    function refresh() {
        if (!el || !options || document.activeElement !== el) {
            items = [];
            return;
        }
        const text = el.value;
        const cursor = el.selectionStart ?? text.length;
        const separator = text.includes('||') ? '||' : ',';
        let searchPre = text.substring(0, cursor);
        let searchPost = text.substring(cursor);
        let areaPre = '';
        let areaPost = '';
        if (searchPre.includes(separator)) {
            const i = searchPre.lastIndexOf(separator);
            areaPre = searchPre.substring(0, i + separator.length);
            searchPre = searchPre.substring(i + separator.length);
        }
        if (searchPost.includes(separator)) {
            const i = searchPost.indexOf(separator);
            areaPost = searchPost.substring(i);
            searchPost = searchPost.substring(0, i);
        }
        const pre = searchPre.trim().toLowerCase();
        const post = searchPost.trim().toLowerCase();
        const possible = options.filter(e => e.toLowerCase().includes(pre) && e.toLowerCase().includes(post));
        if (!possible.length || possible.some(e => e.toLowerCase() === pre)) {
            items = [];
            return;
        }
        area = { pre: areaPre, post: areaPost };
        const next: typeof items = [];
        if (possible.length > 1) {
            let combined = possible.join(', ');
            if (combined.includes('||') || separator === '||') combined = possible.join(' || ');
            next.push({ id: -1, label: '(Add All)', value: combined });
        }
        possible.forEach((v, i) => next.push({ id: i, label: v, value: v }));
        items = next;
        idx = 0;
    }

    $effect(() => { open = items.length > 0; });
    $effect(() => { void options; tick().then(refresh); });

    $effect(() => {
        const f = el;
        if (!f) return;
        const later = () => { tick().then(refresh); };
        f.addEventListener('input', later);
        f.addEventListener('click', refresh);
        return () => {
            f.removeEventListener('input', later);
            f.removeEventListener('click', refresh);
        };
    });

    async function apply(value: string) {
        if (!el) return;
        const next = area.pre + value + area.post;
        const at = area.pre.length + value.length;
        el.focus();
        el.select();
        const prev = el.value;
        if (!document.execCommand('insertText', false, next) || el.value === prev) {
            el.value = next;
            el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
        }
        await tick();
        el.focus();
        el.setSelectionRange(at, at);
        refresh();
    }
</script>

<span bind:this={host} hidden></span>
{#if el}
    <Suggestions anchor={el} {items} bind:open bind:active={idx} label="Values" onpick={(it) => apply(it.value)} onclose={() => (items = [])} />
{/if}
