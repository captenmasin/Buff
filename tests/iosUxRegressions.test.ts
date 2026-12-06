import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {compile} from 'tailwindcss';
import {nativephpHotFile} from '../vendor/nativephp/mobile/resources/js/vite-plugin.js';

const appSource = readFileSync(new URL('../resources/js/app.ts', import.meta.url), 'utf8');
const appStyles = readFileSync(new URL('../resources/css/app.css', import.meta.url), 'utf8');
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const bodyProfileEditorSource = readFileSync(new URL('../resources/js/Components/BodyProfileEditor.vue', import.meta.url), 'utf8');
const dailyTargetsEditorSource = readFileSync(new URL('../resources/js/Components/DailyTargetsEditor.vue', import.meta.url), 'utf8');
const goalsSource = readFileSync(new URL('../resources/js/Pages/Settings/Goals.vue', import.meta.url), 'utf8');
const mealTypePickerSource = readFileSync(new URL('../resources/js/Components/Add/MealTypePicker.vue', import.meta.url), 'utf8');
const onboardingSource = readFileSync(new URL('../resources/js/Pages/Onboarding.vue', import.meta.url), 'utf8');
const progressSource = readFileSync(new URL('../resources/js/Pages/Progress.vue', import.meta.url), 'utf8');
const calendarSource = readFileSync(new URL('../resources/js/Components/ui/calendar/Calendar.vue', import.meta.url), 'utf8');
const recipeModeSource = readFileSync(new URL('../resources/js/Components/RecipeMode.vue', import.meta.url), 'utf8');
const todaySource = readFileSync(new URL('../resources/js/Pages/Today.vue', import.meta.url), 'utf8');
const viteConfigSource = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
const inputSource = readFileSync(new URL('../resources/js/Components/ui/input/Input.vue', import.meta.url), 'utf8');

test('disables pinch zoom and resizes app layouts for the keyboard', () => {
    const view = readFileSync(new URL('../resources/views/app.blade.php', import.meta.url), 'utf8');
    const viewport = view.match(/name="viewport" content="([^"]+)"/)?.[1].split(',').map((value) => value.trim()) ?? [];

    assert.ok(viewport.includes('width=device-width'));
    assert.ok(viewport.includes('viewport-fit=cover'));
    assert.ok(viewport.includes('interactive-widget=resizes-content'));
    assert.ok(viewport.includes('maximum-scale=1'));
    assert.ok(viewport.includes('user-scalable=no'));
});

test('matches the page background to browser chrome and the native shell', () => {
    const view = readFileSync(new URL('../resources/views/app.blade.php', import.meta.url), 'utf8');
    const nativeTheme = readFileSync(new URL('../config/native-ui.php', import.meta.url), 'utf8');
    for (const [theme, color] of [['light', '#ffffff'], ['dark', '#171818']]) {
        const palette = appStyles.match(theme === 'light' ? /:root\s*\{([^}]+)\}/ : /\.dark\s*\{([^}]+)\}/)?.[1] ?? '';
        const background = palette.match(/--background:\s*([^;]+);/)?.[1];
        const resolvedBackground = background?.replace(/var\((--[\w-]+)\)/g, (_, token) => appStyles.match(new RegExp(`${token}:\\s*([^;]+);`))?.[1] ?? '');

        assert.ok(view.includes(`name="theme-color" media="(prefers-color-scheme: ${theme})" content="${color}"`));
        assert.equal(resolvedBackground, color, theme);
        assert.match(nativeTheme, new RegExp(`'${theme}' => \\[\\s*[^\\]]*'background' => '${color.toUpperCase()}'`));
    }
});

