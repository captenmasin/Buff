<script setup lang="ts">
import StonesPoundsInput from '../Components/StonesPoundsInput.vue';
import { Head, useForm, usePage } from '@inertiajs/vue3';
import axios from 'axios';
import { computed, onMounted, ref, watch } from 'vue';
import DailyTargetsEditor from '../Components/DailyTargetsEditor.vue';
import OnboardingPlanSummary from '../Components/OnboardingPlanSummary.vue';
import OnboardingDisclosure from '../Components/OnboardingDisclosure.vue';
import OnboardingFlow from '../Components/OnboardingFlow.vue';
import OnboardingNumberInput from '../Components/OnboardingNumberInput.vue';
import OnboardingRuler from '../Components/OnboardingRuler.vue';
import { PhArmchair, PhArrowsHorizontal, PhBarbell, PhBicycle, PhCalendarBlank, PhCheck, PhPersonSimple, PhPersonSimpleRun, PhPersonSimpleWalk, PhPercent, PhRuler, PhScales, PhSlidersHorizontal, PhTarget, PhTimer, PhTrendDown, PhTrendUp } from '@phosphor-icons/vue';
import { activityLevelOptions, sexOptions, type ActivityLevel, type Sex } from '../bodyProfile';
import {
    feetAndInchesFromInches,
    heightFromCm,
    heightToCm,
    inchesFromFeetAndInches,
    formatWeight,
    weightFromKg,
    weightToKg,
    type HeightUnit,
    type WeightUnit,
} from '../bodyUnits';

defineOptions({ layout: null });

type Goal = 'lose' | 'maintain' | 'gain';
type SetupStep = 'units' | 'age' | 'sex' | 'height' | 'current_weight' | 'activity' | 'goal' | 'target_weight' | 'pace' | 'body_fat' | 'plan';
type NumericInput = number | string;

interface OnboardingData {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    height_cm: NumericInput;
    age: NumericInput;
    sex: Sex | '' | null;
    activity_level: ActivityLevel | '';
    current_weight_kg: NumericInput;
    target_weight_kg: NumericInput;
    target_body_fat_percent: NumericInput;
    weight_unit: WeightUnit;
    height_unit: HeightUnit;
    goal: Goal | '';
    weekly_goal_kg: NumericInput;
}

interface SavedDraft {
    data: Partial<OnboardingData>;
    step: SetupStep;
    unitsConfirmed?: boolean;
    customizingPlan?: boolean;
    plan?: PlanResponse | null;
}

interface PlanResponse {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    macro_calories: number;
    maintenance_calories: number | null;
    personalized: boolean;
    teen_maintenance_only: boolean;
    notice: string;
}

const props = defineProps<{
    defaults: {
        calories: number;
        protein_g: number;
        carbs_g: number;
        fat_g: number;
        height_cm: number | null;
        age: number | null;
        sex: Sex | null;
        activity_level: ActivityLevel | null;
        current_weight_kg: number | null;
        target_weight_kg: number | null;
        target_body_fat_percent: number | null;
        weight_unit: WeightUnit;
        height_unit: HeightUnit;
    };
}>();

const page = usePage<{ buff?: { account?: { id?: string } | null } }>();
const allSteps: SetupStep[] = ['units', 'age', 'sex', 'height', 'current_weight', 'activity', 'goal', 'target_weight', 'pace', 'body_fat', 'plan'];
const draftKey = `buff:onboarding-draft:${page.props.buff?.account?.id ?? 'local'}`;

function readDraft(): SavedDraft | null {
    if (typeof window === 'undefined') {
        return null;
    }

    try {
        const saved = JSON.parse(window.localStorage.getItem(draftKey) ?? 'null') as SavedDraft | null;

        return saved && allSteps.includes(saved.step) && saved.data ? saved : null;
    } catch {
        return null;
    }
}

