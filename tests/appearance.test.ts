import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test, {type TestContext} from 'node:test';
import {computed, createSSRApp, effectScope, reactive, ref, watch} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {applyAppearance, shouldReduceMotion} from '../resources/js/appearance.ts';

const appearancePageSource = readFileSync(new URL('../resources/js/Pages/Settings/Appearance.vue', import.meta.url), 'utf8');
const weeklyPageSource = readFileSync(new URL('../resources/js/Pages/Weekly.vue', import.meta.url), 'utf8');

test('matches browser chrome and native controls to the selected appearance', (context) => {
    const originals = ['window', 'document'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
    let dark = false;
    let systemDark = false;
    let stored = 'system';
    const metas = [{content: ''}, {content: ''}];
    const root = {
        classList: {toggle: (_name: string, enabled: boolean) => { dark = enabled; }},
        style: {colorScheme: ''},
    };

    context.after(() => {
        for (const [key, descriptor] of originals) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
        }
    });
    Object.defineProperty(globalThis, 'document', {configurable: true, value: {
        documentElement: root,
        querySelectorAll: () => metas,
    }});
    Object.defineProperty(globalThis, 'window', {configurable: true, value: {
        localStorage: {getItem: () => stored},
        matchMedia: () => ({matches: systemDark}),
        getComputedStyle: () => ({backgroundColor: dark ? 'rgb(21, 22, 22)' : 'rgb(245, 246, 246)'}),
    }});

    for (const [appearance, prefersDark, expectedScheme, expectedColor] of [
        ['system', false, 'light', 'rgb(245, 246, 246)'],
        ['system', true, 'dark', 'rgb(21, 22, 22)'],
        ['light', true, 'light', 'rgb(245, 246, 246)'],
        ['dark', false, 'dark', 'rgb(21, 22, 22)'],
    ] as const) {
        stored = appearance;
        systemDark = prefersDark;

        applyAppearance();

        assert.equal(root.style.colorScheme, expectedScheme);
        assert.deepEqual(metas.map((meta) => meta.content), [expectedColor, expectedColor]);
    }
});

test('reduces motion when requested by the user or their device', () => {
    assert.equal(shouldReduceMotion(false, false), false);
    assert.equal(shouldReduceMotion(true, false), true);
    assert.equal(shouldReduceMotion(false, true), true);
});

