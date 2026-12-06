import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {parse, compileTemplate} from 'vue/compiler-sfc';
import {createPullToRefresh, pullRefreshThreshold} from '../resources/js/pullToRefresh.ts';

function gestureHarness(onPull?: (distance: number, dragging: boolean) => void) {
    const listeners = new Map<string, (event?: any) => any>();
    const progress: number[] = [];
    const view = {scrollY: 0, innerWidth: 390, getComputedStyle: (node: any) => ({overflowY: node.overflowY ?? 'visible'})};
    const surface = {
        ownerDocument: {defaultView: view},
        addEventListener: (name: string, handler: any) => listeners.set(name, handler),
        removeEventListener: (name: string) => listeners.delete(name),
    };
    const target = {closest: () => null, parentElement: surface};
    let enabled = true;
    let requests = 0;
    let complete: () => void;
    let fail: (error: Error) => void;
    const cleanup = createPullToRefresh(surface as any, {
        canRefresh: () => enabled,
        refresh: () => {
            requests++;
            return new Promise<void>((resolve, reject) => {complete = resolve; fail = reject;});
        },
        onPull: (distance, dragging) => {
            progress.push(distance);
            onPull?.(distance, dragging);
        },
    });
    function touch(y: number, x = 180, count = 1, eventTarget: any = target, cancelable = true) {
        return {
            target: eventTarget, touches: Array.from({length: count}, (_, identifier) => ({clientX: x, clientY: y, identifier})),
            cancelable, prevented: false, preventDefault() {this.prevented = true;},
        };
    }
    return {
        view, surface, target, progress, listeners, touch, cleanup,
        dispatch: (name: string, event: any = touch(0, 180, 0)) => listeners.get(name)?.(event),
        disable: () => {enabled = false;},
        requests: () => requests,
        complete: () => complete(),
        fail: () => fail(new Error('Refresh failed')),
    };
}

test('tracks a downward pull and refreshes once on release, keeping feedback until completion', async () => {
    const h = gestureHarness();
    h.dispatch('touchstart', h.touch(100));
    const move = h.touch(220);
    h.dispatch('touchmove', move);
    assert.equal(move.prevented, true);
    assert.equal(h.progress.at(-1), 60);

    const finished = h.dispatch('touchend');
    assert.equal(h.requests(), 1);
    assert.equal(h.progress.at(-1), 60);
    assert.deepEqual(h.progress, [0, 60]);
    h.dispatch('touchstart', h.touch(100));
    h.dispatch('touchmove', h.touch(300));
    await h.dispatch('touchend');
    assert.equal(h.requests(), 1);
    assert.equal(h.progress.at(-1), 60);
    h.complete();
    await finished;
    assert.equal(h.progress.at(-1), 0);
});

test('claims a small downward movement before Android starts native scrolling', async () => {
    const h = gestureHarness();
    h.dispatch('touchstart', h.touch(100));
    const initialMove = h.touch(102);
    h.dispatch('touchmove', initialMove);

    assert.equal(initialMove.prevented, true);
    assert.equal(h.progress.at(-1), 0);
    h.dispatch('touchmove', h.touch(220));
    const finished = h.dispatch('touchend');
    assert.equal(h.requests(), 1);
    h.complete();
    await finished;
});

test('cancels short pulls, reversed pulls, cancelled touches and multitouch', async () => {
    for (const mode of ['short', 'reverse', 'cancel', 'multi', 'disabled']) {
        const h = gestureHarness();
        h.dispatch('touchstart', h.touch(100));
        h.dispatch('touchmove', h.touch(mode === 'short' ? 150 : 240));
        if (mode === 'reverse') h.dispatch('touchmove', h.touch(110));
        if (mode === 'cancel') h.dispatch('touchcancel');
        if (mode === 'multi') h.dispatch('touchmove', h.touch(240, 180, 2));
        if (mode === 'disabled') h.disable();
        await h.dispatch('touchend');
        assert.equal(h.requests(), 0, mode);
        assert.equal(h.progress.at(-1), 0, mode);
    }
});