test('uses the visible viewport and contains nested app scrolling', () => {
    const setupFlow = readFileSync(new URL('../resources/js/Components/SetupFlow.vue', import.meta.url), 'utf8');

    assert.match(appStyles, /body\s*\{[^}]*min-height: 100dvh;/);
    assert.match(appStyles, /\.app-sidebar\s*\{[^}]*overscroll-behavior: contain;/);
    assert.match(setupFlow, /<section class="[^"]*overflow-y-auto[^"]*overscroll-contain/);
});

test('keeps calendar form controls large enough to avoid focus zoom', () => {
    const nativeSelect = readFileSync(new URL('../resources/js/Components/ui/native-select/NativeSelect.vue', import.meta.url), 'utf8');
    const select = nativeSelect.match(/<select\b[^]*?>/)?.[0] ?? '';

    assert.match(select, /\btext-base\b/);
    assert.doesNotMatch(select, /\btext-(?:xs|sm)\b/);
});

test('protects control labels from long press and provides immediate press feedback', () => {
    const controls = appStyles.match(/:where\(button, \[role='button'\], \[data-slot='button'\], summary, \[data-drawer-handle\]\)\s*\{([^}]+)\}/)?.[1] ?? '';

    assert.match(controls, /-webkit-user-select: none;/);
    assert.match(controls, /user-select: none;/);
    assert.match(controls, /-webkit-touch-callout: none;/);
    assert.match(appStyles, /:active:not\(:disabled\):not\(\[aria-disabled='true'\]\)\s*\{[^}]*opacity: 0\.8;/);
    assert.doesNotMatch(appStyles, /(?:html|body)\s*\{[^}]*user-select:\s*none/);
});

test('builds and launches iOS through the NativePHP asset and request pipeline', () => {
    assert.equal(packageJson.scripts['build:ios'], 'vite build --mode=ios');
    assert.equal(packageJson.scripts['native:ios'], 'pnpm run build:ios && php artisan native:run ios');
    assert.match(viteConfigSource, /hotFile: nativephpHotFile\(\)/);
    assert.match(viteConfigSource, /nativephpMobile\(\)/);
    assert.match(appSource, /http\.setClient\(axiosAdapter\(axios\)\)/);
});

test('native build scripts use platform flags recognized by NativePHP', () => {
    const originalArgs = process.argv;

    try {
        for (const platform of ['ios', 'android']) {
            process.argv = [...originalArgs.slice(0, 2), ...packageJson.scripts[`build:${platform}`].split(' ').slice(1)];

            assert.equal(nativephpHotFile(), `public/${platform}-hot`);
        }
    } finally {
        process.argv = originalArgs;
    }
});

