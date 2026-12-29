<script lang="ts" module>
    import type { HistoryFile as CachedFile } from '../../lib/api/types';
    const listings = new Map<string, { path: string; folders: string[]; files: CachedFile[] }>();
    let lastPath = '';
</script>

<script lang="ts">
    import { onMount, tick, untrack } from 'svelte';
    import LChevronRight from '@lucide/svelte/icons/chevron-right';
    import LImage from '@lucide/svelte/icons/image';
    import LStar from '@lucide/svelte/icons/star';
    import LTrash2 from '@lucide/svelte/icons/trash-2';
    import LEllipsis from '@lucide/svelte/icons/ellipsis';
    import LTriangleAlert from '@lucide/svelte/icons/triangle-alert';
    import { api, hasPermission, outputPrefix } from '../../lib/api/swarm';
    import type { HistoryFile } from '../../lib/api/types';
    import { resolveUrl } from '../../lib/api/client';
    import { gen } from '../../lib/state/gen.svelte';
    import { ui } from '../../lib/state/ui.svelte';
    import { confirmAndDelete, confirmDelete, deleteImage, historyPath, onImageDeleted, toggleStar } from '../../lib/state/actions';
    import { compactMenuItems, imageActionOn, imageMenuItems, imageViewMenu } from '../../lib/state/imageMenu';
    import { compare } from '../../lib/state/compare.svelte';
    import LImages from '@lucide/svelte/icons/images';
    import { fileName, mediaType } from '../../lib/util/metadata';
    import { Breadcrumb, Button, Dropdown, EmptyState, IconButton, LoadMore, Menu, SelectionBar, VirtualGrid, NumberInput, TextInput, Toggle, multiSelect, type KeyValue, type MenuItem, type TreeItem } from '../ui';
    import { typingIn } from '../../lib/util/keys';
    import { eachKeys } from '../../lib/util/eachKeys';
    import BrowserCard from '../browser/BrowserCard.svelte';
    import BrowserFolders from '../browser/BrowserFolders.svelte';
    import BrowserSkeleton from '../browser/BrowserSkeleton.svelte';

    import { formatOptions, coerceFormat, formatClass, labelFit, formatLayout, isListFormat, loadFormat, saveFormat } from '../../lib/util/browserFormat';
    let format = $state<string>(loadFormat('history', 'Thumbnails'));
    const viewFormat = $derived(coerceFormat(format, ui.portrait));
    const layout = $derived(formatLayout(viewFormat, ui.portrait));
    function info(f: HistoryFile) {
        let p: any = {};
        try { p = JSON.parse(f.metadata ?? '{}')?.sui_image_params ?? {}; } catch {}
        const res = p.width && p.height ? `${p.width}×${p.height}` : p.aspectratio ?? '';
        return { prompt: `${p.prompt ?? ''}`, model: `${p.model ?? ''}`.split('/').pop() ?? '', res, seed: p.seed != null ? `seed ${p.seed}` : '' };
    }
    function facts(inf: ReturnType<typeof info>): KeyValue[] {
        const out: KeyValue[] = [];
        if (inf.model) out.push({ key: 'Model', value: inf.model });
        if (inf.res) out.push({ key: 'Resolution', value: inf.res });
        if (inf.seed) out.push({ key: 'Seed', value: inf.seed.replace(/^seed /, '') });
        return out;
    }
    let path = $state(lastPath);
    let treeOpen = $state(false);
    let folders = $state<string[]>([]);
    let files = $state.raw<HistoryFile[]>([]);
    // folder the current `files` were listed from (src is relative to it); `path` changes before the reload lands
    let filesPath = $state('');
    let loading = $state(false);
    let error = $state<string | null>(null);
    let sort = $state(localStorage.getItem('ahaswarm.history.sort') ?? 'Name');
    let reverse = $state(localStorage.getItem('ahaswarm.history.reverse') === 'true');
    let treeReverse = $state(localStorage.getItem('ahaswarm.history.treeReverse') === 'true');
    const DEPTH_MAX = 10;
    let depth = $state(Number(localStorage.getItem('ahaswarm.history.depth') ?? DEPTH_MAX) || DEPTH_MAX);
    const usedDepth = $derived(ui.settings.hideFolderDepth ? DEPTH_MAX : depth);
    let filter = $state('');
    const PAGE = 150;
    let limit = $state(PAGE);
    // infinite scroll: the whole listing in the (windowed) grid instead of pages with a Show more button
    let infinite = $state(localStorage.getItem('ahaswarm.history.infinite') === 'true');
    function setInfinite(v: boolean) { infinite = v; localStorage.setItem('ahaswarm.history.infinite', `${v}`); }
    let filterTimer: number | undefined;

    let loadSeq = 0;
    async function load() {
        const seq = ++loadSeq;
        const at = path;
        lastPath = at;
        const key = `${at}|${usedDepth}|${sort}|${reverse}|${filter.trim()}`;
        const hit = listings.get(key);
        if (hit && (filesPath !== at || !files.length)) {
            folders = hit.folders;
            files = hit.files;
            filesPath = at;
        }
        loading = true;
        error = null;
        limit = PAGE;
        try {
            const res = await api.listImages(at, usedDepth, sort, reverse, filter.trim() || null);
            if (seq !== loadSeq) return;
            folders = (res.folders ?? []).filter(f => !f.includes('/')).sort();
            const next = (res.files ?? []).filter(f => !f.src.endsWith('.html'));
            const previous = filesPath === at && files.length ? files : hit?.files ?? [];
            const same = (x: HistoryFile, y: HistoryFile | undefined) => !!y && x.src === y.src && x.metadata === y.metadata;
            if (previous.length === next.length && next.every((f, i) => same(f, previous[i]))) {
                files = previous;
            }
            else if (previous.length) {
                const bySrc = new Map(previous.map(f => [f.src, f]));
                files = next.map(f => { const old = bySrc.get(f.src); return same(f, old) ? old! : f; });
            }
            else {
                files = next;
            }
            filesPath = at;
            listings.set(key, { path: at, folders, files });
            rememberFolders(path, res.folders ?? []);
            selected = new Set();
            anchor = -1;
        }
        catch (e) {
            if (seq !== loadSeq) return;
            error = e instanceof Error ? e.message : String(e);
        }
        loading = false;
    }

    $effect(() => {
        void path; void sort; void reverse; void usedDepth;
        localStorage.setItem('ahaswarm.history.sort', sort);
        localStorage.setItem('ahaswarm.history.reverse', `${reverse}`);
        localStorage.setItem('ahaswarm.history.depth', `${depth}`);
        // load writes files, which this would otherwise track and refetch forever
        untrack(load);
    });
    $effect(() => {
        localStorage.setItem('ahaswarm.history.treeReverse', `${treeReverse}`);
    });
    $effect(() => {
        if (ui.historyPath !== null) {
            path = ui.historyPath;
            ui.historyPath = null;
        }
    });
    $effect(() => {
        if (ui.historyFilter !== null) {
            filter = ui.historyFilter;
            ui.historyFilter = null;
            if (path) path = '';
            else load();
        }
    });

    let tree = $state<Record<string, string[]>>({});
    let openKeys = $state<TreeItem['id'][]>(['']);
    function rememberFolders(base: string, list: string[]) {
        const next = { ...tree };
        const join = (a: string, b: string) => (a ? `${a}/${b}` : b);
        const root = base.replace(/\/$/, '');
        const kids: Record<string, Set<string>> = { [root]: new Set() };
        for (const f of list) {
            const parts = f.split('/').filter(Boolean);
            let cur = root;
            for (const part of parts) {
                (kids[cur] ??= new Set()).add(part);
                cur = join(cur, part);
                kids[cur] ??= new Set();
            }
        }
        for (const [k, v] of Object.entries(kids)) {
            if (v.size || !(k in next) || k === root) {
                next[k] = [...v].sort();
            }
        }
        tree = next;
    }
    $effect(() => {
        if (!('' in tree) && path) {
            api.listImages('', 1, 'Name', false, null).then(r => rememberFolders('', r.folders ?? [])).catch(() => {});
        }
    });
    $effect(() => {
        const parts = path.split('/').filter(Boolean);
        const want = parts.map((_, i) => parts.slice(0, i + 1).join('/'));
        const add = want.filter(k => !openKeys.includes(k));
        if (add.length) {
            openKeys = [...openKeys, ...add];
        }
    });
    const treeItems = $derived.by((): TreeItem[] => {
        const ordered = (p: string) => treeReverse ? [...(tree[p] ?? [])].reverse() : (tree[p] ?? []);
        const build = (p: string): TreeItem[] => ordered(p).map(name => {
            const full = p ? `${p}/${name}` : name;
            const kids = tree[full];
            return kids === undefined ? { id: full, label: name, title: full, lazy: true } : { id: full, label: name, title: full, children: build(full) };
        });
        return [{ id: '', label: 'Output', title: 'Output root', children: build('') }];
    });
    async function loadFolder(it: TreeItem): Promise<TreeItem[]> {
        const p = `${it.id}`;
        const r = await api.listImages(p, 1, 'Name', false, null).catch(() => null);
        rememberFolders(p, r?.folders ?? []);
        const kids = treeReverse ? [...(tree[p] ?? [])].reverse() : (tree[p] ?? []);
        return kids.map(name => ({ id: `${p}/${name}`, label: name, title: `${p}/${name}`, lazy: true }));
    }

    let multi = $state(false);
    let selected = $state<Set<string>>(new Set());
    let anchor = -1;
    let listEl = $state<HTMLDivElement>();
    let focusIdx = $state(-1);
    const visFiles = $derived(infinite ? files : files.slice(0, limit));
    const visEachKeys = $derived(eachKeys(visFiles, f => f.src));
    function gridCols(): number {
        const win = listEl?.querySelector('.ui-vgrid-win') as HTMLElement | undefined;
        if (!win) {
            return 1;
        }
        return getComputedStyle(win).gridTemplateColumns.split(/\s+/).filter(s => s && s !== 'none').length || 1;
    }
    async function focusCard(i: number) {
        const cols = Math.max(1, gridCols());
        const win = listEl?.querySelector('.ui-vgrid-win') as HTMLElement | undefined;
        if (listEl && win) {
            const rowH = parseFloat(getComputedStyle(win).gridAutoRows) || 120;
            const gap = parseFloat(getComputedStyle(win).rowGap) || 8;
            const top = Math.floor(i / cols) * (rowH + gap);
            const mid = top + rowH / 2;
            if (mid < listEl.scrollTop || mid > listEl.scrollTop + listEl.clientHeight) {
                listEl.scrollTop = Math.max(0, top - (listEl.clientHeight - rowH) / 2);
            }
        }
        await tick();
        const btn = listEl?.querySelector(`[data-hist-i="${i}"] .card-btn`) as HTMLElement | undefined;
        btn?.focus({ preventScroll: true });
        btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function gridKey(e: KeyboardEvent) {
        if (e.defaultPrevented || typingIn(e) || e.altKey || e.metaKey || e.ctrlKey) {
            return;
        }
        const vis = visFiles;
        if (!vis.length) {
            return;
        }
        const cols = Math.max(1, gridCols());
        let i = focusIdx;
        if (i < 0 || i >= vis.length) {
            i = vis.findIndex(f => gen.current?.src === fullSrc(f));
            if (i < 0) {
                i = 0;
            }
        }
        if (e.key === 'ArrowLeft') {
            i -= 1;
        }
        else if (e.key === 'ArrowRight') {
            i += 1;
        }
        else if (e.key === 'ArrowUp') {
            i -= cols;
        }
        else if (e.key === 'ArrowDown') {
            i += cols;
        }
        else if (e.key === 'Home') {
            i = 0;
        }
        else if (e.key === 'End') {
            i = vis.length - 1;
        }
        else if (e.key === 'Enter') {
            if (e.target instanceof HTMLElement && e.target.closest('button, a, input, textarea, select')) {
                return;
            }
            e.preventDefault();
            const f = vis[Math.max(0, Math.min(vis.length - 1, i))];
            if (f) {
                clickFile(f, Math.max(0, i), { ctrlKey: multi, shiftKey: e.shiftKey, metaKey: false } as MouseEvent);
            }
            return;
        }
        else if (e.key === 'Delete' && canDelete) {
            e.preventDefault();
            if (multi && selected.size) {
                void bulkDelete(e);
            }
            else {
                const f = vis[Math.max(0, Math.min(vis.length - 1, i))];
                if (f) {
                    void del(f, e);
                }
            }
            return;
        }
        else {
            return;
        }
        e.preventDefault();
        i = Math.max(0, Math.min(vis.length - 1, i));
        focusIdx = i;
        void focusCard(i);
    }

    function clickFile(f: HistoryFile, i: number, e: MouseEvent) {
        const r = multiSelect(files.map(x => x.src), selected, anchor, i, e, multi);
        if (r) {
            selected = r.selected;
            anchor = r.anchor;
            multi = true;
            focusIdx = i;
            return;
        }
        if (!multi && gen.current?.src === fullSrc(f)) {
            ui.fullView = { src: fullSrc(f), metadata: f.metadata }; // classic clickImageInBatch: a second click opens it
        }
        else {
            select(f);
        }
        focusIdx = i;
    }
    function setMulti(on: boolean) {
        multi = on;
        if (!on) {
            selected = new Set();
            anchor = -1;
        }
    }
    const selFiles = $derived(files.filter(f => selected.has(f.src)));
    const canCompare = $derived(selFiles.length === 2 && selFiles.every(f => {
        const k = mediaType(fullSrc(f));
        return k === 'image' || k === 'video';
    }));
    function startCompare() {
        if (selFiles.length !== 2) {
            ui.toast('Compare only supports exactly 2 selected items.', 'error');
            return;
        }
        compare.show(
            { src: fullSrc(selFiles[0]), metadata: selFiles[0].metadata },
            { src: fullSrc(selFiles[1]), metadata: selFiles[1].metadata },
        );
    }

    const canStar = $derived(hasPermission('user_star_images') && imageActionOn('star'));
    const canDelete = $derived(hasPermission('user_delete_image') && imageActionOn('delete'));
    const stars = new WeakMap<HistoryFile, boolean>();
    const isStarredFile = (f: HistoryFile) => {
        let starred = stars.get(f);
        if (starred === undefined) {
            try {
                starred = !!JSON.parse(f.metadata ?? '{}')?.is_starred;
            }
            catch {
                starred = false;
            }
            stars.set(f, starred);
        }
        return starred;
    };
    async function bulkStar(on: boolean) {
        for (const f of selFiles) {
            if (isStarredFile(f) !== on) {
                await toggleStar(fullSrc(f));
            }
        }
        load();
    }
    async function bulkDelete(e?: KeyboardEvent | MouseEvent) {
        const n = selFiles.length;
        if (!(await confirmDelete(n, !!(e && 'shiftKey' in e && e.shiftKey)))) {
            return;
        }
        for (const f of selFiles) {
            await deleteImage(fullSrc(f));
        }
        setMulti(false);
        load();
    }
    const bulkItems = $derived<MenuItem[]>(compactMenuItems([
        { label: 'Select All', onselect: () => (selected = new Set((infinite ? files : files.slice(0, limit)).map(f => f.src))) },
        { label: 'Clear Selection', disabled: !selected.size, onselect: () => (selected = new Set()) },
        { separator: true },
        ...(imageActionOn('compare') ? [{ label: 'Compare', icon: LImages, title: 'Compare 2 images or 2 videos', disabled: !canCompare, onselect: startCompare }] : []),
        ...(canStar ? [
            { separator: true },
            { label: 'Enable Starred', icon: LStar, disabled: !selected.size, title: 'Marks all selected images as starred if they are not already', onselect: () => bulkStar(true) },
            { label: 'Disable Starred', disabled: !selected.size, title: 'Marks all selected images as NOT starred if they are currently starred', onselect: () => bulkStar(false) },
        ] : []),
        ...(canDelete ? [
            { separator: true },
            { label: 'Delete', icon: LTrash2, danger: true, disabled: !selected.size, title: 'Deletes the selected images from the server', onselect: (e?: MouseEvent | KeyboardEvent) => bulkDelete(ui.mobile ? undefined : e) },
        ] : []),
    ]));

    let ctxMenu: ReturnType<typeof Menu> | undefined = $state();
    let ctxFile = $state<HistoryFile | null>(null);
    let ctxIndex = -1;
    function withReload(items: MenuItem[]): MenuItem[] {
        return items.map(it => {
            if (it.items) return { ...it, items: withReload(it.items) };
            if (it.separator || !it.onselect) return it;
            const run = it.onselect;
            return { ...it, onselect: (e?: MouseEvent | KeyboardEvent) => { void Promise.resolve(run(e)).then(() => { if (!it.danger) void load(); }); } };
        });
    }

    function histMenuItems(f: HistoryFile): MenuItem[] {
        const src = fullSrc(f);
        return [
            ...imageViewMenu([
                { label: 'Set as Current Image', icon: LImage, onselect: () => select(f) },
                { label: selected.has(f.src) ? 'Deselect' : 'Select', onselect: () => clickFile(f, ctxIndex, { ctrlKey: true } as MouseEvent) },
                { label: 'Magnify', title: 'Opens this image full screen without selecting it', onselect: () => (ui.fullView = { src, metadata: f.metadata }) },
            ]),
            { separator: true },
            ...withReload(imageMenuItems({ src, metadata: f.metadata }, isStarredFile(f))),
        ];
    }
    const ctxItems = $derived<MenuItem[]>(ctxFile ? histMenuItems(ctxFile) : []);

    function onFilter(v: string) {
        filter = v;
        clearTimeout(filterTimer);
        filterTimer = window.setTimeout(load, 300);
    }

    const crumbs = $derived(path ? path.split('/').filter(Boolean) : []);
    const crumbItems = $derived([{ label: 'Output', title: 'Output root' }, ...crumbs.map(c => ({ label: c, href: '#history' }))].map((c, i, a) => (i < a.length - 1 ? { ...c, href: '#history' } : c)));
    function fullSrc(f: HistoryFile, base = filesPath): string {
        const prefix = base ? (base.endsWith('/') ? base : base + '/') : '';
        return `${outputPrefix()}/${prefix}${f.src}`;
    }
    function thumb(f: HistoryFile): string {
        return resolveUrl(fullSrc(f) + (mediaType(f.src) === 'image' ? '?preview=true' : ''));
    }
    function select(f: HistoryFile) {
        gen.setCurrent(fullSrc(f), f.metadata);
    }
    async function del(f: HistoryFile, e: { shiftKey: boolean }) {
        await confirmAndDelete(fullSrc(f), e.shiftKey);
    }
    onMount(() => onImageDeleted(deleted => {
        const gone = files.filter(f => historyPath(fullSrc(f)) === deleted);
        if (gone.length) {
            files = files.filter(f => !gone.includes(f));
            if (gone.some(f => selected.has(f.src))) {
                const next = new Set(selected);
                for (const f of gone) next.delete(f.src);
                selected = next;
            }
        }
        for (const [key, listing] of listings) {
            const remaining = listing.files.filter(f => historyPath(fullSrc(f, listing.path)) !== deleted);
            if (remaining.length !== listing.files.length) {
                listings.set(key, { ...listing, files: remaining });
            }
        }
    }));

    onMount(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.defaultPrevented || typingIn(e)) {
                return;
            }
            const el = e.target;
            if (el instanceof Element && el.closest('.ui-modal, .tree, .tree-pop, .filters, .crumbs')) {
                return;
            }
            if (el instanceof Element && el !== document.body && el !== document.documentElement && !el.closest('.page')) {
                return;
            }
            gridKey(e);
        };
        addEventListener('keydown', onKey);
        return () => removeEventListener('keydown', onKey);
    });
