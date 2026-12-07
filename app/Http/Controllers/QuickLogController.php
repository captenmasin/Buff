<?php

namespace App\Http\Controllers;

use App\Models\MealEntry;
use App\Services\AnalyticsEventService;
use App\Services\RecentFoodService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class QuickLogController extends Controller
{
    public function store(Request $request, RecentFoodService $foods, AnalyticsEventService $analytics): JsonResponse
    {
        $validated = $request->validate([
            'date' => ['required', 'date'],
            'meal_ids' => ['required', 'array', 'min:1', 'max:50'],
            'meal_ids.*' => ['required', 'uuid', 'distinct', 'exists:meal_entries,id'],
            'meal_type' => ['nullable', Rule::in(MealEntry::MEAL_TYPES)],
            'portion_quantity' => ['sometimes', 'required', 'numeric', 'min:0.1', 'max:10000'],
            'portion_quantities' => ['sometimes', 'array', 'max:50'],
            'portion_quantities.*' => ['required', 'numeric', 'min:0.1', 'max:10000'],
            'require_empty_meal' => ['sometimes', 'boolean'],
        ]);

        if (array_diff(array_keys($validated['portion_quantities'] ?? []), $validated['meal_ids']) !== []) {
            throw ValidationException::withMessages(['portion_quantities' => 'Only change portions for the selected foods.']);
        }

        if (isset($validated['portion_quantity']) && isset($validated['portion_quantities'])) {
            throw ValidationException::withMessages(['portion_quantities' => 'Use one portion adjustment method.']);
        }

        if (isset($validated['portion_quantity']) && count($validated['meal_ids']) !== 1) {
            throw ValidationException::withMessages(['portion_quantity' => 'Change one food portion at a time.']);
        }

        $token = (string) Str::uuid();
        $entries = DB::transaction(function () use ($validated, $request, $token): array {
            if ($validated['require_empty_meal'] ?? false) {
                if (! isset($validated['meal_type']) || ! Carbon::parse($validated['date'])->isSameDay(today())) {
                    throw ValidationException::withMessages(['meal_type' => 'Refresh today’s diary before adding this suggestion.']);
                }

                if (MealEntry::query()->whereDate('date', $validated['date'])->where('meal_type', $validated['meal_type'])->exists()) {
                    throw ValidationException::withMessages(['meal_type' => 'This meal already has food. Review your diary before adding more.']);
                }
            }

            $sources = MealEntry::query()->with('foodProduct')->whereIn('id', $validated['meal_ids'])->get()->keyBy('id');

            if ($sources->count() !== count($validated['meal_ids'])) {
                throw ValidationException::withMessages(['meal_ids' => 'A food was removed. Refresh and try again.']);
            }

            $copies = [];

            foreach ($validated['meal_ids'] as $id) {
                $source = $sources[$id];
                $copy = $source->replicate(['id', 'created_at', 'updated_at']);
                $copy->date = Carbon::parse($validated['date'])->toDateString();
                $copy->meal_type = $validated['meal_type'] ?? $source->meal_type;

                $quantity = $validated['portion_quantities'][$id] ?? $validated['portion_quantity'] ?? null;

                if ($quantity !== null) {
                    if ((float) $source->portion_quantity <= 0) {
                        throw ValidationException::withMessages(['portion_quantity' => 'This food has no saved portion to adjust.']);
                    }

                    $factor = $quantity / (float) $source->portion_quantity;
                    $copy->portion_quantity = $quantity;
                    $copy->calories = (int) round($source->calories * $factor);

                    foreach (['protein_g', 'carbs_g', 'fat_g'] as $macro) {
                        $copy->{$macro} = round((float) $source->{$macro} * $factor, 2);
                    }
                }

                $copy->save();
                $copies[] = $copy;
            }

            if (! Cache::put($this->undoKey($request, $token), array_map(fn (MealEntry $entry): string => $entry->id, $copies), now()->addMinutes(10))) {
                throw new RuntimeException('Could not save the quick-log Undo.');
            }

            return $copies;
        });

        $analytics->record('meal_repeated');

        return response()->json([
            'entries' => array_map(fn (MealEntry $entry): array => $foods->payload($entry), $entries),
            'undo_token' => $token,
        ], 201);
    }

    public function destroy(Request $request, string $token, AnalyticsEventService $analytics): JsonResponse
    {
        $key = $this->undoKey($request, $token);
        $ids = Cache::get($key);

        abort_unless(is_array($ids), 410, 'This Undo has expired. You can still remove the food from your diary.');

        DB::transaction(function () use ($ids): void {
            MealEntry::query()->whereIn('id', $ids)->get()->each->delete();
        });

        Cache::forget($key);
        $analytics->record('meal_deleted');

        return response()->json(['message' => 'Addition undone.']);
    }

    private function undoKey(Request $request, string $token): string
    {
        return 'quick-log:'.$request->session()->getId().':'.$token;
    }
}
