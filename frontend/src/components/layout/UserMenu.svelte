<script lang="ts">
    import { untrack } from 'svelte';
    import LUser from '@lucide/svelte/icons/user';
    import LLogOut from '@lucide/svelte/icons/log-out';
    import LKey from '@lucide/svelte/icons/key-round';
    import { api, hasPermission } from '../../lib/api/swarm';
    import { getSessionInfo, onSession } from '../../lib/api/client';
    import { classicDoc } from '../../lib/api/classicPage';
    import { ui } from '../../lib/state/ui.svelte';
    import LSave from '@lucide/svelte/icons/save';
    import LTrash from '@lucide/svelte/icons/trash-2';
    import { Button, IconButton, ParamGroup, Popover, TextInput, Tooltip, safeUrl } from '../ui';

    let { open = $bindable(false) }: { open?: boolean } = $props();
    let sessionTick = $state(0);
    onSession(() => sessionTick++);
    const session = $derived.by(() => { void sessionTick; return getSessionInfo(); });
    const user = $derived(session?.user_id ?? '');
    const loggedIn = $derived(!!user && user !== 'local');
    const canReadKeys = $derived.by(() => { void sessionTick; return hasPermission('read_user_settings'); });
    const canEditKeys = $derived.by(() => { void sessionTick; return hasPermission('edit_user_settings'); });
    let keys = $state<{ type: string; title: string; link: string; status: string; input: string; busy: boolean }[]>([
        { type: 'civitai_api', title: 'Civitai', link: 'https://civitai.com/user/account', status: '…', input: '', busy: false },
        { type: 'huggingface_api', title: 'Hugging Face', link: 'https://huggingface.co/settings/tokens', status: '…', input: '', busy: false },
    ]);
    let loaded = false;
    async function load() {
        if (!loaded) {
            loaded = true;
            try {
                const rows = [...(await classicDoc()).querySelectorAll('#api_keys_table tr[data-key]')];
                for (const r of rows) {
                    const type = r.getAttribute('data-key') ?? '';
                    if (type && !keys.some(k => k.type === type)) keys.push({ type, title: r.querySelector('b')?.textContent?.trim() || type, link: r.querySelector('a')?.getAttribute('href') ?? '', status: '…', input: '', busy: false });
                }
            } catch {}
        }
        if (canReadKeys) for (const k of keys) api.getAPIKeyStatus(k.type).then(r => (k.status = r.status), () => (k.status = 'unknown'));
    }
    $effect(() => { if (open && canReadKeys) untrack(load); });
    $effect(() => { if (!ui.mobile) open = false; });
    $effect(() => { ui.page; open = false; });
    const isSet = (s: string) => s.startsWith('last updated');

    async function saveKey(k: (typeof keys)[number]) {
        const v = k.input.trim();
        if (!v) return;
        k.busy = true;
        try { await api.setAPIKey(k.type, v); k.input = ''; ui.toast(`${k.title} key saved.`, 'success'); k.status = (await api.getAPIKeyStatus(k.type)).status; }
        catch (e) { ui.error(e); }
        k.busy = false;
    }
    async function clearKey(k: (typeof keys)[number]) {
        open = false;
        if (!(await ui.ask(`Remove the ${k.title} API key?`, `Features that use ${k.title} (model downloads, metadata lookups) stop working until you add a key again.`, { confirmLabel: 'Remove' }))) return;
        try { await api.setAPIKey(k.type, 'none'); ui.toast(`${k.title} key removed.`, 'success'); k.status = (await api.getAPIKeyStatus(k.type)).status; }
        catch (e) { ui.error(e); }
    }
    async function logout() {
        open = false;
        if (!(await ui.ask('Sign out?', 'This will close all current sessions originating from this browser.', { confirmLabel: 'Sign out' }))) return;
        try { await api.logout(); } catch {}
        location.reload();
    }
</script>

