import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const content = readFileSync(new URL('../resources/js/Components/ui/dialog/DialogContent.vue', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../resources/js/Components/AppSheet.vue', import.meta.url), 'utf8');
const overlay = readFileSync(new URL('../resources/js/Components/ui/dialog/DialogOverlay.vue', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
const mealReview = readFileSync(new URL('../resources/js/Components/Add/QuickFoodLog.vue', import.meta.url), 'utf8');
const confirmation = readFileSync(new URL('../resources/js/Components/ui/alert-dialog/AlertDialogContent.vue', import.meta.url), 'utf8');
const confirmationFooter = readFileSync(new URL('../resources/js/Components/ui/alert-dialog/AlertDialogFooter.vue', import.meta.url), 'utf8');
const drawer = readFileSync(new URL('../resources/js/Components/ui/sheet/SheetContent.vue', import.meta.url), 'utf8');
const drawerOverlay = readFileSync(new URL('../resources/js/Components/ui/sheet/SheetOverlay.vue', import.meta.url), 'utf8');

test('keeps the Floating shell rounded, compact and scrollable after merging AppSheet overrides', () => {
    const base = content.match(/:class="cn\('([^']+)'/)?.[1];
    const modal = sheet.split('<Dialog v-else')[1];
    const overrides = modal.match(/:class="cn\('([^']+)'/)?.[1];
    assert.ok(base);
    assert.ok(overrides);
    const classes = twMerge(clsx(base, overrides)).split(/\s+/);

    for (const expected of ['rounded-[24px]', 'max-w-sm', 'sm:max-w-sm', 'shadow-(--dialog-shadow)', 'overflow-y-auto', 'overscroll-contain', 'p-0']) {
        assert.ok(classes.includes(expected), expected);
    }
    assert.ok(!classes.some(value => /ring-1|max-w-(?:md|lg)/.test(value)));
    assert.match(modal, /<Card class="[^"\n]*p-6[^"\n]*max-\[360px\]:p-5/);
});

test('preserves accessible dismissal and processing guards in the promoted meal review', () => {
    assert.match(sheet, /@pointer-down-outside="preventDismiss"/);
    assert.match(sheet, /@escape-key-down="preventDismiss"/);
    const review = mealReview.split('labelled-by="quick-meal-title"')[1];
    assert.match(review, /:dismissible="!busy"/);
    assert.match(review, /<CloseButton aria-label="Close meal review"[^>]*:disabled="busy"/);
    assert.match(review, /:loading="busy"[^>]*@click="repeat"/);
});

test('pairs the Floating backdrop and depth with light and dark appearance tokens', () => {
    assert.match(overlay, /bg-brand-night\/24 dark:bg-black\/50/);
    assert.match(overlay, /backdrop-blur-\[3px\]/);
    assert.equal(styles.match(/--dialog-shadow:/g)?.length, 2);
    assert.match(content, /duration-\[220ms\] ease-out/);
    assert.match(content, /data-open:zoom-in-97/);
    assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[^]*?\[data-slot='dialog-content'\][^]*?--tw-enter-scale: 1 !important;/);
    assert.match(styles, /html\[data-reduce-motion\] \[data-slot='dialog-content'\][^]*?--tw-enter-scale: 1 !important;/);
});

test('gives confirmations the same Floating surface, backdrop and reduced-motion support', () => {
    for (const token of ['rounded-[24px]', 'shadow-(--dialog-shadow)', 'duration-[220ms]', 'ease-out', 'data-open:zoom-in-97', 'data-closed:zoom-out-97', 'data-open:slide-in-from-bottom-2', 'data-closed:slide-out-to-bottom-2']) {
        assert.ok(confirmation.includes(token), token);
        assert.ok(content.includes(token), token);
    }
    assert.match(confirmation, /bg-brand-night\/24 dark:bg-black\/50/);
    assert.match(confirmation, /backdrop-blur-\[3px\]/);
    assert.match(confirmation, /max-h-\[calc\(100dvh-2rem\)\] max-w-\[calc\(100%-2rem\)\] overflow-y-auto overscroll-contain/);
    assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[^]*?\[data-slot='alert-dialog-content'\][^]*?--tw-enter-scale: 1 !important;/);
    assert.match(styles, /html\[data-reduce-motion\] \[data-slot='alert-dialog-content'\][^]*?--tw-enter-scale: 1 !important;/);
});

test('keeps confirmation actions within the Floating surface without a separate tinted footer', () => {
    assert.doesNotMatch(confirmationFooter, /bg-muted|border-t|-mx-|-mb-|rounded-b/);
    assert.match(confirmationFooter, /group-data-\[size=sm\]\/alert-dialog-content:grid-cols-2/);
    assert.match(confirmation, /p-6 max-\[360px\]:p-5/);
});

test('keeps bottom sheets flush with the screen and their safe-area padding inside', () => {
    for (const token of ['data-[side=bottom]:inset-x-0', 'data-[side=bottom]:bottom-0', 'data-[side=bottom]:rounded-t-[24px]', 'data-[side=bottom]:shadow-(--dialog-shadow)']) {
        assert.ok(drawer.includes(token), token);
    }
    assert.doesNotMatch(drawer, /data-\[side=bottom\]:border-t/);
    assert.match(drawerOverlay, /bg-brand-night\/24 dark:bg-black\/50/);
    assert.match(drawerOverlay, /backdrop-blur-\[3px\]/);
    assert.doesNotMatch(sheet, /backdrop-blur-none|rounded-t-3xl/);
    assert.match(sheet, /border-0 px-6 pb-\[max\(1\.5rem,var\(--app-inset-bottom\)\)\] pt-2/);
    assert.match(styles, /\.bottom-drawer \{\s*padding-bottom: max\(1\.5rem, var\(--app-inset-bottom\)\);/);
    assert.match(drawer, /transition-\[translate,transform,opacity\] duration-sheet ease-drawer/);
});
