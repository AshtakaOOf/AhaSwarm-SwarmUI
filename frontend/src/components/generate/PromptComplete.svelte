<script lang="ts">
    import { tick } from 'svelte';
    import { suggest, parseCompletions, type Suggestion } from '../../lib/util/autocomplete';
    import { paramState } from '../../lib/state/params.svelte';
    import { presetState } from '../../lib/state/presets.svelte';
    import { userSettings } from '../../lib/state/usersettings.svelte';
    import { Kbd, Suggestions } from '../ui';

    let host: HTMLSpanElement | undefined = $state();
    const el = $derived((host?.parentElement?.querySelector('textarea') ?? null) as HTMLTextAreaElement | null);
    const uid = Math.random().toString(36).slice(2, 8);
    const completions = $derived(parseCompletions(presetState.userData?.autocompletions));
    const clean = (n: string) => n.replace(/\.(safetensors|sft|pt|ckpt|bin|gguf)$/i, '');
    let sugg = $state<Suggestion[]>([]);
    let idx = $state(0);
    let open = $state(false);
    $effect(() => { open = sugg.length > 0; });
    const items = $derived(sugg.map((sg, i) => ({ id: i, label: sg.apply === undefined ? (sg.desc ?? '') : sg.label, detail: sg.apply === undefined ? undefined : sg.desc, disabled: sg.apply === undefined, tag: sg.tag, sg })));

    function refresh() {
        if (!el || document.activeElement !== el) {
            sugg = [];
            return;
        }
        sugg = suggest(el.value.substring(0, el.selectionStart ?? el.value.length), {
            wildcards: paramState.wildcards ?? [],
            presets: presetState.all.map(p => p.title),
            loras: (paramState.models['LoRA'] ?? []).map(m => clean(Array.isArray(m) ? m[0] : `${m}`)),
            embeds: (paramState.models['Embedding'] ?? []).map(m => clean(Array.isArray(m) ? m[0] : `${m}`)),
            yolo: paramState.byId['yolomodelinternal']?.values ?? [],
            entries: completions,
            matchMode: `${userSettings.get('autocomplete.matchmode', 'Bucketed')}`,
            sortMode: `${userSettings.get('autocomplete.sortmode', 'Active')}`,
        });
        const first = sugg.findIndex(x => x.apply !== undefined);
        idx = first === -1 ? 0 : first;
    }

    $effect(() => {
        const f = el;
        if (!f) return;
        const input = () => { tick().then(refresh); };
        f.addEventListener('input', input);
        f.addEventListener('click', refresh);
        return () => {
            f.removeEventListener('input', input);
            f.removeEventListener('click', refresh);
        };
    });

    // edit through the field so ctrl+z and ctrl+shift+z still work
    async function apply(sg: Suggestion) {
        if (!el || sg.apply === undefined) return;
        const cursor = el.selectionStart ?? el.value.length;
        const start = Math.max(0, Math.min(sg.index, el.value.length));
        const end = Math.max(start, cursor);
        const prev = el.value;
        const insert = sg.apply;
        el.focus();
        el.setSelectionRange(start, end);
        const typed = insert === '' ? document.execCommand('delete') : document.execCommand('insertText', false, insert);
        if (!typed || el.value !== prev.slice(0, start) + insert + prev.slice(end)) {
            el.setRangeText(insert, start, end, 'end');
            el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: insert }));
        }
        const at = start + insert.length;
        await tick();
        el.focus();
        el.setSelectionRange(at, at);
        refresh();
    }
</script>

<span bind:this={host} hidden></span>
{#if el}
    <Suggestions anchor={el} items={items} bind:open bind:active={idx} id="pc-{uid}-suggest" label="Suggestions" matchWidth={false} onpick={(it) => apply(it.sg)} onclose={() => (sugg = [])}>
        {#snippet item(it, on)}
            <span class="min-w-0 flex-1 truncate {it.disabled ? 'text-ink-3' : ''}" style:color={it.tag && !it.disabled ? `color-mix(in srgb, var(--color-ink) 80%, var(--tag-type-${it.tag}, var(--color-ink)))` : undefined}>{#if it.disabled}<Kbd text={it.label} />{:else}{it.label}{/if}</span>
            {#if it.detail}<span class="ml-2 max-w-[50%] shrink-0 truncate text-small {on ? 'text-ink-2' : 'text-ink-3'}">{it.detail}</span>{/if}
        {/snippet}
    </Suggestions>
{/if}
