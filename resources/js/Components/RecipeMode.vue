<script setup lang="ts">
import {toast} from '@yusufceng1z/ding-vue';
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { useForm } from '@inertiajs/vue3';
import {PhPencilSimple as Pencil, PhPlus as Plus, PhTrash as Trash2, PhForkKnife as UtensilsCrossed} from '@phosphor-icons/vue';
import {recipeItemFromSearchResult, type FoodSearchResult, type RecipeItem, type RecipeSummary as Recipe} from '../foodLogging';
import {portionNutrition} from '../quickLog';
import FoodSearchPanel from './Add/FoodSearchPanel.vue';
import MacroSummary from './Add/MacroSummary.vue';
import ConfirmSheet from './ConfirmSheet.vue';
import MealTypePicker from './Add/MealTypePicker.vue';
import Button from './ui/button/Button.vue';
import Input from './ui/input/Input.vue';
import {NumberField, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput} from './ui/number-field';
import Select from './ui/select/Select.vue';
import SelectContent from './ui/select/SelectContent.vue';
import SelectItem from './ui/select/SelectItem.vue';
import SelectTrigger from './ui/select/SelectTrigger.vue';
import SelectValue from './ui/select/SelectValue.vue';

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

const props = withDefaults(defineProps<{
    date: string;
    mealTypes: MealType[];
    recipes: Recipe[];
    meal?: MealType | null;
    embedded?: boolean;
}>(), {
    meal: null,
    embedded: false,
});
const emit = defineEmits<{busy: [busy: boolean]; changed: []; saved: []; title: [title: string]}>();

const creating = ref(false);
const editingRecipe = ref<Recipe | null>(null);
const selectedRecipe = ref<Recipe | null>(null);
const title = computed(() => creating.value ? (editingRecipe.value ? 'Edit recipe' : 'New recipe') : selectedRecipe.value ? 'Log recipe' : 'Recipes');
watch(title, title => emit('title', title), {immediate: true});
const customIngredientId = useId();
const customIngredientOpen = ref(false);
const ingredientTrigger = ref<HTMLButtonElement | null>(null);
const ingredientsList = ref<HTMLElement | null>(null);
const recipeNameId = useId();
const recipeServingsId = useId();
const logServingsId = useId();
const transitionDirection = ref<'forward' | 'back'>('forward');
const pendingRecipeDelete = ref<Recipe | null>(null);
const recipeDeleteError = ref('');
const customItemError = ref('');
const editingItemIndex = ref<number | null>(null);
const ingredientSource = ref<RecipeItem | null>(null);
const ingredientDetailsOpen = ref(false);

const recipeForm = useForm({
    date: props.date,
    drawer: props.embedded,
    name: '',
    servings: 1,
    items: [] as RecipeItem[],
});

const logForm = useForm({
    date: props.date,
    meal_type: props.meal || smartMealType(),
    recipe_id: '',
    servings: 1,
});

watch(() => recipeForm.processing || logForm.processing, busy => emit('busy', busy), {immediate: true});

const customItem = ref(newCustomItem());
const ingredientCalories = computed(() => ingredientSource.value
    ? portionNutrition(ingredientSource.value, Number(customItem.value.portion_quantity)).calories
    : customCalories());

const recipeTotals = computed(() => recipeForm.items.reduce((totals, item) => ({
    calories: totals.calories + item.calories,
    protein_g: totals.protein_g + item.protein_g,
    carbs_g: totals.carbs_g + item.carbs_g,
    fat_g: totals.fat_g + item.fat_g,
}), { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }));

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

function customCalories(): number {
    return Math.round((Number(customItem.value.protein_g) * 4) + (Number(customItem.value.carbs_g) * 4) + (Number(customItem.value.fat_g) * 9));
}

function newCustomItem(): Omit<RecipeItem, 'food_product_id' | 'calories'> {
    return {
        name: '',
        portion_quantity: 100,
        portion_unit: 'g',
        protein_g: 0,
        carbs_g: 0,
        fat_g: 0,
    };
}