const savedDraft = readDraft();
const form = useForm<OnboardingData>({
    calories: props.defaults.calories,
    protein_g: props.defaults.protein_g,
    carbs_g: props.defaults.carbs_g,
    fat_g: props.defaults.fat_g,
    height_cm: props.defaults.height_cm ?? '',
    age: props.defaults.age ?? '',
    sex: props.defaults.sex ?? '',
    activity_level: props.defaults.activity_level ?? '',
    current_weight_kg: props.defaults.current_weight_kg ?? '',
    target_weight_kg: props.defaults.target_weight_kg ?? '',
    target_body_fat_percent: props.defaults.target_body_fat_percent ?? '',
    weight_unit: props.defaults.weight_unit,
    height_unit: props.defaults.height_unit,
    goal: '',
    weekly_goal_kg: '',
    ...savedDraft?.data,
});
const unitsConfirmed = ref(savedDraft?.unitsConfirmed ?? false);
const currentStep = ref<SetupStep>(unitsConfirmed.value ? (savedDraft?.step ?? 'units') : 'units');
const targetsValid = ref(true);
const customizingPlan = ref(savedDraft?.customizingPlan ?? false);
const plan = ref<PlanResponse | null>(savedDraft?.plan ?? null);
const planLoading = ref(false);
const planError = ref('');
const heightDisplay = ref<NumericInput>(form.height_cm === '' ? '' : (heightFromCm(Number(form.height_cm), form.height_unit) ?? ''));
const initialImperialHeight = feetAndInchesFromInches(form.height_cm === '' ? '' : heightFromCm(Number(form.height_cm), 'in'));
const heightFeet = ref<NumericInput>(initialImperialHeight.feet);
const heightInches = ref<NumericInput>(initialImperialHeight.inches);
const currentWeightDisplay = ref<NumericInput>(form.current_weight_kg === '' ? '' : (weightFromKg(Number(form.current_weight_kg), form.weight_unit) ?? ''));
const targetWeightDisplay = ref<NumericInput>(form.target_weight_kg === '' ? '' : (weightFromKg(Number(form.target_weight_kg), form.weight_unit) ?? ''));
let syncingDisplayUnits = false;

const isTeen = computed(() => form.age !== '' && Number(form.age) >= 13 && Number(form.age) <= 18);
const activeSteps = computed<SetupStep[]>(() => {
    const steps: SetupStep[] = ['units', 'age', 'sex', 'height', 'current_weight', 'activity', 'goal'];

    if (!isTeen.value && (form.goal === 'lose' || form.goal === 'gain')) {
        steps.push('target_weight', 'pace');
    }

    return [...steps, 'body_fat', 'plan'];
});
const currentStepIndex = computed(() => Math.max(0, activeSteps.value.indexOf(currentStep.value)));
const nextLabel = computed(() => currentStep.value === 'plan' ? (customizingPlan.value ? 'Review targets' : 'Start Buff') : 'Continue');
const currentWeightMinimum = computed(() => weightFromKg(20, form.weight_unit) ?? 20);
const targetWeightMinimum = computed(() => weightFromKg(20, form.weight_unit) ?? 20);
const weightMaximum = computed(() => weightFromKg(1000, form.weight_unit) ?? 1000);
const currentWeightIsValid = computed(() => {
    const weight = Number(form.current_weight_kg);

    return form.current_weight_kg !== '' && Number.isFinite(weight) && weight >= 20 && weight <= 1000;
});
const targetWeightIsWithinBounds = computed(() => {
    const weight = Number(form.target_weight_kg);

    return form.target_weight_kg !== '' && Number.isFinite(weight) && weight >= 20 && weight <= 1000;
});
const weightRulerValue = computed<NumericInput>({
    get: () => currentStep.value === 'current_weight' ? currentWeightDisplay.value : targetWeightDisplay.value,
    set: value => {
        if (currentStep.value === 'current_weight') currentWeightDisplay.value = value;
        else targetWeightDisplay.value = value;
    },
});
const selectedTargetIsValid = computed(() => {
    if (!targetWeightIsWithinBounds.value || !currentWeightIsValid.value) {
        return false;
    }

    return form.goal === 'lose'
        ? Number(form.target_weight_kg) < Number(form.current_weight_kg)
        : Number(form.target_weight_kg) > Number(form.current_weight_kg);
});
const nextDisabled = computed(() => {
    if (currentStep.value === 'age') {
        return form.age !== '' && (!Number.isInteger(Number(form.age)) || Number(form.age) < 13 || Number(form.age) > 120);
    }

    if (currentStep.value === 'height') {
        return form.height_cm !== '' && (Number(form.height_cm) < 50 || Number(form.height_cm) > 260);
    }

    if (currentStep.value === 'current_weight') {
        return !currentWeightIsValid.value;
    }

    if (currentStep.value === 'goal') {
        return form.goal === '';
    }

    if (currentStep.value === 'target_weight') {
        return !selectedTargetIsValid.value;
    }

    if (currentStep.value === 'pace') {
        return form.weekly_goal_kg === '';
    }

    if (currentStep.value === 'body_fat') {
        return form.target_body_fat_percent !== ''
            && (Number(form.target_body_fat_percent) < 1 || Number(form.target_body_fat_percent) > 80);
    }

    return currentStep.value === 'plan' && (planLoading.value || (customizingPlan.value && !targetsValid.value));
});
const paceOptions = computed(() => {
    const isLoss = form.goal === 'lose';

    if (form.weight_unit !== 'kg') {
        const pounds = isLoss ? [0.5, 1, 1.5] : [0.25, 0.5, 1];

        return pounds.map((value, index) => ({
            value: Number((value / 2.2046226218).toFixed(3)),
            title: ['Gentle', 'Steady', 'Faster'][index],
            label: `${value} lb per week`,
        }));
    }

    const kilograms = isLoss ? [0.25, 0.5, 0.75] : [0.1, 0.25, 0.5];

    return kilograms.map((value, index) => ({
        value,
        title: ['Gentle', 'Steady', 'Faster'][index],
        label: `${value} kg per week`,
    }));
});

