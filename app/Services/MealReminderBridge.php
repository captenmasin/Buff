<?php

namespace App\Services;

use App\Models\AppPreference;
use App\Models\MealEntry;
use Closure;
use Throwable;

class MealReminderBridge
{
    public function __construct(private ?Closure $nativeCaller = null) {}

    public function sync(array $reminders, bool $requestPermission = true): array
    {
        if (isset($reminders['supplements'])) {
            if (! $this->nativeCaller && (! function_exists('nativephp_can') || ! nativephp_can('BackgroundTasks.ConfigureReminders'))) {
                return ['status' => 'unsupported'];
            }
            $logged = MealEntry::query()->whereBetween('date', [today()->subDay(), today()->addDays(15)])
                ->get(['date', 'meal_type'])->map(fn (MealEntry $entry): array => [
                    'date' => $entry->date->toDateString(), 'meal' => $entry->meal_type,
                ])->unique(fn (array $entry): string => $entry['date'].':'.$entry['meal'])->values()->all();

            return $this->call('BackgroundTasks.ConfigureReminders', [
                'reminders' => $reminders, 'logged_meals' => $logged, 'request_permission' => $requestPermission,
            ]);
        }
        if (! $this->nativeCaller && (
            ! function_exists('nativephp_call')
            || ! function_exists('nativephp_can')
            || ! nativephp_can('BackgroundTasks.RegisterMealReminders')
        )) {
            return ['status' => 'unsupported'];
        }

        try {
            $payload = json_encode(['reminders' => $reminders], JSON_THROW_ON_ERROR);
            $result = $this->nativeCaller
                ? ($this->nativeCaller)('BackgroundTasks.RegisterMealReminders', $payload)
                : nativephp_call('BackgroundTasks.RegisterMealReminders', $payload);
        } catch (Throwable $exception) {
            report($exception);

            return ['status' => 'error'];
        }

        if (! $result) {
            return ['status' => 'error'];
        }

        $decoded = json_decode($result, true);

        if (! is_array($decoded) || ! is_string($decoded['status'] ?? null)) {
            return ['status' => 'error'];
        }

        return $decoded;
    }

    /** @return array{status: string} */
    public function status(): array
    {
        return $this->call('BackgroundTasks.ReminderStatus');
    }

    public function openSettings(): array
    {
        return $this->call('BackgroundTasks.ReminderSettings');
    }

    public function test(): array
    {
        return $this->call('BackgroundTasks.TestReminder');
    }

    public function action(string $reminder, string $action): array
    {
        return $this->call('BackgroundTasks.ReminderAction', ['reminder' => $reminder, 'action' => $action]);
    }

    public function refresh(): void
    {
        if (function_exists('nativephp_can') && nativephp_can('BackgroundTasks.ConfigureReminders')) {
            $this->sync(AppPreference::current()->reminders(), false);
        }
    }

    private function call(string $function, array $parameters = []): array
    {
        if (! $this->nativeCaller && (! function_exists('nativephp_call') || ! function_exists('nativephp_can') || ! nativephp_can($function))) {
            return ['status' => 'unsupported'];
        }
        try {
            $payload = json_encode($parameters, JSON_THROW_ON_ERROR);
            $result = $this->nativeCaller ? ($this->nativeCaller)($function, $payload) : nativephp_call($function, $payload);
            $decoded = json_decode($result ?: '{}', true, 512, JSON_THROW_ON_ERROR);

            if (in_array($decoded['code'] ?? null, ['NO_DEVICE', 'FUNCTION_NOT_FOUND', 'UNSUPPORTED_PLATFORM'], true)) {
                return ['status' => 'unsupported'];
            }

            return is_array($decoded) && is_string($decoded['status'] ?? null) ? $decoded : ['status' => 'error'];
        } catch (Throwable $exception) {
            report($exception);

            return ['status' => 'error'];
        }
    }
}