function resetRecipeEditor(): void {
    recipeForm.resetAndClearErrors();
    editingRecipe.value = null;
    resetIngredientEditor();
}

function resetIngredientEditor(): void {
    customItem.value = newCustomItem();
    customItemError.value = '';
    customIngredientOpen.value = false;
    editingItemIndex.value = null;
    ingredientSource.value = null;
    ingredientDetailsOpen.value = false;
}

function enterManualIngredient(): void {
    ingredientSource.value = null;
    customItem.value = newCustomItem();
    customItemError.value = '';
    ingredientDetailsOpen.value = true;
}

function setIngredientDraft(item: RecipeItem): void {
    ingredientSource.value = {...item};
    const {name, portion_quantity, portion_unit, protein_g, carbs_g, fat_g} = item;
    customItem.value = {name, portion_quantity, portion_unit, protein_g, carbs_g, fat_g};
    customItemError.value = '';
    ingredientDetailsOpen.value = true;
    customIngredientOpen.value = true;
}

function selectIngredient(result: FoodSearchResult): void {
    const item = recipeItemFromSearchResult(result);
    if (item) setIngredientDraft(item);
}

function editItem(index: number): void {
    editingItemIndex.value = index;
    setIngredientDraft(recipeForm.items[index]);
}

function updateIngredientQuantity(): void {
    if (!ingredientSource.value || !Number.isFinite(customItem.value.portion_quantity)) return;
    const {protein_g, carbs_g, fat_g} = portionNutrition(ingredientSource.value, customItem.value.portion_quantity);
    Object.assign(customItem.value, {protein_g, carbs_g, fat_g});
}

function startCreate(): void {
    resetRecipeEditor();
    transitionDirection.value = 'forward';
    creating.value = true;
    selectedRecipe.value = null;
}

function startEdit(recipe: Recipe): void {
    resetRecipeEditor();
    transitionDirection.value = 'forward';
    creating.value = true;
    selectedRecipe.value = null;
    editingRecipe.value = recipe;
    recipeForm.name = recipe.name;
    recipeForm.servings = recipe.servings;
    recipeForm.items = recipe.items.map((item) => ({...item}));
}

function startLog(recipe: Recipe): void {
    transitionDirection.value = 'forward';
    selectedRecipe.value = recipe;
    creating.value = false;
    logForm.recipe_id = recipe.id;
    logForm.servings = 1;
    logForm.meal_type = props.meal || smartMealType();
    logForm.clearErrors();
}

function returnToRecipes(): void {
    transitionDirection.value = 'back';
    creating.value = false;
    selectedRecipe.value = null;
    logForm.clearErrors();
    resetRecipeEditor();
}

function back(): boolean {
    if (recipeForm.processing || logForm.processing) return true;
    if (!creating.value && !selectedRecipe.value) return false;
    returnToRecipes();
    return true;
}

function handleStandaloneBack(event: Event): void {
    if (props.embedded || event.defaultPrevented || document.querySelector('[data-app-sheet][data-state="open"]')) return;
    if (back()) event.preventDefault();
}

onMounted(() => window.addEventListener('buff:android-back', handleStandaloneBack));
onUnmounted(() => window.removeEventListener('buff:android-back', handleStandaloneBack));

defineExpose({back});

const loggedMacros = computed(() => {
    const recipe = selectedRecipe.value;
    const factor = recipe && Number.isFinite(logForm.servings) ? logForm.servings / Math.max(recipe.servings, 0.1) : 0;

    return {
        calories: Math.round((recipe?.calories ?? 0) * factor),
        protein_g: round((recipe?.protein_g ?? 0) * factor),
        carbs_g: round((recipe?.carbs_g ?? 0) * factor),
        fat_g: round((recipe?.fat_g ?? 0) * factor),
    };
});

