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