{#snippet keyRow(k: (typeof keys)[number])}
    <div class="key">
        <div class="khead">
            <span class="kname">{#if safeUrl(k.link)}<a href={safeUrl(k.link)} target="_blank" rel="noreferrer noopener">{k.title}</a>{:else}{k.title}{/if}</span>
            <span class="kstat" class:set={isSet(k.status)}>{isSet(k.status) ? `Set on ${k.status.replace('last updated ', '')}` : k.status === 'not set' ? 'Not set' : k.status}</span>
        </div>
        {#if canEditKeys}
        <div class="krow">
            <TextInput class="key-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="{k.title} API key" placeholder={isSet(k.status) ? 'Replace key…' : `${k.title} API key`} bind:value={k.input}
                onkeydown={(e: KeyboardEvent) => { if (e.key === 'Enter') saveKey(k); }} />
            <Tooltip text="Save {k.title} key"><IconButton title="" variant="primary" icon={LSave} label="Save {k.title} key" disabled={!k.input.trim() || k.busy} onclick={() => saveKey(k)} /></Tooltip>
            <Tooltip text={isSet(k.status) ? `Remove ${k.title} key` : 'No key to remove'}><IconButton title="" variant="danger" icon={LTrash} label="Remove {k.title} key" disabled={!isSet(k.status)} onclick={() => clearKey(k)} /></Tooltip>
        </div>
        {/if}
    </div>
{/snippet}

{#snippet menu()}
    <div class="menu ui-dense">
        {#if loggedIn}
            <Button variant="danger" icon={LLogOut} onclick={logout}>Sign out</Button>
        {/if}
        {#if canReadKeys}
            <h4><LKey size={12} aria-hidden="true" /> API keys</h4>
            <p class="muted">Keys for remote services. Saved keys are never shown again; replace or remove them here.</p>
            {#if ui.mobile && keys.length > 2}
                {#each keys.slice(0, 2) as k (k.type)}{@render keyRow(k)}{/each}
                <ParamGroup title="More keys" open={false}>
                    {#each keys.slice(2) as k (k.type)}{@render keyRow(k)}{/each}
                </ParamGroup>
            {:else}
                {#each keys as k (k.type)}{@render keyRow(k)}{/each}
            {/if}
        {/if}
    </div>
{/snippet}

<Popover bind:open title={loggedIn ? `Signed in as ${user}` : 'Credentials'} label={loggedIn ? 'Account' : 'Credentials'} class="as-modal" compact={ui.mobile} pin={ui.mobile ? 'top' : undefined} pinHeight={ui.mobile ? 'auto' : undefined}>
    {#snippet trigger(p)}<Button {...p} variant="ghost" icon={loggedIn ? LUser : LKey} class="user-btn" aria-label={ui.mobile ? (loggedIn ? 'Account' : 'Credentials') : undefined}><span class="uname">{loggedIn ? user : 'Credentials'}</span></Button>{/snippet}
    {@render menu()}
</Popover>

<style>
    .menu { display: flex; flex-direction: column; gap: var(--space-1); width: 300px; max-width: 100%; }
    .menu > :global(.ctl) { align-self: flex-start; }
    h4 { margin: var(--space-2) 0 0; display: flex; align-items: center; gap: 4px; font-size: var(--text-small, 12px); font-weight: 400; color: var(--color-ink-3); text-transform: uppercase; }
    .muted { margin: 0; font-size: var(--text-small, 12px); color: var(--color-ink-3); line-height: 16px; }
    .key { display: flex; flex-direction: column; gap: 2px; padding: var(--space-1) 0; }
    .khead { display: flex; align-items: baseline; gap: var(--space-2); }
    .kname { font-weight: 600; }
    .kname a { color: var(--color-ink); }
    .kname a:hover { text-decoration: underline; }
    .kstat { margin-left: auto; font-size: var(--text-small, 12px); color: var(--color-ink-3); }
    .kstat.set { color: var(--color-ink-2); }
    .krow { display: flex; gap: var(--space-1); }
    .krow > :global(:first-child) { flex: 1; min-width: 0; }
    .krow > :global(.key-input) { --color-field: var(--color-bg); }
    .uname { max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    :global(:where(:root[data-mobile])) .menu { width: auto; gap: 2px; }
    :global(:where(:root[data-mobile])) .uname { display: none; }
    :global(:where(:root[data-mobile])) .muted { display: none; }
    :global(:where(:root[data-mobile])) h4 { margin: 2px 0 0; }
    :global(:where(:root[data-mobile])) .key { flex-direction: column; align-items: stretch; gap: 2px; padding: 2px 0; }
    :global(:where(:root[data-mobile])) .khead { width: 100%; }
    :global(:where(:root[data-mobile])) .krow { width: 100%; }
    :global(:where(:root[data-mobile])) .krow > :global(:first-child) { flex: 1 1 0; width: 0; min-width: 0; }
    :global(:where(:root[data-mobile])) .krow > :global(:not(:first-child)) { flex: none; }
    :global(:where(:root[data-mobile])) .menu :global(.ui-group .body) { padding-inline: 0; }
</style>
