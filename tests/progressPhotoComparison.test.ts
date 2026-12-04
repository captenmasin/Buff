import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {createSSRApp, nextTick, reactive, ref, watch} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {compileTemplate, parse} from 'vue/compiler-sfc';
import {PhCaretLeft, PhCaretRight} from '@phosphor-icons/vue';

const source = readFileSync(new URL('../resources/js/Components/ProgressPhotoComparison.vue', import.meta.url), 'utf8');
const {descriptor} = parse(source);

function comparison() {
    const props = reactive({before: {url: '/before.jpg', date: '1 November', alt: 'Front on 1 November'}, after: {url: '/after.jpg', date: '4 December', alt: 'Front on 4 December'}});
    const script = descriptor.scriptSetup!.content.replace(/^import .*;$/gm, '');
    const state = new Function('defineProps', 'defineEmits', 'ref', 'watch', `
        ${stripTypeScriptTypes(script)}
        return {reveal};
    `)(() => props, () => () => {}, ref, watch);
    const render = () => renderToString(createSSRApp({
        components: {CaretLeft: PhCaretLeft, CaretRight: PhCaretRight},
        template: descriptor.template!.content,
        setup: () => ({...props, ...state, emit: () => {}}),
    }));
    return {...state, props, render};
}

test('compiles the slider comparison template', () => {
    assert.deepEqual(compileTemplate({source: descriptor.template!.content, filename: 'ProgressPhotoComparison.vue', id: 'comparison'}).errors, []);
});

test('reveals both photos through a labeled native range without resizing either image', async () => {
    const state = comparison();
    for (const reveal of [0, 50, 100]) {
        state.reveal.value = reveal;
        const html = await state.render();
        assert.match(html, new RegExp(`clip-path:inset\\(0 ${100 - reveal}% 0 0\\)`));
        assert.match(html, new RegExp(`aria-valuetext="${reveal}% of 1 November revealed; ${100 - reveal}% of 4 December revealed"`));
        assert.match(html, /type="range" min="0" max="100" step="1"/);
        assert.match(html, /aria-label="Photo comparison"/);
        assert.match(html, /data-drawer-no-drag/);
        assert.equal([...html.matchAll(/<img\b[^>]*object-contain/g)].length, 2);
        assert.match(html, /src="\/before.jpg"/);
        assert.match(html, /src="\/after.jpg"/);
    }
});

test('starts each new photo pair halfway revealed', async () => {
    const state = comparison();
    state.reveal.value = 10;
    state.props.before.url = '/other-before.jpg';
    await nextTick();
    assert.equal(state.reveal.value, 50);
    state.reveal.value = 80;
    state.props.after = {...state.props.after, url: '/other-after.jpg'};
    await nextTick();
    assert.equal(state.reveal.value, 50);
});
