<script lang="ts">
    import { tick, untrack } from 'svelte';
    import { ui } from '../../lib/state/ui.svelte';
    import { paramState } from '../../lib/state/params.svelte';
    import { gen } from '../../lib/state/gen.svelte';
    import { presetState } from '../../lib/state/presets.svelte';
    import { getSessionInfo, swarmRoot } from '../../lib/api/client';
    import { prehashPassword } from '../../lib/util/password';
    import { Button, ColorSwatches, FormRow, Grid, Icon, Modal, Menu, SegmentedControl, Dropdown, EmptyState, Field, InfoButton, KeyValueList, ParamGroup, SearchGroup, SearchItem, SearchScope, Slider, SettingsSearch, Tabs, TextInput, Toggle, provideSearch, THEMES, setTheme, themeAccentOptions, themeLabel, type ContrastMode, type MotionMode } from '../ui';
    import LSearchX from '@lucide/svelte/icons/search-x';
    import { api, hasPermission } from '../../lib/api/swarm';
    import { userSettings } from '../../lib/state/usersettings.svelte';
    import { checkSettingsRev, noteSettingsSaved } from '../../lib/state/settingsSync';
    import SettingsTree from './SettingsTree.svelte';
    import AboutVersions from './AboutVersions.svelte';

    import LCloud from '@lucide/svelte/icons/server';
    import LRotate from '@lucide/svelte/icons/rotate-ccw';
    import LRefresh from '@lucide/svelte/icons/refresh-cw';
    import LSettings from '@lucide/svelte/icons/settings-2';
    import LSliders from '@lucide/svelte/icons/sliders-horizontal';
    import LListOrdered from '@lucide/svelte/icons/list-ordered';
    import LUser from '@lucide/svelte/icons/user';
    import LKey from '@lucide/svelte/icons/key';
    import LInfo from '@lucide/svelte/icons/info';
    import { IMAGE_ACTIONS, imageActionOn, imageActionsSummary, toggleImageAction } from '../../lib/state/imageMenu';
    import { subPages } from '../../lib/nav';
    import { pwa, install } from '../../lib/pwa.svelte';
    import LChevronDown from '@lucide/svelte/icons/chevron-down';
    import LDownload from '@lucide/svelte/icons/download';
    import LExternalLink from '@lucide/svelte/icons/external-link';
    import LBug from '@lucide/svelte/icons/bug';
    const SOURCE_URL = 'https://github.com/AshtakaOOf/AhaSwarm-SwarmUI';
    const ISSUE_URL = `${SOURCE_URL}/issues/new`;
    const canServer = hasPermission('read_server_settings');
    const mode = $derived(ui.sub.settings === 'aha' ? 'aha' : 'swarm');
    const swarmTab = $derived(ui.sub.settings === 'server' && canServer ? 'server' : 'user');
    const tabs = $derived(subPages('settings'));

    const session = getSessionInfo();
    // on the fly only, not saved
    let hideClassicOnly = $state(true);
    // classic ui-only user settings ahaswarm never reads
    const UNUSED_SWARM_SETTINGS = ['theme', 'hintformat', 'hoverdelayseconds', 'language', 'maxpromptlines', 'centerimagealwaysgrow', 'autoswapimagesincludesfullview', 'buttonsundermainimages', 'imagemetadataformat', 'imagehistoryserverfilter', 'ui.presetlistdetailsfields', 'ui.copytriggerphrasewithtrailingcomma', 'ui.hideerrormessages', 'ui.imageshiftingcycles', 'ui.defaulthidemetadatainfullview', 'ui.interpretedpromptontop', 'audio.videoaudiobehavior', 'ui.theme', 'ui.parameters.hintformat', 'ui.parameters.hoverdelayseconds', 'ui.language', 'ui.parameters.maxpromptlines', 'ui.outputview.centerimagealwaysgrow', 'ui.outputview.autoswapimagesincludesfullview', 'ui.outputview.buttonsundermainimages', 'ui.outputview.imagemetadataformat', 'ui.history.serverfilter', 'ui.outputview.defaulthidemetadatainfullview', 'ui.outputview.interpretedpromptontop'];
    // classic-only server settings ahaswarm never shows (login/register pages, classic tab title)
    // the default user section repeats the user settings, so hide the same classic-only ones there
    const UNUSED_SERVER_SETTINGS = ['userauthorization.instancetitle', 'userauthorization.loginnotice', 'userauthorization.registration.registernotice', ...UNUSED_SWARM_SETTINGS.map(k => `defaultuser.${k}`)];
    function save() { ui.saveSettings(); }

    function savePromptResize(v: number) {
        ui.settings.promptResize = Math.min(16, Math.max(0, Math.round(v)));
        save();
    }

    let queueKey = $state(0);

    async function setQueueMode(v: 'client' | 'server') {
        if (v === ui.settings.queueMode) {
            return;
        }
        if (gen.running.length && !(await ui.ask('Interrupt current generations?', 'Changing the queue mode interrupts the running and queued generations.', { confirmLabel: 'Interrupt', danger: true }))) {
            queueKey++; // redraw the dropdown with the old value
            return;
        }
        if (gen.running.length) {
            await gen.interrupt(false);
        }
        ui.settings.queueMode = v;
        save();
    }
    const imageActionItems = $derived(IMAGE_ACTIONS.map(a => ({
        label: a.label,
        checked: imageActionOn(a.id),
        onselect: () => { toggleImageAction(a.id); save(); },
    })));
    const imageActionSummary = $derived(imageActionsSummary());
    const search = provideSearch(new SearchScope());
    const CONTRAST_OPTIONS = [{ value: 'auto', label: 'Auto' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }];
    const THEME_OPTIONS = THEMES.map(t => ({ value: t.id, label: themeLabel(t) }));
    const THEME_SEARCH = `Theme appearance colour scheme dark light ${THEME_OPTIONS.map(o => o.label).join(' ')}`;
    let accentOptions = $state(themeAccentOptions());
    $effect(() => {
        const id = ui.settings.theme;
        setTheme(id).then(tick).then(() => { if (ui.settings.theme === id) accentOptions = themeAccentOptions(); }, () => {});
    });
    let pwOpen = $state(false), pwOld = $state(''), pw1 = $state(''), pw2 = $state(''), pwBusy = $state(false);
    const pwProblem = $derived(!pw1 && !pw2 ? null : pw1 !== pw2 ? 'New passwords do not match' : pw1 === pwOld ? 'New password cannot be the same as the old password' : pw1.length < 8 ? 'New password must be at least 8 characters long' : null);
    function showPassword() { pwOld = ''; pw1 = ''; pw2 = ''; pwOpen = true; }
    async function submitPassword() {
        if (pwProblem || !pw1 || pwBusy) return;
        const id = session?.user_id;
        if (!id) return;
        pwBusy = true;
        try {
            await api.changePassword(await prehashPassword(id, pwOld), await prehashPassword(id, pw1));
            ui.toast('Password changed.', 'success');
            pwOpen = false;
        }
        catch (e) { ui.error(e); }
        pwBusy = false;
    }

    function setAccentChoice(v: string) {
        if (v && !accentOptions.some(o => o.value.toLowerCase() === v.toLowerCase())) ui.settings.lastCustomAccent = v;
        ui.settings.accents = { ...ui.settings.accents, [ui.settings.theme]: v };
        save();
    }
    $effect(() => {
        if (ui.page !== 'settings') {
            return;
        }
        untrack(() => { void checkSettingsRev(); });
    });