test('insets native date and time picker indicators', () => {
    assert.match(appStyles, /\[data-slot='input'\]::-webkit-calendar-picker-indicator \{\s+margin-right: 0\.375rem;/);
});

test('disables native theme sizing only for shared time inputs', async () => {
    const inputClasses = inputSource.match(/'([^'\n]+h-12[^'\n]+)'/)?.[1].split(/\s+/) ?? [];
    const compiler = await compile('@tailwind utilities;');
    const styles = compiler.build(inputClasses.filter((value) => value.includes('appearance-')));

    assert.match(styles, /\[type=time\]\s*\{\s*appearance: none;/);
    assert.doesNotMatch(styles, /\.appearance-none\s*\{/);
    assert.match(inputSource, /h-12 w-full min-w-0/);
});

test('retains native time inputs and caller sizing for workouts and reminders', () => {
    const paths = ['Components/Add/WorkoutEditor.vue', 'Pages/Settings/Reminders.vue'];

    for (const path of paths) {
        const source = readFileSync(new URL(`../resources/js/${path}`, import.meta.url), 'utf8');
        const field = source.match(/<Input\b[^>]*type="time"[^>]*>/)?.[0] ?? '';

        assert.match(field, /v-model=/, path);
        assert.doesNotMatch(field, /appearance-auto|@(?:click|focus)\.prevent/, path);

        if (path === 'Pages/Settings/Reminders.vue') {
            assert.match(field, /w-34 shrink-0/);
            assert.doesNotMatch(field, /@change=/);
        }
    }
});

test('defaults recipe logs from the current time when the optional meal query is empty', () => {
    assert.equal(recipeModeSource.match(/props\.meal \|\| smartMealType\(\)/g)?.length, 2);
    assert.match(recipeModeSource, /if \(hour < 10\) return 'breakfast';/);
    assert.match(recipeModeSource, /if \(hour < 14\) return 'lunch';/);
    assert.match(recipeModeSource, /if \(hour < 20\) return 'dinner';/);
    assert.match(recipeModeSource, /logForm\.errors\.meal_type/);
    assert.match(recipeModeSource, /logForm\.errors\.servings/);
});

test('renders meal choices as a distinct selection control', () => {
    assert.doesNotMatch(mealTypePickerSource, /rounded-xl border border-border bg-muted p-3/);
    assert.match(mealTypePickerSource, /role="radiogroup" aria-label="Meal type"/);
    assert.match(mealTypePickerSource, /variant="surface"/);
    assert.match(mealTypePickerSource, /modelValue === mealType \? 'bg-brand-violet\/10 text-link hover:bg-brand-violet\/15 dark:border-food dark:bg-food\/20 dark:font-semibold dark:text-food dark:hover:bg-food\/25' : ''/);
    assert.match(mealTypePickerSource, /:aria-checked="modelValue === mealType"/);
});

test('shows the macro allocation around the calorie input with named preset choices', () => {
    assert.match(dailyTargetsEditorSource, /class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Macro split"/);
    assert.match(dailyTargetsEditorSource, /preset\.protein\}% protein/);
    assert.match(dailyTargetsEditorSource, /:aria-checked="activePreset === index"/);
    assert.match(dailyTargetsEditorSource, /v-for="segment in macroRingSegments"/);
    assert.match(dailyTargetsEditorSource, /\['protein', 'carbs', 'fat'\] as const/);
});

test('makes protein, carbs and fat sliders show their gram amounts while editing', () => {
    assert.match(dailyTargetsEditorSource, /v-for="macro in macros"[^]*?type="range"/);
    assert.match(dailyTargetsEditorSource, /@input="updateCustomInput\(macro\.key, \$event\)"/);
    assert.match(dailyTargetsEditorSource, /:aria-label="`\$\{macro\.label\} percentage`"/);
    assert.match(dailyTargetsEditorSource, /:aria-valuetext="macro\.grams === null \? `\$\{macro\.percent\} percent` : `\$\{macro\.percent\} percent, \$\{Math\.round\(macro\.grams\)\} grams`"/);
    assert.doesNotMatch(dailyTargetsEditorSource, /Changing one percentage rebalances/);
    assert.doesNotMatch(dailyTargetsEditorSource, /key === 'fat'\) \{\s*return/);
});

test('keeps onboarding measurements canonical and validates displayed weight bounds', () => {
    assert.match(onboardingSource, /let syncingDisplayUnits = false/);
    assert.match(onboardingSource, /Number\(form\.age\) <= 18/);
    assert.match(onboardingSource, /weight >= 20 && weight <= 1000/);
    assert.match(onboardingSource, /:min="currentWeightMinimum" :max="weightMaximum"/);
    assert.match(onboardingSource, /:min="targetWeightMinimum" :max="weightMaximum"/);
});

test('uses cloud weight limits in the selected unit for onboarding and progress', () => {
    assert.match(onboardingSource, /currentWeightMinimum = computed\(\(\) => weightFromKg\(20, form\.weight_unit\)/);
    assert.equal(onboardingSource.match(/weight >= 20 && weight <= 1000/g)?.length, 2);
    assert.match(progressSource, /weightMinimum = computed\(\(\) => weightFromKg\(20, props\.preferences\.weight_unit\)/);
    assert.match(progressSource, /weightMaximum = computed\(\(\) => weightFromKg\(1000, props\.preferences\.weight_unit\)/);
    assert.match(progressSource, /<NumberField[^\n]*:model-value="metricForm\.weight_kg[^\n]*:min="weightMinimum" :max="weightMaximum"/);
});

test('mirrors server profile and goal bounds while allowing optional selectors to clear', () => {
    assert.equal(bodyProfileEditorSource.match(/<SelectItem :value="unsetSelection">Not set<\/SelectItem>/g)?.length, 1);
    assert.match(bodyProfileEditorSource, /aria-label="Clear activity level" @click="activityLevel = ''"/);
    assert.match(bodyProfileEditorSource, /:min="50" :max="260"/);
    assert.match(goalsSource, /weightFromKg\(20, props\.preferences\.weight_unit\)/);
    assert.match(goalsSource, /:disabled="!form\.isDirty \|\| !targetsValid"/);
});

test('closes the workout editor from the successful Inertia callback', () => {
    const closeWorkoutEditor = todaySource.match(/function closeWorkoutEditor\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';

    assert.match(todaySource, /<WorkoutEditor[^>]*@saved="closeWorkoutEditor"/);
    assert.doesNotMatch(closeWorkoutEditor, /editWorkoutForm\.processing/);
    assert.match(closeWorkoutEditor, /selectedWorkout\.value = null/);
});

test('does not render the meal editor after its selected meal is cleared', () => {
    assert.match(todaySource, /v-if="mealSheetMode === 'details' && selectedMeal"/);
    assert.match(todaySource, /v-else-if="mealSheetMode === 'edit' && selectedMeal"/);
    assert.doesNotMatch(todaySource, /<div v-else key="edit">/);
});

test('makes meal day, repeat, edit errors, and recipe portions explicit', () => {
    assert.match(todaySource, /:model-value="selectedDate"/);
    assert.match(todaySource, />Repeat<\/Button>/);
    assert.match(todaySource, /editMealForm\.errors\.name/);
    assert.match(todaySource, /editMealForm\.errors\.meal_type/);
    assert.match(todaySource, /serving\$\{Number\(entry\.portion_quantity\) === 1 \? '' : 's'\}/);
});

test('initializes calendars from their selected value and closes a reselected day', () => {
    const declaration = todaySource.match(/function selectDate\([^]*?(?=\nfunction closeDateDrawer)/)?.[0];
    assert.ok(declaration);
    const destinations: (string | undefined)[] = [];
    const selectDate = new Function('props', 'closeDateDrawer', `${stripTypeScriptTypes(declaration)}; return selectDate;`)(
        {summary: {date: '2026-12-02'}, workoutsOnly: false},
        (destination?: string) => destinations.push(destination),
    );

    selectDate({toString: () => '2026-12-02'});
    selectDate({toString: () => '2026-12-01'});
    selectDate(undefined);

    assert.deepEqual(destinations, [undefined, '/?date=2026-12-01']);
    assert.match(calendarSource, /Array\.isArray\(props\.modelValue\) \? props\.modelValue\[0\] : props\.modelValue/);
    assert.match(todaySource, /<Calendar\b[^>]*prevent-deselect[^>]*@update:model-value="selectDate"/);
});

test('keeps date errors and health actions available on an empty day', () => {
    assert.match(todaySource, /v-if="dateError"[^>]*role="alert"/);
    assert.match(todaySource, /<section[^>]*aria-labelledby="workouts-heading"/);
    assert.match(todaySource, /v-if="showHealthConnect && healthImport\?\.state\.available"/);
});

test('clears corrected workout edit errors immediately', () => {
    for (const field of ['title', 'calories_burned', 'time']) {
        const workoutEditor = readFileSync(new URL('../resources/js/Components/Add/WorkoutEditor.vue', import.meta.url), 'utf8');
        assert.match(workoutEditor, new RegExp(`workoutForm\\.clearErrors\\('${field}'\\)`));
    }
});
