import {BridgeCall} from '#nativephp';

function navigationCard(document: Document): HTMLElement | null {
    if (!document.querySelector('.native-tabs, .right-rail-navigation, .expanded-phone-layout')) return null;

    return [...document.querySelectorAll<HTMLElement>('[data-app-sheet][data-slot="sheet-content"][data-side="bottom"], [data-slot="dialog-content"], [data-slot="alert-dialog-content"]')].at(-1) ?? null;
}

export function nativeSheetCloseState(document: Document) {
    const card = navigationCard(document);
    const frame = card?.getBoundingClientRect?.();
    const cover = frame === undefined ? {} : {cardTop: frame.top, cardBottom: frame.bottom, cardLeft: frame.left, cardRight: frame.right};
    return {visible: false as const, ...cover};
}

export function installNativeSheetClose(call = BridgeCall): void {
    if (document.documentElement.dataset.nativePlatform !== 'ios'
        || !document.documentElement.hasAttribute('data-native-navigation')) return;

    let pending = false;
    let sending = false;
    let sent = '';
    let frame: number | null = null;
    let active = true;

    function publishCardFrame(state: ReturnType<typeof nativeSheetCloseState>) {
        const handler = (window as Window & {webkit?: {messageHandlers?: {buffNavigationCard?: {postMessage: (frame: object) => void}}}})
            .webkit?.messageHandlers?.buffNavigationCard;
        handler?.postMessage('cardTop' in state ? {
            cardTop: state.cardTop, cardBottom: state.cardBottom, cardLeft: state.cardLeft, cardRight: state.cardRight,
        } : {});
    }

    async function sync() {
        if (!active) return;
        const card = navigationCard(document);
        if (frame === null && card?.getAnimations?.().some(animation => animation.playState === 'running')) {
            frame = window.requestAnimationFrame(() => { frame = null; void sync(); });
        }
        const state = nativeSheetCloseState(document);
        card?.toggleAttribute?.('data-window-top', 'cardTop' in state && state.cardTop <= 9);
        publishCardFrame(state);
        pending = true;
        if (sending) return;
        sending = true;
        try {
            while (pending) {
                pending = false;
                const state = nativeSheetCloseState(document);
                const {cardTop, cardBottom, cardLeft, cardRight, ...closeState} = state;
                const key = JSON.stringify(closeState);
                if (key === sent) continue;
                await call('BuffNavigation.SetSheetClose', {visible: false});
                delete document.documentElement.dataset.nativeSheetClose;
                sent = key;
            }
        } catch {
            delete document.documentElement.dataset.nativeSheetClose;
            sent = '';
        } finally {
            sending = false;
        }
    }

    const observer = new MutationObserver(() => { void sync(); });
    observer.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'data-state', 'inert', 'disabled', 'aria-label']});
    observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-reduce-motion']});
    window.addEventListener('resize', () => { sent = ''; void sync(); });
    document.addEventListener('animationstart', () => { void sync(); });
    window.addEventListener('pagehide', () => {
        active = false;
        if (frame !== null) window.cancelAnimationFrame(frame);
        publishCardFrame({visible: false});
        void call('BuffNavigation.SetSheetClose', {visible: false}).catch(() => {});
    });
    void sync();
}
