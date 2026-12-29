<script lang="ts">
    import { untrack } from 'svelte';
    import LInfo from '@lucide/svelte/icons/info';
    import LActivity from '@lucide/svelte/icons/activity';
    import LGauge from '@lucide/svelte/icons/gauge';
    import LUsers from '@lucide/svelte/icons/users';
    import LCircleArrowUp from '@lucide/svelte/icons/circle-arrow-up';
    import LPower from '@lucide/svelte/icons/power';
    import LRefresh from '@lucide/svelte/icons/refresh-cw';
    import LRotate from '@lucide/svelte/icons/rotate-ccw';
    import LPlus from '@lucide/svelte/icons/plus';
    import LPencil from '@lucide/svelte/icons/pencil';
    import LTrash from '@lucide/svelte/icons/trash-2';
    import LSave from '@lucide/svelte/icons/save';
    import LX from '@lucide/svelte/icons/x';
    import LOctagonX from '@lucide/svelte/icons/octagon-x';
    import LMemory from '@lucide/svelte/icons/memory-stick';
    import LCpu from '@lucide/svelte/icons/cpu';
    import LPuzzle from '@lucide/svelte/icons/puzzle';
    import LPackagePlus from '@lucide/svelte/icons/package-plus';
    import LPackageX from '@lucide/svelte/icons/package-x';
    import LPackageCheck from '@lucide/svelte/icons/package-check';
    import LToggleLeft from '@lucide/svelte/icons/toggle-left';
    import LToggleRight from '@lucide/svelte/icons/toggle-right';
    import LServer from '@lucide/svelte/icons/server';
    import LClock from '@lucide/svelte/icons/clock';
    import LHourglass from '@lucide/svelte/icons/hourglass';
    import LLoader from '@lucide/svelte/icons/loader-circle';
    import LBox from '@lucide/svelte/icons/box';
    import LMonitor from '@lucide/svelte/icons/monitor';
    import LZap from '@lucide/svelte/icons/zap';
    import LCircleCheck from '@lucide/svelte/icons/circle-check';
    import LTriangleAlert from '@lucide/svelte/icons/triangle-alert';
    import LExternalLink from '@lucide/svelte/icons/external-link';
    import { api, hasPermission } from '../../lib/api/swarm';
    import type { BackendInfo } from '../../lib/api/types';
    import { gen } from '../../lib/state/gen.svelte';
    import { ui } from '../../lib/state/ui.svelte';
    import { getSessionInfo, swarmRoot } from '../../lib/api/client';
    import { formatBytes } from '../../lib/util/metadata';
    import { Section, SettingsSearch, matchesQuery, Stats, CommitList, CopyChip, Grid, Badge, Button, Dropdown, EmptyState, Icon, InfoButton, KeyValueList, LogViewer, NumberInput, ParamGroup, ProgressBar, Skeleton, StatusDot, Tabs, TextInput, Toggle, type Status, safeUrl } from '../ui';
    import { classicDoc } from '../../lib/api/classicPage';
    import { subPages } from '../../lib/nav';
    import UsersPanel from './UsersPanel.svelte';

    const can = hasPermission;
    const TABS = subPages('server');
    const tab = $derived(TABS.some(t => t.id === ui.sub.server) ? ui.sub.server : 'info');

    async function act(fn: () => Promise<any>, msg: string, after?: () => void) {
        try { await fn(); ui.toast(msg, 'success'); gen.refreshStatus(); after?.(); }
        catch (e) { ui.error(e); }
    }
    const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
    const canInterruptOthers = can('interrupt_others');
    const userBusy = (u: any) => !!(u.waiting_gens || u.loading_models || u.waiting_backends || u.live_gens);

    let res = $state<any>(null), resErr = $state<string | null>(null);
    let users = $state<any[]>([]);
    let updates = $state<any>(null), updatesErr = $state<string | null>(null);
    function loadInfo() {
        const jobs: Promise<unknown>[] = [
            api.getServerResourceInfo().then(r => { res = r; resErr = null; }, e => (resErr = errMsg(e))),
        ];
        if (can('read_server_info_panels')) jobs.push(api.listConnectedUsers().then(r => (users = r.users ?? []), () => {}));
        return Promise.all(jobs);
    }
    type UpdTarget = { id: string; type: 'server' | 'extension' | 'backend'; name: string; title: string; preview: string[] };
    let updSkip = $state<Record<string, boolean>>({});
    const updTargets = $derived.by((): UpdTarget[] => {
        if (!updates) return [];
        const t: UpdTarget[] = [];
        if (updates.server?.count > 0) t.push({ id: 'server', type: 'server', name: 'server', title: `SwarmUI: ${updates.server.count} update${updates.server.count === 1 ? '' : 's'}`, preview: updates.server.preview ?? [] });
        for (const [n, d] of Object.entries<any>(updates.extensions ?? {})) t.push({ id: `ext:${n}`, type: 'extension', name: n, title: `${n}: ${d.count} update${d.count === 1 ? '' : 's'}`, preview: d.preview ?? [] });
        for (const [n, d] of Object.entries<any>(updates.backends ?? {})) t.push({ id: `be:${n}`, type: 'backend', name: n, title: `${n}: ${d.count} update${d.count === 1 ? '' : 's'}`, preview: d.preview ?? [] });
        return t;
    });
    const updPicked = $derived(updTargets.filter(t => !updSkip[t.id]));
    async function checkUpdates(notify = false) {
        updatesErr = null;
        try {
            updates = await api.checkForUpdates();
            updSkip = {};
            if (notify) ui.toast(updTargets.length ? `${updTargets.length} update target${updTargets.length === 1 ? '' : 's'} with pending commits.` : 'Everything is up to date.', 'success');
        }
        catch (e) { updatesErr = errMsg(e); if (notify) ui.error(e); }
    }
    let updAggressive = $state(false), updForce = $state(false);
    // classic update_and_restart_server: without force, core skips the restart when nothing changed or an update failed
    async function updateRestart() {
        if (!(await ui.ask('Update and restart server?', 'SwarmUI will pull updates and restart. Running generations are interrupted and every connected user is disconnected for a moment.', { confirmLabel: 'Update and Restart' }))) return;
        try {
            gen.expectUpdate();
            const r = await api.updateAndRestart({ doUpdateServer: updPicked.some(t => t.type === 'server'), extensionsToUpdate: updPicked.filter(t => t.type === 'extension').map(t => t.name), backendsToUpdate: updPicked.filter(t => t.type === 'backend').map(t => t.name), aggressive: updAggressive, force: updForce });
            ui.toast(r?.result ?? 'Update successful. Restarting...', r?.success ? 'success' : 'warning');
        }
        catch (e) { ui.error(e); }
    }
    async function shutdown() {
        if (!(await ui.ask('Shut down the server?', 'This stops SwarmUI completely. Nobody can use it until it is started again on the host machine.', { confirmLabel: 'Shut Down' }))) return;
        return act(() => api.shutdownServer(), 'Server is shutting down.');
    }

    let backends = $state<BackendInfo[]>([]), backendsErr = $state<string | null>(null);
    let types = $state<any[]>([]), addType = $state('');
    let edits = $state<Record<string, { title: string; settings: Record<string, any> }>>({});
    let torch = $state<Record<string, { path: string; version: string; target: string; canUpdate: boolean }>>({});
    async function loadBackends() {
        try { backends = Object.values(await api.listBackends()).filter(b => typeof b === 'object'); backendsErr = null; }
        catch (e) { backendsErr = errMsg(e); }
        if (can('install_features')) void loadTorch();
    }
    async function loadTorch() {
        try {
            const r = await api.comfyListTorchInstalls();
            const m: typeof torch = {};
            for (const i of r.installs ?? []) for (const id of i.backend_ids ?? []) m[`${id}`] = { path: i.path, version: i.torch_version, target: r.target_torch_version, canUpdate: i.can_update };
            torch = m;
        }
        catch { /* torch info is optional */ }
    }
    async function loadTypes() {
        if (types.length || !can('add_remove_backends')) return;
        try { types = (await api.listBackendTypes()).list ?? []; addType = types[0]?.id ?? ''; } catch {}
    }
    const typeOf = (b: BackendInfo) => types.find(t => t.id === b.type || t.name === b.type);
    function startEdit(b: BackendInfo) { edits[`${b.id}`] = { title: b.title ?? '', settings: { ...(b.settings ?? {}) } }; loadTypes(); }
    async function saveEdit(b: BackendInfo) {
        const e = edits[`${b.id}`];
        await act(() => api.editBackend(b.id, e.title, e.settings), 'Backend saved.', () => { delete edits[`${b.id}`]; loadBackends(); });
    }
    async function delBackend(b: BackendInfo) {
        if (!(await ui.ask(`Delete backend #${b.id}?`, `"${b.title || b.type}" will be removed from the server's backend list. This cannot be undone.`, { confirmLabel: 'Delete' }))) return;
        return act(() => api.deleteBackend(b.id), 'Backend deleted.', loadBackends);
    }
    async function restartBackend(id: string) {
        if (!(await ui.ask(id === 'all' ? 'Restart all backends?' : `Restart backend #${id}?`, 'Running generations on the backend are interrupted and models need to load again.', { confirmLabel: 'Restart' }))) return;
        return act(() => api.restartBackends(id), id === 'all' ? 'Restarting all backends.' : 'Restarting backend.', loadBackends);
    }
    function dotFor(st: string | undefined): Status {
        switch (st) {
            case 'running': return 'success';
            case 'loading': case 'waiting': return 'queued';
            case 'errored': case 'error': return 'error';
            case 'disabled': return 'offline';
            case undefined: return 'idle';
            default: return 'warning';
        }
    }

    type Ext = { name: string; version: string; tags: string; author: string; desc: string; url: string; license: string; actions: string[]; arg: string };
    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    const REL: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    function relTime(s: string): string {
        const t = Date.parse(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
        if (!Number.isFinite(t)) return s;
        const sec = Math.round((t - Date.now()) / 1000);
        const abs = Math.abs(sec);
        for (const [u, n] of REL) {
            if (abs >= n) return rtf.format(Math.trunc(sec / n), u);
        }
        return rtf.format(sec, 'second');
    }
    // classic Version is `hash-or-tag (yyyy-mm-dd hh:mm:ss)` in utc
    function extVer(v: string): { label: string; when?: string; title?: string } | null {
        const t = v.trim();
        // (Disabled) is already visible on the enable toggle
        if (!t || t === '(Unset)' || /^\(.*\)$/.test(t)) return null;
        const m = /^(.+?)\s+\((\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?)\)$/.exec(t);
        if (!m) return { label: t };
        return { label: m[1], when: relTime(m[2]), title: m[2] };
    }
    let installed = $state<Ext[]>([]), available = $state<Ext[]>([]), extErr = $state<string | null>(null), extLoaded = $state(false), showHidden = $state(false);
    let extEnabled = $state<Record<string, boolean>>({}), extQuery = $state('');
    const extShown = (list: (Ext & { hidden?: boolean })[]) => list.filter(x => (showHidden || !x.hidden) && matchesQuery(extQuery, x.name, x.tags, x.author, x.desc, x.license));
    const extCount = $derived(extShown(installed).length + extShown(available).length);
    async function setExtEnabled(x: Ext, on: boolean) {
        if (!(await extAction(x, on ? 'Enable' : 'Disable'))) extEnabled[x.name] = !on;
    }
    async function loadExtensions() {
        try {
            const doc = await classicDoc(extLoaded);
            const pane = doc.getElementById('Server-Extensions');
            const read = (table: Element | null | undefined, hasVersion: boolean): Ext[] => [...(table?.querySelectorAll('tr') ?? [])].slice(1).map(tr => {
                const td = [...tr.querySelectorAll('td')];
                const c = (i: number) => td[i]?.textContent?.trim() ?? '';
                const btns = [...tr.querySelectorAll('button')];
                const arg = /\('([^']+)'/.exec(btns[0]?.getAttribute('onclick') ?? '')?.[1] ?? c(0);
                const o = hasVersion ? 0 : -1;
                return { name: c(0), version: hasVersion ? c(1) : '', tags: c(2 + o), author: c(3 + o), desc: c(4 + o), url: td[5 + o]?.querySelector('a')?.getAttribute('href') ?? '', license: c(6 + o), actions: btns.map(b => b.textContent?.trim() ?? ''), arg, hidden: tr.classList.contains('extension-hidden-row') } as Ext & { hidden: boolean };
            }).filter(e => e.name);
            const tables = pane?.querySelectorAll('table.simple-table');
            installed = read(tables?.[0], true);
            extEnabled = Object.fromEntries(installed.filter(x => x.actions.includes('Enable') || x.actions.includes('Disable')).map(x => [x.name, x.actions.includes('Disable')]));
            available = read(pane?.querySelector('#available_extensions_table'), false);
            extErr = pane ? null : 'The classic page did not include the extensions list (missing permission?).';
        }
        catch (e) { extErr = errMsg(e); }
        extLoaded = true;
    }
    async function extAction(e: Ext, a: string) {
        const n = e.arg;
        const dangerous: Record<string, [string, string, () => Promise<any>]> = {
            Install: [`Install "${e.name}"?`, `Downloads and installs the extension from ${e.url || 'its repository'}. Extensions run code on the server; only install ones you trust. A restart is needed afterwards.`, () => api.installExtension(n)],
            Uninstall: [`Uninstall "${e.name}"?`, 'Removes the extension folder from the server. A restart is needed afterwards.', () => api.uninstallExtension(n)],
            Update: [`Update "${e.name}"?`, 'Pulls the latest version of the extension. A restart is needed afterwards.', () => api.updateExtension(n)],
            Disable: [`Disable "${e.name}"?`, 'The extension stops loading after the next restart.', () => api.setExtensionEnabled(n, false)],
            Enable: [`Enable "${e.name}"?`, 'The extension loads after the next restart.', () => api.setExtensionEnabled(n, true)],
        };
        const d = dangerous[a];
        if (!d || !(await ui.ask(d[0], d[1], { confirmLabel: a, danger: a !== 'Enable' }))) return false;
        await act(d[2], `${a}: ${e.name} done. Restart the server to apply.`, loadExtensions);
        return true;
    }

    let logs = $state.raw<{ t: string; type: string; msg: string }[]>([]), logsErr = $state<string | null>(null);
    let logTypes = $state<string[]>(['Info', 'Init', 'Warning', 'Error']), logLevel = $state('Info'), logFilter = $state('');
    const LOG_COLOR: Record<string, string> = { Verbose: '#606060', Debug: '#808080', Info: '#00FFFF', Init: '#00FF00', Warning: '#FFFF00', Error: '#FF0000' };
    let logColors = $state<Record<string, string>>({ ...LOG_COLOR });
    async function loadLogs() {
        try {
            if (logTypes.length <= 4) api.listLogTypes().then(r => {
                const types = r.types_available ?? [];
                const n = types.map(t => t.name);
                if (n.length) logTypes = n;
                const colors = { ...LOG_COLOR };
                for (const t of types) if (t.color) colors[t.name] = t.color;
                logColors = colors;
            }).catch(() => {});
            const wanted = logTypes.slice(Math.max(0, logTypes.indexOf(logLevel)));
            const data = await api.listRecentLogMessages(wanted);
            const all: { seq: number; t: string; type: string; msg: string }[] = [];
            for (const [type, list] of Object.entries<any>(data.data ?? {})) for (const m of list) all.push({ seq: Number(m.sequence_id ?? 0), t: m.time ?? m.timestamp ?? '', type, msg: m.message });
            logs = all.sort((a, b) => a.seq - b.seq).slice(-600);
            logsErr = null;
        }
        catch (e) { logsErr = errMsg(e); }
    }
    const shownLogs = $derived(logs.filter(l => !logFilter || l.msg.toLowerCase().includes(logFilter.toLowerCase())));

    // one in-flight refresh per tab: a hung info poll must not block backends/logs
    const refreshing = new Set<string>();
    function refresh() {
        const here = tab;
        if (refreshing.has(here)) return;
        refreshing.add(here);
        const run = here === 'info' ? loadInfo() : here === 'backends' ? loadBackends() : here === 'logs' ? loadLogs() : Promise.resolve();
        Promise.resolve(run).finally(() => refreshing.delete(here));
    }
    $effect(() => {
        if (ui.page !== 'server') return;
        const t = tab;
        untrack(() => {
            if (t === 'backends') loadTypes();
            else if (t === 'extensions' && !extLoaded) loadExtensions();
            else if (t === 'info' && !updates && can('restart')) checkUpdates();
            refresh();
        });
        // classic backendLoopUpdate: ListBackends about every 3s while the backends tab is visible
        const iv = setInterval(() => { if (!document.hidden) refresh(); }, t === 'backends' ? 3000 : 2000);
        return () => clearInterval(iv);
    });
    $effect(() => {
        const n = gen.running.length;
        if (ui.page !== 'server' || n) return;
        untrack(() => { void loadBackends(); });
    });
    const s = $derived(gen.status);
    // GetCurrentStatus only counts this session; Server Manager shows every user's sessions
    const counts = $derived.by(() => {
        if (!users.length) return s?.status;
        const total = (key: 'live_gens' | 'waiting_gens' | 'loading_models' | 'waiting_backends') => users.reduce((n, u) => n + (u[key] ?? 0), 0);
        return { live_gens: total('live_gens'), waiting_gens: total('waiting_gens'), loading_models: total('loading_models'), waiting_backends: total('waiting_backends') };
    });
    const down = $derived(gen.statusError);
    const session = getSessionInfo();
