<script lang="ts">
    import LEraserP from '@lucide/svelte/icons/eraser';
    import LRefreshP from '@lucide/svelte/icons/refresh-cw';
    import LPencilP from '@lucide/svelte/icons/pencil';
    import LTrashP from '@lucide/svelte/icons/trash-2';
    import LXP from '@lucide/svelte/icons/x';
    import LPlus from '@lucide/svelte/icons/plus';
    import LCopyPlus from '@lucide/svelte/icons/copy-plus';
    import LDownload from '@lucide/svelte/icons/download';
    import LUpload from '@lucide/svelte/icons/upload';
    import LStar from '@lucide/svelte/icons/star';
    import LTriangleAlert from '@lucide/svelte/icons/triangle-alert';
    import { api, hasPermission } from '../../lib/api/swarm';
    import type { Preset } from '../../lib/api/types';
    import { resolveUrl } from '../../lib/api/client';
    import { mediaType } from '../../lib/util/metadata';
    import { eachKeys } from '../../lib/util/eachKeys';
    import { paramState, coerce } from '../../lib/state/params.svelte';
    import ParamInput from '../params/ParamInput.svelte';
    import { gen } from '../../lib/state/gen.svelte';
    import { ui } from '../../lib/state/ui.svelte';
    import { presetState } from '../../lib/state/presets.svelte';
    import LCheckP from '@lucide/svelte/icons/check';
    import LChevronDown from '@lucide/svelte/icons/chevron-down';
    import { Badge, Button, Dropdown, EmptyState, FileInput, Icon, IconButton, Modal, SegmentedControl, VirtualGrid, TextInput, Textarea, Toggle, Menu, copyText, type KeyValue, type MenuItem } from '../ui';
    import { formatOptions, coerceFormat, formatClass, labelFit, formatLayout, isListFormat, loadFormat, saveFormat } from '../../lib/util/browserFormat';
    import BrowserCard from '../browser/BrowserCard.svelte';
    import BrowserSkeleton from '../browser/BrowserSkeleton.svelte';
    import { downloadText, importPresetsToData, presetsToCsv, presetsToJson } from '../../lib/util/presetIO';

    const canManage = hasPermission('manage_presets');
    let loading = $state(!presetState.loaded);
    let error = $state<string | null>(null);
    let search = $state('');
    let createOpen = $state(false);
    let title = $state('');
    let description = $state('');
    let editing = $state<Preset | null>(null);
    let useCurrentImage = $state(true);
    let include = $state<Record<string, boolean>>({});
    let candidate = $state<Record<string, any>>({});
    const MEDIA = ['image', 'audio', 'video', 'image_list', 'audio_list', 'video_list'];
    // the panel edits these through the LoRA bar, so ParamInput has no fitting control for them
    const LORA_PARAMS = ['loras', 'loraweights', 'lorasectionconfinement'];
    const readOnly = (k: string) => LORA_PARAMS.includes(k) || MEDIA.includes(paramState.byId[k]?.type);
    // every listed param counts as enabled here; `include` decides what gets saved
    const editToggles = $derived(Object.fromEntries(Object.keys(candidate).map(k => [k, true])));
    const editStore = {
        get values() { return candidate; },
        get toggles() { return editToggles; },
        set: (k: string, v: any) => { candidate[k] = v; include[k] = true; },
    };

    async function load() {
        loading = true;
        try {
            await presetState.load();
            error = null;
        }
        catch (e) {
            error = e instanceof Error ? e.message : String(e);
        }
        loading = false;
    }
    if (!presetState.loaded) {
        load();
    }

    let format = $state(loadFormat('presets', 'Cards'));
    function setFormat(v: string) { format = v as typeof format; saveFormat('presets', v); }
    const viewFormat = $derived(coerceFormat(format, ui.portrait));
    const isCards = $derived(viewFormat.includes('Cards'));
    const layout = $derived(formatLayout(viewFormat, ui.portrait));

    function valueText(v: any): string {
        const t = Array.isArray(v) ? v.join(', ') : `${v}`;
        return t.length > 80 ? `${t.slice(0, 79)}…` : t;
    }
    function presetFacts(p: Preset): KeyValue[] {
        return Object.entries(p.param_map ?? {}).map(([k, v]) => ({ key: paramState.byId[k]?.name ?? k, value: valueText(v) }));
    }
    function paramSummary(p: Preset): string {
        return Object.keys(p.param_map ?? {}).map(k => paramState.byId[k]?.name ?? k).join(', ');
    }

    const shown = $derived(presetState.all.filter(p => !search || `${p.title} ${p.description}`.toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => Number(!!b.is_starred) - Number(!!a.is_starred)));
    const shownEachKeys = $derived(eachKeys(shown, p => p.title));

    function directApply(p: Preset) {
        const n = presetState.applyOne(p);
        ui.toast(`Applied preset "${p.title}" (${n} params).`, 'success');
    }

    function manageItems(p: Preset): MenuItem[] {
        return [
            { label: 'Duplicate', icon: LCopyPlus, onselect: () => duplicate(p) },
            { label: 'Edit', icon: LPencilP, onselect: () => openCreate(p) },
            { label: 'Delete', icon: LTrashP, danger: true, onselect: () => del(p) },
        ];
    }

    function openCreate(p: Preset | null = null) {
        editing = p;
        title = p?.title ?? '';
        description = p?.description ?? '';
        useCurrentImage = !p;
        const input = paramState.buildInput();
        delete input['extra_metadata'];
        delete input['presets'];
        if (p) {
            candidate = { ...input, ...p.param_map };
            include = Object.fromEntries(Object.keys(candidate).map(k => [k, k in p.param_map]));
        }
        else {
            candidate = input;
            include = Object.fromEntries(Object.keys(input).map(k => {
                const param = paramState.byId[k];
                const changed = !!param && `${input[k]}` !== `${param.default}`;
                return [k, changed && k !== 'seed' && k !== 'images' && !(typeof input[k] === 'string' && input[k].startsWith('data:'))];
            }));
        }
        for (const k of Object.keys(candidate)) {
            const param = paramState.byId[k];
            if (param && !readOnly(k) && !`${candidate[k]}`.includes('{value}')) {
                candidate[k] = coerce(param, candidate[k]);
            }
        }
        paramFilter = '';
        createOpen = true;
    }
    const candidateKeys = $derived(Object.keys(candidate).filter(k => paramState.byId[k]));
    let paramFilter = $state('');
    const shownKeys = $derived(candidateKeys.filter(k => `${k} ${paramState.byId[k].name}`.toLowerCase().includes(paramFilter.trim().toLowerCase())));

    async function save() {
        if (!title.trim()) {
            ui.toast('A preset needs a title.', 'warning');
            return;
        }
        const map: Record<string, any> = {};
        for (const k of candidateKeys) {
            if (include[k]) {
                map[k] = candidate[k];
            }
        }
        let previewImage: string | undefined;
        if (useCurrentImage && gen.current && mediaType(gen.current.src) === 'image') {
            previewImage = await smallJpegPreview(resolveUrl(gen.current.src)).catch(() => undefined);
        }
        else if (editing?.preview_image && (editing.preview_image.startsWith('data:image/jpeg;base64,') || editing.preview_image.startsWith('/Output'))) {
            previewImage = editing.preview_image;
        }
        try {
            const res = await api.addNewPreset(title.trim(), description, map, { previewImage, isEdit: !!editing, editing: editing?.title, isStarred: !!editing?.is_starred });
            if (res.preset_fail) {
                ui.toast(res.preset_fail, 'error');
                return;
            }
            ui.toast('Preset saved.', 'success');
            createOpen = false;
            load();
        }
        catch (e) {
            ui.error(e);
        }
    }

    async function del(p: Preset) {
        if (!(await ui.ask(`Delete preset "${p.title}"?`, 'This cannot be undone.', { confirmLabel: 'Delete' }))) {
            return;
        }
        try {
            await api.deletePreset(p.title);
            load();
        }
        catch (e) {
            ui.error(e);
        }
    }

    async function duplicate(p: Preset) {
        try {
            const res = await api.duplicatePreset(p.title);
            if (res.preset_fail) {
                ui.toast(res.preset_fail, 'error');
                return;
            }
            ui.toast(`Duplicated "${p.title}".`, 'success');
            load();
        }
        catch (e) {
            ui.error(e);
        }
    }

    let importOpen = $state(false);
    let importText = $state('');
    let importOverwrite = $state(false);
    let importBusy = $state(false);
    const importParsed = $derived.by(() => {
        if (!importText.trim()) {
            return null as ReturnType<typeof importPresetsToData>;
        }
        try {
            return importPresetsToData(importText);
        }
        catch (e) {
            return `Error parsing data: ${e instanceof Error ? e.message : e}`;
        }
    });
    const importClash = $derived.by(() => {
        const data = importParsed;
        if (!data || typeof data === 'string') {
            return [] as string[];
        }
        const titles = new Set(presetState.all.map(p => p.title));
        return Object.keys(data).filter(k => titles.has(k));
    });
    const importStatus = $derived.by(() => {
        const data = importParsed;
        if (!importText.trim()) {
            return { ok: false, text: '' };
        }
        if (typeof data === 'string') {
            return { ok: false, text: data };
        }
        if (!data) {
            return { ok: false, text: 'Data input looks invalid.' };
        }
        const n = Object.keys(data).length;
        if (importClash.length && !importOverwrite) {
            return { ok: false, text: `Would overwrite ${importClash.length} preset(s): ${importClash.join(', ')}.` };
        }
        if (importClash.length) {
            return { ok: true, text: `Will import ${n}, overwriting ${importClash.length} presets.` };
        }
        return { ok: true, text: `Will import ${n} presets.` };
    });
    function openImport() {
        importText = '';
        importOverwrite = false;
        importBusy = false;
        importOpen = true;
    }
    async function readImportFile(files: File[]) {
        const file = files[0];
        if (file) {
            importText = await file.text();
        }
    }
    async function importActivate() {
        const data = importParsed;
        if (!data || typeof data === 'string' || !importStatus.ok) {
            return;
        }
        importBusy = true;
        let ran = 0, failed = 0;
        try {
            for (const key of Object.keys(data)) {
                const preset = data[key];
                try {
                    const res = await api.addNewPreset(key, preset.description ?? '', preset.param_map ?? {}, {
                        previewImage: preset.preview_image || undefined,
                        isEdit: importOverwrite,
                        editing: importOverwrite ? key : undefined,
                        isStarred: !!preset.is_starred,
                    });
                    ran++;
                    if (res.preset_fail) {
                        failed++;
                    }
                }
                catch {
                    ran++;
                    failed++;
                }
            }
            if (failed) {
                ui.toast(`Imported ${ran} presets, ${failed} failed.`, 'error');
            }
            else {
                ui.toast(`Imported ${ran} presets.`, 'success');
                importOpen = false;
            }
            load();
        }
        finally {
            importBusy = false;
        }
    }

    let exportOpen = $state(false);
    let exportFormat = $state('json');
    let exportText = $state('');
    let exportBusy = $state(false);
    async function openExport(titles?: string[]) {
        exportBusy = true;
        exportOpen = true;
        exportFormat = 'json';
        exportText = '';
        try {
            const res = await api.exportUserPresets(titles);
            const list = res.presets ?? [];
            exportText = presetsToJson(list);
        }
        catch (e) {
            exportOpen = false;
            ui.error(e);
        }
        finally {
            exportBusy = false;
        }
    }
    const exportShown = $derived(exportFormat === 'csv' ? presetsToCsv(safeExportList()) : exportText);
    // exportText holds the JSON from the API (includes previews); CSV is derived from the same object
    function safeExportList(): { title: string; param_map?: Record<string, any> }[] {
        try {
            return Object.values(JSON.parse(exportText || '{}')) as { title: string; param_map?: Record<string, any> }[];
        }
        catch {
            return [];
        }
    }
    function downloadExport() {
        downloadText(exportFormat === 'csv' ? 'presets.csv' : 'presets.json', exportShown);
    }

    function smallJpegPreview(url: string, size = 256): Promise<string> {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                const scale = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
                const ctx = canvas.getContext('2d');
                if (!ctx) { reject(new Error('no canvas')); return; }
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.85));
            };
            img.onerror = () => reject(new Error('preview load failed'));
            img.src = url;
        });
    }
