<?php

namespace App\Http\Controllers;

use App\Services\AnalyticsEventService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdEventController extends Controller
{
    public function __invoke(Request $request, AnalyticsEventService $analytics): JsonResponse
    {
        $data = $request->validate([
            'event' => ['required', Rule::in(['loaded', 'load_failed', 'shown', 'show_failed', 'impression', 'paid', 'reward_earned'])],
            'placement' => ['required', Rule::in(['today', 'workouts', 'progress', 'weekly', 'meal_scan'])],
            'format' => ['required', Rule::in(['banner', 'rewarded'])],
            'platform' => ['required', Rule::in(['ios', 'android'])],
            'error_code' => ['nullable', 'integer', 'between:-1000,10000'],
            'revenue_micros' => ['nullable', 'integer', 'min:0', 'max:1000000000'],
            'currency' => ['nullable', 'string', 'regex:/^[A-Z]{3}$/D'],
        ]);
        $event = $data['event'];
        unset($data['event']);
        $analytics->record('ad_'.$event, [...$data,
            'app_version' => (string) config('nativephp.version'),
            'app_build' => (string) config('nativephp.version_code'),
            'test_mode' => (bool) config('admob.test_mode'),
        ], sync: false);

        return response()->json(['ok' => true]);
    }
}
