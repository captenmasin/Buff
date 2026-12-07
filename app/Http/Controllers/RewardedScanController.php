<?php

namespace App\Http\Controllers;

use App\Services\BuffApiClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class RewardedScanController extends Controller
{
    public function __invoke(Request $request, BuffApiClient $api): JsonResponse
    {
        if (! config('admob.enabled') || ! config('admob.rewarded_scans_enabled')) {
            return response()->json(['available' => false]);
        }
        $validated = $request->validate(['platform' => ['required', Rule::in(['ios', 'android'])]]);
        if (blank(config("admob.slots.rewarded.meal_scan.{$validated['platform']}"))) {
            return response()->json(['available' => false]);
        }

        return $this->buffApiResponse($request->isMethod('post')
            ? $api->post('rewarded-scans', $validated)
            : $api->get('rewarded-scans', $validated));
    }
}