function setHeightUnit(unit: HeightUnit): void {
    syncingDisplayUnits = true;
    form.height_unit = unit;
    heightDisplay.value = form.height_cm === '' ? '' : (heightFromCm(Number(form.height_cm), unit) ?? '');

    if (unit === 'in') {
        const imperial = feetAndInchesFromInches(heightDisplay.value);
        heightFeet.value = imperial.feet;
        heightInches.value = imperial.inches;
    }

    syncingDisplayUnits = false;
}

function setWeightUnit(unit: WeightUnit): void {
    syncingDisplayUnits = true;
    if (form.weight_unit !== unit) {
        form.weekly_goal_kg = '';
    }
    form.weight_unit = unit;
    currentWeightDisplay.value = form.current_weight_kg === '' ? '' : (weightFromKg(Number(form.current_weight_kg), unit) ?? '');
    targetWeightDisplay.value = form.target_weight_kg === '' ? '' : (weightFromKg(Number(form.target_weight_kg), unit) ?? '');
    syncingDisplayUnits = false;
}

function selectGoal(goal: Goal): void {
    form.goal = goal;

    if (goal === 'maintain' || isTeen.value) {
        form.target_weight_kg = '';
        targetWeightDisplay.value = '';
        form.weekly_goal_kg = '';
    }
}

async function loadPlan(): Promise<void> {
    planLoading.value = true;
    planError.value = '';

    try {
        const response = await axios.post<PlanResponse>('/onboarding/plan', {
            age: form.age,
            sex: form.sex,
            height_cm: form.height_cm,
            activity_level: form.activity_level,
            current_weight_kg: form.current_weight_kg,
            goal: form.goal,
            weekly_goal_kg: form.weekly_goal_kg,
        });

        plan.value = response.data;
        form.calories = response.data.calories;
        form.protein_g = response.data.protein_g;
        form.carbs_g = response.data.carbs_g;
        form.fat_g = response.data.fat_g;
    } catch {
        plan.value = null;
        planError.value = 'Buff could not refresh the estimate, so the editable defaults are shown.';
    } finally {
        planLoading.value = false;
    }
}