test('refreshes from Android non-cancelable touch events while the page remains at the top', async () => {
    const h = gestureHarness();
    h.dispatch('touchstart', h.touch(100, 180, 1, h.target, false));
    const move = h.touch(220, 180, 1, h.target, false);
    h.dispatch('touchmove', move);

    assert.equal(move.prevented, false);
    assert.equal(h.progress.at(-1), 60);
    const finished = h.dispatch('touchend');
    assert.equal(h.requests(), 1);
    h.complete();
    await finished;
    assert.equal(h.progress.at(-1), 0);
});

test('abandons a non-cancelable pull if the browser starts scrolling the page', async () => {
    const h = gestureHarness();
    h.dispatch('touchstart', h.touch(100));
    h.dispatch('touchmove', h.touch(140, 180, 1, h.target, false));
    h.view.scrollY = 10;
    h.dispatch('touchmove', h.touch(220, 180, 1, h.target, false));
    await h.dispatch('touchend');

    assert.equal(h.requests(), 0);
    assert.equal(h.progress.at(-1), 0);
});

test('leaves horizontal swipes and ordinary upward scrolling to the browser', async () => {
    for (const [y, x] of [[90, 180], [110, 240]]) {
        const h = gestureHarness();
        h.dispatch('touchstart', h.touch(100));
        const move = h.touch(y, x);
        h.dispatch('touchmove', move);
        h.dispatch('touchmove', h.touch(300));
        await h.dispatch('touchend');
        assert.equal(move.prevented, false);
        assert.equal(h.requests(), 0);
    }
});

test('refreshes when the pull starts inside a button or link without activating it on release', async () => {
    for (const tag of ['button', 'a']) {
        const h = gestureHarness();
        const target = {...h.target, closest: (selector: string) => selector.split(', ').includes(tag) ? {} : null};
        h.dispatch('touchstart', h.touch(100, 180, 1, target));
        const move = h.touch(220, 180, 1, target);
        h.dispatch('touchmove', move);
        const release = h.touch(220, 180, 0, target);
        const finished = h.dispatch('touchend', release);

        assert.equal(move.prevented, true, tag);
        assert.equal(release.prevented, true, tag);
        assert.equal(h.requests(), 1, tag);
        h.complete();
        await finished;
    }
});

test('leaves taps and small finger movements available to buttons and links', async () => {
    for (const tag of ['button', 'a']) {
        const h = gestureHarness();
        const target = {...h.target, closest: (selector: string) => selector.split(', ').includes(tag) ? {} : null};
        h.dispatch('touchstart', h.touch(100, 180, 1, target));
        const move = h.touch(103, 184, 1, target);
        h.dispatch('touchmove', move);
        const release = h.touch(103, 184, 0, target);
        await h.dispatch('touchend', release);

        assert.equal(move.prevented, false, tag);
        assert.equal(release.prevented, false, tag);
        assert.equal(h.requests(), 0, tag);
    }
});

test('allows a downward pull after a small initial sideways or upward movement', async () => {
    for (const [y, x] of [[100, 184], [97, 180]]) {
        const h = gestureHarness();
        h.dispatch('touchstart', h.touch(100));
        h.dispatch('touchmove', h.touch(y, x));
        h.dispatch('touchmove', h.touch(220));
        const finished = h.dispatch('touchend');

        assert.equal(h.requests(), 1);
        h.complete();
        await finished;
    }
});

test('prevents activation after a pull that is too short to refresh', async () => {
    const h = gestureHarness();
    h.dispatch('touchstart', h.touch(100));
    h.dispatch('touchmove', h.touch(140));
    const release = h.touch(140, 180, 0);
    await h.dispatch('touchend', release);

    assert.equal(release.prevented, true);
    assert.equal(h.requests(), 0);
});

test('ignores controls, nested scroll areas, screen edges and starts below the page top', async () => {
    for (const mode of ['control', 'nested', 'left-edge', 'right-edge', 'scrolled', 'disabled', 'multi']) {
        const h = gestureHarness();
        const target = mode === 'control' ? {...h.target, closest: () => ({})}
            : mode === 'nested' ? {...h.target, overflowY: 'auto', scrollHeight: 300, clientHeight: 100} : h.target;
        if (mode === 'scrolled') h.view.scrollY = 100;
        if (mode === 'disabled') h.disable();
        h.dispatch('touchstart', h.touch(100, mode === 'left-edge' ? 10 : mode === 'right-edge' ? 380 : 180, mode === 'multi' ? 2 : 1, target));
        const move = h.touch(300);
        h.dispatch('touchmove', move);
        await h.dispatch('touchend');
        assert.equal(move.prevented, false, mode);
        assert.equal(h.requests(), 0, mode);
    }
});

