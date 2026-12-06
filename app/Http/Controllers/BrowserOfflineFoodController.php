<?php

namespace App\Http\Controllers;

use App\Services\OfflineFoodCatalogue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Native\Mobile\AsyncTask;
use Throwable;

class BrowserOfflineFoodController extends Controller
{
    public function check(Request $request, OfflineFoodCatalogue $catalogue): JsonResponse
    {
        abort_unless($request->attributes->get('native_navigation') || app()->environment('local', 'testing'), 404);
        $validated = $request->validate(['country' => ['required', 'string', Rule::in(array_keys(config('offline-food-countries')))]]);

        return response()->json(['manifest' => $catalogue->check($validated['country']), 'installed' => $catalogue->installed(), 'catalogues' => array_values($catalogue->installedCountries())]);
    }

    public function store(Request $request, OfflineFoodCatalogue $catalogue): JsonResponse
    {
        abort_unless($request->attributes->get('native_navigation') || app()->environment('local', 'testing'), 404);
        $validated = $request->validate([
            'country' => ['required', 'string', Rule::in(array_keys(config('offline-food-countries')))],
            'download_id' => ['nullable', 'uuid'],
        ]);
        if ($request->attributes->get('native_navigation')) {
            $download = $validated['download_id'] ?? (string) Str::uuid();
            $key = $this->progressCacheKey($request, $download);
            $country = $validated['country'];
            $expires = now()->addSeconds(1200)->timestamp;
            Cache::put($key, ['stage' => 'downloading', 'percent' => 0, 'expires' => $expires], now()->addHour());
            $started = AsyncTask::dispatch(static function () use ($key, $country, $expires): void {
                try {
                    $catalogue = app(OfflineFoodCatalogue::class);
                    $previous = null;
                    $manifest = $catalogue->download($country, static function (string $stage, int $percent) use ($key, $expires, &$previous): void {
                        $state = ['stage' => $stage, 'percent' => $percent, 'expires' => $expires];
                        if ($state !== $previous) {
                            Cache::put($key, $state, now()->addHour());
                            $previous = $state;
                        }
                    });
                    Cache::put($key, ['stage' => 'finished', 'percent' => 100, 'manifest' => $manifest, 'catalogues' => array_values($catalogue->installedCountries())], now()->addHour());
                } catch (Throwable $exception) {
                    $message = $exception instanceof ValidationException
                        ? (collect($exception->errors())->flatten()->first() ?? 'Couldn’t update offline barcodes. Try again.')
                        : 'Couldn’t update offline barcodes. Try again.';
                    if (! $exception instanceof ValidationException) {
                        report($exception);
                    }
                    Cache::put($key, ['stage' => 'failed', 'percent' => 0, 'error' => $message], now()->addHour());
                }
            })->timeout(1200)->shared('offline-barcodes-download')->start();
            if (! $started) {
                throw ValidationException::withMessages(['catalogue' => 'Couldn’t start the download. Try again.']);
            }

            return response()->json(['pending' => true, 'download_id' => $download], 202);
        }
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
        abort_unless($request->attributes->get('native_navigation') || app()->environment('local', 'testing'), 404);

        $state = Cache::get($this->progressCacheKey($request, $download), ['stage' => 'downloading', 'percent' => 0]);
        if ($request->attributes->get('native_navigation')
            && ! in_array($state['stage'], ['finished', 'failed'], true)
            && ($state['expires'] ?? 0) <= now()->timestamp) {
            $state = ['stage' => 'failed', 'percent' => 0, 'error' => 'The download was interrupted. Try again.'];
        }

        return response()->json($state)
            ->header('Cache-Control', 'no-store');
    }

    public function destroy(Request $request, OfflineFoodCatalogue $catalogue): JsonResponse
    {
        abort_unless($request->attributes->get('native_navigation') || app()->environment('local', 'testing'), 404);
        $validated = $request->validate(['country' => ['nullable', 'string', 'regex:/\A[A-Z]{2}\z/']]);
        $catalogue->remove($validated['country'] ?? null);

        return response()->json(['installed' => $catalogue->installed(), 'catalogues' => array_values($catalogue->installedCountries())]);
    }

    private function progressCacheKey(Request $request, string $download): string
    {
        return 'offline-barcodes:progress:'.hash('sha256', $request->session()->getId()).':'.$download;
    }

    public function preferences(Request $request, OfflineFoodCatalogue $catalogue): JsonResponse
    {
        abort_unless($request->attributes->get('native_navigation') || app()->environment('local', 'testing'), 404);
        $validated = $request->validate(['automatic_updates' => ['required', 'boolean']]);
        $catalogue->saveSettings(['automatic_updates' => (bool) $validated['automatic_updates']]);

        return response()->json(['automatic_updates' => (bool) $validated['automatic_updates']]);
    }
}