async function nextStep(): Promise<void> {
    if (form.processing || planLoading.value) return;
    if (nextDisabled.value) {
        const feedback: Record<string, [string, string]> = {
            age: ['age', 'Age must be between 13 and 120.'],
            height: ['height_cm', 'Check your height.'],
            current_weight: ['current_weight_kg', 'Enter a valid current weight.'],
            goal: ['goal', 'Choose a goal.'],
            target_weight: ['target_weight_kg', 'Choose a target weight that matches your goal.'],
            pace: ['weekly_goal_kg', 'Choose a weekly pace.'],
            body_fat: ['target_body_fat_percent', 'Body fat must be between 1 and 80%.'],
            plan: ['calories', 'Check your calorie and macro targets.'],
        };
        const [field, message] = feedback[currentStep.value];
        form.setError(field as keyof typeof form.errors, message);
        return;
    }
    form.clearErrors();

    if (currentStep.value === 'plan') {
        if (customizingPlan.value) {
            customizingPlan.value = false;
            return;
        }
        form.post('/onboarding', {
            onSuccess: () => {
                window.localStorage.removeItem(draftKey);
                window.localStorage.removeItem('buff:registration-name');
            },
            onError: (errors) => {
                if (errors.calories || errors.protein_g || errors.carbs_g || errors.fat_g) {
                    currentStep.value = 'plan';
                    customizingPlan.value = true;
                } else if (errors.current_weight_kg) {
                    currentStep.value = 'current_weight';
                } else if (errors.height_cm || errors.age || errors.sex || errors.activity_level) {
                    currentStep.value = errors.age ? 'age' : errors.sex ? 'sex' : errors.height_cm ? 'height' : 'activity';
                } else if (errors.target_weight_kg) {
                    currentStep.value = 'target_weight';
                } else if (errors.weight_unit || errors.height_unit) {
                    currentStep.value = 'units';
                } else if (errors.target_body_fat_percent) {
                    currentStep.value = 'body_fat';
                }
            },
        });

        return;
    }

    if (currentStep.value === 'units') {
        unitsConfirmed.value = true;
    }

    const next = activeSteps.value[currentStepIndex.value + 1];

    if (next) {
        currentStep.value = next;

        if (next === 'plan') {
            await loadPlan();
        }
    }
}

function previousStep(): void {
    if (currentStep.value === 'plan' && customizingPlan.value) {
        customizingPlan.value = false;
        return;
    }
    if (currentStepIndex.value > 0) {
        currentStep.value = activeSteps.value[currentStepIndex.value - 1];
    }
}

watch(heightDisplay, (value) => {
    if (syncingDisplayUnits) {
        return;
    }

    form.height_cm = heightToCm(value, form.height_unit);
}, { flush: 'sync' });
watch([heightFeet, heightInches], ([feet, inches]) => {
    if (form.height_unit === 'in' && !syncingDisplayUnits) {
        heightDisplay.value = inchesFromFeetAndInches(feet, inches);
    }
}, { flush: 'sync' });
watch(currentWeightDisplay, (value) => {
    if (syncingDisplayUnits) {
        return;
    }

    form.current_weight_kg = weightToKg(value, form.weight_unit);
}, { flush: 'sync' });
watch(targetWeightDisplay, (value) => {
    if (syncingDisplayUnits) {
        return;
    }

    form.target_weight_kg = weightToKg(value, form.weight_unit);
}, { flush: 'sync' });
watch(isTeen, (teen) => {
    if (teen) {
        form.target_weight_kg = '';
        targetWeightDisplay.value = '';
        form.weekly_goal_kg = '';
    }
});
watch(activeSteps, (steps) => {
    if (!steps.includes(currentStep.value)) {
        currentStep.value = 'goal';
    }
});
watch([() => form.data(), currentStep, customizingPlan, plan, unitsConfirmed], ([data, step]) => {
    if (typeof window !== 'undefined') {
        try {
            window.localStorage.setItem(draftKey, JSON.stringify({ data, step, unitsConfirmed: unitsConfirmed.value, customizingPlan: customizingPlan.value, plan: plan.value }));
        } catch {
            // The flow still works without resumable local state.
        }
    }
}, { deep: true });

