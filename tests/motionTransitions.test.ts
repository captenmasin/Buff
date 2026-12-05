import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const onboardingSource = readFileSync(new URL('../resources/js/Pages/Onboarding.vue', import.meta.url), 'utf8');
const approvalSource = readFileSync(new URL('../resources/js/Pages/McpApproval.vue', import.meta.url), 'utf8');
const scannerSource = readFileSync(new URL('../resources/js/Components/Add/FoodEntrySheet.vue', import.meta.url), 'utf8');
const addSource = readFileSync(new URL('../resources/js/Components/Add/MealEditor.vue', import.meta.url), 'utf8');
const sheetContentSource = readFileSync(new URL('../resources/js/Components/ui/sheet/SheetContent.vue', import.meta.url), 'utf8');
const photoSessionSource = readFileSync(new URL('../resources/js/Components/ProgressPhotoSession.vue', import.meta.url), 'utf8');
const appSheetSource = readFileSync(new URL('../resources/js/Components/AppSheet.vue', import.meta.url), 'utf8');
const progressSource = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
const recipeSource = readFileSync(new URL('../resources/js/Components/RecipeMode.vue', import.meta.url), 'utf8');
const assistantsSource = readFileSync(new URL('../resources/js/Pages/Settings/ConnectedAssistants.vue', import.meta.url), 'utf8');
const appStyles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');

test('slides the bottom dock fully out before hiding it and restores it without a delay', () => {
    const navigationStyles = appStyles.slice(appStyles.indexOf('.bottom-nav {'), appStyles.indexOf('.bottom-nav-link[aria-current='));

    assert.match(navigationStyles, /--bottom-nav-open-dur: 400ms;/);
    assert.match(navigationStyles, /--bottom-nav-close-dur: 350ms;/);
    assert.match(navigationStyles, /--bottom-nav-ease: cubic-bezier\(0\.22, 1, 0\.36, 1\);/);
    assert.match(navigationStyles, /\.bottom-nav\[data-hidden='true'\] \{\s*transform: translateY\(calc\(100% \+ 1rem\)\);\s*visibility: hidden;/);
    assert.match(navigationStyles, /@media \(prefers-reduced-motion: no-preference\) \{\s*html:not\(\[data-reduce-motion\]\) \.bottom-nav \{\s*transition: transform var\(--bottom-nav-open-dur\) var\(--bottom-nav-ease\), visibility 0s;/);
    assert.match(navigationStyles, /transition-duration: var\(--bottom-nav-close-dur\), 0s;\s*transition-delay: 0s, var\(--bottom-nav-close-dur\);/);
    assert.doesNotMatch(navigationStyles, /setTimeout|animation:|transition: all|filter:|opacity:/);
});

test('reveals the generated onboarding plan with restrained reduced-motion feedback', () => {
    assert.match(onboardingSource, /<Transition[\s\S]*?<div v-if="planLoading" key="loading"[\s\S]*?<div v-else key="summary"/);
    assert.match(onboardingSource, /enter-from-class="scale-\[0\.97\] opacity-0 motion-reduce:scale-100"/);
    assert.match(onboardingSource, /motion-reduce:duration-150 motion-reduce:transition-opacity/);
});

test('bridges assistant approval into its keyed success state', () => {
    assert.match(approvalSource, /<Transition[\s\S]*?<div v-if="approved \|\| approval\?\.status === 'approved'" key="approved"[\s\S]*?<div v-else-if="approval" key="pending"/);
    assert.match(approvalSource, /leave-to-class="scale-\[0\.97\] opacity-0 motion-reduce:scale-100"/);
});

test('slides the barcode drawer and progress camera in from the bottom', () => {
    assert.match(scannerSource, /<AppSheet\s+:open="webScannerOpen \|\| foodAddSheetOpen"[\s\S]*?variant="drawer"/);
    assert.match(sheetContentSource, /duration-sheet ease-drawer[^"]*data-\[side=bottom\]:starting:translate-y-full/);
    assert.match(progressSource, /<ProgressPhotoSession\s+v-if="cameraOpen"/);
    assert.match(photoSessionSource, /<AppSheet\s[^>]*variant="drawer"/);
    assert.match(appSheetSource, /<Sheet v-else-if="variant === 'drawer'"[^>]*>[\s\S]*?<SheetContent\s+side="bottom"/);
});

test('uses directional motion when entering and leaving recipe modes', () => {
    assert.match(recipeSource, /const transitionDirection = ref<'forward' \| 'back'>\('forward'\);/);
    assert.match(recipeSource, /function returnToRecipes\(\): void \{[\s\S]*?transitionDirection\.value = 'back';/);
    assert.match(recipeSource, /:enter-from-class="transitionDirection === 'forward'[\s\S]*?translate-x-3 opacity-0[\s\S]*?:leave-to-class="transitionDirection === 'forward'/);
});

test('animates assistant changes and captured photos without list staggering', () => {
    assert.match(assistantsSource, /<TransitionGroup[\s\S]*?<li v-for="connection in authorizedConnections" :key="connection\.id" data-motion-transform/);
    assert.match(addSource, /await animateCapturedPhoto\(selectedPhotos\.value\.length\)/);
    assert.match(addSource, /v-for="slot in photoLimit" :key="slot" :data-photo-slot="slot"/);
    assert.doesNotMatch(addSource, /delay-(?:30|50|75|100)/);
});

test('reduces in-app motion to a short opacity transition', () => {
    assert.match(appStyles, /html\[data-reduce-motion\] \[data-motion-transform\] \{[\s\S]*?transform: none !important;[\s\S]*?transition-duration: 150ms !important;[\s\S]*?transition-property: opacity !important;/);
    assert.match(onboardingSource, /key="summary" data-motion-transform/);
    const systemReducedMotion = appStyles.match(/@media \(prefers-reduced-motion: reduce\) \{\s+html \{[\s\S]*?\n\}/)?.[0] ?? '';
    assert.match(systemReducedMotion, /\[data-slot='sheet-content'\]:not\(\[data-dragging\]\),[^{]*\{\s*transform: none !important;\s*translate: none !important;\s*scale: none !important;/);
    assert.match(appStyles, /html\[data-reduce-motion\] \[data-slot='sheet-content'\]:not\(\[data-dragging\]\),[^{]*\{\s*transform: none !important;\s*translate: none !important;\s*scale: none !important;/);
});
