import { api } from '../api/swarm';
import type { CurrentStatus, GenWSMessage } from '../api/types';
import { resolveUrl, type WSHandle } from '../api/client';
import { paramState } from './params.svelte';
import { checkSwarmUpdates } from '../swarmUpdate';
import { checkAppVersion } from '../pwa.svelte';
import { ui } from './ui.svelte';
import { presetState } from './presets.svelte';
import { userSettings } from './usersettings.svelte';
import { batchSettings } from './batch.svelte';
import { parseMetadata } from '../util/metadata';

export interface OutputImage {
    src: string;
    metadata: string | null;
    batch: string;
    jobId: number;
    time: number;
    // output Intermediate Images: a stage before the final image (eg before the refiner)
    intermediate?: boolean;
    // the mini grid of all images, sent after a multi-image generation
    grid?: boolean;
    set?: string;
    ratio?: string;
}

function imageSetKey(jobId: number, batchIndex: number, src: string, metadata: string | null): string {
    const p = batchIndex === -1 ? null : parseMetadata(metadata)?.params;
    if (p?.seed == null) {
        return `${jobId}|${src}`;
    }
    return `${jobId}|${p.seed}|${p.variationseed ?? ''}`;
}
function imageSets(outputs: OutputImage[]): OutputImage[][] {
    const sets = new Map<string, OutputImage[]>();
    for (const o of outputs) {
        const k = o.set ?? `${o.jobId}|${o.src}`;
        const list = sets.get(k);
        if (list) {
            list.push(o);
        }
        else {
            sets.set(k, [o]);
        }
    }
    // the final image leads its set even when a later stage (eg a second intermediate) arrived after it
    return [...sets.values()].map(s => (s.length > 1 ? [...s.filter(o => !o.intermediate), ...s.filter(o => o.intermediate)] : s));
}

const MAX_DATA_OUTPUTS = 30;
function capOutputs(list: OutputImage[]): OutputImage[] {
    let data = 0;
    const kept = list.filter(o => !o.src.startsWith('data:') || ++data <= MAX_DATA_OUTPUTS);
    // classic user setting MaxBatchRetain
    const max = Math.max(1, parseInt(`${userSettings.get('ui.maxbatchretain', 10000)}`) || 10000);
    return kept.length > max ? kept.slice(0, max) : kept;
}

function requestedRatio(input: Record<string, unknown>): string | undefined {
    const w = Number(input['width']), h = Number(input['height']);
    return w > 0 && h > 0 ? `${w} / ${h}` : undefined;
}

const outputKind = (batchIndex: string | number, metadata: string | null) => {
    const i = Number(batchIndex);
    return { grid: i === -1, intermediate: i <= -10 || !!parseMetadata(metadata)?.extra['intermediate'] };
};

function applyJobMetadata(job: Job, raw: string | null | undefined): void {
    if (!raw) return;
    const parsed = parseMetadata(raw);
    if (!parsed) return;
    job.metadata = raw;
    const seed = parsed.params?.seed;
    if (seed != null && `${seed}` !== '' && `${seed}` !== '-1') job.seed = `${seed}`;
}

export interface Slot {
    key: string;
    index: number;
    overall: number;
    current: number;
    preview: string | null;
    done: boolean;
}

export interface Job {
    id: number;
    images: number;
    prompt: string;
    started: number;
    state: 'running' | 'done' | 'error' | 'interrupted';
    slots: Record<string, Slot>;
    // requested width / height as a CSS aspect ratio (placeholders and previews take it before an image exists)
    ratio?: string;
    key?: string;
    seedKey: string;
    // snapshot of the request, for the queue info popover
    input?: Record<string, any>;
    // resolved seed from server metadata (gen_progress.metadata, then the image)
    seed?: string;
    // raw server metadata for the running gen (classic gen_progress.metadata)
    metadata?: string | null;
    // saved intermediate outputs (batch_index <= -10 or extra.intermediate), not live previews
    intermediates: number;
    error?: string;
    handle?: WSHandle;
    // held on the client until the job before it ends, so cancelling it never reaches the server
    connect?: (onMessage: (m: GenWSMessage) => void) => WSHandle;
    preview?: boolean;
}

