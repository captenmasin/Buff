export interface DrawerBackgroundGesture {
    startDrag(): void;
    moveDrag(progress: number): void;
    endDrag(closing: boolean): void;
}

export function createDrawerBackground(root: HTMLElement) {
    let open = false;
    let frozen = false;
    let scrollY = 0;
    let bodyMinHeight = '';
    let frame = 0;
    let closeTimer = 0;
    let dragOrigin: {scale: number; scaleY: number; y: number; radius: number} | null = null;

    function clearDragStyles() {
        root.style.removeProperty('transition');
        root.style.removeProperty('transform');
        root.style.removeProperty('border-radius');
    }

    function startDrag() {
        if (!open || !frozen || document.querySelectorAll('[data-slot="sheet-content"][data-side="bottom"][data-state="open"]').length > 1) return;

        const styles = getComputedStyle(root);
        const matrix = new DOMMatrixReadOnly(styles.transform);
        dragOrigin = {scale: matrix.a, scaleY: matrix.d, y: matrix.f, radius: parseFloat(styles.borderTopLeftRadius) || 0};
        window.cancelAnimationFrame(frame);
        root.style.setProperty('transform', styles.transform);
        root.style.setProperty('border-radius', `${styles.borderTopLeftRadius} ${styles.borderTopLeftRadius} 0 0`);
        root.style.setProperty('transition', 'none');
        root.dataset.drawerBackground = 'open';
    }

    function moveDrag(progress: number) {
        if (!dragOrigin) return;

        const remaining = 1 - Math.min(1, Math.max(0, progress));
        root.style.setProperty('transform', `translateY(${dragOrigin.y * remaining}px) scale(${1 - (1 - dragOrigin.scale) * remaining}, ${1 - (1 - dragOrigin.scaleY) * remaining})`);
        const radius = dragOrigin.radius * remaining;
        root.style.setProperty('border-radius', `${radius}px ${radius}px 0 0`);
    }

    function endDrag(closing: boolean) {
        if (!dragOrigin) return;
        dragOrigin = null;

        if (closing) update(false);
        else clearDragStyles();
    }

    function restore() {
        open = false;
        window.cancelAnimationFrame(frame);
        window.clearTimeout(closeTimer);
        dragOrigin = null;
        clearDragStyles();
        if (!frozen) return;

        delete root.dataset.drawerBackground;
        root.style.removeProperty('--drawer-scroll-offset');
        root.style.removeProperty('--drawer-background-scale');
        root.style.removeProperty('--drawer-background-scale-y');
        document.body.style.minHeight = bodyMinHeight;
        frozen = false;
        window.scrollTo({top: scrollY, behavior: 'instant'});
    }

    function update(nextOpen: boolean) {
        if (nextOpen === open) return;
        open = nextOpen;
        window.cancelAnimationFrame(frame);
        window.clearTimeout(closeTimer);

        if (!open) {
            root.dataset.drawerBackground = 'closing';
            dragOrigin = null;
            clearDragStyles();
            const durationValue = getComputedStyle(root).getPropertyValue('--duration-drawer-background').trim();
            const duration = parseFloat(durationValue) * (durationValue.endsWith('ms') ? 1 : 1000);
            closeTimer = window.setTimeout(restore, Number.isFinite(duration) ? duration : 250);
            return;
        }

        if (!frozen) {
            scrollY = window.scrollY;
            bodyMinHeight = document.body.style.minHeight;
            document.body.style.minHeight = `${document.documentElement.scrollHeight}px`;
            root.style.setProperty('--drawer-scroll-offset', `-${scrollY}px`);
            frozen = true;
        }

        const inset = 12;
        root.style.setProperty('--drawer-background-scale', String((window.innerWidth - inset * 2) / window.innerWidth));
        root.style.setProperty('--drawer-background-scale-y', String((window.innerHeight - 32) / window.innerHeight));
        root.dataset.drawerBackground = 'opening';
        // Establish the full-size frame before transitioning the frozen viewport.
        root.getBoundingClientRect();
        frame = window.requestAnimationFrame(() => {
            root.dataset.drawerBackground = 'open';
        });
    }

    return {update, startDrag, moveDrag, endDrag, destroy: restore};
}
