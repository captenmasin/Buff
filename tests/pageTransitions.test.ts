import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {compileTemplate, parse} from 'vue/compiler-sfc';
import {focusPage, pageTransitionDirection, pageVisitOptions} from '../resources/js/pageTransitions.ts';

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

test('animates detail navigation but keeps tab switches, reloads, form submissions and reduced motion immediate', (context) => {
    let appReducedMotion = false;
    let systemReducedMotion = false;
    let settingsColumns = false;
    const directions: string[] = [];
    for (const [key, value] of Object.entries({
        window: {
            location: {pathname: '/settings', href: 'https://buff.test/settings'},
            matchMedia: () => ({matches: systemReducedMotion}),
        },
        document: {querySelector: () => settingsColumns ? {} : null, documentElement: {
            hasAttribute: () => appReducedMotion,
            style: {setProperty: (_name: string, value: string) => directions.push(value)},
        }},
    })) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, {value, configurable: true});
        context.after(() => {
            if (previous) Object.defineProperty(globalThis, key, previous);
            else Reflect.deleteProperty(globalThis, key);
        });
    }

    assert.deepEqual(pageVisitOptions('/settings/appearance', {}), {viewTransition: true});
    for (const from of ['/', '/progress', '/workouts', '/settings', '/settings/goals']) {
        window.location.pathname = from;
        for (const to of ['/', '/progress', '/workouts', '/settings']) {
            assert.deepEqual(pageVisitOptions(to, {}), {viewTransition: false}, `${from} → ${to}`);
        }
    }
    window.location.pathname = '/';
    assert.deepEqual(pageVisitOptions('/settings/goals', {}), {viewTransition: false});
    window.location.pathname = '/settings';
    assert.deepEqual(directions, ['1']);
    settingsColumns = true;
    assert.deepEqual(pageVisitOptions('/settings/appearance', {}), {viewTransition: false});
    assert.deepEqual(pageVisitOptions('/settings/units', {}), {viewTransition: false});
    window.location.pathname = '/settings/units';
    assert.deepEqual(pageVisitOptions('/settings', {}), {viewTransition: false});
    assert.deepEqual(pageVisitOptions('/settings/appearance', {}), {viewTransition: false});
    assert.deepEqual(pageVisitOptions('/progress', {}), {viewTransition: false});
    settingsColumns = false;
    assert.deepEqual(pageVisitOptions('/settings/appearance', {}), {viewTransition: true});
    window.location.pathname = '/settings';
    assert.deepEqual(pageVisitOptions('/settings?date=2026-12-06', {}), {viewTransition: false});
    assert.deepEqual(pageVisitOptions('/settings/appearance', {method: 'post'}), {viewTransition: false});
    assert.deepEqual(pageVisitOptions('/settings/appearance', {async: true}), {viewTransition: false});
    appReducedMotion = true;
    assert.deepEqual(pageVisitOptions('/settings/appearance', {}), {viewTransition: false});
    appReducedMotion = false;
    systemReducedMotion = true;
    assert.deepEqual(pageVisitOptions('/settings/appearance', {}), {viewTransition: false});
    assert.deepEqual(directions, ['1', '1']);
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

    assert.match(styles, /html\[data-reduce-motion\]::view-transition-old\(page-content\),\s*html\[data-reduce-motion\]::view-transition-new\(page-content\) \{\s*animation: none !important;/);
    assert.match(styles, /@media \(prefers-reduced-motion: reduce\) \{\s*::view-transition-old\(page-content\),\s*::view-transition-new\(page-content\) \{\s*animation: none !important;/);
});

test('keeps a single live outlet and focuses the destination after its DOM update', () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const component = readFileSync(new URL('../resources/js/Components/PageTransition.vue', import.meta.url), 'utf8');
    const {descriptor} = parse(component);
    const compiled = compileTemplate({source: descriptor.template!.content, filename: 'PageTransition.vue', id: 'page-transition'});

    assert.deepEqual(compiled.errors, []);
    assert.match(shell, /const path = computed\(\(\) => new URL\(page.url, window.location.origin\).pathname\);/);
    const outlet = shell.match(/<PageTransition :path="path"[^]*?<\/PageTransition>/)![0];
    assert.equal(outlet.match(/<slot\b/g)?.length, 1);
    assert.match(outlet, /<slot v-else \/>/);
    assert.match(component, /<div ref="content" class="app-route-content">/);
    assert.match(component, /focusPage\(content.value\);[^]*flush: 'post'/);
    assert.doesNotMatch(component, /<Transition\b|:key="path"/);
});

test('transitions page content snapshots without taking the outgoing page out of document flow', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
    const app = readFileSync(new URL('../resources/js/app.ts', import.meta.url), 'utf8');

    assert.match(app, /defaults: \{visitOptions: pageVisitOptions\}/);
    assert.match(styles, /::view-transition-old\(page-content\) \{\s*animation: page-slide-out/);
    assert.match(styles, /::view-transition-new\(page-content\) \{\s*animation: page-slide-in/);
    assert.doesNotMatch(styles, /\.page-slide-leave-active/);
    assert.match(styles, /::view-transition-old\(root\),\s*::view-transition-new\(root\) \{\s*animation: none;/);
    assert.match(styles, /view-transition-name: page-content/);
    assert.match(styles, /:root \{\s*view-transition-name: none;/);
    assert.doesNotMatch(styles, /app-header-parallax/);
    assert.match(styles, /--page-slide-dur: 250ms;/);
    assert.match(styles, /--page-slide-distance: 8px;/);
    assert.match(styles, /--page-blur: 3px;/);
});