</script>

<div class="page">
    <div class="top">
        <div class="grow"><TextInput type="search" placeholder="Search presets…" aria-label="Search presets" bind:value={search} /></div>
        {#if canManage}<Button variant="primary" icon={LPlus} onclick={() => openCreate()}>Create New</Button>{/if}
        {#if canManage}<Button icon={LUpload} onclick={openImport}>Import</Button>{/if}
        <Button icon={LDownload} onclick={() => openExport()}>Export All</Button>
        <Button disabled={!presetState.current.length} onclick={() => ui.toast(`Applied ${presetState.applyAll()} preset params.`, 'success')}>Apply</Button>
        <Button variant="danger" icon={LEraserP} disabled={!presetState.current.length} onclick={() => presetState.clear()}>Clear current</Button>
        <Button icon={LRefreshP} onclick={load}>Refresh</Button>
        <div class="sel"><Dropdown ariaLabel="Display format" options={formatOptions(ui.portrait)} value={viewFormat} onchange={setFormat} /></div>
    </div>
    <div class="list">
        {#if loading}
            <BrowserSkeleton format={viewFormat} label="Loading presets" />
        {:else if error}
            <EmptyState icon={LTriangleAlert} title="Couldn't load presets" message={error} />
        {:else if !shown.length}
            <EmptyState icon={LStar} title="No presets yet" message="Set up parameters, then save them as a preset.">
                {#if canManage}<Button variant="primary" icon={LPlus} onclick={() => openCreate()}>Create New</Button>{/if}
            </EmptyState>
        {:else}
            <p>Click a preset to add or remove it from the current presets. Current presets are applied at generate time.</p>
            <VirtualGrid items={shown} key={(p: Preset, i: number) => shownEachKeys[i]} {...layout} class={formatClass(viewFormat)} label="Presets">
                {#snippet item(p: Preset)}
                    <BrowserCard labelFit={labelFit(viewFormat)} src={resolveUrl(p.preview_image)} title={p.title} subtitle={p.author ? `by ${p.author}` : ''}
                        facts={isCards ? presetFacts(p) : []} description={p.description} cols={[p.description, paramSummary(p)]}
                        selected={presetState.isCurrent(p.title)} onclick={() => presetState.toggle(p.title)}
                        ontileclick={(e: MouseEvent) => { if (isListFormat(viewFormat) && !(e.target as HTMLElement).closest('button, a, .desc')) presetState.toggle(p.title); }}>
                        {#snippet extra()}
                            {#if p.is_starred}<Badge label="Starred" tone="info" />{/if}
                        {/snippet}
                        {#snippet actions()}
                            {#if viewFormat === 'Small Cards'}
                                <IconButton variant="default" icon={LCheckP} label="Direct apply {p.title}" onclick={() => directApply(p)} />
                            {:else}
                                <Button icon={LCheckP} onclick={() => directApply(p)}>Direct Apply</Button>
                            {/if}
                            {#if canManage}
                                <Menu items={manageItems(p)} label="Actions for {p.title}">
                                    {#snippet trigger(t)}
                                        {#if viewFormat === 'Small Cards'}<IconButton {...t} variant="default" icon={LChevronDown} label="More actions for {p.title}" />
                                        {:else}<Button {...t}>More <Icon icon={LChevronDown} /></Button>{/if}
                                    {/snippet}
                                </Menu>
                            {/if}
                        {/snippet}
                        {#snippet overlay()}
                            {#if !isCards}
                                <IconButton icon={LCheckP} label="Direct apply {p.title}" onclick={() => directApply(p)} />
                                {#if canManage}
                                    <Menu items={manageItems(p)} label="Actions for {p.title}">
                                        {#snippet trigger(t)}<IconButton {...t} icon={LChevronDown} label="More actions for {p.title}" />{/snippet}
                                    </Menu>
                                {/if}
                            {/if}
                        {/snippet}
                    </BrowserCard>
                {/snippet}
            </VirtualGrid>
        {/if}
    </div>
</div>

<Modal bind:open={createOpen} title={editing ? `Edit preset "${editing.title}"` : 'Create new preset'} size="lg">
    <div class="form">
        <TextInput label="Title" hint="Use a/b to put it in a folder." bind:value={title} />
        <Textarea label="Description" rows={2} bind:value={description} />
        <Toggle label={editing ? 'Replace preview with the current image' : 'Use the current image as the preview'} bind:checked={useCurrentImage} />
        <p>Parameters to include (text values may use <code>{'{value}'}</code> to wrap the current value):</p>
        <TextInput type="search" placeholder="Filter parameters…" aria-label="Filter parameters" bind:value={paramFilter} />
        <div class="params">
            {#each shownKeys as k (k)}
                {@const param = paramState.byId[k]}
                <div class="prow">
                    {#if readOnly(k)}
                        <Toggle label={param.name} bind:checked={include[k]} />
                        <span class="pval">{Array.isArray(candidate[k]) ? candidate[k].join(', ') : `${candidate[k]}`.slice(0, 120)}</span>
                    {:else}
                        <Toggle hideLabel label="Include {param.name}" title="Include {param.name}" bind:checked={include[k]} />
                        <div class="pin"><ParamInput {param} store={editStore} bare /></div>
                    {/if}
                </div>
            {/each}
        </div>
    </div>
    {#snippet footer()}
        <Button icon={LXP} onclick={() => (createOpen = false)}>Cancel</Button>
        <Button variant="primary" onclick={save}>Save preset</Button>
    {/snippet}
</Modal>

<Modal bind:open={importOpen} title="Import presets" size="lg">
    <div class="form">
        <FileInput compact accept=".json,.csv,text/plain,application/json,text/csv" label="Drop a presets file or click to browse" onfiles={readImportFile} />
        <Textarea label="Or paste preset JSON or CSV" rows={8} bind:value={importText} />
        <Toggle label="Overwrite existing presets of the same name" bind:checked={importOverwrite} />
        {#if importStatus.text}<p class:warn={!importStatus.ok}>{importStatus.text}</p>{/if}
    </div>
    {#snippet footer()}
        <Button icon={LXP} onclick={() => (importOpen = false)}>Cancel</Button>
        <Button variant="primary" icon={LUpload} disabled={!importStatus.ok || importBusy} onclick={importActivate}>{importBusy ? 'Importing…' : 'Import'}</Button>
    {/snippet}
</Modal>

<Modal bind:open={exportOpen} title="Export presets" size="lg">
    <div class="form">
        <SegmentedControl label="Export format" bind:value={exportFormat} options={[{ value: 'json', label: 'JSON' }, { value: 'csv', label: 'CSV' }]} />
        <Textarea label="Exported presets" rows={10} value={exportBusy ? 'Loading…' : exportShown} readonly />
    </div>
    {#snippet footer()}
        <Button icon={LXP} onclick={() => (exportOpen = false)}>Close</Button>
        <Button onclick={() => copyText(exportShown)} disabled={!exportShown}>Copy</Button>
        <Button variant="primary" icon={LDownload} disabled={!exportShown} onclick={downloadExport}>Download</Button>
    {/snippet}
</Modal>

<style>
    .page { display: flex; flex-direction: column; height: 100%; min-height: 0; }
    .top { flex: 0 1 auto; min-height: 0; overflow: auto; display: flex; gap: var(--space-2); align-items: center; padding: var(--space-2) var(--space-2); flex-wrap: wrap; }
    /* fixed-width search (same as History): toggling other controls never resizes it or shifts the row */
    .grow { flex: 0 1 240px; min-width: 160px; }
    .sel { flex: 0 0 auto; min-width: 150px; }
    .list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 var(--space-2) var(--space-3); }
    .form { display: flex; flex-direction: column; gap: var(--space-2); }
    .params { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: var(--space-2) var(--space-4); max-height: 50vh; overflow-y: auto; }
    .prow { display: flex; align-items: center; gap: var(--space-2); min-width: 0; container: params / inline-size; }
    .pin { flex: 1; min-width: 0; }
    .pval { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .form > .warn { color: var(--color-danger); }
    @media (max-width: 768px), (max-height: 500px) {
        .list { overflow-x: hidden; overscroll-behavior-x: none; touch-action: pan-y; }
        .top { flex-wrap: nowrap; gap: var(--space-1); overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; }
        .top > :global(.ctl) { flex: none; }
        .grow { flex: 0 0 8.5rem; min-width: 8.5rem; max-width: none; }
        .sel { flex: 0 0 7.5rem; min-width: 7.5rem; }
    }
</style>
