export const pullRefreshThreshold = 48;

export function createPullToRefresh(
    surface: HTMLElement,
    options: {
        canRefresh: () => boolean;
        refresh: () => Promise<void>;
        onPull: (distance: number, dragging: boolean) => void;
    },
): () => void {
    const view = surface.ownerDocument.defaultView!;
    let start: {x: number; y: number; id: number} | null = null;
    let distance = 0;
    let pulling = false;
    let refreshing = false;
    let destroyed = false;

    function reset() {
        start = null;
        distance = 0;
        pulling = false;
        if (!refreshing) options.onPull(0, false);
    }

    function begin(event: TouchEvent) {
        reset();
        if (refreshing || !options.canRefresh() || event.touches.length !== 1 || view.scrollY > 0) return;

        const target = event.target as HTMLElement;
        if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="listbox"]')) return;

        for (let node = target; node && node !== surface; node = node.parentElement) {
            const overflow = view.getComputedStyle(node).overflowY;
            if (/(auto|scroll)/.test(overflow) && node.scrollHeight > node.clientHeight) return;
        }

        const touch = event.touches[0];
        if (touch.clientX < 24 || touch.clientX > view.innerWidth - 24) return;
        start = {x: touch.clientX, y: touch.clientY, id: touch.identifier};
    }

    function move(event: TouchEvent) {
        if (!start) return;
        if (!options.canRefresh() || event.touches.length !== 1 || view.scrollY > 0) {
            reset();
            return;
        }

        const touch = event.touches[0];
        const deltaY = touch.clientY - start.y;
        const deltaX = Math.abs(touch.clientX - start.x);
        if (touch.identifier !== start.id) {
            reset();
            return;
        }
        if (!pulling && Math.max(deltaX, Math.abs(deltaY)) <= 8) {
            if (event.cancelable && deltaY > 0 && deltaY >= deltaX) event.preventDefault();
            return;
        }
        if (!pulling && (deltaY < 0 || deltaX > deltaY)) {
            reset();
            return;
        }
        if (!pulling && deltaY <= 0) return;

        pulling = true;
        if (event.cancelable) event.preventDefault();
        distance = Math.min(80, Math.max(0, deltaY / 2));
        options.onPull(distance, true);
    }

    async function end(event: TouchEvent) {
        if (pulling && event.cancelable) event.preventDefault();
        const shouldRefresh = pulling && distance >= pullRefreshThreshold && options.canRefresh();
        if (!shouldRefresh) {
            reset();
            return;
        }

        refreshing = true;
        reset();
        try {
            await options.refresh();
        } finally {
            refreshing = false;
            if (!destroyed) options.onPull(0, false);
        }
    }

    surface.addEventListener('touchstart', begin, {passive: true});
    surface.addEventListener('touchmove', move, {passive: false});
    surface.addEventListener('touchend', end, {passive: false});
    surface.addEventListener('touchcancel', reset);

    return () => {
        destroyed = true;
        surface.removeEventListener('touchstart', begin);
        surface.removeEventListener('touchmove', move);
        surface.removeEventListener('touchend', end);
        surface.removeEventListener('touchcancel', reset);
        options.onPull(0, true);
    };
}
