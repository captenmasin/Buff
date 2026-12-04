import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {ref} from 'vue';
import {measurementTrend, measurementSparkline, type MeasurementMetric} from '../resources/js/progressMeasurements.ts';

const metric = (date: string, waist_cm: number | null): MeasurementMetric => ({date, waist_cm, chest_cm: null, hips_cm: null, upper_arm_cm: null, thigh_cm: null});

test('mounts charts on first opening and retains them while closing or switching measurements', () => {
    const source = readFileSync(new URL('../resources/js/Components/BodyMeasurements.vue', import.meta.url), 'utf8');
    const declaration = source.match(/function toggleMeasurement\([^]*?\n\}/)?.[0];
    assert.ok(declaration);
    const expanded = ref<string | null>(null);
    const mountedCharts = ref(new Set<string>());
    const toggle = new Function('expanded', 'mountedCharts', `${stripTypeScriptTypes(declaration)}; return toggleMeasurement;`)(expanded, mountedCharts);

    assert.equal(mountedCharts.value.size, 0);
    toggle('chest_cm');
    assert.equal(expanded.value, 'chest_cm');
    toggle('chest_cm');
    assert.equal(expanded.value, null);
    assert.equal(mountedCharts.value.has('chest_cm'), true);
    toggle('waist_cm');
    toggle('hips_cm');
    assert.equal(expanded.value, 'hips_cm');
    assert.deepEqual([...mountedCharts.value], ['chest_cm', 'waist_cm', 'hips_cm']);
});

test('compares the first and last recorded measurements in the selected period', () => {
    const history = [metric('2026-12-03', 80), metric('2026-11-01', 85), metric('2026-11-20', null)];

    const trend = measurementTrend(history, 'waist_cm', 'cm');

    assert.equal(trend.change, -5);
    assert.equal(trend.date, '2026-12-03');
    assert.deepEqual(trend.points.map(point => point.measurement), [85, 80]);
    assert.equal(history[0].date, '2026-12-03');
});

test('converts measurement values and changes into the selected display unit', () => {
    const trend = measurementTrend([metric('2026-11-01', 101.6), metric('2026-12-03', 99.06)], 'waist_cm', 'in');

    assert.deepEqual(trend.points.map(point => point.measurement), [40, 39]);
    assert.equal(trend.change, -1);
});

test('does not invent a change from a single reading or missing measurements', () => {
    assert.equal(measurementTrend([metric('2026-12-03', 80)], 'waist_cm', 'cm').change, null);
    assert.deepEqual(measurementTrend([metric('2026-12-03', null)], 'waist_cm', 'cm'), {points: [], date: null, change: null});
    assert.equal(measurementSparkline([]), '');
});

test('spaces sparkline readings by date and handles unchanged measurements', () => {
    const trend = measurementTrend([metric('2026-12-01', 80), metric('2026-12-02', 80), metric('2026-12-03', 80)], 'waist_cm', 'cm');

    assert.equal(measurementSparkline(trend.points), '2,28 48,28 94,28');
    assert.equal(trend.change, 0);
});
