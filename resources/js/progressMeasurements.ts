import {measurementFromCm, type MeasurementUnit} from './bodyUnits.ts';
import {parseLocalDate} from './dateFormat.ts';
import type {TrendChartRow} from './progressChart.ts';

export const measurementFields = [
    {key: 'chest_cm', label: 'Chest'},
    {key: 'waist_cm', label: 'Waist'},
    {key: 'hips_cm', label: 'Hips'},
    {key: 'upper_arm_cm', label: 'Upper arm'},
    {key: 'thigh_cm', label: 'Thigh'},
] as const;
export type MeasurementKey = typeof measurementFields[number]['key'];
export type MeasurementMetric = {date: string} & Record<MeasurementKey, number | null>;

export interface BodyMetric extends MeasurementMetric {
    id: string;
    weight_kg: number;
    body_fat_percent: number | null;
    notes: string | null;
    trend_kg: number | null;
}

export function measurementTrend(history: MeasurementMetric[], key: MeasurementKey, unit: MeasurementUnit) {
    const readings = history.filter(metric => metric[key] !== null).sort((a, b) => a.date.localeCompare(b.date));
    const points: TrendChartRow[] = readings.map(metric => ({date: parseLocalDate(metric.date), measurement: measurementFromCm(metric[key], unit)!}));
    const first = points[0]?.measurement;
    const last = points.at(-1)?.measurement;

    return {
        points,
        date: readings.at(-1)?.date ?? null,
        change: points.length > 1 ? Number((last! - first!).toFixed(1)) : null,
    };
}

export function measurementSparkline(points: TrendChartRow[]): string {
    if (points.length < 2) return '';
    const min = Math.min(...points.map(point => point.measurement!));
    const max = Math.max(...points.map(point => point.measurement!));
    const start = points[0].date.getTime();
    const duration = points.at(-1)!.date.getTime() - start;

    return points.map(point => `${2 + (point.date.getTime() - start) / Math.max(1, duration) * 92},${28 - (point.measurement! - min) / Math.max(0.5, max - min) * 24}`).join(' ');
}
