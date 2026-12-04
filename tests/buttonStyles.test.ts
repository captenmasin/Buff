import assert from 'node:assert/strict';
import {globSync, readFileSync} from 'node:fs';
import test from 'node:test';
import {cva} from 'class-variance-authority';

const source = readFileSync(new URL('../resources/js/Components/ui/button/index.ts', import.meta.url), 'utf8');
const declaration = source.slice(source.indexOf('export const buttonVariants'), source.indexOf('export type ButtonVariants')).replace('export const', 'const');
const buttonVariants = new Function('cva', `${declaration}; return buttonVariants;`)(cva);

test('omits focus outlines rings and border changes across the app', () => {
    const styles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
    assert.match(styles, /\*\s*\{\s*@apply border-border outline-none;/);

    for (const path of globSync('resources/js/**/*.{vue,ts}')) {
        assert.doesNotMatch(readFileSync(path, 'utf8'), /focus(?:-visible|-within)?:(?:ring|outline|border)-/, path);
        assert.doesNotMatch(readFileSync(path, 'utf8'), /\bring-(?!0\b)[\w/.-]+/, path);
    }
});

test('uses rounded corners for text buttons and circles for icon buttons', () => {
    for (const variant of ['default', 'outline', 'secondary', 'ghost', 'surface', 'destructive', 'destructive-solid', 'inverse']) {
        const classes = buttonVariants({variant});
        assert.match(classes, /\brounded-xl\b/, variant);
        assert.doesNotMatch(classes, /\brounded-full\b/, variant);
        assert.doesNotMatch(classes, /\brounded-lg\b/, variant);
        assert.match(classes, /disabled:pointer-events-none/);
        assert.doesNotMatch(classes, /focus(?:-visible|-within)?:(?:ring|outline|border)-/);
    }
    assert.match(buttonVariants({variant:'default'}), /bg-primary text-primary-foreground/);
    for (const size of ['icon', 'icon-xs', 'icon-sm', 'icon-lg']) {
        assert.match(buttonVariants({size}), /\brounded-full\b/, size);
    }
    assert.match(buttonVariants({size:'icon'}), /size-12/);
    assert.match(buttonVariants({size:'sm'}), /h-11/);
});

test('gives secondary actions a tonal fill and keeps destructive meaning', () => {
    for (const variant of ['outline', 'secondary', 'surface']) {
        const classes = buttonVariants({variant});
        assert.match(classes, /bg-muted text-foreground/);
        assert.doesNotMatch(classes, /(?:^| )border-border(?: |$)/);
    }
    assert.match(buttonVariants({variant:'destructive'}), /text-destructive/);
    assert.match(buttonVariants({variant:'inverse'}), /bg-card text-foreground/);
});