let jobCounter = 0;
const completionPlayed = new WeakSet<Job>();

function quietWhenInterrupted(interrupted: boolean): boolean {
    return interrupted && `${userSettings.get('ui.removeinterruptedgens', false)}` !== 'true';
}

// classic playCompletionAudio; interrupted gens stay quiet unless ui.removeinterruptedgens
export function playCompletionSound(interrupted = false): void {
    if (quietWhenInterrupted(interrupted)) {
        return;
    }
    const file = `${userSettings.get('audio.completionsound', '') ?? ''}`;
    if (!file) {
        return;
    }
    const audio = new Audio(resolveUrl(`/Audio/${file}`));
    const vol = parseFloat(`${userSettings.get('audio.volume', 0.5)}`);
    audio.volume = Math.min(1, Math.max(0, Number.isFinite(vol) ? vol : 0.5)); // outside 0..1 throws
    void audio.play().catch(() => {});
}

function noteJobCompletion(job: Job): void {
    if (completionPlayed.has(job) || quietWhenInterrupted(job.state === 'interrupted')) {
        return;
    }
    completionPlayed.add(job);
    playCompletionSound();
}

class GenState {
    jobs = $state<Job[]>([]);
    // newest first
    outputs = $state.raw<OutputImage[]>([]);
    #current = $state.raw<OutputImage | null>(null); // swapped whole, never mutated
    get current(): OutputImage | null {
        return this.#current;
    }
    set current(v: OutputImage | null) {
        this.#current = v;
        this.previewPick = null; // choosing an image leaves a picked preview
    }
    livePreview = $state<string | null>(null);
    // batch preview picked into the current image, until its final image arrives
    previewPick = $state.raw<{ jobId: number; index: number } | null>(null);
    pickedPreview = $derived.by(() => {
        const p = this.previewPick;
        if (!p) return null;
        const job = this.jobs.find(j => j.id === p.jobId);
        const slot = job?.slots[`${p.jobId}-${p.index}`];
        if (!job || job.state !== 'running' || !slot || slot.done) return null;
        return { src: slot.preview, ratio: job.ratio };
    });
    status = $state<CurrentStatus | null>(null);
    statusError = $state<string | null>(null);
    updating = $state(false);
    private updateTimer: number | undefined;
    forever = $state(false);
    private timer: number | undefined;
    private pollMs = 0;
    private statusKey = '';
    private foreverTimer: number | undefined;
    private lastForeverParams: string | null = null;

    running = $derived(this.jobs.filter(j => j.state === 'running'));
    batchGroups = $derived.by(() => {
        if (!batchSettings.values.separateBatches) {
            return [{ jobId: 0, sets: imageSets(this.outputs) }];
        }
        const groups = new Map<number, OutputImage[]>();
        for (const o of this.outputs) {
            if (!groups.has(o.jobId)) {
                groups.set(o.jobId, []);
            }
            groups.get(o.jobId)!.push(o);
        }
        return [...groups].map(([jobId, outputs]) => ({ jobId, sets: imageSets(outputs) }));
    });
    ordered = $derived(this.batchGroups.flatMap(g => g.sets.flat()));
    progress = $derived.by(() => {
        const slots = this.running.flatMap(j => Object.values(j.slots)).filter(s => !s.done);
        if (!slots.length) {
            return null;
        }
        const overall = slots.reduce((a, s) => a + s.overall, 0) / slots.length;
        const current = slots.reduce((a, s) => a + s.current, 0) / slots.length;
        return { overall, current, count: slots.length };
    });

    // a disconnect in this window after Update and Restart is treated as an update
    expectUpdate(ms = 30_000): void {
        this.updating = true;
        clearTimeout(this.updateTimer);
        this.updateTimer = window.setTimeout(() => {
            this.updating = false;
            this.updateTimer = undefined;
        }, ms);
    }

    private clearUpdating(): void {
        clearTimeout(this.updateTimer);
        this.updateTimer = undefined;
        this.updating = false;
    }