const canSkip = computed(() => ['age', 'sex', 'height', 'activity', 'body_fat'].includes(currentStep.value));
const stepFields: Partial<Record<SetupStep, keyof OnboardingData>> = {
    age: 'age', sex: 'sex', height: 'height_cm', current_weight: 'current_weight_kg',
    activity: 'activity_level', goal: 'goal', target_weight: 'target_weight_kg', pace: 'weekly_goal_kg', body_fat: 'target_body_fat_percent',
};
const unansweredOptional = computed(() => canSkip.value && form[stepFields[currentStep.value]!] === '');
const stepError = computed(() => {
    const field = stepFields[currentStep.value];
    return field ? form.errors[field] : '';
});
const stepDetails = computed(() => ({
    units: { title: 'Which units do you prefer?', note: 'We’ll use these for your measurements and progress.', icon: PhSlidersHorizontal },
    age: { title: 'How old are you?', note: 'Your age helps estimate your daily energy needs.', icon: PhCalendarBlank },
    sex: { title: 'Which sex should we use?', note: 'This changes the energy equation used for your estimate.', icon: PhPersonSimple },
    height: { title: 'How tall are you?', note: 'Height helps make your energy estimate more accurate.', icon: PhRuler },
    current_weight: { title: 'What’s your current weight?', note: 'This is the starting point for your progress.', icon: PhScales },
    activity: { title: 'What does your week look like?', note: 'Include exercise, work, and time on your feet.', icon: PhPersonSimpleRun },
    goal: { title: 'What would you like to do?', note: isTeen.value ? 'Buff keeps your recommendation at maintenance while you’re still growing.' : 'Choose the direction for your starting plan.', icon: PhTarget },
    target_weight: { title: 'What’s your target weight?', note: `Choose a weight ${form.goal === 'lose' ? 'below' : 'above'} your current ${formatWeight(currentWeightDisplay.value, form.weight_unit)}.`, icon: PhTarget },
    pace: { title: 'What pace suits you?', note: 'The calorie adjustment is capped at 20% of maintenance.', icon: PhTimer },
    body_fat: { title: 'Have a body-fat target?', note: 'Optional. This won’t change your calorie estimate.', icon: PhPercent },
    plan: { title: 'Your daily targets', note: '', icon: PhCheck },
}[currentStep.value]));
const activityIcons = {
    sedentary: PhArmchair,
    light: PhPersonSimpleWalk,
    moderate: PhBicycle,
    active: PhPersonSimpleRun,
    very_active: PhBarbell,
};
const choiceOptions = computed(() => {
    if (currentStep.value === 'sex') return [
        ...sexOptions.map(option => ({ value: option.value, title: option.label, note: '', icon: null })),
        { value: 'not_specified', title: 'Prefer not to say', note: '', icon: null },
    ];
    if (currentStep.value === 'activity') return activityLevelOptions.map(option => ({ value: option.value, title: option.label, note: option.description, icon: activityIcons[option.value] }));
    if (currentStep.value === 'pace') return paceOptions.value.map(option => ({ value: option.value, title: option.title, note: option.label, icon: null }));
    return [
        { value: 'lose', title: 'Lose weight', note: 'Work toward a lower weight', icon: PhTrendDown },
        { value: 'maintain', title: 'Maintain weight', note: 'Keep your weight steady', icon: PhArrowsHorizontal },
        { value: 'gain', title: 'Gain weight', note: 'Work toward a higher weight', icon: PhTrendUp },
    ];
});
const selectedChoice = computed(() => {
    if (currentStep.value === 'sex') return form.sex === null ? 'not_specified' : form.sex;
    if (currentStep.value === 'activity') return form.activity_level;
    if (currentStep.value === 'pace') return form.weekly_goal_kg === '' ? '' : Number(form.weekly_goal_kg);
    return form.goal;
});
function selectChoice(value: string | number): void {
    form.clearErrors();
    if (currentStep.value === 'sex') form.sex = value === 'not_specified' ? null : value as Sex;
    else if (currentStep.value === 'activity') form.activity_level = value as ActivityLevel;
    else if (currentStep.value === 'pace') form.weekly_goal_kg = value;
    else selectGoal(value as Goal);
}
function skipStep(): void {
    if (!canSkip.value) return;
    const field = stepFields[currentStep.value]!;
    if (field === 'height_cm') {
        heightDisplay.value = '';
        heightFeet.value = '';
        heightInches.value = '';
    }
    Object.assign(form, { [field]: '' });
    form.clearErrors();
    void nextStep();
}
watch(() => form.data(), () => form.clearErrors(), { deep: true });

onMounted(() => {
    window.localStorage.removeItem('buff:registration-name');

    if (currentStep.value === 'plan' && plan.value === null) {
        void loadPlan();
    }
});
</script>