test('rechecks the Android system motion setting when the app resumes', () => {
    const appShellSource = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');

    assert.match(appShellSource, /import \{applyReducedMotion} from '\.\.\/appearance'/);
    assert.match(appShellSource, /async function syncOnResume\(\) \{\s+applyReducedMotion\(\)/);
});

test('gives cards a distinct surface against the dark app background', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');

    assert.match(styles, /--brand-charcoal: #151616;/);
    assert.match(styles, /\.dark \{[\s\S]*?--background: #171818;/);
    assert.match(styles, /\.dark \{[\s\S]*?--card: #1c1d1d;/);
});

test('uses shared tabs for roundup choices', () => {
    assert.match(weeklyPageSource, /<Tabs[^>]*label="Date selection mode"/);
});

function appearanceEditor(context: TestContext) {
    const script = appearancePageSource.slice(appearancePageSource.indexOf('const savedPreferences ='), appearancePageSource.indexOf('</script>'));
    const saved: unknown[] = [];
    const notifications: string[] = [];
    const previews: string[] = [];
    const unmount: Array<() => void> = [];
    const systemListeners = new Set<() => void>();
    const scope = effectScope();
    context.after(() => scope.stop());
    const editor = scope.run(() => new Function('computed', 'reactive', 'ref', 'watch', 'onMounted', 'onBeforeUnmount', 'window', 'applyAppearance', 'storedAppearance', 'storedReducedMotion', 'saveAppearance', 'saveReducedMotion', 'toast', `
        ${stripTypeScriptTypes(script)}
        return {preferences, isDirty, appearanceOptions, resetAppearance, savePreferences};
    `)(computed, reactive, ref, watch,
        (callback: () => void) => callback(), (callback: () => void) => unmount.push(callback),
        {matchMedia: () => ({addEventListener: (_event: string, callback: () => void) => systemListeners.add(callback), removeEventListener: (_event: string, callback: () => void) => systemListeners.delete(callback)})},
        (appearance: string) => previews.push(appearance), () => 'system', () => false,
        (appearance: string) => saved.push(appearance),
        (reduceMotion: boolean) => saved.push(reduceMotion),
        {success: (message: string) => notifications.push(message)}));

    return {editor, saved, notifications, previews, leave: () => unmount.forEach(callback => callback()), systemChange: () => systemListeners.forEach(callback => callback()), systemListeners};
}

test('appearance changes preview without saving and Reset restores both saved preferences', (context) => {
    const {editor, saved, notifications, previews} = appearanceEditor(context);
    assert.equal(editor.isDirty.value, false);

    editor.preferences.appearance = 'dark';
    editor.preferences.reduceMotion = true;

    assert.equal(editor.isDirty.value, true);
    assert.deepEqual(saved, []);
    assert.deepEqual(notifications, []);
    assert.deepEqual(previews, ['dark']);

    editor.resetAppearance();

    assert.deepEqual({...editor.preferences}, {appearance: 'system', reduceMotion: false});
    assert.equal(editor.isDirty.value, false);
    assert.deepEqual(saved, []);
    assert.deepEqual(previews, ['dark', 'system']);
});

test('Save applies both appearance preferences and updates the Reset baseline', (context) => {
    const {editor, saved, notifications} = appearanceEditor(context);
    editor.savePreferences();
    assert.deepEqual(saved, []);
    editor.preferences.appearance = 'dark';
    editor.preferences.reduceMotion = true;

    editor.savePreferences();

    assert.deepEqual(saved, ['dark', true]);
    assert.deepEqual(notifications, ['Saved']);
    assert.equal(editor.isDirty.value, false);

    editor.preferences.appearance = 'light';
    editor.preferences.reduceMotion = false;
    editor.resetAppearance();

    assert.deepEqual({...editor.preferences}, {appearance: 'dark', reduceMotion: true});
    editor.savePreferences();
    assert.deepEqual(saved, ['dark', true]);
});

test('leaving appearance discards a preview and removes the system listener', (context) => {
    const {editor, previews, saved, leave, systemListeners} = appearanceEditor(context);
    editor.preferences.appearance = 'dark';

    leave();

    assert.deepEqual(previews, ['dark', 'system']);
    assert.deepEqual(saved, []);
    assert.equal(systemListeners.size, 0);
});

test('leaving after saving restores the new saved theme rather than the initial one', (context) => {
    const {editor, previews, saved, leave} = appearanceEditor(context);
    editor.preferences.appearance = 'dark';
    editor.savePreferences();
    editor.preferences.appearance = 'light';

    leave();

    assert.deepEqual(previews, ['dark', 'light', 'dark']);
    assert.deepEqual(saved, ['dark', false]);
});

test('system appearance changes keep the current preview selected', (context) => {
    const {editor, previews, saved, systemChange} = appearanceEditor(context);
    editor.preferences.appearance = 'dark';

    systemChange();

    assert.equal(previews.at(-1), 'dark');
    editor.preferences.appearance = 'system';
    systemChange();
    assert.equal(previews.at(-1), 'system');
    assert.deepEqual(saved, []);
});

test('theme choices are labeled native radios with only the chosen theme checked', async (context) => {
    const template = appearancePageSource.match(/<fieldset[^]*?<\/fieldset>/)?.[0];
    assert.ok(template);

    for (const selected of ['system', 'light', 'dark']) {
        const {editor} = appearanceEditor(context);
        editor.preferences.appearance = selected;

        const html = await renderToString(createSSRApp({
            template,
            components: {Check: {template: '<svg></svg>'}},
            setup: () => editor,
        }));

        assert.match(html, /<legend class="sr-only">Theme<\/legend>/);
        const inputs = [...html.matchAll(/<input\b[^>]*>/g)].map(([input]) => input);
        assert.equal(inputs.length, 3);
        for (const [index, input] of inputs.entries()) {
            assert.match(input, /type="radio" name="appearance"/);
            assert.equal(/\bchecked\b/.test(input), ['system', 'light', 'dark'][index] === selected);
        }
    }
});

test('shared tabs label the group and mark only the selected option', async () => {
    const source = readFileSync(new URL('../resources/js/Components/Tabs.vue', import.meta.url), 'utf8');
    const template = source.split('<template>')[1].split('</template>')[0];

    for (const modelValue of [0, 1]) {
        const html = await renderToString(createSSRApp({
            template,
            components: {Button: {template: '<button><slot /></button>'}},
            setup: () => ({modelValue, label: 'Trend chart', options: [{value: 0, label: 'Weight'}, {value: 1, label: 'Body fat'}]}),
        }));

        assert.match(html, /role="group" aria-label="Trend chart"/);
        const buttons = [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<button\b([^>]+)>([^<]+)<\/button>/g)];
        assert.equal(buttons.length, 2);
        buttons.forEach((button, index) => {
            assert.match(button[1], new RegExp(`aria-pressed="${modelValue === index}"`));
            assert.equal(button[2].trim(), index === 0 ? 'Weight' : 'Body fat');
        });
    }
});

test('labels weekly targets, selected days, and range errors accurately', () => {
    assert.match(weeklyPageSource, /Daily calorie average/);
    assert.match(weeklyPageSource, /Daily macro averages/);
    assert.match(weeklyPageSource, /Targets use your current goal and update when that goal changes\./);
    assert.match(weeklyPageSource, /:aria-current="day\.is_selected \? 'date' : undefined"/);
    assert.match(weeklyPageSource, /page\.props\.errors\?\.start_date/);
    assert.match(weeklyPageSource, /page\.props\.errors\?\.end_date/);
});