test('clears feedback after failure and allows another refresh', async () => {
    const h = gestureHarness();
    h.dispatch('touchstart', h.touch(100));
    h.dispatch('touchmove', h.touch(220));
    const finished = h.dispatch('touchend');
    h.fail();
    await assert.rejects(finished, /Refresh failed/);
    assert.equal(h.progress.at(-1), 0);
    h.dispatch('touchstart', h.touch(100));
    h.dispatch('touchmove', h.touch(220));
    const retry = h.dispatch('touchend');
    assert.equal(h.requests(), 2);
    h.complete();
    await retry;
});

test('removes all touch listeners and clears feedback when the page unmounts', () => {
    const h = gestureHarness();
    h.dispatch('touchstart', h.touch(100));
    h.dispatch('touchmove', h.touch(220));
    h.cleanup();
    assert.equal(h.listeners.size, 0);
    assert.equal(h.progress.at(-1), 0);
});

const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
const refreshComponent = readFileSync(new URL('../resources/js/Components/PullToRefresh.vue', import.meta.url), 'utf8');

test('registers the refresh gesture on iOS and Android and blocks it while a modal is open', () => {
    const mount = refreshComponent.match(/onMounted\(\(\) => \{([^]*?)\n\}\);/)?.[1];
    assert.ok(mount);

    for (const nativePlatform of ['ios', 'android']) {
        let options: {canRefresh: () => boolean; refresh: () => Promise<void>} | undefined;
        let modalOpen = false;
        const props = {disabled: false, refresh: async () => {}};
        const register = new Function('document', 'navigator', 'surface', 'props', 'createPullToRefresh', 'updatePull', `let cleanup; ${stripTypeScriptTypes(mount)}`);
        register(
            {documentElement: {dataset: {nativePlatform}}, querySelector: () => modalOpen ? {} : null},
            {onLine: true}, {value: {}}, props,
            (_surface: unknown, configured: typeof options) => {options = configured; return () => {};}, () => {},
        );

        assert.ok(options, nativePlatform);
        assert.equal(options.canRefresh(), true);
        modalOpen = true;
        assert.equal(options.canRefresh(), false);
        modalOpen = false;
        props.disabled = true;
        assert.equal(options.canRefresh(), false);
    }
});

function contentMotion() {
    const declaration = refreshComponent.match(/function updatePull\([^]*?\n}/)?.[0];
    assert.ok(declaration);
    const content = {value: {style: {transition: '', transform: ''}}};
    const indicator = {value: {style: {transition: '', transform: '', opacity: '0'}}};
    const progress: Record<string, string> = {};
    const ring = {value: {style: {setProperty: (key: string, value: string) => {progress[key] = value;}}}};
    const glyph = {value: {style: {transform: '', transition: ''}}};
    const armed = {value: false};
    const haptics: number[] = [];
    const update = new Function('content', 'indicator', 'ring', 'glyph', 'armed', 'pullRefreshThreshold', 'hapticImpact', `${stripTypeScriptTypes(declaration)}; return updatePull;`)(
        content, indicator, ring, glyph, armed, pullRefreshThreshold, (duration: number) => haptics.push(duration),
    );
    return {content: content.value, indicator: indicator.value, glyph: glyph.value, progress, armed, haptics, update};
}

test('fills the pull ring and turns the arrow in proportion to gesture progress', () => {
    const motion = contentMotion();
    motion.update(24, true);
    assert.equal(motion.progress['--pull-progress'], '0.5turn');
    assert.equal(motion.glyph.style.transform, 'rotate(90deg)');
    assert.equal(motion.glyph.style.transition, 'none');
    assert.equal(motion.armed.value, false);
    assert.deepEqual(motion.haptics, []);

    motion.update(80, true);
    assert.equal(motion.progress['--pull-progress'], '1turn');
    assert.equal(motion.glyph.style.transform, 'rotate(180deg)');
    assert.equal(motion.armed.value, true);
});

