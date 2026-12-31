<script lang="ts">
    import { formatMetadataEntries, type MetaEntry } from '../../lib/util/metadataFormat';
    import { paramState } from '../../lib/state/params.svelte';
    import { parseMetadata } from '../../lib/util/metadata';
    import { untrack } from 'svelte';
    import { loadModelHashes } from '../../lib/state/modelMatch.svelte';
    import { extrasLabel, isExtraModel, isLoraRefActive, isModelRefActive, matchLoraRef, matchModelRef, metadataLoras, metadataModels, toggleLoraRef, useModelRef, type MetaLoraRef, type MetaModelRef } from '../../lib/state/metadataModels';
    import ChevronDown from '@lucide/svelte/icons/chevron-down';
    import Recycle from '@lucide/svelte/icons/recycle';
    import { Chip, CopyButton, IconButton, Tooltip } from '../ui';

    let { metadata, inline = false }: { metadata: string | null; inline?: boolean } = $props();
    const formatted = $derived(formatMetadataEntries(metadata, id => paramState.byId[id]));
    const parsed = $derived(parseMetadata(metadata));
    const rawParams = $derived(parsed?.params ?? {});
    const refs = $derived(metadataModels(rawParams, parsed?.raw, parsed?.extra));
    const models = $derived(refs.filter(r => !isExtraModel(r.id)));
    const extras = $derived(refs.filter(r => isExtraModel(r.id)));
    const loras = $derived(metadataLoras(rawParams, parsed?.raw));
    $effect(() => {
        const needed = new Set<string>();
        for (const m of [...refs.map(matchModelRef), ...loras.map(matchLoraRef)]) {
            if (m.status === 'unknown' && m.needsHashes) needed.add(m.needsHashes);
        }
        untrack(() => {
            for (const subtype of needed) void loadModelHashes(subtype);
        });
    });
    const modelIds = $derived(new Set(refs.map(r => r.id)));
    const extraPrefix = $derived(new Set(extras.map(r => r.id)).size > 1);
    const COMMON = ['seed', 'steps', 'cfgscale', 'sampler', 'scheduler', 'resolution', 'aspectratio', 'width', 'height', 'images', 'batchsize', 'vae', 'refinermodel', 'refinercontrolpercentage', 'refinerupscale', 'initimagecreativity'];
    // timing from sui_extra_data, shown with the common params instead of under More
    const SHOWN_EXTRA = ['generation_time', 'generationtime', 'prep_time'];
    const norm = (e: MetaEntry) => `${e.id}`.toLowerCase().replace(/[^a-z_]/g, '');
    const flat = (e: MetaEntry): string => (e.nested ? e.nested.map(n => `${n.key}: ${flat(n)}`).join(', ') : e.value);
    const isParam = (id: string) => !!paramState.byId[id];
    const human = (k: string) => k.replace(/^sui_/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase()).replace(/\bId\b/g, 'ID').replace(/\bUrl\b/g, 'URL');
    function fmt(id: string, v: string): string {
        const k = id.toLowerCase(), t = `${v}`.trim();
        if (/time|duration|elapsed/.test(k)) {
            const pg = /^([\d.]+)\s*\(prep\)\s*and\s*([\d.]+)\s*\(gen\)/i.exec(t);
            if (pg) return `${(+pg[1]).toFixed(1)}s prep - ${(+pg[2]).toFixed(1)}s gen`;
            const m = /^(-?[\d.]+)\s*(ms|s|sec|secs|seconds?)?$/i.exec(t);
            if (m) { const n = +m[1] / (m[2]?.toLowerCase() === 'ms' ? 1000 : 1); return n >= 60 ? `${Math.floor(n / 60)}m ${Math.round(n % 60)}s` : `${n.toFixed(n < 10 ? 1 : 0)}s`; }
        }
        if (/date|created|modified|timestamp/.test(k)) {
            const d = /^\d{10,13}$/.test(t) ? new Date(+t * (t.length === 10 ? 1000 : 1)) : new Date(t);
            if (!isNaN(+d) && /\d{4}|^\d{10}/.test(t)) return /^\d{4}-\d{2}-\d{2}$/.test(t) ? d.toLocaleDateString(undefined, { timeZone: 'UTC' }) : d.toLocaleString();
        }
        if (/size|bytes/.test(k) && /^\d+$/.test(t)) { const n = +t; return n > 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MB` : n > 1024 ? `${(n / 1024).toFixed(0)} KB` : `${n} B`; }
        return t;
    }
    const tidy = (e: MetaEntry): MetaEntry => (isParam(`${e.id}`) ? e : { ...e, key: e.key === e.id ? human(`${e.key}`) : e.key, value: e.nested ? e.value : fmt(`${e.id}`, e.value) });
    // the original (raw) prompt starts collapsed only when its processed version is shown too
    const ALTERNATE: Record<string, string> = { originalprompt: 'processedprompt', originalnegativeprompt: 'negativeprompt' };
    const COLLAPSED = Object.keys(ALTERNATE);
    const pkey = (e: MetaEntry) => `${e.id}`.toLowerCase().replace(/[^a-z]/g, '');
    const PROMPT_TARGETS: Record<string, string> = { prompt: 'prompt', originalprompt: 'prompt', processedprompt: 'prompt', negativeprompt: 'negativeprompt', originalnegativeprompt: 'negativeprompt' };
    const promptTarget = (p: MetaEntry): string => PROMPT_TARGETS[pkey(p)] ?? '';
    const collapsed = (p: MetaEntry) => COLLAPSED.includes(pkey(p)) && groups.prompts.some(o => pkey(o) === ALTERNATE[pkey(p)]);
    const groups = $derived.by(() => {
        const g = { prompts: [] as MetaEntry[], common: [] as MetaEntry[], more: [] as MetaEntry[] };
        for (const e of formatted.entries) {
            const id = norm(e);
            if (modelIds.has(`${e.id}`) || ['loras', 'loraweights', 'lorasectionconfinement'].includes(id)) continue;
            if (e.isPrompt && !e.nested) g.prompts.push(e);
            else if (e.nested) for (const n of e.nested) (SHOWN_EXTRA.includes(norm(n)) ? g.common : g.more).push(tidy({ ...n, key: `${n.key}` }));
            else if (COMMON.includes(id) && (isParam(`${e.id}`) || ['width', 'height', 'resolution'].includes(id))) g.common.push(e);
            else if (SHOWN_EXTRA.includes(id)) g.common.push(tidy(e));
            else g.more.push(tidy(e));
        }
        const w = g.common.find(e => norm(e) === 'width'), h = g.common.find(e => norm(e) === 'height');
        if (w && h) g.common.splice(g.common.indexOf(w), 1, { ...w, id: 'resolution', key: 'Resolution', value: `${w.value}×${h.value}` });
        if (w && h) g.common.splice(g.common.indexOf(h), 1);
        const rank = (e: MetaEntry) => { const i = COMMON.indexOf(norm(e)); return i < 0 ? COMMON.length + SHOWN_EXTRA.indexOf(norm(e)) : i; };
        g.common.sort((a, b) => rank(a) - rank(b));
        return g;
    });
</script>

{#if formatted.error}
    <p class="text-small text-ink-3">{formatted.error}</p>
{:else if !formatted.entries.length}
    <p class="text-small text-ink-3">No metadata.</p>
{:else}
    <div class="md">
        {#each groups.prompts as p, i (`${i}:${p.id}`)}
            {@const target = promptTarget(p)}
            <details class="block prompt" open={!collapsed(p)}>                <summary class="lbl">
                    <ChevronDown size={15} class="chev" aria-hidden="true" />
                    <span title={`${p.id}`}>{p.key}</span>
                    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (only keeps button clicks from toggling the details) -->
                    <span class="copy" onclick={(e) => e.stopPropagation()}>
                        <CopyButton text={p.value} label="Copy {p.key}" />
                        {#if target && paramState.byId[target]}
                            <IconButton size="sm" icon={Recycle} label={target === 'negativeprompt' ? 'Reuse negative prompt' : 'Reuse prompt'} onclick={() => paramState.set(target, p.value)} />
                        {/if}
                    </span>
                </summary>
                <p class="txt">{p.value}</p>
            </details>
        {/each}
        {#snippet modelChip(r: MetaModelRef | MetaLoraRef, label: string)}
            {@const m = 'weight' in r ? matchLoraRef(r) : matchModelRef(r)}
            {@const active = 'weight' in r ? isLoraRefActive(r) : isModelRefActive(r)}
            {@const tip = m.status === 'missing' ? 'Not on this system' : m.status === 'ambiguous' ? `Several local models share this hash: ${m.names.slice(0, 3).join(', ')}${m.names.length > 3 ? ` and ${m.names.length - 3} more` : ''}` : m.status === 'found' && m.hashed ? `Local model: ${m.name}` : ''}
            {#snippet chip()}
                <Chip {label} variant={m.status === 'missing' ? 'danger' : active ? 'active' : 'default'}
                    ariaLabel={tip ? `${label}${'weight' in r && r.weight !== 1 ? ` ${r.weight}` : ''}. ${tip}` : undefined}
                    ariaDisabled={m.status !== 'found'}
                    onclick={() => 'weight' in r ? toggleLoraRef(r) : useModelRef(r)}>
                    {#if 'weight' in r && r.weight !== 1}<span class="w">{r.weight}</span>{/if}
                </Chip>
            {/snippet}
            {#if tip}
                <Tooltip text={tip} touch="tap">{@render chip()}</Tooltip>
            {:else}
                {@render chip()}
            {/if}
        {/snippet}
        {#snippet modelSection(items: MetaModelRef[], title: string, prefix: boolean)}
            {#if items.length}
                <div class="block">
                    <div class="lbl"><span>{title}</span></div>
                    <div class="chips">
                        {#each items as r, i (`${i}:${r.id + r.name}`)}
                            {@render modelChip(r, prefix && r.id !== 'model' ? `${r.param}: ${r.name}` : r.name)}
                        {/each}
                    </div>
                </div>
            {/if}
        {/snippet}
        {@render modelSection(models, models.length > 1 ? 'Models' : 'Model', true)}
        {#if loras.length}
            <div class="block">
                <div class="lbl"><span>LoRAs</span></div>
                <div class="chips">
                    {#each loras as r, i (`${i}:${r.name}`)}
                        {@render modelChip(r, r.name)}
                    {/each}
                </div>
            </div>
        {/if}
        {@render modelSection(extras, extrasLabel(extras), extraPrefix)}
        {#if groups.common.length || (inline && groups.more.length)}
            <dl class="grid">
                {#each groups.common as e, i (`${i}:${e.id}`)}<dt title={`${e.id}`}>{e.key}</dt><dd>{flat(e)}</dd>{/each}
                {#if inline}{#each groups.more as e, i (`${i}:${e.id + e.key}`)}<dt title={`${e.id}`}>{e.key}</dt><dd>{flat(e)}</dd>{/each}{/if}
            </dl>
        {/if}
        {#if !inline && groups.more.length}
            <details class="more">
                <summary><ChevronDown size={15} class="chev" aria-hidden="true" />More ({groups.more.length})</summary>
                <dl class="grid">
                    {#each groups.more as e, i (`${i}:${e.id + e.key}`)}<dt title={`${e.id}`}>{e.key}</dt><dd>{flat(e)}</dd>{/each}
                </dl>
            </details>
        {/if}
    </div>
{/if}

<style>
    .md { display: flex; flex-direction: column; gap: var(--space-2); font-size: var(--text-ui); color: var(--color-ink); min-width: 0; padding-bottom: calc(var(--space-6) + var(--space-3)); }
    /* text can be selected and copied on touch, unlike the rest of the app */
    .md, .md :global(*) { -webkit-user-select: text; user-select: text; }

    .block { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .lbl { display: flex; align-items: center; gap: var(--space-1); height: 20px; font-size: var(--text-small); color: var(--color-ink-3); text-transform: uppercase; }
    .lbl :global(.ctl) { height: 20px; width: 20px; }
    .txt { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.45; }
    .chips { display: flex; flex-wrap: wrap; gap: var(--space-1); }
    .chips :global(.chip) { height: 24px; }
    .w { color: var(--color-ink-3); }
    /* label column is max-content but capped, so a long name wraps instead of pushing the value right */
    .grid { display: grid; grid-template-columns: fit-content(9em) minmax(0, 1fr); gap: 2px var(--space-3); margin: 0; }
    dt { color: var(--color-ink-3); overflow-wrap: anywhere; }
    dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
    .prompt summary { cursor: pointer; list-style: none; }
    .prompt summary::-webkit-details-marker { display: none; }
    .prompt summary :global(.chev) { flex: none; transform: rotate(-90deg); transition: transform var(--motion-fast); }
    .prompt[open] summary :global(.chev) { transform: rotate(0deg); }
    .prompt summary:hover { color: var(--color-ink); }
    .prompt .txt { padding-top: 2px; }
    .more summary { cursor: pointer; font-size: var(--text-small); color: var(--color-ink-3); text-transform: uppercase; height: 24px; display: flex; align-items: center; gap: var(--space-1); list-style: none; }
    .more summary::-webkit-details-marker { display: none; }
    .more summary :global(.chev) { flex: none; transform: rotate(-90deg); transition: transform var(--motion-fast); }
    .more[open] summary :global(.chev) { transform: rotate(0deg); }
    .more summary:hover { color: var(--color-ink); }
</style>