</script>

{#snippet tabsInfo()}
    <InfoButton label="Settings tabs" text={"AhaSwarm is this frontend's own preferences, kept in this browser and saved with the account.\nUser Settings are per-account SwarmUI settings saved on the server.\nServer Settings are the server-wide SwarmUI config; changing them affects everyone."} />
{/snippet}
{#snippet hideToggle()}
    <div><Toggle size="sm" label="Hide classic only settings" title="Hide SwarmUI settings that only affect the classic UI" bind:checked={hideClassicOnly} /></div>
{/snippet}

<div class="aha-page">
    <div class="settings-tabs">
        <Tabs {tabs} value={mode === 'aha' ? 'aha' : swarmTab} onchange={(id: string) => ui.setSub('settings', id)} label="Settings sections" />
        {#if !ui.mobile}
            {@render tabsInfo()}
            {#if mode === 'swarm'}<Toggle size="sm" label="Hide classic only settings" title="Hide SwarmUI settings that only affect the classic UI" bind:checked={hideClassicOnly} />{/if}
        {/if}
    </div>
    <div class="aha-body aha-secs">
    {#if mode === 'swarm'}
        <div class="swarm">
            {#if swarmTab === 'server' && canServer}
                {#key 'server'}<SettingsTree searchEnd={ui.mobile ? tabsInfo : undefined} belowSearch={ui.mobile ? hideToggle : undefined} label="Server settings" hide={hideClassicOnly ? UNUSED_SERVER_SETTINGS : undefined} load={async () => (await api.listServerSettings()).settings} save={hasPermission('edit_server_settings') ? (a: Record<string, any>) => api.changeServerSettings(a) : undefined} />{/key}
            {:else}
                {#key 'user'}<SettingsTree searchEnd={ui.mobile ? tabsInfo : undefined} belowSearch={ui.mobile ? hideToggle : undefined} label="User settings" data={userSettings.tree} hide={hideClassicOnly ? UNUSED_SWARM_SETTINGS : undefined} save={hasPermission('edit_user_settings') ? async (a: Record<string, any>) => { await api.changeUserSettings(a); await userSettings.load().catch(() => {}); await noteSettingsSaved(); } : undefined} />{/key}
            {/if}
        </div>
    {:else}
    {#if ui.mobile}
        <div class="search-row">
            <SettingsSearch scope={search} label="Search AhaSwarm settings" />
            {@render tabsInfo()}
        </div>
    {:else}
        <SettingsSearch scope={search} label="Search AhaSwarm settings" />
    {/if}
    {#if search.active && !search.count}<EmptyState icon={LSearchX} title="No matching settings" message="Nothing in AhaSwarm settings matches “{search.query.trim()}”." />{/if}
    <Grid cols={3} min="340px" balance label="AhaSwarm settings">
    <SearchGroup title="Interface">{#snippet children(searching)}
    <ParamGroup title="Interface" icon={LSettings} open={true}>
        <div class="form">
            <SearchItem text={THEME_SEARCH}><div class="w"><Dropdown label="Theme" options={THEME_OPTIONS} bind:value={ui.settings.theme} onchange={save} /></div></SearchItem>
            <SearchItem text="Accent colour color primary highlight swatch custom"><Field label="Accent colour"><ColorSwatches label="Accent colour" options={accentOptions} recent={ui.settings.lastCustomAccent} value={ui.settings.accents[ui.settings.theme] ?? ''} onchange={setAccentChoice} /></Field></SearchItem>
            <SearchItem text="High contrast borders accessibility theme auto system forced colors"><Field label="High contrast"><SegmentedControl label="High contrast" value={ui.settings.contrast} onchange={(v: string) => { ui.settings.contrast = v as ContrastMode; save(); }} options={CONTRAST_OPTIONS} /></Field></SearchItem>
            <SearchItem text="Reduce motion animations transitions accessibility auto system"><Field label="Reduce motion"><SegmentedControl label="Reduce motion" value={ui.settings.motion} onchange={(v: string) => { ui.settings.motion = v as MotionMode; save(); }} options={CONTRAST_OPTIONS} /></Field></SearchItem>
            <SearchItem text="Hide Classic UI button navbar top bar link"><span class="depth-toggle"><Toggle label="Hide the Classic UI button" bind:checked={ui.settings.hideClassicButton} onchange={save} /><InfoButton label="Hide the Classic UI button" text="Hides the Classic UI button in the AhaSwarm navbar. It doesn't hide the “AhaSwarm ↗” button in SwarmUI's original frontend." /></span></SearchItem>
            <SearchItem text="Hide title in the navbar brand name AhaSwarm top bar"><Toggle label="Hide the title in the navbar" bind:checked={ui.settings.hideTitle} onchange={save} /></SearchItem>
            <SearchItem text="Hide folder depth History Models browser levels"><span class="depth-toggle"><Toggle label="Hide folder depth" bind:checked={ui.settings.hideFolderDepth} onchange={save} /><InfoButton label="Hide folder depth" text="How many folder levels deep the browser lists items from the selected folder. When this is on, the depth control is hidden and the maximum depth is used." /></span></SearchItem>
            <SearchItem text="Image actions buttons menu toggle show hide {IMAGE_ACTIONS.map(a => a.label).join(' ')}"><div class="w act-menu"><Field label="Image actions"><Menu items={imageActionItems} label="Image actions" stayOpen>{#snippet trigger(p)}<button {...p} type="button" class="ctl w-full min-w-0 justify-between"><span class="min-w-0 truncate">{#each imageActionSummary as part}<span class:text-ink-3={part.dim}>{part.text}</span>{/each}</span><Icon icon={LChevronDown} class="text-ink-3" /></button>{/snippet}</Menu></Field></div></SearchItem>
            <SearchItem text="Browser card and thumbnail images fit fill contain cover"><div class="w"><Dropdown label="Browser card and thumbnail images" options={[{ value: 'contain', label: 'Fit (contain)' }, { value: 'cover', label: 'Fill (cover)' }]} bind:value={ui.settings.browserFit} onchange={save} /></div></SearchItem>
            <SearchItem text="Current image fit fill contain cover"><div class="w"><Dropdown label="Current image fit" options={[{ value: 'contain', label: 'Fit (contain)' }, { value: 'cover', label: 'Fill (cover)' }]} bind:value={ui.settings.imageFit} onchange={save} /></div></SearchItem>
            <SearchItem text="Current image buttons actions position overlay above metadata"><div class="w"><Dropdown label="Current image buttons" options={[{ value: 'overlay', label: 'On the image' }, { value: 'above-metadata', label: 'Above the metadata' }]} bind:value={ui.settings.imageActions} onchange={save} /></div></SearchItem>
            <SearchItem text="Models without a preview image placeholder icon swarm"><div class="w"><Dropdown label="Models without a preview image" options={[{ value: 'icon', label: 'Icon' }, { value: 'swarm', label: 'Swarm image' }]} bind:value={ui.settings.modelPlaceholder} onchange={save} /></div></SearchItem>
        </div>
    </ParamGroup>
    {/snippet}</SearchGroup>
    <SearchGroup title="Behavior">{#snippet children(searching)}
    <ParamGroup title="Behavior" icon={LListOrdered} open={true}>
        <div class="form">
            <SearchItem text="Ctrl+Enter in the prompt generates keyboard shortcut"><span class="depth-toggle"><Toggle label="Ctrl+Enter in the prompt generates" bind:checked={ui.settings.ctrlEnterGenerates} onchange={save} /><InfoButton label="Ctrl+Enter in the prompt generates" text="Pressing Ctrl+Enter (Cmd+Enter on Mac) in the prompt starts a generation. Shift+Enter adds a new line." /></span></SearchItem>
            <SearchItem text="Show prompt token count CLIP tokenizer chunk size negative prompt requests"><span class="depth-toggle"><Toggle label="Show prompt token count" bind:checked={ui.settings.showPromptTokens} onchange={save} /><InfoButton label="Show prompt token count" text="Shows the CLIP token count and chunk size in the Generate prompt boxes. Turning this off stops token count requests." /></span></SearchItem>
            <SearchItem text="Keep tab from being suspended freeze discard background generation Memory Saver"><span class="depth-toggle"><Toggle label="Keep this tab from being suspended" bind:checked={ui.settings.keepTabAwake} onchange={save} /><InfoButton label="Keep this tab from being suspended" text="Helps Chrome keep this tab running in the background so generations can keep updating. May use more battery, and Safari on iOS can still suspend it." /></span></SearchItem>
            <SearchItem text="Prompt box auto-resize negative prompt height lines fixed off"><div class="w"><Slider label="Prompt box auto-resize" min={0} max={16} step={1} defaultValue={6} bind:value={ui.settings.promptResize} valueText={ui.settings.promptResize === 0 ? 'Off' : undefined} onchange={savePromptResize}>{#snippet trailing()}<InfoButton label="Prompt box auto-resize" text="The prompt and negative prompt grow to fit, up to this many lines. Set to 0 to turn off auto-resize. Recommended: 12 lines at most." />{/snippet}</Slider></div></SearchItem>
            <SearchItem text="Image Editor disables refiner segment both none edit active generate"><div class="w"><Dropdown label="Image Editor disables" options={[{ value: 'none', label: 'None' }, { value: 'refiner', label: 'Refiner (skips Refine / Upscale)' }, { value: 'segment', label: 'Segment (skips prompt segments)' }, { value: 'both', label: 'Both (Refiner + Segment)' }]} bind:value={ui.settings.editorDisable} onchange={save} /></div></SearchItem>
            <SearchItem text="Queue client side server side generation queue cancel single gen"><div class="w">{#key queueKey}<Dropdown label="Queue" options={[{ value: 'client', label: 'Client-side (managed in browser)' }, { value: 'server', label: 'Server-side (managed by server)' }]} value={ui.settings.queueMode} onchange={setQueueMode} />{/key}</div></SearchItem>
        </div>
    </ParamGroup>
    {/snippet}</SearchGroup>
    <SearchGroup title="Parameters">{#snippet children(searching)}
    <ParamGroup title="Parameters" icon={LSliders} open={searching}>
        <div class="aha-acts ui-dense">
            <SearchItem text="Reset all parameters defaults"><Button variant="danger" icon={LRotate} onclick={async () => { if (await ui.ask('Reset all parameters?', 'Every parameter goes back to its default value.', { confirmLabel: 'Reset' })) { presetState.resetParams(); } }}>Reset all parameters</Button></SearchItem>
            <SearchItem text="Reload parameter list from server refresh"><Button icon={LRefresh} onclick={async () => { await paramState.load(); }}>Reload parameter list from server</Button></SearchItem>
        </div>
    </ParamGroup>
    {/snippet}</SearchGroup>
    <SearchGroup title="Account">{#snippet children(searching)}
    <ParamGroup title="Account" icon={LUser} open={true}>
        <div class="form">
            <SearchItem text="Signed in as user account {session?.user_id ?? ''}"><KeyValueList dense label="Account" items={[{ key: 'Signed in as', value: session?.user_id ?? '?' }]} /></SearchItem>
            {#if session?.user_id !== 'local'}
            <SearchItem text="Change password account login"><div class="aha-acts ui-dense"><Button icon={LKey} onclick={showPassword}>Change password</Button></div></SearchItem>
            {/if}
            <SearchItem text="Open Swarm settings user server"><div class="aha-acts ui-dense"><Button icon={LCloud} onclick={() => ui.setSub('settings', 'user')}>Open Swarm settings</Button></div></SearchItem>
        </div>
    </ParamGroup>
    {/snippet}</SearchGroup>
    <SearchGroup title="About">{#snippet children(searching)}
    <ParamGroup title="About" icon={LInfo} open={true}>
        <SearchItem text="AhaSwarm about frontend SwarmUI">
            <div class="about">
                <img class="logo" src="./icon.svg" alt="" width="36" height="36" />
                <div class="brand">
                    <span class="name">AhaSwarm</span>
                    <span class="sub">A cleaner, smoother frontend for SwarmUI.</span>
                </div>
            </div>
        </SearchItem>
        <div class="form">
            <SearchItem text="AhaSwarm SwarmUI version commit">
                <AboutVersions swarmVersion={session?.version ?? '?'} />
            </SearchItem>
            {#if !pwa.installed && pwa.prompt}
                <SearchItem text="Install app PWA home screen desktop mobile">
                    <div class="aha-acts ui-dense"><Button icon={LDownload} onclick={install}>Install AhaSwarm as a PWA</Button></div>
                </SearchItem>
            {:else if !pwa.installed}
                <SearchItem text="Install app PWA browser menu home screen">
                    <p class="hint">Add AhaSwarm to your home screen from your browser's menu.</p>
                </SearchItem>
            {/if}
            <SearchItem text="Source code report bug issue GitHub SwarmUI links">
                <div class="aha-acts ui-dense">
                    <a class="ctl" href={SOURCE_URL} target="_blank" rel="noopener noreferrer"><Icon icon={LExternalLink} />Source</a>
                    <a class="ctl" href={ISSUE_URL} target="_blank" rel="noopener noreferrer"><Icon icon={LBug} />Report an issue</a>
                </div>
            </SearchItem>
        </div>
    </ParamGroup>
    {/snippet}</SearchGroup>
    </Grid>
    {/if}
    </div>
</div>

<Modal bind:open={pwOpen} title="Change password" size="sm">
    <div class="aha-form ui-dense">
        <p class="aha-muted">If you never had a password before, leave the old password blank.</p>
        <FormRow label="Old password"><TextInput aria-label="Old password" type="password" autocomplete="current-password" bind:value={pwOld} /></FormRow>
        <FormRow label="New password"><TextInput aria-label="New password" type="password" autocomplete="new-password" bind:value={pw1} /></FormRow>
        <FormRow label="Confirm new password"><TextInput aria-label="Confirm new password" type="password" autocomplete="new-password" bind:value={pw2} invalid={!!pw2 && pw1 !== pw2} /></FormRow>
        {#if pwProblem}<p class="aha-muted">{pwProblem}</p>{/if}
    </div>
    {#snippet footer()}
        <Button onclick={() => (pwOpen = false)}>Cancel</Button>
        <Button variant="primary" icon={LKey} disabled={!pw1 || !!pwProblem || pwBusy} onclick={submitPassword}>Change password</Button>
    {/snippet}
</Modal>

<style>
    .form { display: flex; flex-direction: column; gap: var(--space-2); }
    .w { max-width: 360px; }
    .act-menu :global(span.inline-flex) { width: 100%; }
    .about { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
    .depth-toggle { display: inline-flex; align-items: center; gap: var(--space-1); }
    .search-row { display: flex; align-items: center; gap: var(--space-1); }
    .search-row > :global(:first-child) { flex: 1; min-width: 0; }
    .settings-tabs { display: flex; align-items: center; gap: var(--space-1); min-width: 0; }
    .settings-tabs > :first-child { flex: 1; min-width: 0; }
    .logo { flex: none; width: 36px; height: 36px; }
    .brand { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .name { font-size: var(--text-body); font-weight: 600; color: var(--color-ink); }
    .sub { font-size: var(--text-small); color: var(--color-ink-3); }
    .hint { margin: 0; font-size: var(--text-small); color: var(--color-ink-3); }
</style>
