<script lang="ts">
    import LSave from '@lucide/svelte/icons/save';
    import LUndo from '@lucide/svelte/icons/undo-2';
    import { untrack, type Snippet } from 'svelte';
    import LSearchX from '@lucide/svelte/icons/search-x';
    import { ui } from '../../lib/state/ui.svelte';
    import { paramState } from '../../lib/state/params.svelte';
    import { Button, Dropdown, EmptyState, Grid, NumberInput, InfoButton, ParamGroup, SettingsSearch, Skeleton, Textarea, TextInput, Toggle, matchesQuery, queryWords } from '../ui';

    let { load, data, save, label, hide, searchEnd, belowSearch }: { load?: () => Promise<Record<string, any>>; data?: Record<string, any> | null; save?: (altered: Record<string, any>) => Promise<any>; label: string; hide?: string[]; searchEnd?: Snippet; belowSearch?: Snippet } = $props();
    // classic-only settings, dropped with their group when nothing is left
    const prune = (o: Record<string, any>, p: string): Record<string, any> => {
        if (!hide?.length) return o;
        const out: Record<string, any> = {};
        for (const [k, v] of Object.entries(o)) {
            const key = `${p}${k}`;
            if (v?.type === 'group') {
                const inner = prune(v.value, `${key}.`);
                if (Object.keys(inner).length) out[k] = { ...v, value: inner };
            }
            else if (!hide.includes(key)) {
                out[k] = v;
            }
        }
        return out;
    };
    let query = $state('');
    let tree = $state<Record<string, any> | null>(null);
    const shownTree = $derived(tree ? prune(tree, '') : null);
    let err = $state<string | null>(null);
    let known: Record<string, any> = {};
    let altered = $state<Record<string, any>>({});
    let saving = $state(false);
    const count = $derived(Object.keys(altered).length);
    const searching = $derived(queryWords(query).length > 0);
    const leafMatch = (s: any, key: string) => matchesQuery(query, s?.name, human(s?.name ?? ''), plain(s?.description), key);
    const anyShown = (o: Record<string, any>, p: string): boolean =>
        Object.entries(o).some(([k, v]) => (v?.type === 'group' ? anyShown(v.value, `${p}${k}.`) : leafMatch(v, `${p}${k}`)));
    const total = $derived.by(() => {
        if (!shownTree || !searching) return 0;
        let n = 0;
        const walk = (o: Record<string, any>, p: string) => { for (const [k, v] of Object.entries(o)) { if (v?.type === 'group') walk(v.value, `${p}${k}.`); else if (leafMatch(v, `${p}${k}`)) n++; } };
        walk(shownTree, '');
        return n;
    });

    // the top section of each balanced column starts open, once; later toggles and search are left alone
    let defaulted = false;
    // remember each section's open state for the browser session, per settings page
    const openKey = () => `ahaswarm.settings.open.${label}`;
    function readOpen(): Record<string, boolean> {
        try { return JSON.parse(sessionStorage.getItem(openKey()) ?? '{}') ?? {}; } catch { return {}; }
    }
    let stored = readOpen();
    let opened = $state<Record<string, boolean>>({ ...stored });
    function rememberOpen(key: string, o: boolean) {
        opened = { ...opened, [key]: o };
        stored = { ...stored, [key]: o };
        try { sessionStorage.setItem(openKey(), JSON.stringify(stored)); } catch { }
    }
    const leaves = $derived(shownTree ? Object.fromEntries(Object.entries(shownTree).filter(([, x]) => x?.type !== 'group')) : {});
    const shownKeys = $derived(tree ? [...(anyShown(leaves, '') ? [''] : []), ...Object.entries(shownTree ?? {}).filter(([k, x]) => x?.type === 'group' && anyShown(x.value, `${k}.`)).map(([k]) => k)] : []);
    function onplan(first: number[]) {
        if (defaulted || searching) return;
        defaulted = true;
        opened = { ...Object.fromEntries(first.map(i => [shownKeys[i], true])), ...stored };
    }

    function applyTree(t: Record<string, any>, soft: boolean) {
        const next: Record<string, any> = {};
        const walk = (o: Record<string, any>, p: string) => { for (const [k, v] of Object.entries(o)) { if (v?.type === 'group') walk(v.value, `${p}${k}.`); else next[`${p}${k}`] = v?.value; } };
        walk(t, '');
        known = next;
        if (soft) {
            const a = { ...altered };
            for (const k of Object.keys(a)) {
                if (`${a[k]}` === `${next[k]}`) {
                    delete a[k];
                }
            }
            altered = a;
        }
        else {
            altered = {};
        }
        tree = t;
        err = null;
    }
    async function reload() {
        if (!load) {
            return;
        }
        err = null;
        try {
            applyTree(await load(), false);
        }
        catch (e) { err = e instanceof Error ? e.message : String(e); }
    }
    untrack(() => { void reload(); });
    $effect(() => {
        const remote = data;
        if (!remote) {
            return;
        }
        untrack(() => applyTree(remote, !!tree));
    });

    const human = (n: string) => n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z]{2,})/g, '$1 $2');
    const plain = (d: string) => `${d ?? ''}`.replace(/<[^>]+>/g, '').trim();
    // long or multiline text settings get the auto-growing textarea used by big text params
    const BIG_TEXT = /message|notice|template|prompt|list|note|css|html|json|webhook.?data|builder|welcome|format$/i;
    const bigText = (s: any, key: string) => s.view_type === 'big' || s.view_type === 'prompt' || s.type === 'list'
        || BIG_TEXT.test(key.split('.').pop() ?? '') || `${s.value ?? ''}`.includes('\n');
    const cur = (key: string) => (key in altered ? altered[key] : known[key]);
    function edit(key: string, v: any) {
        if (!save) return;
        const a = { ...altered };
        if (`${v}` === `${known[key]}`) delete a[key]; else a[key] = v;
        altered = a;
    }
    async function doSave() {
        if (!save) return;
        saving = true;
        try { await save(altered); ui.toast(`Saved ${count} setting${count === 1 ? '' : 's'}.`, 'success'); await reload(); }
        catch (e) { ui.error(e); }
        saving = false;
    }
