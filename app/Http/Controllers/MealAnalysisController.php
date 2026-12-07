<?php

namespace App\Http\Controllers;

use App\Http\Requests\FollowUpMealAnalysisRequest;
use App\Models\MealEntry;
use App\Services\BuffApiClient;
use App\Services\PhotoDataUrlNormalizer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;

class MealAnalysisController extends Controller
{
    public function store(Request $request, BuffApiClient $api, PhotoDataUrlNormalizer $normalizer): JsonResponse
    {
        $normalizer->normalize($request);

        $validated = $request->validate([
            'rewarded_scan_id' => ['nullable', 'uuid', 'prohibited_if:kind,nutrition_label'],
            'kind' => ['sometimes', Rule::in(['meal', 'nutrition_label'])],
            'photos' => ['required', 'array', 'min:1', $request->input('kind') === 'nutrition_label' ? 'max:1' : 'max:3'],
            'photos.*' => ['required', File::image()->types(['jpg', 'jpeg', 'png', 'webp'])->max(5 * 1024)],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);

        return $this->buffApiResponse($api->analyzeMeal($validated['photos'], $validated['note'] ?? null, $validated['kind'] ?? 'meal', $validated['rewarded_scan_id'] ?? null));
    }

    public function destroy(string $analysis, BuffApiClient $api): JsonResponse
    {
        return $this->buffApiResponse($api->delete("meal-analyses/{$analysis}"));
    }

    public function followUp(FollowUpMealAnalysisRequest $request, string $analysis, BuffApiClient $api): JsonResponse
    {
        return $this->buffApiResponse($api->post("meal-analyses/{$analysis}/follow-up", $request->validated()));
    }

    public function photos(Request $request, MealEntry $mealEntry): JsonResponse
    {
        $mealId = $mealEntry->id;

        return $this->buffApiBackgroundResponse($request, static fn () => app(BuffApiClient::class)->get("meals/{$mealId}/photos"));
    }
}
