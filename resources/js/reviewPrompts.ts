import axios from 'axios';

const cooldownKey = 'buff.review.last-requested-at';
const cooldownMs = 120 * 24 * 60 * 60 * 1000;

interface ReviewPage {
    url: string;
    props: {reviewPromptEligible?: unknown; [key: string]: unknown};
}

export function isSuccessfulFoodAddition(response: {
    status: number;
    config: {method?: string; url?: string};
    data?: unknown;
}): boolean {
    if (response.config.method?.toLowerCase() !== 'post' || response.status < 200 || response.status >= 300) return false;
    const path = new URL(response.config.url ?? '/', 'https://buff.local').pathname;
    if (!/^\/meals\/(custom|barcode|recipe|quick-log|[^/]+\/repeat)$/.test(path)) return false;

    let data = response.data;
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        } catch {
            return false;
        }
    }
    if (!data || typeof data !== 'object') return false;
    const errors = (data as {props?: {errors?: Record<string, unknown>}}).props?.errors;
    return Object.keys(errors ?? {}).length === 0;
}

export function createReviewPrompt(dependencies: {
    ready: () => boolean;
    storage: () => Pick<Storage, 'getItem' | 'setItem'>;
    requestReview: () => Promise<unknown>;
}) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempted = false;
    let deadline = 0;

    function cancel(): void {
        clearTimeout(timer);
    }

    async function attempt(): Promise<void> {
        if (attempted || Date.now() >= deadline) return;

        if (!dependencies.ready()) {
            timer = setTimeout(() => { void attempt(); }, 3000);
            return;
        }

        try {
            const storage = dependencies.storage();
            const lastRequestedAt = Number(storage.getItem(cooldownKey));

            if (!Number.isFinite(lastRequestedAt) || Date.now() - lastRequestedAt < cooldownMs) return;

            // Claim before calling the OS: it may suppress the dialog without telling us.
            storage.setItem(cooldownKey, String(Date.now()));
            attempted = true;
            await dependencies.requestReview();
        } catch {
            // Review failures must never interrupt food logging. Skip if storage is unavailable.
        }
    }

    return {
        schedule(): void {
            cancel();
            if (attempted) return;
            deadline = Date.now() + 60_000;
            timer = setTimeout(() => { void attempt(); }, 3000);
        },
        cancel,
    };
}

export function installReviewPrompts(initialPage: ReviewPage): void {
    if (!['ios', 'android'].includes(document.documentElement.dataset.nativePlatform ?? '')) return;

    let page = initialPage;
    let visiting = false;
    const prompt = createReviewPrompt({
        ready: () => page.props.reviewPromptEligible === true
            && new URL(page.url, window.location.origin).pathname === '/'
            && !new URL(window.location.href).searchParams.has('add')
            && !visiting && document.visibilityState === 'visible' && document.hasFocus()
            && !document.querySelector('[data-native-overlay], [role="dialog"], [role="alertdialog"], [data-slot="sheet-overlay"], [data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"]')
            && !document.activeElement?.matches('input, textarea, select, [contenteditable="true"]'),
        storage: () => window.localStorage,
        requestReview: async () => {
            const {requestReview} = await import('../../vendor/wilsonatb/nativephp-in-app-reviews/resources/js/InAppReviews.js');
            return requestReview();
        },
    });

    document.addEventListener('inertia:start', () => { visiting = true; });
    document.addEventListener('inertia:finish', () => { visiting = false; });
    function updatePage(event: Event): void {
        page = (event as CustomEvent<{page: ReviewPage}>).detail.page;
        if (new URL(page.url, window.location.origin).pathname !== '/') prompt.cancel();
    }
    document.addEventListener('inertia:success', updatePage);
    document.addEventListener('inertia:navigate', updatePage);
    window.addEventListener('pagehide', prompt.cancel);

    axios.interceptors.response.use(response => {
        if (isSuccessfulFoodAddition(response)) prompt.schedule();
        return response;
    });
}
