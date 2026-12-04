<?php

namespace App\Http\Controllers;

use App\Services\AnalyticsEventService;
use App\Services\BuffApiClient;
use App\Services\BuffApiResult;
use App\Services\BuffCredentialStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SubscriptionController extends Controller
{
    public function store(Request $request, BuffCredentialStore $credentials): JsonResponse
    {
        if (config('buff.plus_enabled')) {
            return response()->json(['data' => $credentials->account()]);
        }

        return $this->buffApiBackgroundResponse($request, static function (): BuffApiResult {
            $credentials = app(BuffCredentialStore::class);
            $accountId = $credentials->account()['id'] ?? null;
            $result = app(BuffApiClient::class)->post('subscription/refresh');
            $account = $result->data['data'] ?? null;
            $credentials->refresh();

            if ($result->successful() && is_array($account) && ($credentials->account()['id'] ?? null) === $accountId) {
                $credentials->updateAccount($account);
            }

            return $result;
        });
    }

    public function markPromptSeen(BuffApiClient $api): JsonResponse
    {
        return $this->buffApiResponse($api->post('subscription/prompt-seen'));
    }

    public function checkoutStarted(Request $request, AnalyticsEventService $analytics): JsonResponse
    {
        $validated = $request->validate(['kind' => ['required', Rule::in(['monthly', 'annual'])]]);
        $analytics->record('subscription_checkout_started_'.$validated['kind']);

        return response()->json(status: 204);
    }
}
