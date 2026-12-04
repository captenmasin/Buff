import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {PhX as X} from '@phosphor-icons/vue';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';

const source = readFileSync(new URL('../resources/js/Components/CloseButton.vue', import.meta.url), 'utf8');
const template = source.split('<template>')[1].split('</template>')[0];

test('renders the shared circular close button with caller labels, positioning and disabled state', async () => {
    const CloseButton = {
        template,
        components: {
            Button: { template: '<button><slot /></button>' },
            X,
        },
    };
    for (const disabled of [false, true]) {
        const html = await renderToString(createSSRApp({ render: () => h(CloseButton, { 'aria-label': 'Close scanner', class: 'absolute top-4 right-3.5', disabled }) }).provide('weight', 'duotone'));
        assert.match(html, /type="button"/);
        assert.match(html, /variant="secondary"/);
        assert.match(html, /size-10 shrink-0 absolute top-4 right-3.5/);
        assert.match(html, /aria-label="Close scanner"/);
        assert.match(html, /width="20" height="20"[^>]*aria-hidden="true"/);
        assert.doesNotMatch(html, /opacity="0.2"/);
        assert.equal(/\sdisabled(?:[\s>]|="")/.test(html), disabled);
    }
});

test('all dialog, sheet and camera close controls use the shared button', () => {
    const paths = [
        'Components/ui/dialog/DialogContent.vue', 'Components/ui/sheet/SheetContent.vue',
        'Components/Add/QuickFoodLog.vue', 'Components/Add/MealEditor.vue',
        'Components/Add/FoodEditorSheet.vue', 'Components/Add/FoodEntrySheet.vue',
        'Pages/Today.vue', 'Pages/Progress.vue', 'Pages/Settings.vue', 'Layouts/AppShell.vue',
    ];
    for (const path of paths) {
        const component = readFileSync(new URL(`../resources/js/${path}`, import.meta.url), 'utf8');
        assert.match(component, /<CloseButton\b/, path);
        assert.doesNotMatch(component, /<Button\b[^>]*(?:aria-label="Close|:aria-label="`Close|:aria-label="searchOpen \? 'Close)/, path);
    }
});
