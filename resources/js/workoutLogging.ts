import type {Component} from 'vue';
import {PhBarbell as Barbell, PhBicycle as Bicycle, PhDotsThreeCircle as Other, PhLightning as Lightning, PhPersonSimpleRun as Run, PhPersonSimpleSwim as Swim, PhPersonSimpleTaiChi as Yoga, PhPersonSimpleWalk as Walk} from '@phosphor-icons/vue';

export const workoutTypes = [
    {value: 'walking', label: 'Walking'},
    {value: 'running', label: 'Running'},
    {value: 'cycling', label: 'Cycling'},
    {value: 'strength', label: 'Strength training'},
    {value: 'swimming', label: 'Swimming'},
    {value: 'yoga', label: 'Yoga'},
    {value: 'hiit', label: 'HIIT'},
    {value: 'other', label: 'Other'},
] as const;

export const workoutEfforts = [
    {value: 'easy', label: 'Easy'},
    {value: 'moderate', label: 'Moderate'},
    {value: 'hard', label: 'Hard'},
] as const;

export interface WorkoutEntry {
    id: string;
    title: string;
    calories_burned: number;
    logged_time: string | null;
    duration_seconds: number | null;
    workout_type: string | null;
    effort: string | null;
    notes: string | null;
    source_type: string;
    external_source?: string | null;
}

export const workoutTypeIcons: Record<string, Component> = {
    walking: Walk,
    running: Run,
    cycling: Bicycle,
    strength: Barbell,
    swimming: Swim,
    yoga: Yoga,
    hiit: Lightning,
    other: Other,
};

export interface WorkoutDraft {
    date: string;
    title: string;
    workout_type: string;
    duration_seconds: number | null;
    effort: string;
    notes: string;
    calories_burned: number | null;
    time: string;
}

// Keep unfinished workouts in memory only, scoped to their original day or record.
export const workoutDrafts = new Map<string, WorkoutDraft>();

export function totalWorkoutMinutes(workouts: Pick<WorkoutEntry, 'duration_seconds'>[]): number | null {
    const recorded = workouts.filter(workout => workout.duration_seconds != null && workout.duration_seconds > 0);
    if (!recorded.length) return workouts.length ? null : 0;

    return Math.max(1, Math.round(recorded.reduce((total, workout) => total + workout.duration_seconds!, 0) / 60));
}