<template>
    <div>
        <Head title="Set up Buff" />
        <OnboardingFlow
            :step="currentStep"
            :step-index="currentStepIndex"
            :step-count="activeSteps.length"
            :next-label="nextLabel"
            :next-disabled="form.processing || planLoading || unansweredOptional"
            :form-feedback="form"
            :processing="form.processing || planLoading"
            :can-skip="canSkip"
            @back="previousStep"
            @next="nextStep"
            @skip="skipStep"
        >
            <div v-if="currentStep !== 'plan'" class="question-symbol"><component :is="stepDetails.icon" weight="regular" :size="26" /></div>
            <header>
                <h1 tabindex="-1" class="question-title" :class="{ 'plan-title': currentStep === 'plan' }">{{ currentStep === 'plan' && customizingPlan ? 'Customize targets' : stepDetails.title }}</h1>
                <p v-if="currentStep !== 'plan'" id="onboarding-help" class="question-note">{{ stepDetails.note }}</p>
            </header>
            <div class="answer-area" :class="{ 'plan-answer': currentStep === 'plan' }">
                <div v-if="currentStep === 'units'" class="space-y-6">
                    <fieldset>
                        <legend class="mb-3 text-sm font-medium">Weight</legend>
                        <div class="grid grid-cols-3 gap-2">
                            <label v-for="unit in ([{ value: 'kg', symbol: 'kg', label: 'Kilograms' }, { value: 'lb', symbol: 'lb', label: 'Pounds' }, { value: 'st_lb', symbol: 'st / lb', label: 'Stones & pounds' }] as const)" :key="unit.value" class="unit-choice" :class="{ selected: form.weight_unit === unit.value }">
                                <input type="radio" name="weight_unit" :value="unit.value" :checked="form.weight_unit === unit.value" class="sr-only" @change="setWeightUnit(unit.value)" />
                                <strong>{{ unit.symbol }}</strong><span>{{ unit.label }}</span><PhCheck v-if="form.weight_unit === unit.value" weight="bold" :size="16" class="unit-check" aria-hidden="true" />
                            </label>
                        </div>
                        <p v-if="form.errors.weight_unit" class="sr-only">{{ form.errors.weight_unit }}</p>
                    </fieldset>
                    <fieldset>
                        <legend class="mb-3 text-sm font-medium">Height & measurements</legend>
                        <div class="grid grid-cols-2 gap-2">
                            <label v-for="unit in ([{ value: 'cm', symbol: 'cm', label: 'Centimetres' }, { value: 'in', symbol: 'ft / in', label: 'Feet & inches' }] as const)" :key="unit.value" class="unit-choice" :class="{ selected: form.height_unit === unit.value }">
                                <input type="radio" name="height_unit" :value="unit.value" :checked="form.height_unit === unit.value" class="sr-only" @change="setHeightUnit(unit.value)" />
                                <strong>{{ unit.symbol }}</strong><span>{{ unit.label }}</span><PhCheck v-if="form.height_unit === unit.value" weight="bold" :size="16" class="unit-check" aria-hidden="true" />
                            </label>
                        </div>
                        <p v-if="form.errors.height_unit" class="sr-only">{{ form.errors.height_unit }}</p>
                    </fieldset>
                </div>
                <OnboardingNumberInput v-else-if="currentStep === 'age'" id="age" v-model="form.age" label="Age" unit="years" :min="13" :max="120" :starting-value="28" :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" />
                <template v-else-if="currentStep === 'height'">
                    <div v-if="form.height_unit === 'in'" class="grid grid-cols-2 gap-4">
                        <OnboardingNumberInput id="height-feet" v-model="heightFeet" label="Height in feet" unit="ft" :min="1" :max="8" :starting-value="5" compact :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" />
                        <OnboardingNumberInput id="height-inches" v-model="heightInches" label="Height in inches" unit="in" :min="0" :max="11.9" :step="0.1" :starting-value="9" compact :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" />
                    </div>
                    <OnboardingNumberInput v-else id="height_cm" v-model="heightDisplay" label="Height in centimetres" unit="cm" :min="50" :max="260" :step="0.1" :starting-value="175" :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" />
                </template>
                <template v-else-if="currentStep === 'current_weight'">
                    <StonesPoundsInput v-if="form.weight_unit === 'st_lb'" id="current-weight" v-model="currentWeightDisplay" name="current_weight_kg" label="Current weight" :max="weightMaximum" :starting-value="weightFromKg(75, form.weight_unit)" :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" class="stones-input" />
                    <OnboardingNumberInput v-else id="current_weight_kg" v-model="currentWeightDisplay" label="Current weight" :unit="form.weight_unit" :min="currentWeightMinimum" :max="weightMaximum" :step="0.1" :starting-value="weightFromKg(75, form.weight_unit) ?? 75" :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" />
                </template>
                <template v-else-if="currentStep === 'target_weight'">
                    <StonesPoundsInput v-if="form.weight_unit === 'st_lb'" id="target-weight" v-model="targetWeightDisplay" name="target_weight_kg" label="Target weight" :max="weightMaximum" :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" class="stones-input" />
                    <OnboardingNumberInput v-else id="target_weight_kg" v-model="targetWeightDisplay" label="Target weight" :unit="form.weight_unit" :min="targetWeightMinimum" :max="weightMaximum" :step="0.1" :starting-value="weightFromKg(Number(form.current_weight_kg) + (form.goal === 'lose' ? -5 : 5), form.weight_unit) ?? 70" :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" />
                </template>
                <OnboardingNumberInput v-else-if="currentStep === 'body_fat'" id="target_body_fat_percent" v-model="form.target_body_fat_percent" label="Target body fat" unit="%" :min="1" :max="80" :step="0.1" :starting-value="20" :invalid="Boolean(stepError)" described-by="onboarding-help onboarding-error" />
                <template v-else-if="currentStep === 'plan'">
                        <Transition
                            mode="out-in"
                            enter-active-class="transition-[opacity,transform] duration-200 ease-out motion-reduce:duration-150 motion-reduce:transition-opacity"
                            enter-from-class="scale-[0.97] opacity-0 motion-reduce:scale-100"
                            enter-to-class="scale-100 opacity-100"
                            leave-active-class="transition-[opacity,transform] duration-150 ease-in-out motion-reduce:transition-opacity"
                            leave-from-class="scale-100 opacity-100"
                            leave-to-class="scale-[0.98] opacity-0 motion-reduce:scale-100"
                        >
                            <div v-if="planLoading" key="loading" data-motion-transform class="animate-pulse space-y-3" aria-label="Building your plan">
                                <div class="h-32 rounded-xl bg-muted" />
                                <div class="h-20 rounded-xl bg-muted" />
                            </div>
                            <div v-else-if="customizingPlan" key="customizing" data-motion-transform class="pt-6">
                                <DailyTargetsEditor v-model:calories="form.calories" v-model:protein_g="form.protein_g" v-model:carbs_g="form.carbs_g" v-model:fat_g="form.fat_g" :errors="form.errors" @valid="targetsValid = $event" />
                            </div>
                            <div v-else key="summary" data-motion-transform>
                                <OnboardingPlanSummary :calories="form.calories" :protein-g="form.protein_g" :carbs-g="form.carbs_g" :fat-g="form.fat_g" :notice="plan?.notice || planError" :expand-notice="Boolean(planError) || !plan?.personalized || Boolean(plan?.teen_maintenance_only)" @customize="customizingPlan = true" />
                            </div>
                        </Transition>
                    <OnboardingDisclosure v-if="!planLoading && !customizingPlan" title="Your measurements" class="plan-profile">
                        <dl class="space-y-3 text-sm">
                        <div class="flex justify-between gap-3"><dt class="text-muted-foreground">Current weight</dt><dd>{{ formatWeight(currentWeightDisplay, form.weight_unit) }}</dd></div>
                        <div v-if="form.target_weight_kg !== ''" class="flex justify-between gap-3"><dt class="text-muted-foreground">Target weight</dt><dd>{{ formatWeight(targetWeightDisplay, form.weight_unit) }}</dd></div>
                        <div v-if="form.height_cm !== ''" class="flex justify-between gap-3"><dt class="text-muted-foreground">Height</dt><dd>{{ form.height_unit === 'cm' ? `${heightDisplay} cm` : `${heightFeet} ft ${heightInches} in` }}</dd></div>
                        </dl>
                    </OnboardingDisclosure>
                </template>
                <fieldset v-else class="space-y-2.5">
                    <legend class="sr-only">{{ stepDetails.title }}</legend>
                    <label v-for="option in choiceOptions" :key="option.value" class="answer-choice" :class="{ selected: selectedChoice === option.value }">
                        <input type="radio" :name="currentStep" :value="option.value" :checked="selectedChoice === option.value" class="sr-only" @change="selectChoice(option.value)" />
                        <span v-if="option.icon" class="choice-symbol" aria-hidden="true"><component :is="option.icon" weight="regular" :size="24" /></span>
                        <span class="flex-1"><strong class="block text-base font-medium">{{ option.title }}</strong><span v-if="option.note" class="mt-1 block text-xs text-muted-foreground">{{ option.note }}</span></span>
                        <span class="choice-check" aria-hidden="true"><PhCheck weight="bold" :size="14" /></span>
                    </label>
                </fieldset>
                <OnboardingRuler v-if="form.weight_unit === 'st_lb' && ['current_weight', 'target_weight'].includes(currentStep)" v-model="weightRulerValue" :label="currentStep === 'current_weight' ? 'Current weight' : 'Target weight'" unit="lb" :min="currentWeightMinimum" :max="weightMaximum" :step="0.1" :starting-value="weightFromKg(75, form.weight_unit) ?? 165.3" :format-value="value => formatWeight(value, 'st_lb')" class="mt-7" />
                <p id="onboarding-error" class="sr-only">{{ stepError }}</p>
            </div>
        </OnboardingFlow>
    </div>