function smartMealType(): MealType {
    const hour = new Date().getHours();

    if (hour < 10) return 'breakfast';
    if (hour < 14) return 'lunch';
    if (hour < 20) return 'dinner';

    return 'snacks';
}

function addCustomItem(): void {
    const name = customItem.value.name.trim();
    const portionQuantity = customItem.value.portion_quantity;
    const macroValues = [customItem.value.protein_g, customItem.value.carbs_g, customItem.value.fat_g];

    customItemError.value = '';

    if (!name) {
        customItemError.value = 'Enter an ingredient name.';

        return;
    }

    if (name.length > 120) {
        customItemError.value = 'Ingredient names must be 120 characters or fewer.';

        return;
    }

    if (!Number.isFinite(portionQuantity) || portionQuantity < 0.1 || portionQuantity > 10000) {
        customItemError.value = 'Amount must be between 0.1 and 10,000 g or ml.';

        return;
    }

    if (macroValues.some((value) => !Number.isFinite(value) || value < 0 || value > 1000)) {
        customItemError.value = 'Protein, carbs, and fat must each be between 0 and 1,000 g.';

        return;
    }

    const item: RecipeItem = {
        name,
        food_product_id: ingredientSource.value?.food_product_id ?? null,
        portion_quantity: portionQuantity,
        portion_unit: customItem.value.portion_unit,
        calories: ingredientCalories.value,
        protein_g: macroValues[0],
        carbs_g: macroValues[1],
        fat_g: macroValues[2],
    };
    const editedIndex = editingItemIndex.value;
    if (editedIndex === null) recipeForm.items.push(item);
    else recipeForm.items.splice(editedIndex, 1, item);
    ingredientTrigger.value?.focus({preventScroll: true});
    resetIngredientEditor();
    recipeForm.clearErrors('items');
    toast.success(`${name} ${editedIndex === null ? 'added' : 'updated'}.`);
    void nextTick(() => {
        const item = editedIndex === null ? ingredientsList.value?.lastElementChild : ingredientsList.value?.children.item(editedIndex);
        if (!item) return;
        const reducedMotion = document.documentElement.hasAttribute('data-reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        item.scrollIntoView({block: 'nearest', behavior: reducedMotion ? 'instant' : 'smooth'});
    });
}

function removeItem(index: number): void {
    recipeForm.items.splice(index, 1);
    if (editingItemIndex.value === index) resetIngredientEditor();
    else if (editingItemIndex.value !== null && editingItemIndex.value > index) editingItemIndex.value--;
}

function recipeItemErrors(index: number): string[] {
    const prefix = `items.${index}.`;

    return Object.entries(recipeForm.errors)
        .filter(([field]) => field.startsWith(prefix))
        .map(([, error]) => error);
}

function saveRecipe(): void {
    if (recipeForm.processing) return;
    recipeForm.clearErrors();
    if (!recipeForm.name.trim()) {
        recipeForm.setError('name', 'Enter a recipe name.');
    } else if (recipeForm.name.trim().length > 120) {
        recipeForm.setError('name', 'Recipe names must be 120 characters or fewer.');
    }
    if (!Number.isFinite(recipeForm.servings) || recipeForm.servings < 0.1 || recipeForm.servings > 100) {
        recipeForm.setError('servings', 'Servings must be between 0.1 and 100.');
    }
    if (!recipeForm.items.length) {
        recipeForm.setError('items', 'Add at least one ingredient.');
    }
    const message = Object.values(recipeForm.errors)[0];
    if (message) {
        return;
    }
    if (customItem.value.name.trim() || editingItemIndex.value !== null) {
        recipeForm.setError('items', editingItemIndex.value === null ? 'Add the ingredient you are entering before saving the recipe.' : 'Update or cancel the ingredient you are editing before saving the recipe.');
        return;
    }
    const options = {
        preserveScroll: true,
        onSuccess: () => {
            returnToRecipes();
            emit('changed');
        },
    };

    if (editingRecipe.value) {
        recipeForm.put(`/recipes/${editingRecipe.value.id}`, options);

        return;
    }

    recipeForm.post('/recipes', options);
}

function logRecipe(): void {
    if (logForm.processing) return;
    logForm.clearErrors();
    if (!Number.isFinite(logForm.servings) || logForm.servings < 0.1 || logForm.servings > 100) {
        logForm.setError('servings', 'Servings must be between 0.1 and 100.');
    }
    if (!props.mealTypes.includes(logForm.meal_type)) {
        logForm.setError('meal_type', 'Choose a meal.');
    }
    const message = Object.values(logForm.errors)[0];
    if (message) {
        return;
    }
    logForm.post('/meals/recipe', {
        onSuccess: () => emit('saved'),
    });
}

function requestRecipeDelete(recipe: Recipe): void {
    recipeDeleteError.value = '';
    pendingRecipeDelete.value = recipe;
}
function cancelRecipeDelete(): void {
    if (logForm.processing) {
        return;
    }

    recipeDeleteError.value = '';
    pendingRecipeDelete.value = null;
}
function confirmRecipeDelete(): void {
    const recipe = pendingRecipeDelete.value;

    if (!recipe || logForm.processing) {
        return;
    }

    recipeDeleteError.value = '';
    logForm.delete(`/recipes/${recipe.id}`, {
        preserveScroll: true,
        onSuccess: () => {
            pendingRecipeDelete.value = null;
            emit('changed');
        },
        onError: () => {
            recipeDeleteError.value = 'Couldn’t delete this recipe. Try again.';
        },
        onFinish: () => {
            if (pendingRecipeDelete.value && !recipeDeleteError.value) {
                recipeDeleteError.value = 'Couldn’t delete this recipe. Try again.';
            }
        },
    });
}
</script>

<template>
    <div :class="embedded ? 'flex min-h-0 flex-1 flex-col' : 'space-y-4'">
        <Transition
            mode="out-in"
            enter-active-class="transition-[opacity,transform] duration-200 ease-out motion-reduce:duration-150 motion-reduce:transition-opacity"
            :enter-from-class="transitionDirection === 'forward'
                ? 'translate-x-3 opacity-0 motion-reduce:translate-x-0'
                : '-translate-x-3 opacity-0 motion-reduce:translate-x-0'"
            enter-to-class="translate-x-0 opacity-100"
            leave-active-class="transition-[opacity,transform] duration-150 ease-in-out motion-reduce:transition-opacity"
            leave-from-class="translate-x-0 opacity-100"
            :leave-to-class="transitionDirection === 'forward'
                ? '-translate-x-3 opacity-0 motion-reduce:translate-x-0'
                : 'translate-x-3 opacity-0 motion-reduce:translate-x-0'"
        >
        <form v-if="creating" key="create" class="flex min-h-0 flex-col" :class="embedded ? 'flex-1 overflow-y-auto overscroll-contain pb-(--drawer-bottom-padding)' : ''" data-motion-transform novalidate @submit.prevent="saveRecipe" v-form-feedback="recipeForm">
            <div class="shrink-0 space-y-4">
                <div>
                    <label :for="recipeNameId" class="field-label">Name</label>
                    <Input :id="recipeNameId" v-model="recipeForm.name" required class="mt-1" :aria-invalid="Boolean(recipeForm.errors.name)" :aria-describedby="recipeForm.errors.name ? `${recipeNameId}-error` : undefined" @update:model-value="recipeForm.clearErrors('name')" name="name" />
                    <span v-if="recipeForm.errors.name" :id="`${recipeNameId}-error`" class="mt-1 block text-sm text-destructive">{{ recipeForm.errors.name }}</span>
                </div>
                <div>
                    <label :for="recipeServingsId" class="field-label">Servings</label>
                    <Input :id="recipeServingsId" v-model.number="recipeForm.servings" type="number" inputmode="decimal" min="0.1" max="100" step="any" required class="mt-1" :aria-invalid="Boolean(recipeForm.errors.servings)" :aria-describedby="recipeForm.errors.servings ? `${recipeServingsId}-error` : undefined" @update:model-value="recipeForm.clearErrors('servings')" name="servings" />
                    <span v-if="recipeForm.errors.servings" :id="`${recipeServingsId}-error`" class="mt-1 block text-sm text-destructive">{{ recipeForm.errors.servings }}</span>
                </div>

                <div v-if="recipeForm.items.length" ref="ingredientsList" class="rounded-xl bg-muted/60 px-3" aria-label="Ingredients">
                    <div v-for="(item, index) in recipeForm.items" :key="`${item.name}-${index}`" class="flex items-center gap-3 py-3">
                        <div class="min-w-0 flex-1">
                            <p class="truncate font-medium">{{ item.name }}</p>
                            <p class="text-sm text-muted-foreground">{{ item.portion_quantity }}{{ item.portion_unit }} · {{ item.calories }} kcal</p>
                            <div v-if="recipeItemErrors(index).length" class="mt-1 text-sm text-destructive" role="alert">
                                <p v-for="error in recipeItemErrors(index)" :key="`${index}-${error}`">{{ error }}</p>
                            </div>
                        </div>
                        <Button type="button" variant="ghost" size="icon" :aria-label="`Edit ${item.name} ingredient`" @click="editItem(index)">
                            <Pencil :size="16" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" :aria-label="`Remove ${item.name} ingredient`" @click="removeItem(index)">
                            <Trash2 :size="16" />
                        </Button>
                    </div>
                </div>
                <span v-if="recipeForm.errors.items" class="block text-sm text-destructive">{{ recipeForm.errors.items }}</span>

                <div class="t-acc" :data-open="customIngredientOpen">
                    <button ref="ingredientTrigger" type="button" class="t-acc-head flex min-h-12 w-full items-center justify-between gap-2 text-left text-sm font-medium" :aria-expanded="customIngredientOpen" :aria-controls="customIngredientId" @click="customIngredientOpen = !customIngredientOpen">
                        {{ editingItemIndex === null ? 'Add ingredient' : 'Edit ingredient' }}
                        <span class="t-acc-chevron text-muted-foreground" aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1"><path d="M4 6.5L8 10.5L12 6.5" /></svg>
                        </span>
                    </button>
                    <div :id="customIngredientId" class="t-acc-panel" :inert="!customIngredientOpen" :aria-hidden="!customIngredientOpen">
                        <div class="t-acc-panel-inner">
                            <FoodSearchPanel v-if="!ingredientDetailsOpen" :date="date" chooser inside-form ingredients-only @select="selectIngredient" @custom="enterManualIngredient">
                                <template #footer="{query}">
                                    <Button v-if="!query" type="button" variant="surface" class="w-full" @click="enterManualIngredient">Enter ingredient manually</Button>
                                </template>
                            </FoodSearchPanel>
                            <div v-else class="grid gap-3 pt-2">
                                <div>
                                    <label :for="`${customIngredientId}-name`" class="field-label">Ingredient name</label>
                                    <Input :id="`${customIngredientId}-name`" v-model="customItem.name" class="mt-1" />
                                </div>
                                <div>
                                    <label :for="`${customIngredientId}-amount`" class="field-label">Amount</label>
                                    <div class="mt-1 flex rounded-lg border border-input bg-card">
                                        <Input :id="`${customIngredientId}-amount`" v-model.number="customItem.portion_quantity" type="number" inputmode="decimal" min="0.1" step="0.1" class="rounded-r-none border-0 bg-transparent text-right font-semibold" @update:model-value="updateIngredientQuantity" />
                                        <label :for="`${customIngredientId}-unit`" class="sr-only">Unit</label>
                                        <Select v-model="customItem.portion_unit" :disabled="Boolean(ingredientSource?.food_product_id)" class="w-24 shrink-0">
                                            <SelectTrigger :id="`${customIngredientId}-unit`" class="rounded-l-none border-y-0 border-r-0 bg-transparent px-3 font-semibold"><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="g">g</SelectItem>
                                                <SelectItem value="ml">ml</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                <template v-if="ingredientSource?.food_product_id">
                                    <MacroSummary :macros="{...customItem, calories: ingredientCalories}" />
                                    <Button type="button" variant="surface" class="w-full" @click="ingredientSource = null">Edit nutrition manually</Button>
                                </template>
                                <div v-else class="grid grid-cols-3 gap-2">
                                    <label :for="`${customIngredientId}-protein`" class="min-w-0">
                                        <span class="field-label">Protein (g)</span>
                                        <Input :id="`${customIngredientId}-protein`" v-model.number="customItem.protein_g" type="number" inputmode="decimal" min="0" step="0.1" class="mt-1" @update:model-value="ingredientSource = null" />
                                    </label>
                                    <label :for="`${customIngredientId}-carbs`" class="min-w-0">
                                        <span class="field-label">Carbs (g)</span>
                                        <Input :id="`${customIngredientId}-carbs`" v-model.number="customItem.carbs_g" type="number" inputmode="decimal" min="0" step="0.1" class="mt-1" @update:model-value="ingredientSource = null" />
                                    </label>
                                    <label :for="`${customIngredientId}-fat`" class="min-w-0">
                                        <span class="field-label">Fat (g)</span>
                                        <Input :id="`${customIngredientId}-fat`" v-model.number="customItem.fat_g" type="number" inputmode="decimal" min="0" step="0.1" class="mt-1" @update:model-value="ingredientSource = null" />
                                    </label>
                                </div>
                                <p v-if="customItemError" class="text-sm text-destructive" role="alert">{{ customItemError }}</p>
                                <Button type="button" variant="surface" :disabled="!customItem.name.trim()" @click="addCustomItem">
                                    <Plus weight="regular" :size="16" />
                                    {{ editingItemIndex === null ? 'Add to recipe' : 'Update ingredient' }}
                                </Button>
                            </div>
                            <Button v-if="editingItemIndex !== null || ingredientDetailsOpen" type="button" variant="surface" class="mt-2 w-full" @click="resetIngredientEditor">Cancel ingredient</Button>
                        </div>
                    </div>
                </div>
            </div>

            <footer class="mt-auto shrink-0 space-y-3 pt-4">
                <div v-if="recipeForm.items.length" class="space-y-2">
                    <p class="text-sm font-medium">Recipe total</p>
                    <MacroSummary :macros="recipeTotals" />
                </div>
                <div data-form-actions class="grid grid-cols-2 gap-2">
                    <Button type="button" variant="surface" @click="returnToRecipes">Cancel</Button>
                    <Button type="submit" :loading="recipeForm.processing" :loading-label="editingRecipe ? 'Updating recipe…' : 'Saving recipe…'">
                        {{ editingRecipe ? 'Update recipe' : 'Save recipe' }}
                    </Button>
                </div>
            </footer>
        </form>

        <form v-else-if="selectedRecipe" key="log" class="flex min-h-0 flex-col" :class="embedded ? 'flex-1 overflow-y-auto overscroll-contain pb-(--drawer-bottom-padding)' : ''" data-motion-transform novalidate @submit.prevent="logRecipe" v-form-feedback="logForm">
            <div class="shrink-0 space-y-5">
                <div>
                    <h3 class="text-xl font-semibold wrap-anywhere">{{ selectedRecipe.name }}</h3>
                    <p class="mt-1 text-sm text-muted-foreground">Makes {{ selectedRecipe.servings }} serving{{ selectedRecipe.servings === 1 ? '' : 's' }}</p>
                </div>
                <div>
                    <label :for="logServingsId" class="field-label">Servings</label>
                    <NumberField
                        v-model="logForm.servings"
                        name="servings"
                        required
                        :min="0.1"
                        :max="100"
                        :step="1"
                        :step-snapping="false"
                        :format-options="{maximumFractionDigits: 2}"
                        :focus-on-change="false"
                        disable-wheel-change
                        class="mt-1"
                        @update:model-value="logForm.clearErrors('servings')"
                    >
                        <div class="relative rounded-lg border border-input bg-card">
                            <NumberFieldDecrement class="size-12" aria-label="Decrease servings" />
                            <NumberFieldInput :id="logServingsId" class="h-12 border-0 bg-transparent px-12 text-base font-semibold dark:bg-transparent" :aria-invalid="Boolean(logForm.errors.servings)" :aria-describedby="logForm.errors.servings ? `${logServingsId}-error` : undefined" />
                            <NumberFieldIncrement class="size-12" aria-label="Increase servings" />
                        </div>
                    </NumberField>
                    <span v-if="logForm.errors.servings" :id="`${logServingsId}-error`" class="mt-1 block text-sm text-destructive">{{ logForm.errors.servings }}</span>
                </div>
                <div class="space-y-2">
                    <p class="text-sm font-medium">Nutrition for this amount</p>
                    <MacroSummary :macros="loggedMacros" />
                </div>
                <MealTypePicker v-model="logForm.meal_type" :meal-types="mealTypes" compact @update:model-value="logForm.clearErrors('meal_type')" />
                <span v-if="logForm.errors.meal_type" class="block text-sm text-destructive">{{ logForm.errors.meal_type }}</span>
            </div>
            <div class="mt-auto shrink-0 pt-5">
                <Button type="submit" class="w-full" :loading="logForm.processing" loading-label="Logging recipe…">Log recipe</Button>
            </div>
        </form>

        <section v-else key="list" class="flex flex-col" :class="embedded ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain pb-(--drawer-bottom-padding)' : ''" data-motion-transform>
            <div v-if="recipes.length" class="shrink-0">
                <div v-for="recipe in recipes" :key="recipe.id" class="flex items-center gap-1">
                    <Button type="button" variant="ghost" class="h-auto min-w-0 flex-1 justify-start whitespace-normal rounded-xl px-0 py-3 text-left" @click="startLog(recipe)">
                        <span class="min-w-0 flex-1">
                            <span class="block break-words font-medium">{{ recipe.name }}</span>
                            <span class="block text-xs text-muted-foreground">{{ recipe.calories }} kcal · {{ recipe.items.length }} ingredient{{ recipe.items.length === 1 ? '' : 's' }}</span>
                        </span>
                    </Button>
                    <Button type="button" variant="ghost" size="icon" :aria-label="`Edit ${recipe.name}`" @click="startEdit(recipe)">
                        <Pencil :size="16" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" :aria-label="`Delete ${recipe.name}`" @click="requestRecipeDelete(recipe)">
                        <Trash2 :size="16" />
                    </Button>
                </div>
            </div>
            <div v-if="!recipes.length" class="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
                <UtensilsCrossed :size="40" class="text-muted-foreground" aria-hidden="true" />
                <div class="space-y-1">
                    <h3 class="text-lg font-semibold">No recipes yet</h3>
                    <p class="max-w-64 text-sm text-muted-foreground">Add ingredients and set the number of servings to save a recipe.</p>
                </div>
            </div>
            <div class="mt-auto shrink-0 pt-4">
                <Button class="w-full" @click="startCreate">
                    <Plus weight="regular" :size="19" />
                    {{ recipes.length ? 'New recipe' : 'Create your first recipe' }}
                </Button>
            </div>
        </section>
        </Transition>
        <ConfirmSheet
            :open="Boolean(pendingRecipeDelete)"
            title="Delete recipe"
            :message="pendingRecipeDelete ? `Delete ${pendingRecipeDelete.name}?` : ''"
            :processing="logForm.processing"
            processing-label="Deleting recipe…"
            :error="recipeDeleteError"
            @cancel="cancelRecipeDelete"
            @confirm="confirmRecipeDelete"
        />
    </div>
</template>
