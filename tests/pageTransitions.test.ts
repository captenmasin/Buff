import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {compileTemplate, parse} from 'vue/compiler-sfc';
import {disableLeavingPage, focusPage, pageTransitionDirection} from '../resources/js/pageTransitions.ts';

test('slides primary destinations in their bottom-nav order, including history navigation', () => {
    assert.equal(pageTransitionDirection('/', '/progress'), 1);
    assert.equal(pageTransitionDirection('/progress', '/workouts'), 1);
    assert.equal(pageTransitionDirection('/workouts', '/progress'), -1);
    assert.equal(pageTransitionDirection('/progress', '/'), -1);
});

test('reverses the slide when returning from a detail page', () => {
    assert.equal(pageTransitionDirection('/settings', '/settings/units'), 1);
    assert.equal(pageTransitionDirection('/settings/units', '/settings'), -1);
    assert.equal(pageTransitionDirection('/settings', '/progress'), -1);
    assert.equal(pageTransitionDirection('/macros/protein', '/'), -1);
});

test('prevents interaction with the outgoing page during its transition', () => {
    const element = {inert: false};

    disableLeavingPage(element as unknown as Element);

    assert.equal(element.inert, true);
});

test('focuses the destination heading or content without changing scroll position', () => {
    for (const hasHeading of [true, false]) {
        const focus: unknown[] = [];
        const target = {
            setAttribute: (...args: unknown[]) => focus.push(args),
            focus: (options: unknown) => focus.push(options),
        };
        const element = {...target, querySelector: () => hasHeading ? target : null};

        focusPage(element as unknown as Element);

        assert.deepEqual(focus, [['tabindex', '-1'], {preventScroll: true}]);
    }
});

test('disables page motion for both app and system reduced-motion preferences', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');

    assert.match(styles, /html\[data-reduce-motion\] \.app-route-content \{\s*transition: none !important;\s*transform: none !important;\s*filter: none !important;/);
    assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{\s*\.app-route-content \{\s*transition: none !important;/);
});

test('keys the shared outlet by pathname so reloads and date changes preserve the page', () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const component = readFileSync(new URL('../resources/js/Components/PageTransition.vue', import.meta.url), 'utf8');
    const {descriptor} = parse(component);
    const compiled = compileTemplate({source: descriptor.template!.content, filename: 'PageTransition.vue', id: 'page-transition'});

    assert.deepEqual(compiled.errors, []);
    assert.match(shell, /const path = computed\(\(\) => new URL\(page.url, window.location.origin\).pathname\);/);
    assert.match(shell, /<PageTransition :path="path">\s*<slot \/>\s*<\/PageTransition>/);
    assert.match(component, /<Transition name="page-slide"[^>]*@before-leave="disableLeavingPage"[^>]*@after-enter="focusPage">\s*<div :key="path" class="app-route-content">/);
    assert.doesNotMatch(component, /\bappear\b|mode="out-in"/);
});

test('uses the same 250ms transition for entering and leaving pages', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
    const app = readFileSync(new URL('../resources/js/app.ts', import.meta.url), 'utf8');

    assert.doesNotMatch(app, /pageVisitOptions/);
    assert.match(styles, /\.page-slide-enter-active,\s*\.page-slide-leave-active \{\s*transition:/);
    assert.match(styles, /\.page-slide-leave-active \{\s*position: absolute;[^}]*pointer-events: none;/);
    assert.match(styles, /--page-slide-dur: 250ms;/);
    assert.match(styles, /--page-slide-distance: 8px;/);
    assert.match(styles, /--page-blur: 3px;/);
});