</script>

{#snippet rows(o: Record<string, any>, p: string)}
    {#each Object.entries(o) as [k, s] (k)}
        {@const key = `${p}${k}`}
        {#if s?.type === 'group' ? anyShown(s.value, `${key}.`) : leafMatch(s, key)}
        {#if s?.type === 'group'}
            <ParamGroup title={human(s.name)} open={searching || !!opened[key]} ontoggle={(o: boolean) => rememberOpen(key, o)}>{@render rows(s.value, `${key}.`)}</ParamGroup>
        {:else}
            {@const v = cur(key)}
            <div class="row" class:edited={key in altered} data-setting={key}>
                <div class="label">
                    <span class="name">{human(s.name)}</span>
                    <InfoButton label={human(s.name)} text={s.description} copyId={key} onreset={save && 'default_value' in s ? () => edit(key, s.default_value) : undefined} resetDisabled={`${cur(key)}` === `${s.default_value}`} />
                </div>
                <div class="ctrl">
                    {#if s.type === 'boolean'}
                        <Toggle hideLabel label={human(s.name)} checked={`${v}` === 'true'} disabled={!save} onchange={(c: boolean) => edit(key, c)} />
                    {:else if s.type === 'integer' || s.type === 'decimal'}
                        <NumberInput ariaLabel={human(s.name)} value={Number(v)} step={s.type === 'integer' ? 1 : 0.01} disabled={!save} onchange={(n: number) => edit(key, n)} />
                    {:else if s.type === 'dropdown' && s.values}
                        {@const vae = /^vaes\.default.*vae$/i.test(key)}
                        {@const vals = vae ? ['None', ...(paramState.models['VAE'] ?? []).map(m => m[0]).filter(n => n !== 'None')] : s.values}
                        <Dropdown ariaLabel={human(s.name)} options={vals.map((x: string, i: number) => ({ value: x, label: vae ? x : s.value_names?.[i] || x || 'Disabled' }))} value={vae && `${v}` === 'None' ? undefined : `${v}`} disabled={!save} onchange={(x: string) => edit(key, x)} />
                    {:else if !s.is_secret && bigText(s, key)}
                        <Textarea aria-label={human(s.name)} rows={1} value={Array.isArray(v) ? v.join(', ') : `${v ?? ''}`} disabled={!save}
                            oninput={(x: string) => edit(key, Array.isArray(known[key]) ? x.split(',').map(t => t.trim()).filter(Boolean) : x)} />
                    {:else}
                        <TextInput aria-label={human(s.name)} type={s.is_secret ? 'password' : 'text'} value={Array.isArray(v) ? v.join(', ') : `${v ?? ''}`} disabled={!save}
                            oninput={(x: string) => edit(key, Array.isArray(known[key]) ? x.split(',').map(t => t.trim()).filter(Boolean) : x)} />
                    {/if}
                </div>
            </div>
        {/if}
        {/if}
    {/each}
{/snippet}

<div class="tree ui-dense" aria-label={label}>
    {#if err}<EmptyState title="Couldn't load {label.toLowerCase()}" message={err} />
    {:else if !tree}<Skeleton lines={6} label="Loading {label}" />
    {:else}
        {#if searchEnd}
            <div class="search-row">
                <SettingsSearch bind:value={query} count={total} label="Search {label.toLowerCase()}" />
                {@render searchEnd()}
            </div>
        {:else}
            <SettingsSearch bind:value={query} count={total} label="Search {label.toLowerCase()}" />
        {/if}
        {@render belowSearch?.()}
        {#if searching && !total}<EmptyState icon={LSearchX} title="No matching settings" message="Nothing in {label.toLowerCase()} matches “{query.trim()}”." />{/if}
        <Grid cols={3} min="340px" balance {onplan} {label}>
        {#if anyShown(leaves, '')}<ParamGroup title="General" open={searching || !!opened['']} ontoggle={(o: boolean) => rememberOpen('', o)}>{@render rows(leaves, '')}</ParamGroup>{/if}
        {@render rows(Object.fromEntries(Object.entries(shownTree ?? {}).filter(([, x]) => x?.type === 'group')), '')}
        </Grid>
    {/if}
</div>
{#if count && save}
    <div class="confirm" role="status">
        <span>Save {count} edited setting{count === 1 ? '' : 's'}?</span>
        <span class="sp"></span>
        <Button variant="danger" icon={LUndo} onclick={() => (altered = {})}>Discard</Button>
        <Button variant="primary" icon={LSave} disabled={saving} onclick={doSave}>Save</Button>
    </div>
{/if}

<style>
    .tree { display: flex; flex-direction: column; gap: var(--space-1); }
    .search-row { display: flex; align-items: center; gap: var(--space-1); }
    .search-row > :global(:first-child) { flex: 1; min-width: 0; }
    .tree :global(.ui-group .ui-group) { background: none; padding: 0 0 0 var(--space-2); }
    .row { display: flex; align-items: center; gap: var(--space-2); min-height: 24px; }
    .label { display: flex; align-items: center; gap: 2px; min-width: 0; }
    .name { font-size: var(--text-small, 12px); color: var(--color-ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row > :global(:first-child) { flex: 0 0 55%; min-width: 0; }
    .row.edited .name { color: var(--color-ink); font-weight: 600; }
    .ctrl { flex: 1; min-width: 0; display: flex; }
    .ctrl > :global(*) { flex: 1; min-width: 0; }
    .ctrl > :global(.ui-toggle) { flex: none; }
    .confirm { position: sticky; bottom: 0; z-index: 3; display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2); margin-top: var(--space-2);
        background: var(--color-raised); border-radius: var(--radius-ui); box-shadow: var(--shadow-up); }
    .sp { flex: 1; }
</style>
