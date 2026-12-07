export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

export interface FoodProduct {
    type?: 'product';
    id: string;
    barcode: string;
    name: string;
    brand?: string | null;
    image_url?: string | null;
    nutrition_unit?: string | null;
    calories_per_100: number;
    protein_per_100: number;
    carbs_per_100: number;
    fat_per_100: number;
}

export interface PreviousMeal {
    type: 'previous_meal';
    id: string;
    source_type: string;
    name: string;
    brand?: string | null;
    image_url?: string | null;
    portion_quantity: number | null;
    portion_unit: string | null;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
}

export type FoodSearchResult = FoodProduct | PreviousMeal;

export interface PortionOption {
    label?: string;
    quantity: number;
    unit: string;
}

export function smartMealType(): MealType {
    const hour = new Date().getHours();

    if (hour < 10) return 'breakfast';
    if (hour < 14) return 'lunch';
    if (hour < 20) return 'dinner';

    return 'snacks';
}

export function formatMacro(value: number) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function previousMealPortionLabel(meal: PreviousMeal): string {
    if (meal.portion_quantity === null) {
        return '';
    }

    const quantity = formatMacro(Number(meal.portion_quantity));

    return meal.source_type === 'recipe'
        ? `${quantity} serving${Number(meal.portion_quantity) === 1 ? '' : 's'}`
        : `${quantity}${meal.portion_unit ?? ''}`;
}
