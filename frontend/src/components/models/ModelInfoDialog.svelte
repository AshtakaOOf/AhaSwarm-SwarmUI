<script lang="ts">
    import { api } from '../../lib/api/swarm';
    import type { ModelInfo } from '../../lib/api/types';
    import { isModelActive, isModelStarred, modelActionLabel, modelFoldersOf, toggleModelStar, useBrowserModel } from '../../lib/state/models';
    import ModelInfoModal from './ModelInfoModal.svelte';

    let { model: m, subtype, folders = null, onclose, onreload, onfileschanged, onsearchauthor }: {
        model: ModelInfo;
        subtype: string;
        folders?: string[] | null; // null: load the folder list ourselves
        onclose: () => void;
        onreload?: () => void;
        onfileschanged?: () => void;
        onsearchauthor?: (author: string) => void;
    } = $props();

    let ownFolders = $state<string[]>([]);
    $effect(() => {
        if (folders === null) {
            api.listModels(subtype).then(res => (ownFolders = modelFoldersOf(res.files ?? []))).catch(() => {});
        }
    });
</script>

<ModelInfoModal model={m} {subtype} folders={folders ?? ownFolders} starred={isModelStarred(subtype, m)} active={isModelActive(subtype, m)} actionLabel={modelActionLabel(subtype, m)}
    onuse={() => useBrowserModel(subtype, m)} onstar={() => toggleModelStar(subtype, m)} {onclose} {onreload} {onfileschanged} {onsearchauthor} />
