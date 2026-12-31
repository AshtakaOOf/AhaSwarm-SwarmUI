import type { ModelInfo } from './types';

export interface ModelListing {
    files?: ModelInfo[];
    pending?: Promise<void>;
    failed?: boolean;
}

class ModelListings {
    entries = $state.raw<Record<string, ModelListing>>({});
    generation = 0;

    set(subtype: string, entry: ModelListing): void {
        this.entries = { ...this.entries, [subtype]: entry };
    }

    clear(): void {
        this.generation++;
        if (Object.keys(this.entries).length) {
            this.entries = {};
        }
    }
}

export const modelListings = new ModelListings();
