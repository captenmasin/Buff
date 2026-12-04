export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

export interface RecipeItem {
    name: string;
    food_product_id: string | null;
    portion_quantity: number;
    portion_unit: 'g' | 'ml';
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
}

export interface RecipeSummary {
    id: string;
    name: string;
    servings: number;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    items: RecipeItem[];
}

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

export function recipeItemFromSearchResult(result: FoodSearchResult): RecipeItem | null {
    const previous = result.type === 'previous_meal';
    const unit = previous ? result.portion_unit : result.nutrition_unit || 'g';
    const quantity = previous ? result.portion_quantity : 100;
    if ((unit !== 'g' && unit !== 'ml') || quantity === null || !Number.isFinite(quantity) || quantity <= 0) return null;

    return {
        name: result.name,
        food_product_id: previous ? null : result.id,
        portion_quantity: quantity,
        portion_unit: unit,
        calories: previous ? result.calories : result.calories_per_100,
        protein_g: previous ? result.protein_g : result.protein_per_100,
        carbs_g: previous ? result.carbs_g : result.carbs_per_100,
        fat_g: previous ? result.fat_g : result.fat_per_100,
    };
}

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