</template>

<style scoped>
.question-symbol { color: var(--brand-violet); width: 42px; height: 42px; display: grid; place-items: center; border-radius: 17px; background: color-mix(in srgb, var(--brand-violet) 10%, transparent); margin-bottom: 18px; transform: rotate(-6deg); }
.question-symbol > * { transform: rotate(6deg); }
.question-title { font-size: clamp(28px, 7.5vw, 36px); letter-spacing: -1.2px; line-height: 1.12; font-weight: 600; text-wrap: balance; outline: none; }
.question-note { font-size: 15px; line-height: 1.5; color: var(--muted-foreground); margin-top: 12px; max-width: 340px; }
.answer-area { margin-top: 24px; }
.plan-title { font-size: 28px; letter-spacing: -.9px; line-height: 1.15; }
.plan-answer { margin-top: 0; }
.plan-profile dd { color: var(--foreground); }
.unit-choice { position: relative; display: flex; flex-direction: column; justify-content: center; gap: 5px; min-height: 94px; padding: 15px 12px; border: 1px solid var(--input); border-radius: 18px; cursor: pointer; }
.unit-choice strong { font-size: 24px; font-weight: 500; letter-spacing: -.7px; }
.unit-choice > span { font-size: 11px; color: var(--muted-foreground); }
.unit-check { position: absolute; top: 10px; right: 9px; color: var(--brand-violet); }
.answer-choice { display: flex; align-items: center; gap: 14px; padding: 17px 16px; min-height: 66px; border-radius: 18px; background: var(--card); border: 1px solid var(--input); cursor: pointer; }
.selected { border-color: var(--brand-violet); background: color-mix(in srgb, var(--brand-violet) 8%, var(--card)); }
.choice-check { width: 22px; height: 22px; border: 1px solid var(--input); border-radius: 50%; display: grid; place-items: center; flex-shrink: 0; }
.choice-check > * { opacity: 0; }
.selected .choice-check { background: var(--brand-violet); border-color: var(--brand-violet); color: white; }
.selected .choice-check > * { opacity: 1; }
.choice-symbol { display: grid; place-items: center; flex-shrink: 0; border-radius: 12px; width: 40px; height: 40px; background: var(--muted); color: var(--brand-violet); }
.stones-input { padding-top: 24px; }
.stones-input :deep([data-slot='input']) { height: 88px; font-size: 36px; letter-spacing: -1px; }
@media (prefers-reduced-motion: no-preference) {
    html:not([data-reduce-motion]) :is(.answer-choice, .unit-choice) { transition: transform 160ms var(--ease-out), background-color 160ms ease, border-color 160ms ease; }
    html:not([data-reduce-motion]) :is(.answer-choice, .unit-choice):active { transform: scale(.97); }
}
@media (hover: hover) and (pointer: fine) { :is(.answer-choice, .unit-choice):not(.selected):hover { background: var(--muted); } }
</style>
