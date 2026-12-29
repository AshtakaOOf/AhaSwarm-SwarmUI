export const MOBILE_MQ = '(max-width: 768px)';

export function mediaQuery(query: string): { readonly current: boolean } {
    const mq = typeof matchMedia === 'function' ? matchMedia(query) : null;
    let current = $state(mq?.matches ?? false);

    $effect(() => {
        if (!mq) {
            return;
        }
        current = mq.matches;
        const on = () => {
            current = mq.matches;
        };
        mq.addEventListener('change', on);
        return () => mq.removeEventListener('change', on);
    });

    return {
        get current() {
            return current;
        },
    };
}
