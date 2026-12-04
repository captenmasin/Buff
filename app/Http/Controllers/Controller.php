<?php

namespace App\Http\Controllers;

use App\BuffApiStatus;
use App\Services\BuffApiResult;
use App\Services\BuffCredentialStore;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Native\Mobile\AsyncTask;

abstract class Controller
{
    /** @param Closure(): BuffApiResult $read */
    protected function buffApiBackgroundResponse(Request $request, Closure $read): JsonResponse
    {
        if (! $request->attributes->get('native_navigation') || ! $request->boolean('background') || $request->header('X-Buff-Online') === 'false') {
            return self::buffApiResponse($read());
        }

        $accountId = app(BuffCredentialStore::class)->account()['id'] ?? null;
        $task = AsyncTask::dispatch(static function () use ($read, $accountId): array {
            $credentials = app(BuffCredentialStore::class);
            $credentials->refresh();
            $result = ($credentials->account()['id'] ?? null) === $accountId && $accountId !== null
                ? $read()
                : new BuffApiResult(BuffApiStatus::Unauthenticated);
            $credentials->refresh();
            if (($credentials->account()['id'] ?? null) !== $accountId) {
                $result = new BuffApiResult(BuffApiStatus::Unauthenticated);
            }
            $response = self::buffApiResponse($result);

            return ['status' => $response->getStatusCode(), 'data' => $response->getData(true)];
        });

        if (! $task->start()) {
            return response()->json(['message' => 'Background request could not start.'], 503);
        }

        return response()->json(['task_id' => $task->getId()], 202);
    }

    protected static function buffApiResponse(BuffApiResult $result): JsonResponse
    {
        $status = match ($result->status) {
            BuffApiStatus::Success => $result->httpStatus === 204 ? 204 : 200,
            BuffApiStatus::Unauthenticated => 401,
            BuffApiStatus::EmailNotVerified, BuffApiStatus::Forbidden => 403,
            BuffApiStatus::ValidationFailed => 422,
            BuffApiStatus::RateLimited => 429,
            default => $result->httpStatus ?? 503,
        };

        return response()->json([
            ...$result->data,
            'message' => $result->message ?? ($result->data['message'] ?? null),
            'code' => $result->code,
            'errors' => $result->errors,
        ], $status);
    }
}
