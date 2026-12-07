import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {PhDrop as Droplet, PhEgg as Drumstick, PhBread as Wheat} from '@phosphor-icons/vue';
import {computed, createSSRApp, reactive, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {calorieRemainingAriaLabel} from '../resources/js/calorieRing.ts';
import {totalWorkoutMinutes, workoutTypeIcons, workoutTypes, workoutEfforts} from '../resources/js/workoutLogging.ts';

const source = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
const logoSource = readFileSync(new URL('../resources/js/Components/BuffLogo.vue', import.meta.url), 'utf8');
const summaryTemplate = source.match(/<section\b[^>]*aria-label="Daily summary">[^]*?<\/section>/)?.[0];
const workoutTemplate = source.match(/<section\b[^>]*aria-labelledby="workouts-heading">[^]*?<\/section>/)?.[0];
assert.ok(summaryTemplate);
assert.ok(workoutTemplate);

function render(template: string, values: Record<string, unknown>) {
    return renderToString(createSSRApp({
        template,
        components: {
            Link: {props: ['href'], template: '<a :href="href"><slot /></a>'},
            Button: {props: ['as', 'href', 'disabled'], template: '<component :is="as || \'button\'" :href="href" :disabled="disabled"><slot /></component>'},
            CloseButton: {template: '<button type="button" aria-label="Close" />'},
            Progress: {template: '<div />'},
            CalorieRing: {
                props: ['consumed', 'goal', 'remaining', 'burned'],
                methods: {calorieRemainingAriaLabel},
                template: '<figure>{{ calorieRemainingAriaLabel(consumed, remaining, goal) }} · {{ burned }} kcal burned</figure>',
            },
            ...Object.fromEntries(['Dumbbell', 'TrendingUp', 'ChevronRight', 'Plus', 'RefreshCw', 'EllipsisVertical', 'Pencil', 'Trash2', 'X'].map(name => [name, {template: '<svg />'}])),
            AppSheet: {template: '<section><slot /></section>'},
            Popover: {template: '<div><slot :close="() => {}" /></div>'},
            PopoverTrigger: {template: '<div><slot /></div>'},
            PopoverContent: {template: '<div><slot /></div>'},
            Calendar: {template: '<div data-calendar-grid />'},
            SwipeActions: {
                props: ['label'],
                setup: () => ({showMenu: values.workoutsOnly === true}),
                template: '<div><slot /><template v-if="showMenu"><button :aria-label="`Actions for ${label}`" /><slot name="menu" :close="() => {}" :trigger="null" :run="action => action()" /></template></div>',
            },
            DropdownMenuItem: {template: '<button><slot /></button>'},
            FoodThumbnail: {template: '<span class="size-10" />'},
            CalendarIcon: {template: '<svg />'},
            Settings: {template: '<svg />'},
            OfflineStatus: {template: '<span />'},
            PageHeader: {template: '<header><h1><slot /></h1><slot name="actions" /></header>'},
            BuffLogo: {
                props: {subscriptionActive: Boolean, large: Boolean, onAccent: Boolean},
                template: logoSource.slice(logoSource.indexOf('<template>') + 10, logoSource.lastIndexOf('</template>')),
                setup: () => ({publicAssetUrl: (path: string) => path}),
            },
        },
        setup: () => ({workoutsOnly: false, dateLoading: false, week: [], roundupLoggedDays: 0, roundupChartMaximum: 1, path: '/', usesRightRail: false, usesExpandedPhone: false, usesUnfoldedPhone: false, page: {props: {buff: {dev_url: null}}}, totalWorkoutMinutes, workoutTypeIcons, workoutTypes, workoutEfforts, ...values}),
    }).provide('weight', 'duotone').provide('size', 24));
}

test('shows the shared themed header with a home link and the account’s Plus status', async () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const header = shell.match(/<header class="app-header[^]*?<\/header>/)?.[0];
    assert.ok(header);

    for (const subscriptionActive of [false, true]) {
        const html = await render(header, {subscriptionActive});

        assert.match(html, /<a href="\/"[^>]*aria-label="Buff(?: Plus)? home"/);
        assert.match(html, subscriptionActive ? /src="\/logo-plus-ink.svg"/ : /src="\/logo-ink.svg"/);
        assert.match(html, subscriptionActive ? /src="\/logo-plus-green.svg"[^>]*class="hidden h-auto w-full dark:block"/ : /src="\/logo-green.svg"[^>]*class="hidden h-auto w-full dark:block"/);
        assert.doesNotMatch(html, /logo-dark.svg|Select date|aria-haspopup|<button/);
    }

    assert.doesNotMatch(source, /<BuffLogo|home-header/);
});

test('keeps the header Settings gear on compact layouts and leaves it to wide navigation', async () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const header = shell.match(/<header class="app-header[^]*?<\/header>/)?.[0];
    assert.ok(header);

    for (const path of ['/', '/progress', '/workouts', '/settings', '/settings/goals', '/?add=choose']) {
        for (const layout of [{}, {usesRightRail: true}, {usesExpandedPhone: true}, {usesUnfoldedPhone: true}, {usesWideFloatingNavigation: true}]) {
            const declaration = shell.match(/const showsHeaderSettings = computed\([^\n]+/)![0];
            const showsHeaderSettings = new Function('computed', 'usesTabletSettingsNavigation', 'usesRightRail', 'usesExpandedPhone', 'usesUnfoldedPhone', 'usesWideFloatingNavigation', `${declaration}; return showsHeaderSettings;`)(
                computed, ref(false), ref(layout.usesRightRail ?? false), ref(layout.usesExpandedPhone ?? false), ref(layout.usesUnfoldedPhone ?? false), ref(layout.usesWideFloatingNavigation ?? false),
            );
            const html = await render(header, {subscriptionActive: false, path, ...layout, showsHeaderSettings});
            assert.equal(html.includes('href="/settings" aria-label="Settings"'), Object.keys(layout).length === 0);
        }
    }
});

test('includes Workouts and a widescreen Settings destination in the floating navigation', async () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const declaration = shell.match(/const navItems = \[[^]*?\];/)?.[0];
    const navigation = shell.match(/<nav class="bottom-nav-dock[^]*?<\/nav>/)?.[0];
    assert.ok(declaration);
    assert.ok(navigation);
    const icon = {template: '<svg />'};
    const navItems = new Function('Home', 'Scale', 'Dumbbell', `${declaration}; return navItems;`)(icon, icon, icon);
    const html = await render(navigation, {navItems, isActive: (match: string) => match === '/workouts'});

    assert.match(html, /href="\/workouts" aria-label="Workouts" aria-current="page"/);
    assert.match(html, /href="\/" aria-label="Home"/);
    assert.match(html, /href="\/progress" aria-label="Progress"/);
    assert.match(html, /href="\/settings"[^>]*class="[^"]*hidden[^"]*sm:flex/);
});

test('keeps Settings and Add accessible from the widescreen floating dock', async () => {
    const shell = readFileSync(new URL('../resources/js/Layouts/AppShell.vue', import.meta.url), 'utf8');
    const dock = shell.slice(shell.indexOf('<div\n            v-if="!usesNativeTabs && !usesRightRail"'), shell.lastIndexOf('</div>'));
    assert.ok(dock);

    for (const path of ['/', '/settings', '/settings/goals']) {
        const html = await render(dock, {navItems: [], usesNativeTabs: false, usesRightRail: false, hideBottomNavigation: false, addDrawerOpen: false, isActive: (match: string) => path.startsWith(match)});

        assert.match(html, /aria-label="Add"/);
        assert.match(html, /href="\/settings"/);
        assert.equal(/href="\/settings" aria-label="Settings" aria-current="page"/.test(html), path.startsWith('/settings'));
    }
});

test('keeps the working date picker in Home content below the global header', async () => {
    const control = source.match(/<Button\s+ref="dateDrawerTrigger"[^]*?<\/Button>/)?.[0];
    assert.ok(control);
    const html = await render(control, {
        headerDate: 'Wed 2 Dec',
        dateDrawerOpen: false,
    });

    assert.match(html, /aria-label="Select date, Wed 2 Dec"[^]*?Wed 2 Dec <svg/);
    assert.match(html, /aria-haspopup="dialog" aria-expanded="false"/);
    const loadingHtml = await render(control, {headerDate: 'Wed 2 Dec', dateDrawerOpen: false, dateLoading: true});
    assert.match(loadingHtml, /<button[^>]* disabled/);
    assert.match(source, /<PageHeader[^]*?<template #actions>[^]*?ref="dateDrawerTrigger"[^]*?<\/PageHeader>/);
});

test('puts the Go to today action below the calendar without a visible log legend', async () => {
    const drawer = source.match(/<AppSheet\s+:open="dateDrawerOpen"[^]*?<\/AppSheet>/)?.[0];
    assert.ok(drawer);
    const html = await render(drawer, {
        dateDrawerOpen: true,
        isToday: false,
        selectedDate: null,
        trackedDates: ['2026-12-02'],
        closeDateDrawer: () => {},
        finishDateDrawerClose: () => {},
        selectDate: () => {},
    });

    assert.match(html, /data-calendar-grid[^]*<button[^>]*>[^]*?Go to today[^]*?<\/button>/);
    assert.doesNotMatch(html, /Food or workout logged/);
});

for (const workoutsOnly of [false, true]) test(`keeps date navigation on ${workoutsOnly ? 'Workouts' : 'Home'} after the drawer closes`, () => {
    const code = source.match(/function selectDate\([^]*?(?=\nfunction openMeal)/)?.[0];
    assert.ok(code);
    const requests: unknown[][] = [];
    const router = {
        flush: (destination: string) => requests.push(['flush', destination]),
        prefetch: (destination: string) => requests.push(['prefetch', destination]),
        visit: (destination: string, options: {preserveScroll: boolean; onFinish: () => void}) => requests.push(['visit', destination, options]),
    };
    const dateDrawerOpen = ref(true);
    const dateLoading = ref(false);
    const trigger = {value: {$el: {focus: () => {}}}};
    const props = {summary: {date: '2026-12-01'}, workoutsOnly};
    const destination = workoutsOnly ? '/workouts?date=2026-12-02' : '/?date=2026-12-02';
    const handlers = new Function('props', 'router', 'dateDrawerOpen', 'dateDrawerTrigger', 'dateLoading', `${stripTypeScriptTypes(code)}; return {selectDate, closeDateDrawer, finishDateDrawerClose};`)(
        props, router, dateDrawerOpen, trigger, dateLoading,
    );
    const closeEvent = new Event('close', {cancelable: true});

    handlers.selectDate('2026-12-02');
    handlers.closeDateDrawer();
    assert.equal(dateDrawerOpen.value, false);
    assert.equal(dateLoading.value, true);
    assert.deepEqual(requests, [
        ['flush', destination],
        ['prefetch', destination],
    ]);
    handlers.finishDateDrawerClose(closeEvent);
    handlers.finishDateDrawerClose(closeEvent);
    assert.equal(requests.length, 3);
    const [method, url, options] = requests[2] as [string, string, {preserveScroll: boolean; onFinish: () => void}];
    assert.equal(method, 'visit');
    assert.equal(url, destination);
    assert.equal(options.preserveScroll, true);
    assert.equal(dateLoading.value, true);
    options.onFinish();
    assert.equal(dateLoading.value, false);

    dateDrawerOpen.value = true;
    handlers.selectDate('2026-12-01');
    handlers.finishDateDrawerClose(closeEvent);
    assert.equal(requests.length, 3);
    assert.equal(dateLoading.value, false);

    dateDrawerOpen.value = true;
    handlers.closeDateDrawer();
    handlers.finishDateDrawerClose(closeEvent);
    assert.equal(requests.length, 3);
    assert.equal(dateLoading.value, false);

    dateDrawerOpen.value = true;
    handlers.closeDateDrawer(workoutsOnly ? '/workouts' : '/');
    assert.equal(dateLoading.value, true);
    handlers.finishDateDrawerClose(closeEvent);
    const todayOptions = requests.at(-1)?.[2] as {onFinish: () => void};
    todayOptions.onFinish();
    assert.equal(dateLoading.value, false);
});

test('keeps the same content layout for loading and loaded days, including populated meal rows', async () => {
    const content = source.match(/^( +)<div class="[^"]*grid min-w-0 items-start gap-4"[^]*?^\1<\/div>/m)?.[0];
    const contentOpening = source.match(/<div class="[^"]*grid min-w-0 items-start gap-4"[^>]*>/)?.[0];
    assert.ok(content);
    assert.ok(contentOpening);

    for (const workoutsOnly of [false, true]) for (const populated of [false, true]) {
        const values = {
            workoutsOnly,
            summary: {
                date: '2026-12-02', streak: 2, goal: {calories: 2100},
                totals: {calories: 500, calories_remaining: 1600}, log: {burned_calories: 200},
                entries: {breakfast: populated ? [{id: 'meal-1', name: 'Porridge with berries', calories: 500}] : []},
                workouts: populated ? [{id: 'workout-1', title: 'Afternoon walk', logged_time: '14:30', calories_burned: 200}] : [],
            },
            isToday: true, macros: [], macroDetails: [], showHealthConnect: false,
            mealTypes: ['breakfast', 'lunch', 'dinner', 'snacks'],
            mealLabels: {breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks'},
            mealIcons: {breakfast: 'svg', lunch: 'svg', dinner: 'svg', snacks: 'svg'},
            collapsedMeals: {}, mealPhotosCache: new Map(),
            mealCalories: () => 500, mealPortionLabel: () => '1 serving',
        };
        const loaded = await render(content, values);
        const loading = await render(content, {...values, dateLoading: true});
        const contentInsideGrid = (html: string) => html.slice(html.indexOf('>') + 1);

        assert.equal(contentInsideGrid(loading), contentInsideGrid(loaded));
        assert.match(loading, /today-date-loading motion-safe:animate-pulse/);
        if (!workoutsOnly && populated) {
            assert.match(loading, /data-date-placeholder[^>]*>Porridge with berries/);
            assert.match(loading, /data-date-thumbnail/);
        }
    }

    for (const dateLoading of [false, true]) {
        const html = await render(`${contentOpening}<button>Previous day</button></div>`, {dateLoading});
        assert.equal(/\binert(?:[\s>])/.test(html), dateLoading);
        assert.equal(html.includes('aria-hidden="true"'), dateLoading);
        assert.equal(html.includes('today-date-loading'), dateLoading);
        assert.doesNotMatch(html, /display:\s*none/);
    }

    const status = source.match(/<p v-if="dateLoading"[^>]*role="status"[^]*?<\/p>/)?.[0];
    assert.ok(status);
    assert.match(await render(status, {dateLoading: true}), /role="status">Loading day…/);
    assert.doesNotMatch(await render(status, {dateLoading: false}), /Loading day/);
});

test('uses the complete wordmark with a contrasting period on the green header', () => {
    const original = readFileSync(new URL('../public/logo.svg', import.meta.url), 'utf8');
    const ink = readFileSync(new URL('../public/logo-ink.svg', import.meta.url), 'utf8');

    assert.equal(ink, original.replace('fill="#B6FF51"', 'fill="#0F1125"'));
    assert.doesNotMatch(ink, /fill="#B6FF51"/);
});

function renderSummary(remaining = 165) {
    return render(summaryTemplate!, {
        summary: {date: '2026-12-01', totals: {calories: 2050 - remaining, calories_remaining: remaining}, goal: {calories: 2050}, log: {burned_calories: 200}},
        macros: [
            {key: 'protein_g', slug: 'protein', label: 'Protein', icon: Drumstick, consumed: 110, goal: 154},
            {key: 'carbs_g', slug: 'carbs', label: 'Carbs', icon: Wheat, consumed: 260, goal: 205},
            {key: 'fat_g', slug: 'fat', label: 'Fat', icon: Droplet, consumed: 45, goal: 68},
        ],
        macroProgress: () => 50,
    });
}

test('previews the selected week’s logged food days and calorie bars in the roundup link', async () => {
    const start = source.indexOf('<Link v-if="!workoutsOnly" :href="`/weekly');
    assert.ok(start > 0);
    const template = source.slice(start, source.indexOf('</Link>', start) + '</Link>'.length);

    const definitions = source.match(/const roundupLoggedDays[^]*?(?=\nconst displayDate)/)?.[0];
    assert.ok(definitions);
    const props = reactive({week: [0, 1000, 2000, 0, 0, 0, 0].map((consumed_calories, index) => ({date: `2026-11-${23 + index}`, label: ['M', 'T', 'W', 'T', 'F', 'S', 'S'][index], consumed_calories}))});
    const state = new Function('props', 'computed', `${stripTypeScriptTypes(definitions)}; return {roundupLoggedDays, roundupChartMaximum};`)(props, computed);

    for (const calories of [[0, 1000, 2000, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]]) {
        props.week.forEach((day, index) => { day.consumed_calories = calories[index]!; });
        const html = await render(template, {summary: {date: '2026-11-25'}, week: props.week, ...state});

        assert.match(html, /href="\/weekly\?date=2026-11-25"/);
        assert.match(html, /Weekly roundup[^]*Food logged this week/);
        assert.match(html, new RegExp(`tabular-nums\">${calories[2] ? 2 : 0}<span[^>]*> / 7 days`));
        assert.equal((html.match(/class="[^"]*\broundup-bar\b/g) ?? []).length, 7);
        assert.equal((html.match(/transform:scaleY\(0.06\)/g) ?? []).length, calories[2] ? 5 : 7);
        if (calories[2]) {
            assert.match(html, /transform:scaleY\(0.5\)/);
            assert.match(html, /transform:scaleY\(1\)/);
        }
        assert.doesNotMatch(html, /NaN|Infinity|day streak/);
    }
});

test('shows protein once with the other macros and keeps the calorie summary', async () => {
    const html = await renderSummary();

    assert.doesNotMatch(html.match(/<section[^>]*>/)?.[0] ?? '', /\bbg-card\b|\brounded-3xl\b|\bborder-border\b/);
    assert.doesNotMatch(html, /bg-linear|bg-gradient/);
    assert.equal((html.match(/>Protein</g) ?? []).length, 1);
    for (const macro of ['protein', 'carbs', 'fat']) assert.match(html, new RegExp(`href="/macros/${macro}\\?date=2026-12-01"`));
    assert.equal((html.match(/<svg[^>]*viewBox="0 0 256 256"[^>]*aria-hidden="true"/g) ?? []).length, 3);
    assert.equal((html.match(/opacity="0.2"/g) ?? []).length, 3);
    assert.match(html, /1885 of 2050 calories, 165 remaining · 200 kcal burned/);
});

test('keeps an exceeded calorie target explicit after consolidating the summary', async () => {
    const html = await renderSummary(-320);

    assert.match(html, /2370 of 2050 calories, 320 over/);
    assert.doesNotMatch(html, /-320/);
});

function renderWorkouts(populated = false, workoutsOnly = true) {
    return render(workoutTemplate!, {
        workoutsOnly, showHealthConnect: true,
        syncHealthConnect: () => {},
        canSyncHealthConnect: true, healthConnectLoading: false, healthImport: {name: 'Apple Health', state: {available: true}},
        summary: {date: '2026-12-01', log: {burned_calories: populated ? 320 : 0}, workouts: populated ? [{id: 'walk', title: 'Afternoon walk', calories_burned: 320, logged_time: '14:30'}] : []},
    });
}

test('omits the workout section from Home for empty and populated days', async () => {
    for (const populated of [false, true]) {
        const html = await renderWorkouts(populated, false);

        assert.doesNotMatch(html, /<section|workouts-heading|Add workout|Afternoon walk|Sync health workouts/);
    }
});

test('shows logged workouts with their summary, edit and delete actions and health sync on the Workouts tab', async () => {
    const html = await renderWorkouts(true);

    assert.match(html, /Calories burned/);
    assert.match(html, /320<span[^>]*>kcal<\/span>/);
    assert.doesNotMatch(html, /id="today-workout-details" hidden/);
    assert.match(html, /Afternoon walk/);
    assert.match(html, /14:30/);
    assert.match(html, /aria-label="Actions for Afternoon walk"/);
    assert.match(html, />Edit/);
    assert.match(html, />Delete/);
    assert.match(html, /aria-label="Sync health workouts"/);
});

test('keeps workout details and health sync open on the Workouts destination, including empty days', async () => {
    for (const populated of [false, true]) {
        const html = await renderWorkouts(populated);

        assert.doesNotMatch(html, /id="today-workout-details" hidden|aria-expanded/);
        assert.match(html, /aria-label="Sync health workouts"/);
        if (!populated) assert.match(html.replace(/<!--[^]*?-->/g, ''), />Log workout\s*<\/button>/);
        assert.match(html, populated ? /Afternoon walk/ : /No workouts logged/);
    }
});

test('shows Workouts with its date picker and excludes the food dashboard', async () => {
    const start = source.indexOf('<div class="today-page">');
    assert.ok(start > 0);
    const template = source.slice(start, source.indexOf('\n        <AppSheet', start));
    const html = await render(template, {
        workoutsOnly: true,
        summary: {date: '2026-12-01', log: {burned_calories: 0}, workouts: []},
        showHealthConnect: false, dateError: '',
        dateDrawerOpen: false, headerDate: 'Tue 1 Dec', Link: 'a',
    });

    assert.match(html.replace(/<!--[^]*?-->/g, ''), /<h1>Workouts\s*<\/h1>/);
    assert.match(html, /aria-label="Select date, Tue 1 Dec"/);
    assert.match(html, /No workouts logged/);
    assert.doesNotMatch(html, /Food diary|Daily summary|Weekly roundup|day streak/);
});