</script>

<div class="aha-page">
    <Tabs tabs={TABS} value={tab} onchange={(id: string) => ui.setSub('server', id)} label="Server sections" />
    <div class="aha-body aha-secs" class:wide={tab === 'backends'}>
        {#if tab === 'info'}
            <Grid cols={2} min="380px" label="Server Manager">
            <Section icon={LActivity} title="Status">
                {#snippet actions()}<span class="grow"></span><span class="be-meta"><StatusDot status={down ? 'offline' : dotFor(s?.backend_status?.status)} label={down ? 'Disconnected' : (s?.backend_status?.message || (s?.backend_status?.status === 'running' ? 'Ready' : (s?.backend_status?.status ?? 'unknown')))} showLabel /></span>{/snippet}
                <Stats variant="tiles" label="Server status" items={[
                    { icon: LZap, label: 'Live', value: counts?.live_gens }, { icon: LHourglass, label: 'Waiting', value: counts?.waiting_gens },
                    { icon: LLoader, label: 'Loading models', value: counts?.loading_models }, { icon: LServer, label: 'Waiting for backend', value: counts?.waiting_backends },
                ]} />
                <KeyValueList dense label="Server" items={[{ key: 'SwarmUI version', value: session?.version ?? '?', mono: true }, { key: 'Signed in as', value: session?.user_id ?? '?' }]} />
            </Section>
            <Section icon={LGauge} title="Resource usage">
                {#if resErr}<p class="aha-muted">{resErr}</p>{:else if res}
                    <div class="meters">
                        <ProgressBar value={res.cpu?.usage ?? 0} showValue label="CPU" detail="{res.cpu?.cores ?? '?'} cores" />
                        <ProgressBar value={res.system_ram?.used ?? 0} max={res.system_ram?.total || 1} showValue label="System RAM" detail="{formatBytes(res.system_ram?.used)} / {formatBytes(res.system_ram?.total)}" />
                    </div>
                    {#each Object.values<any>(res.gpus ?? {}) as g (g.id)}
                        <div class="gpu" role="group" aria-label="GPU {g.id}">
                            <div class="gpu-h"><LMonitor size={14} aria-hidden="true" /><span class="gpu-n" title={g.name}>GPU {g.id} · {g.name}</span>{#if g.temperature != null}<Badge label="{g.temperature}°C" tone={g.temperature >= 85 ? 'danger' : g.temperature >= 75 ? 'warning' : 'neutral'} />{/if}</div>
                            <div class="meters">
                                <ProgressBar value={g.used_memory} max={g.total_memory || 1} showValue label="VRAM" detail="{formatBytes(g.used_memory)} / {formatBytes(g.total_memory)}" />
                                <ProgressBar value={g.utilization_gpu ?? 0} max={100} showValue label="Utilization" />
                            </div>
                        </div>
                    {/each}
                {:else}<Skeleton lines={2} label="Loading resources" />{/if}
            </Section>
            {#if can('read_server_info_panels')}
                {@const withSessions = users.some(u => (u.active_sessions ?? []).length)}
                <Section icon={LUsers} title="Connected users">
                    {#if users.length}
                        <div class="aha-tbl-wrap">
                        <table class="aha-tbl">
                            <thead><tr><th>User</th><th>Last active</th>{#if withSessions}<th>Sessions</th>{/if}<th class="num">Live</th><th class="num">Waiting</th>{#if canInterruptOthers}<th class="end"></th>{/if}</tr></thead>
                            <tbody>
                                {#each users as u (u.id)}<tr><td>{u.id}</td><td class="aha-muted">{u.last_active}</td>{#if withSessions}<td>{(u.active_sessions ?? []).map((x: any) => `${x.count}× ${x.address}`).join(', ') || '-'}</td>{/if}<td class="num">{u.live_gens ?? 0}</td><td class="num">{u.waiting_gens ?? 0}</td>{#if canInterruptOthers}<td class="end">{#if userBusy(u)}<Button size="sm" variant="danger" icon={LOctagonX} onclick={() => act(() => api.adminInterruptUser(u.id), `Interrupted ${u.id}.`)}>Interrupt</Button>{/if}</td>{/if}</tr>{/each}
                            </tbody>
                        </table>
                        </div>
                    {:else}<p class="aha-muted">No users connected.</p>{/if}
                </Section>
            {/if}
            <Section icon={LPower} title="Actions" class="aha-span">
                <div class="act-rows">
                    <div class="act-row"><div class="act-t"><span>Generations and memory</span><span class="aha-muted">Stops this account's running generations, or unloads models from the backends.</span></div>
                        <div class="aha-acts ui-dense">
                            {#if can('control_mem_clean')}
                                <Button icon={LMemory} onclick={() => act(() => api.freeBackendMemory(false), 'VRAM freed.')}>Free VRAM</Button>
                                <Button icon={LMemory} onclick={() => act(() => api.freeBackendMemory(true), 'VRAM + RAM freed.')}>Free VRAM + RAM</Button>
                            {/if}
                            <Button variant="danger" icon={LOctagonX} onclick={() => act(() => gen.interrupt(true), 'Interrupted all your generations.')}>Interrupt all my generations</Button>
                        </div>
                    </div>
                    {#if can('restart')}
                        <div class="act-row"><div class="act-t"><span>Updates</span>
                            {#if updatesErr}<span class="aha-muted">{updatesErr}</span>{:else if !updates}<span class="aha-muted">Checking for updates…</span>{:else if !updTargets.length}<span class="aha-muted">No updates available.</span>{:else}
                                <span class="aha-muted">{updTargets.length} with pending commits; untick what to skip.</span>{/if}</div>
                            <div class="upd-ctl">
                            <div class="aha-acts ui-dense">
                                <Button icon={LRefresh} onclick={() => checkUpdates(true)}>Check again</Button>
                                <Button variant="danger" icon={LCircleArrowUp} disabled={!updPicked.length && !updForce} onclick={updateRestart}>Update and Restart Server</Button>
                            </div>
                            <div class="aha-acts ui-dense">
                                <Toggle size="sm" label="Aggressive Update" bind:checked={updAggressive} />
                                <InfoButton label="Aggressive Update" text="Forcibly override common git issues while updating: local changes are stashed, and if the pull still fails the checkout is reset and cleaned." />
                                <Toggle size="sm" label="Force Restart" bind:checked={updForce} />
                                <InfoButton label="Force Restart" text="Always rebuild and restart, even when no update was applied or an update failed." />
                            </div>
                            </div>
                            {#if updTargets.length}
                                <div class="upd">
                                    {#each updTargets as t (t.id)}
                                        <div class="upd-t">
                                            <Toggle size="sm" label={t.title} checked={!updSkip[t.id]} onchange={(v: boolean) => (updSkip[t.id] = !v)} />
                                            <CommitList lines={t.preview} label="{t.name} pending commits" />
                                        </div>
                                    {/each}
                                </div>
                            {/if}
                        </div>
                    {/if}
                    {#if can('shutdown')}
                        <div class="act-row"><div class="act-t"><span>Shutdown</span><span class="aha-muted">Stops the SwarmUI server process.</span></div>
                            <div class="aha-acts ui-dense"><Button variant="danger" icon={LPower} onclick={shutdown}>Shut Down Server</Button></div>
                        </div>
                    {/if}
                </div>
            </Section>
            </Grid>
        {:else if tab === 'backends'}
            {#if backendsErr}<EmptyState icon={LTriangleAlert} title="Couldn't load backends" message={backendsErr} />{/if}
            <div class="aha-acts ui-dense">
                {#if can('restart_backends')}<Button icon={LRotate} onclick={() => restartBackend('all')}>Restart all backends</Button>{/if}
                <Button icon={LRefresh} onclick={loadBackends}>Refresh</Button>
                {#if can('add_remove_backends') && types.length}
                    <span class="sp"></span>
                    <div class="sel"><Dropdown ariaLabel="Backend type" options={types.map(t => ({ value: t.id, label: t.name }))} bind:value={addType} /></div>
                    <Button variant="primary" icon={LPlus} onclick={() => act(() => api.addNewBackend(addType), 'Backend added.', loadBackends)}>Add backend</Button>
                {/if}
            </div>
            <Grid cols={3} min="380px" label="Backends">
            {#each backends as b (b.id)}
                {@const e = edits[`${b.id}`]}
                <ParamGroup icon={LServer} title="#{b.id} {b.title || b.type}" open={!!e} toggleable={can('toggle_backends')} enabled={b.enabled}
                    onenable={(en: boolean) => act(() => api.toggleBackend(b.id, en), en ? 'Backend enabled.' : 'Backend disabled.', loadBackends)}>
                    {#snippet actions()}<span class="be-meta"><StatusDot status={dotFor(b.status)} label={b.status === 'running' ? 'Ready' : b.status} showLabel /><Badge label={b.type} /></span>{/snippet}
                    {#if e}
                        <div class="form ui-dense">
                            <label class="frow"><span>Title</span><TextInput aria-label="Title" bind:value={e.title} /></label>
                            {#each Object.keys(e.settings) as k (k)}
                                {@const def = typeOf(b)?.settings?.find((x: any) => x.name.toLowerCase() === k.toLowerCase())}
                                <div class="frow"><span>{k}</span>
                                    {#if typeof e.settings[k] === 'boolean'}<Toggle hideLabel label={k} bind:checked={e.settings[k]} />
                                    {:else if typeof e.settings[k] === 'number'}<NumberInput ariaLabel={k} bind:value={e.settings[k]} />
                                    {:else}<TextInput aria-label={k} type={def?.is_secret ? 'password' : 'text'} value={`${e.settings[k] ?? ''}`} oninput={(v: string) => (e.settings[k] = v)} />{/if}
                                </div>
                            {/each}
                        </div>
                        <div class="aha-acts ui-dense"><Button variant="primary" icon={LSave} onclick={() => saveEdit(b)}>Save</Button><Button icon={LX} onclick={() => delete edits[`${b.id}`]}>Cancel</Button></div>
                    {:else}
                        {@const tv = torch[`${b.id}`]}
                        <KeyValueList dense label="Backend {b.id}" items={[
                            ...(b.current_model ? [{ key: 'Loaded model', value: b.current_model, mono: true }] : []),
                            ...(tv ? [{ key: 'PyTorch', value: tv.canUpdate ? `${tv.version} (${tv.target} available)` : tv.version, mono: true }, { key: 'ComfyUI install', value: tv.path, mono: true }] : []),
                            { key: 'Features', value: (b.features ?? []).join(', ') || null },
                            ...Object.entries(b.settings ?? {}).map(([k, v]) => ({ key: k, value: typeof v === 'object' ? JSON.stringify(v) : `${v}` })),
                        ]} />
                        <div class="aha-acts ui-dense">
                            {#if can('edit_backends')}<Button icon={LPencil} onclick={() => startEdit(b)}>Edit</Button>{/if}
                            {#if can('restart_backends')}<Button icon={LRotate} onclick={() => restartBackend(`${b.id}`)}>Restart</Button>{/if}
                            {#if can('add_remove_backends')}<Button variant="danger" icon={LTrash} onclick={() => delBackend(b)}>Delete</Button>{/if}
                        </div>
                    {/if}
                </ParamGroup>
            {:else}
                {#if !backendsErr}<EmptyState icon={LInfo} title="No backends registered" message={types.length ? 'Pick a backend type above and press Add backend.' : 'You need the add_remove_backends permission to add one.'} />{/if}
            {/each}
            </Grid>
        {:else if tab === 'users'}
            <UsersPanel />
        {:else if tab === 'extensions'}
            {#if extErr}<EmptyState icon={LTriangleAlert} title="Couldn't load extensions" message={extErr} />{:else if !extLoaded}<Skeleton lines={4} label="Loading extensions" />{:else}
                <div class="aha-acts ui-dense">
                    <div class="filter"><SettingsSearch bind:value={extQuery} count={extCount} placeholder="Search extensions…" label="Search extensions" /></div>
                    <Toggle label="Show hidden" bind:checked={showHidden} /><span class="sp"></span><Button icon={LRefresh} onclick={loadExtensions}>Refresh</Button>
                </div>
                {#each [['Installed', installed], ['Available', available]] as [title, list] (title)}
                    <Section icon={title === 'Installed' ? LPackageCheck : LPuzzle} title="{title} extensions">
                        {#each extShown(list as (Ext & { hidden?: boolean })[]) as x, i (`${i}:${x.name}`)}
                            <div class="ext">
                                <div class="ext-main">
                                    <div class="ext-h">
                                        {#if safeUrl(x.url)}<a href={safeUrl(x.url)} target="_blank" rel="noopener noreferrer">{x.name}<Icon icon={LExternalLink} /></a>{:else}<span>{x.name}</span>{/if}
                                        {#if title === 'Installed'}
                                            {@const v = extVer(x.version)}
                                            {#if v}
                                                <CopyChip value={v.label} />
                                                {#if v.when}<time title={v.title}>{v.when}</time>{/if}
                                            {/if}
                                        {/if}
                                        {#if x.author && x.license}<span class="aha-muted">by {x.author}, under {x.license}</span>
                                        {:else if x.author}<span class="aha-muted">by {x.author}</span>
                                        {:else if x.license}<span class="aha-muted">under {x.license}</span>{/if}
                                    </div>
                                    {#if x.desc}<p class="aha-muted ext-desc">{x.desc}</p>{/if}
                                    {#if x.tags}<div class="aha-muted small">{x.tags}</div>{/if}
                                </div>
                                <div class="aha-acts ui-dense ext-acts">{#if x.name in extEnabled}<Toggle hideLabel label="{x.name} enabled" title={extEnabled[x.name] ? 'Enabled (loads on restart)' : 'Disabled'} bind:checked={extEnabled[x.name]} onchange={(on: boolean) => setExtEnabled(x, on)} />{/if}{#each x.actions.filter(a => a !== 'Enable' && a !== 'Disable') as a (a)}<Button variant={a === 'Uninstall' || a === 'Disable' ? 'danger' : a === 'Install' ? 'primary' : 'default'} icon={a === 'Install' ? LPackagePlus : a === 'Uninstall' ? LPackageX : a === 'Update' ? LCircleArrowUp : a === 'Disable' ? LToggleLeft : a === 'Enable' ? LToggleRight : undefined} onclick={() => extAction(x, a)}>{a}</Button>{/each}</div>
                            </div>
                        {:else}<p class="aha-muted">{extQuery.trim() ? 'No matches.' : 'None.'}</p>{/each}
                    </Section>
                {/each}
            {/if}
        {:else if tab === 'logs'}
            {#if logsErr}<EmptyState icon={LTriangleAlert} title="Couldn't load logs" message={logsErr} />{/if}
            <div class="aha-acts ui-dense">
                <span class="aha-muted">View</span><div class="sel"><Dropdown ariaLabel="Minimum log level" options={logTypes.map(t => ({ value: t, label: t }))} bind:value={logLevel} onchange={() => loadLogs()} /></div>
                <div class="filter"><TextInput type="search" aria-label="Filter logs" placeholder="Filter" bind:value={logFilter} /></div>
                <Button icon={LRefresh} onclick={loadLogs}>Refresh</Button>
            </div>
            <LogViewer label="Server log" wrap height="calc(100vh - 200px)" rows={shownLogs.map(l => ({ t: l.t, type: l.type, color: logColors[l.type] ?? '#707070', msg: l.msg }))} />
        {/if}
    </div>
</div>

<style>
    .aha-body:not(.wide) { max-width: 1400px; }
    .sp { flex: 1; }
    .be-meta { display: inline-flex; align-items: center; gap: var(--space-2); flex: none; text-transform: none; }
    .sel { width: 200px; }
    .filter { width: 240px; }
    .meters { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--space-2) var(--space-4, 16px); --color-progress: var(--color-accent); }
    .gpu { display: flex; flex-direction: column; gap: var(--space-1); margin-top: var(--space-2); }
    .gpu-h { display: flex; align-items: center; gap: var(--space-1); min-width: 0; color: var(--color-ink-3); font-size: var(--text-small, 12px); }
    .gpu-n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--color-ink); font-size: var(--text-ui, 13px); }
    .act-rows { display: flex; flex-direction: column; }
    .upd-ctl { display: flex; flex-direction: column; align-items: flex-end; gap: var(--space-1); }
    .act-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-1) var(--space-4, 16px); padding: var(--space-2) 0; }
    .act-row + .act-row { border-top: 1px solid var(--param-panel-bg); }
    .act-row:first-child { padding-top: 0; }
    .act-row:last-child { padding-bottom: 0; }
    .act-t { display: flex; flex-direction: column; min-width: 0; flex: 1 1 260px; font-size: var(--text-ui, 13px); }
    .act-t > .aha-muted { font-size: var(--text-small, 12px); }
    .act-row > .aha-acts { justify-content: flex-end; }
    .upd { flex: 1 1 100%; display: flex; flex-direction: column; gap: var(--space-2); }
    .upd-t { display: flex; flex-direction: column; gap: 2px; }
    .small { font-size: 11px; }
    .ext { display: flex; align-items: flex-start; gap: var(--space-2); padding: var(--space-1) 0; }
    .ext + .ext { border-top: 1px solid var(--param-panel-bg); }
    .ext-main { flex: 1; min-width: 0; }
    .ext-h { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--space-2); font-size: var(--text-ui, 13px); }
    .ext-h a { color: var(--color-ink); text-decoration: none; display: inline-flex; align-items: center; gap: var(--space-1); }
    .ext-desc { display: -webkit-box; -webkit-box-orient: vertical; line-clamp: 2; -webkit-line-clamp: 2; overflow: hidden; }
    .ext-acts { flex: none; justify-content: flex-end; }
    :global(:where(:root[data-mobile])) .ext { flex-wrap: wrap; }
    :global(:where(:root[data-mobile])) .ext-acts { flex: 1 0 100%; }
    :global(:where(:root[data-mobile])) .act-row { flex-direction: column; align-items: stretch; }
    :global(:where(:root[data-mobile])) .act-t, :global(:where(:root[data-mobile])) .upd-ctl { flex: none; }
    :global(:where(:root[data-mobile])) .upd-ctl { align-items: stretch; }
    :global(:where(:root[data-mobile])) .act-row > .aha-acts, :global(:where(:root[data-mobile])) .upd-ctl > .aha-acts { justify-content: flex-start; }
    .form { display: flex; flex-direction: column; gap: 2px; }
    .frow { display: flex; align-items: center; gap: var(--space-2); }
    .frow > span { flex: 0 0 30%; font-size: var(--text-small, 12px); color: var(--color-ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .frow > :global(:not(span)) { flex: 1; min-width: 0; }
</style>
