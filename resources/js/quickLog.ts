export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

export interface RecentFood {
    type?: 'previous_meal';
    id: string;
    name: string;
    source_type: string;
    date?: string;
    meal_type?: MealType;
    portion_quantity: number | null;
    portion_unit: string | null;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
}

export interface RecentMeal {
    id: string;
    date: string;
    meal_type: MealType;
    name: string;
    calories: number;
    entries: RecentFood[];
}

export interface MealRoutine {
    id: string;
    meal_type: MealType;
    name: string;
    reason: string;
    calories: number;
    protein_g: number;
    entries: RecentFood[];
}

export function currentMealType(hour = new Date().getHours()): MealType {
    if (hour < 10) return 'breakfast';
    if (hour < 14) return 'lunch';
    if (hour < 20) return 'dinner';
    return 'snacks';
}

export function foodPortionLabel(food: RecentFood): string {
    if (food.portion_quantity === null) return 'Review';
    if (food.portion_unit === null) return `${Number(food.portion_quantity)} serving${Number(food.portion_quantity) === 1 ? '' : 's'}`;
    return `${Number(food.portion_quantity)} ${food.portion_unit}`;
}

export function portionNutrition(food: Pick<RecentFood, 'portion_quantity' | 'calories' | 'protein_g' | 'carbs_g' | 'fat_g'>, quantity: number) {
    const factor = Number(food.portion_quantity) > 0 ? Math.max(0, quantity) / Number(food.portion_quantity) : 1;
    return {
        calories: Math.round(food.calories * factor),
        protein_g: Math.round(food.protein_g * factor * 100) / 100,
        carbs_g: Math.round(food.carbs_g * factor * 100) / 100,
        fat_g: Math.round(food.fat_g * factor * 100) / 100,
    };
}