test('gives one haptic tick when crossing the release threshold and rearms after retreating', () => {
    const motion = contentMotion();
    motion.update(48, true);
    motion.update(60, true);
    motion.update(80, true);
    assert.deepEqual(motion.haptics, [12]);

    motion.update(40, true);
    assert.equal(motion.armed.value, false);
    motion.update(48, true);
    assert.deepEqual(motion.haptics, [12, 12]);

    motion.update(0, false);
    assert.equal(motion.armed.value, false);
    assert.equal(motion.progress['--pull-progress'], '0turn');
    assert.equal(motion.glyph.style.transform, '');
    assert.equal(motion.glyph.style.transition, '');
    assert.deepEqual(motion.haptics, [12, 12]);
});

test('moves the content directly during a pull and holds it until refresh finishes before enabling the return transition', async () => {
    const motion = contentMotion();
    const h = gestureHarness(motion.update);
    h.dispatch('touchstart', h.touch(100));
    h.dispatch('touchmove', h.touch(220));
    assert.equal(motion.content.style.transform, 'translateY(60px)');
    assert.equal(motion.content.style.transition, 'none');
    assert.equal(motion.indicator.style.transform, 'translateY(8px)');
    assert.equal(motion.indicator.style.opacity, '1');

    const finished = h.dispatch('touchend');
    assert.equal(motion.content.style.transform, 'translateY(60px)');
    h.complete();
    await finished;

    assert.equal(motion.content.style.transform, '');
    assert.equal(motion.content.style.transition, '');
    assert.equal(motion.indicator.style.transition, '');
    assert.equal(motion.indicator.style.opacity, '0');
});

test('returns the content without refreshing after an incomplete or cancelled pull', async () => {
    for (const cancelled of [false, true]) {
        const motion = contentMotion();
        const h = gestureHarness(motion.update);
        h.dispatch('touchstart', h.touch(100));
        h.dispatch('touchmove', h.touch(cancelled ? 220 : 160));
        if (cancelled) h.dispatch('touchcancel');
        await h.dispatch('touchend');

        assert.equal(h.requests(), 0);
        assert.equal(motion.content.style.transform, '');
        assert.equal(motion.content.style.transition, '');
    }
});

test('joins a running sync and keeps refresh feedback until reload completes on success or failure', async () => {
    const declaration = shell.match(/async function syncOnResume\(\)[^]*?\n}/)?.[0];
    assert.ok(declaration);
    for (const syncFails of [false, true]) {
        const state = {value: false};
        let finish: () => void;
        let reloads = 0;
        const refresh = new Function('page', 'navigator', 'syncInProgress', 'axios', 'router', 'applyReducedMotion', 'reconcileAds', 'document', 'resumeSync', 'navigationPending', `let activeSync; ${stripTypeScriptTypes(declaration)}; return syncOnResume;`)(
            {props: {buff: {needs_sign_in: false}}}, {onLine: true}, state,
            {post: async () => {if (syncFails) throw new Error('Offline');}},
            {reload: ({onFinish}: any) => {reloads++; finish = onFinish;}}, () => {}, () => {},
            {documentElement: {dataset: {}, hasAttribute: () => false}},
            async () => {if (syncFails) throw new Error('Offline');}, false,
        );
        const done = refresh();
        for (let i = 0; i < 5; i++) await Promise.resolve();
        assert.equal(state.value, true);
        assert.equal(reloads, 1);
        let joinedFinished = false;
        const joined = refresh().then(() => {joinedFinished = true;});
        await Promise.resolve();
        assert.equal(joinedFinished, false);
        assert.equal(reloads, 1);
        finish!();
        await Promise.all([done, joined]);
        assert.equal(joinedFinished, true);
        assert.equal(state.value, false);
    }
});

test('compiles the refresh control and shell and keeps refresh as a pull gesture without a header button', () => {
    const component = readFileSync(new URL('../resources/js/Components/PullToRefresh.vue', import.meta.url), 'utf8');
    for (const [filename, source] of [['PullToRefresh.vue', component], ['AppShell.vue', shell]]) {
        const {descriptor} = parse(source);
        assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename, id: 'refresh'}).errors, []);
    }
    assert.doesNotMatch(shell, /aria-label="Refresh"/);
    assert.match(shell, /:refresh="syncOnResume"/);
    const refreshControl = shell.match(/<PullToRefresh[^>]*>/)?.[0];
    assert.ok(refreshControl);
    assert.doesNotMatch(refreshControl, /:disabled="[^"]*syncInProgress/);
});