    startStatusPolling(): void {
        let polling = false;
        let failMs = 0;
        let backendKey = '';
        const tick = async () => {
            // one at a time: a stalled poll every 2s fills the browser's per-host connection pool
            if (document.hidden || polling) {
                return;
            }
            polling = true;
            try {
                const st = await api.getCurrentStatus();
                this.applyStatus(st);
                const b = st.backend_status;
                const key = `${b?.status ?? ''}|${b?.any_loading ?? ''}|${(st.supported_features ?? []).join(',')}`;
                if (this.statusError || (backendKey && key !== backendKey)) {
                    void checkSwarmUpdates(true);
                    void checkAppVersion(undefined, true);
                }
                backendKey = key;
                this.statusError = null;
                this.clearUpdating();
                failMs = 0;
            }
            catch (e) {
                this.statusError = e instanceof Error ? e.message : String(e);
                if (this.pollMs) {
                    // 2s, 4s, 8s, then 10s while down
                    failMs = failMs ? Math.min(failMs * 2, 10_000) : 2000;
                    this.schedulePoll(failMs);
                }
            }
            finally {
                polling = false;
            }
        };
        tick();
        this.schedulePoll(2000);
        this.pollTick = tick;
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                tick();
            }
        });
        window.addEventListener('online', () => tick());
    }

    private pollTick: (() => void) | null = null;

    refreshStatus(): void {
        this.pollTick?.();
    }

    // classic reviseStatusBar: poll every 2s while the status bar has something to say, otherwise every 60s
    private schedulePoll(ms: number): void {
        if (ms === this.pollMs) {
            return;
        }
        this.pollMs = ms;
        clearInterval(this.timer);
        this.timer = window.setInterval(() => this.pollTick?.(), ms);
    }

    applyStatus(st: Partial<CurrentStatus>): void {
        if (!st) {
            return;
        }
        const next = { ...(this.status ?? {} as CurrentStatus), ...st } as CurrentStatus;
        const key = JSON.stringify(next);
        const changed = key !== this.statusKey;
        if (changed) {
            this.statusKey = key;
            this.status = next;
        }
        if (this.pollMs) {
            const g = next.status, b = next.backend_status;
            const working = !!(g && (g.waiting_gens || g.live_gens || g.loading_models || g.waiting_backends)) || this.running.length > 0;
            // 2s while generating or the status bar has a class; 5s when idle so a disconnect isn't a minute late
            this.schedulePoll(working || !!(b as any)?.class ? 2000 : 5000);
        }
        if (st.supported_features && JSON.stringify(st.supported_features) !== JSON.stringify(paramState.serverFeatures)) {
            paramState.syncServerFeatures(st.supported_features);
        }
    }

    async generate(overrides: Record<string, any> = {}, withPresets = true, post?: (input: Record<string, any>) => void): Promise<void> {
        if (!paramState.loaded) {
            ui.toast('Parameters are still loading.', 'warning');
            return;
        }
        const input = paramState.buildInput(overrides);
        if (withPresets && presetState.current.length) {
            input['presets'] = [...presetState.current]; // classic getGenInput: server applies the current preset stack
        }
        post?.(input); // classic postCollectRun
        if (!(await ui.confirmHighRes(input))) {
            return;
        }
        if (!input['model']) {
            ui.toast('Pick a model first (Models tab or the model selector).', 'warning');
            return;
        }
        this.startJob(input, (on) => api.generateWS(input, on), !!overrides['_preview']);
    }

    currentInput(): Record<string, any> {
        const input = paramState.buildInput();
        if (presetState.current.length) {
            input['presets'] = [...presetState.current];
        }
        return input;
    }

    stream(baseParams: Record<string, any>, connect: (onMessage: (m: GenWSMessage) => void) => WSHandle): void {
        if (!paramState.loaded) {
            ui.toast('Parameters are still loading.', 'warning');
            return;
        }
        if (!baseParams['model']) {
            ui.toast('Pick a model first (Models tab or the model selector).', 'warning');
            return;
        }
        this.startJob({ ...baseParams }, connect, false);
    }

    private startJob(input: Record<string, any>, connect: (onMessage: (m: GenWSMessage) => void) => WSHandle, isPreview: boolean): void {
        if (batchSettings.values.autoClear && !isPreview) {
            this.outputs = []; // classic resetBatchIfNeeded
        }
        const images = Math.max(1, Number(input['images'] ?? 1));
        input['images'] = images;
        const id = ++jobCounter;
        const seed = input['seed'];
        const job: Job = {
            id,
            images,
            prompt: `${input['prompt'] ?? ''}`,
            started: Date.now(),
            state: 'running',
            slots: {},
            ratio: requestedRatio(input),
            key: JSON.stringify(Object.entries(input).filter(([k]) => k !== 'seed').sort(([a], [b]) => a.localeCompare(b))),
            seedKey: `${Number(seed) === -1 ? `random-${id}` : (seed ?? '')}|${input['variationseed'] ?? ''}`,
            input: { ...input },
            seed: '',
            metadata: null,
            intermediates: 0,
        };
        this.jobs.unshift(job);
        this.schedulePoll(2000);
        this.refreshStatus();
        const live = this.jobs[0];
        live.connect = connect;
        live.preview = isPreview;
        this.pump();
    }

    // one job on the server at a time: the next held job starts when the one before it ends or is cancelled
    private interrupting = false;

    private pump(): void {
        if (this.interrupting) {
            return;
        }
        const waiting = this.jobs.filter(j => j.state === 'running' && j.connect);
        if (ui.settings.queueMode === 'server') {
            // server-side queue: every gen goes to the server at once, as before
            for (const j of [...waiting].reverse()) {
                this.launch(j);
            }
            return;
        }
        if (this.running.some(j => j.handle)) {
            return;
        }
        const next = waiting[waiting.length - 1];
        if (next) {
            this.launch(next);
        }
    }

    private launch(live: Job): void {
        const connect = live.connect!;
        live.connect = undefined;
        const images = live.images;
        const slot = (bi: string): Slot => {
            const key = `${live.id}-${bi}`;
            if (!live.slots[key]) {
                live.slots[key] = { key, index: Number(bi), overall: 0, current: 0, preview: null, done: false };
            }
            return live.slots[key];
        };
        for (let i = 0; i < images; i++) {
            slot(`${i}`);
        }
        live.handle = connect((m: GenWSMessage) => {
            if (m.socket_intention === 'close') {
                noteJobCompletion(live); // classic internalHandleData on socket_intention close
            }
            if (m.status || m.backend_status || m.supported_features) {
                this.applyStatus(m as CurrentStatus);
            }
            if (m.gen_progress) {
                const s = slot(`${m.gen_progress.batch_index}`);
                s.overall = m.gen_progress.overall_percent ?? s.overall;
                s.current = m.gen_progress.current_percent ?? s.current;
                applyJobMetadata(live, m.gen_progress.metadata);
                if (m.gen_progress.preview) {
                    s.preview = m.gen_progress.preview;
                    this.livePreview = m.gen_progress.preview;
                }
            }
            if (m.image) {
                if (Number(m.image.batch_index) >= 0) {
                    const s = slot(`${m.image.batch_index}`);
                    s.done = true;
                    s.preview = null;
                }
                applyJobMetadata(live, m.image.metadata);
                // A message without a path must not become the current image (it would break the image views)
                if (m.image.image) {
                    const out: OutputImage = {
                        src: m.image.image,
                        metadata: m.image.metadata,
                        batch: `${m.image.batch_index}`,
                        jobId: live.id,
                        time: Date.now(),
                        ...outputKind(m.image.batch_index, m.image.metadata),
                        set: imageSetKey(live.id, Number(m.image.batch_index), m.image.image, m.image.metadata),
                        ratio: Number(m.image.batch_index) === -1 ? undefined : live.ratio,
                    };
                    if (out.intermediate) {
                        live.intermediates++;
                    }
                    if (!live.preview) {
                        this.outputs = capOutputs([out, ...this.outputs]);
                    }
                    const pick = this.previewPick;
                    if (pick && !out.intermediate && pick.jobId === live.id && pick.index === Number(m.image.batch_index)) {
                        // the picked preview finished: show its result
                        this.previewPick = null;
                        this.current = out;
                    }
                    // classic gotImageResult: swap unless Auto Swap To Images is off and something is shown
                    else if (!pick && (live.preview || batchSettings.values.autoSwapImages || !this.current)) {
                        this.current = out;
                    }
                    this.livePreview = null;
                }
            }
            if (m.discard_indices) {
                const discard = new Set(m.discard_indices.map(String));
                this.outputs = this.outputs.filter(o => !(o.jobId === live.id && discard.has(o.batch)));
            }
        });
        live.handle.done.then(() => {
            if (live.state === 'running') {
                live.state = 'done';
            }
        }).catch((e) => {
            if (live.state === 'running') {
                live.state = 'error';
                live.error = e instanceof Error ? e.message : String(e);
                ui.error(e);
            }
        }).finally(() => {
            live.handle = undefined;
            this.pump();
            for (const s of Object.values(live.slots)) {
                s.done = true;
            }
            if (this.previewPick?.jobId === live.id) {
                this.previewPick = null; // ended without a result (interrupted or failed)
            }
            if (!this.running.length) {
                this.livePreview = null;
            }
            this.jobs = this.jobs.filter((j, i) => j.state === 'running' || i < 12);
            this.refreshStatus();
        });
    }

    setForever(on: boolean): void {
        this.forever = on;
        clearInterval(this.foreverTimer);
        this.lastForeverParams = null;
        if (!on) {
            return;
        }
        const delay = Math.max(Math.round(parseFloat(`${userSettings.get('ui.generate.generateforeverdelay', '0.1', 'generateforeverdelay')}`) * 1000) || 0, 1);
        const minQueue = Math.max(1, parseInt(`${userSettings.get('ui.generate.generateforeverqueuesize', '1', 'generateforeverqueuesize')}`) || 1);
        this.foreverTimer = window.setInterval(() => {
            if (this.running.length >= minQueue || !paramState.loaded) {
                return;
            }
            const all = paramState.buildInput();
            if (all['seed'] != -1 && all['variationseed'] != -1) {
                const key = JSON.stringify(all);
                if (key === this.lastForeverParams) {
                    return;
                }
                this.lastForeverParams = key;
            }
            this.generate();
        }, delay);
    }

    previews = $state(false);
    private previewTimer: number | undefined;
    private lastPreviewParams: string | null = null;

    async setPreviews(on: boolean): Promise<void> {
        clearInterval(this.previewTimer);
        this.lastPreviewParams = null;
        if (on && !presetState.get('Preview')) {
            const lcm = (paramState.byId['loras']?.values ?? []).find(m => m.toLowerCase().includes('sdxl_lcm'));
            if (lcm && await ui.ask('Create an LCM Preview preset?', `Generate Previews uses a preset named "Preview", which you don't have.\nYou have a LoRA named "${lcm}" - create an LCM Preview preset from it?`, { confirmLabel: 'Create', danger: false })) {
                try {
                    await api.addNewPreset('Preview', '(Auto-generated) LCM Preview Preset, used when "Generate Previews" is clicked',
                        { loras: lcm, loraweights: '1', steps: 4, cfgscale: 1, sampler: 'lcm', scheduler: 'normal' });
                    await presetState.load();
                }
                catch (e) {
                    ui.error(e);
                    return;
                }
            }
            else if (!(await ui.ask('Generate previews without a Preview preset?', 'Generate Previews works best with a preset named "Preview" (eg an LCM or Turbo setup), which you don\'t have.\nGenerate previews with your current parameters anyway?', { confirmLabel: 'Generate anyway', danger: false }))) {
                return;
            }
        }
        this.previews = on;
        if (!on) {
            return;
        }
        if (Number(paramState.values['seed']) === -1) {
            paramState.values['seed'] = 1;
            paramState.schedulePersist();
        }
        this.previewTimer = window.setInterval(() => {
            if (!this.running.length && paramState.loaded) {
                this.genOnePreview();
            }
        }, 100);
    }

    private genOnePreview(): void {
        const key = JSON.stringify(paramState.buildInput());
        if (key === this.lastPreviewParams) {
            return;
        }
        this.lastPreviewParams = key;
        const overrides: Record<string, any> = {};
        const preset = presetState.get('Preview');
        for (const [k, raw] of Object.entries(preset?.param_map ?? {})) {
            if (!paramState.byId[k]) {
                continue;
            }
            let val: any = raw;
            const cur = paramState.values[k];
            if (typeof val === 'string' && val.includes('{value}')) {
                val = val.replace('{value}', `${cur ?? ''}`);
            }
            else if ((k === 'loras' || k === 'loraweights') && cur && (!Array.isArray(cur) || cur.length)) {
                val = `${Array.isArray(cur) ? cur.join(',') : cur},${val}`;
            }
            overrides[k] = val;
        }
        overrides['_preview'] = true;
        overrides['donotsave'] = true;
        overrides['images'] = 1;
        for (const p of paramState.params) {
            if (p.do_not_preview) {
                overrides[p.id] = null;
            }
        }
        this.generate(overrides, false);
    }

    // classic gotImageResult for AddImageToHistory
    addOutput(src: string, metadata: string | null): void {
        const out: OutputImage = { src, metadata, batch: '0', jobId: -1, time: Date.now() };
        this.outputs = capOutputs([out, ...this.outputs]);
        if (batchSettings.values.autoSwapImages || !this.current) {
            this.current = out;
        }
    }

    pickPreview(jobId: number, index: number): void {
        this.previewPick = { jobId, index };
    }

    // running queue item: its first unfinished image, else the first one
    pickJobPreview(job: Job): void {
        const slots = Object.values(job.slots).filter(s => s.index >= 0).sort((a, b) => a.index - b.index);
        const slot = slots.find(s => !s.done) ?? slots[0];
        this.previewPick = { jobId: job.id, index: slot?.index ?? 0 };
    }

    setCurrent(src: string, metadata: string | null, batch = 'history'): void {
        this.previewPick = null;
        this.current = { src, metadata, batch, jobId: 0, time: Date.now() };
        this.livePreview = null;
    }

    // classic removeImageBlockFromBatch: drop from the output list, not from disk
    clearCurrent(): void {
        this.current = null;
    }

    clearFromBatch(srcs: string[]): void {
        const drop = new Set(srcs);
        if (!drop.size) {
            return;
        }
        if (this.current && drop.has(this.current.src)) {
            const ord = this.ordered;
            const i = ord.findIndex(o => o.src === this.current!.src);
            let next: OutputImage | null = null;
            for (let k = i - 1; k >= 0; k--) {
                if (!drop.has(ord[k].src)) {
                    next = ord[k];
                    break;
                }
            }
            if (!next) {
                for (let k = i + 1; k < ord.length; k++) {
                    if (!drop.has(ord[k].src)) {
                        next = ord[k];
                        break;
                    }
                }
            }
            this.current = next;
        }
        if (ui.fullView && drop.has(ui.fullView.src)) {
            ui.fullView = null;
        }
        this.outputs = this.outputs.filter(o => !drop.has(o.src));
    }

    async interruptJob(job: Job): Promise<void> {
        if (job.state !== 'running') {
            return;
        }
        if (this.running.length <= 1) {
            await this.interrupt(false);
            return;
        }
        job.state = 'interrupted';
        noteJobCompletion(job);
        job.connect = undefined;
        const launched = !!job.handle;
        job.handle?.close();
        if (launched) {
            // only this job is on the server, so interrupting the session stops just it
            this.interrupting = true;
            try {
                await api.interruptAll(false);
            }
            catch (e) {
                ui.error(e);
            }
            this.interrupting = false;
        }
        this.pump();
        this.refreshStatus();
    }

    async interrupt(allSessions = false): Promise<void> {
        this.setForever(false);
        if (this.previews) {
            this.setPreviews(false);
        }
        // mark first so a close that arrives during the request counts as interrupted
        const jobs = [...this.running];
        for (const j of jobs) {
            j.state = 'interrupted';
        }
        try {
            await api.interruptAll(allSessions);
        }
        catch (e) {
            ui.error(e);
        }
        for (const j of jobs) {
            noteJobCompletion(j);
            j.connect = undefined;
            j.handle?.close();
        }
        this.livePreview = null;
        this.refreshStatus();
    }

    clearQueueHistory(): void {
        this.jobs = this.jobs.filter(j => j.state === 'running');
    }
}

export const gen = new GenState();
