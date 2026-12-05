<?php

namespace App\Http\Controllers;

use App\Services\OfflineFoodCatalogue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\Rule;

class BrowserOfflineFoodController extends Controller
{
    public function check(Request $request, OfflineFoodCatalogue $catalogue): JsonResponse
    {
        abort_unless(app()->environment('local', 'testing'), 404);
        $validated = $request->validate(['country' => ['required', 'string', Rule::in(array_keys(config('offline-food-countries')))]]);

        return response()->json(['manifest' => $catalogue->check($validated['country']), 'installed' => $catalogue->installed(), 'catalogues' => array_values($catalogue->installedCountries())]);
    }

    public function store(Request $request, OfflineFoodCatalogue $catalogue): JsonResponse
    {
        abort_unless(app()->environment('local', 'testing'), 404);
        $validated = $request->validate([
            'country' => ['required', 'string', Rule::in(array_keys(config('offline-food-countries')))],
            'download_id' => ['nullable', 'uuid'],
        ]);
        set_time_limit(1200);
        $progress = null;
        if (isset($validated['download_id'])) {
            $key = $this->progressCacheKey($request, $validated['download_id']);
            $previous = null;
            $progress = static function (string $stage, int $percent) use ($key, &$previous): void {
                $state = ['stage' => $stage, 'percent' => $percent];
                if ($state !== $previous) {
                    Cache::put($key, $state, now()->addHour());
                    $previous = $state;
                }
            };
        }

        return response()->json(['manifest' => $catalogue->download($validated['country'], $progress), 'installed' => $catalogue->installed(), 'catalogues' => array_values($catalogue->installedCountries())]);
    }

    public function progress(Request $request, string $download): JsonResponse
    {
        abort_unless(app()->environment('local', 'testing'), 404);

        return response()->json(Cache::get($this->progressCacheKey($request, $download), ['stage' => 'downloading', 'percent' => 0]))
            ->header('Cache-Control', 'no-store');
    }

    public function destroy(Request $request, OfflineFoodCatalogue $catalogue): JsonResponse
    {
        abort_unless(app()->environment('local', 'testing'), 404);
        $validated = $request->validate(['country' => ['nullable', 'string', 'regex:/\A[A-Z]{2}\z/']]);
        $catalogue->remove($validated['country'] ?? null);

        return response()->json(['installed' => $catalogue->installed(), 'catalogues' => array_values($catalogue->installedCountries())]);
    }

    private function progressCacheKey(Request $request, string $download): string
    {
        return 'offline-barcodes:progress:'.hash('sha256', $request->session()->getId()).':'.$download;
    }
}
