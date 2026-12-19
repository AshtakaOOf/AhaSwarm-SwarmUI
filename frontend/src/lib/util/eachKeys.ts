// first occurrence keeps its key, repeats get "#n" so each blocks never hit duplicate keys
export function eachKeys<T>(items: readonly T[], key: (item: T) => unknown): string[] {
    const seen = new Map<string, number>();
    return items.map(item => {
        const k = `${key(item)}`;
        const n = seen.get(k) ?? 0;
        seen.set(k, n + 1);
        return n ? `${k}#${n}` : k;
    });
}