</script>

<BrowserFolders persistKey="ahaswarm.split.histtree" label="History folders" items={treeItems} selected={path} bind:expanded={openKeys} bind:reverse={treeReverse} bind:open={treeOpen} loadChildren={loadFolder}
    onselect={(it: TreeItem) => { path = `${it.id}`; treeOpen = false; }}>
    <div class="main">
    <div class="top">
        <div class="crumbs">
            <Breadcrumb label="Folder path" items={crumbItems} onnavigate={(_c, i) => (path = i === 0 ? '' : crumbs.slice(0, i).join('/'))} oncurrent={ui.mobile ? () => (treeOpen = true) : undefined} />
            <SelectionBar multi={multi} count={selected.size} reserve more={bulkItems} ontoggle={() => setMulti(!multi)}>
                {#snippet actions()}
                    {#if canStar}<Button icon={LStar} title="Enable Starred on the selected images" disabled={!selected.size} onclick={() => bulkStar(true)}><span class="ql">Star</span></Button>{/if}
                    {#if canDelete}<Button icon={LTrash2} variant="danger" title="Delete the selected images" disabled={!selected.size} onclick={(e: MouseEvent) => bulkDelete(e)}><span class="ql">Delete</span></Button>{/if}
                {/snippet}
            </SelectionBar>
        </div>
        <div class="filters">
            <div class="grow"><TextInput type="search" placeholder="Filter by file name or metadata…" aria-label="Filter history" value={filter} oninput={onFilter} /></div>
            <div class="sel"><Dropdown ariaLabel="Display format" options={formatOptions(ui.portrait)} value={viewFormat} onchange={(v: string) => { format = v; saveFormat('history', v); }} /></div>
            {#if !ui.settings.hideFolderDepth}<span class="lbl">Depth</span><div class="num"><NumberInput ariaLabel="Folder depth" min={1} max={DEPTH_MAX} bind:value={depth} /></div>{/if}
            <span class="lbl">Sort</span><div class="sel"><Dropdown ariaLabel="Sort by" options={[{ value: 'Name', label: 'Name' }, { value: 'Date', label: 'Date' }, { value: 'Random', label: 'Random' }]} bind:value={sort} /></div>
            <Toggle label="Reverse" bind:checked={reverse} />
            <Toggle label="Infinite scroll" checked={infinite} onchange={setInfinite} />
            <Button onclick={load}>Refresh</Button>
        </div>
    </div>
    <div class="list" bind:this={listEl}>
        {#if loading && !files.length}
            <BrowserSkeleton format={viewFormat} label="Loading history" />
        {:else if error}
            <EmptyState icon={LTriangleAlert} title="Couldn't load history" message={error} />
        {:else if !files.length}
            <EmptyState icon={LImage} title="No images here yet" message="Generated images will show up here." />
        {:else}
            <!-- windowed: only visible rows are mounted -->
            <VirtualGrid items={visFiles} key={(f: HistoryFile, i: number) => visEachKeys[i]} {...layout} class={formatClass(viewFormat)} label="Images">
                {#snippet item(f: HistoryFile, i: number)}
                    {@const inf = viewFormat.includes('Cards') || viewFormat === 'Details List' ? info(f) : null}
                    <div class="cell" data-hist-i={i}>
                    <BrowserCard format={viewFormat} thumb={0} labelFit={labelFit(viewFormat)} src={thumb(f)} alt={fileName(f.src)} title={fileName(f.src)} facts={inf && viewFormat.includes('Cards') ? facts(inf) : []} description={inf && viewFormat.includes('Cards') ? inf.prompt : ''}
                        cols={inf && viewFormat === 'Details List' ? [inf.prompt, inf.model, inf.res, inf.seed] : []}
                        selectable={multi} selecting={multi} checked={selected.has(f.src)} selected={!multi && gen.current?.src === fullSrc(f)}
                        onclick={(e: MouseEvent) => clickFile(f, i, e)}
                        oncheck={(_c: boolean, e: MouseEvent) => clickFile(f, i, { shiftKey: e.shiftKey, ctrlKey: true, metaKey: false } as MouseEvent)}
                        ontileclick={(e: MouseEvent) => { if (isListFormat(viewFormat) && !(e.target as HTMLElement).closest('button, .desc')) clickFile(f, i, e); }}
                        oncontextmenu={(e: MouseEvent) => { e.preventDefault(); ctxFile = f; ctxIndex = i; ctxMenu?.openAt(e.clientX, e.clientY); }}>
                        {#snippet overlay()}
                            {#if !multi}
                                {#if canStar}<IconButton icon={LStar} fill={isStarredFile(f) ? 'currentColor' : 'none'} label="Star / unstar" onclick={() => toggleStar(fullSrc(f)).then(load)} />{/if}
                                <IconButton icon={LEllipsis} label="More actions for {fileName(f.src)}"
                                    onclick={(e: MouseEvent) => { ctxFile = f; ctxIndex = i; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); ctxMenu?.openAt(r.left, r.bottom); }} />
                            {/if}
                        {/snippet}
                    </BrowserCard>
                    </div>
                {/snippet}
            </VirtualGrid>
            <Menu bind:this={ctxMenu} items={ctxItems} label="Image actions" context />
            {#if !infinite}<LoadMore remaining={files.length - limit} onmore={() => (limit += PAGE)} />{/if}
        {/if}
    </div>
    </div>
</BrowserFolders>

<style>
    .main { height: 100%; min-width: 0; display: flex; flex-direction: column; container: hist / inline-size; }
    .top { flex: 0 1 auto; min-height: 0; overflow: auto; padding: var(--space-2); display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); }
    .crumbs { flex: 1 1 100%; min-width: 0; display: flex; flex-wrap: wrap; gap: var(--space-1); align-items: center; }
    /* one row, never wraps: search and selects shrink first; quick actions stay last at the right */
    .filters { flex: 1 1 480px; min-width: 0; display: flex; gap: var(--space-2); align-items: center; flex-wrap: nowrap; }
    .grow { flex: 0 1 240px; min-width: 100px; }
    .crumbs > :global(.ui-selbar) { margin-left: auto; }
    @container hist (max-width: 1100px) { .ql, :global(.ui-selbar .ql) { display: none; } }
    @container hist (max-width: 760px) { .lbl { display: none; } }
    .sel { flex: 0 1 140px; min-width: 84px; }
    .num { flex: 0 1 108px; min-width: 64px; }
    .lbl, .filters > :global(.ui-toggle), .filters > :global(.ctl) { flex: none; }
    .list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 var(--space-2) var(--space-3); }
    .cell { display: contents; }
    .lbl { white-space: nowrap; font-size: var(--font-size-sm); }
    @media (max-width: 768px), (max-height: 500px) {
        /* don't shrink controls to fit: a crushed stepper can't be tapped */
        .filters { flex: 1 1 auto; flex-wrap: nowrap; gap: var(--space-1); overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; }
        .grow { flex: 0 0 8.5rem; min-width: 8.5rem; max-width: none; }
        .sel { flex: 0 0 7.5rem; min-width: 7.5rem; }
        .num { flex: 0 0 4.75rem; min-width: 4.75rem; }
    }

</style>
