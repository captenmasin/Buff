<?php

namespace App\Http\Controllers;

use App\Models\AppPreference;
use App\Services\MealReminderBridge;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ReminderController extends Controller
{
    public function update(Request $request, MealReminderBridge $bridge): RedirectResponse
    {
        $rules = [];
        foreach (['breakfast', 'lunch', 'dinner', 'supplements'] as $id) {
            $rules["{$id}.enabled"] = ['required', 'boolean'];
            $rules["{$id}.time"] = ['required', 'date_format:H:i'];
            $rules["{$id}.days"] = ['required', 'array', 'min:1', 'max:7'];
            $rules["{$id}.days.*"] = ['required', 'integer', 'distinct', Rule::in(range(1, 7))];
        }
        $rules['supplements.name'] = ['nullable', 'required_if:supplements.enabled,true', 'string', 'max:80'];
        $validated = $request->validate($rules);
        foreach (array_keys($validated) as $id) {
            $validated[$id]['days'] = array_map('intval', $validated[$id]['days']);
        }
        $validated['supplements']['name'] = trim($validated['supplements']['name'] ?? '');
        if ($validated['supplements']['enabled'] && $validated['supplements']['name'] === '') {
            throw ValidationException::withMessages(['supplements.name' => 'Enter a supplement name.']);
        }
        $result = $bridge->sync($validated);
        if ($result['status'] === 'error') {
            throw ValidationException::withMessages(['reminders' => 'Reminders could not be scheduled. Your changes have not been saved.']);
        }
        $meals = [];
        $options = [];
        foreach (['breakfast', 'lunch', 'dinner'] as $id) {
            $meals[$id] = array_intersect_key($validated[$id], array_flip(['enabled', 'time']));
            $options[$id] = ['days' => $validated[$id]['days']];
        }
        $options['supplements'] = $validated['supplements'];
        AppPreference::current()->update(['meal_reminders' => $meals, 'reminder_options' => $options]);

        return back()->with('save_status', match ($result['status']) {
            'permission_requested' => 'Saved. Allow notifications when prompted.',
            'notifications_disabled' => 'Saved, but notifications are off.',
            'unsupported' => 'Saved. Notifications are available in the Buff app.',
            default => 'Saved',
        });
    }

    public function status(MealReminderBridge $bridge): JsonResponse
    {
        return response()->json($bridge->status());
    }

    public function refresh(MealReminderBridge $bridge): JsonResponse
    {
        return response()->json($bridge->sync(AppPreference::current()->reminders(), false));
    }

    public function settings(MealReminderBridge $bridge): JsonResponse
    {
        return response()->json($bridge->openSettings());
    }

    public function test(MealReminderBridge $bridge): JsonResponse
    {
        return response()->json($bridge->test());
    }

    public function action(Request $request, MealReminderBridge $bridge): JsonResponse
    {
        $validated = $request->validate([
            'reminder' => ['required', Rule::in(['breakfast', 'lunch', 'dinner', 'supplements'])],
            'action' => ['required', Rule::in(['snooze', 'skip'])],
        ]);

        return response()->json($bridge->action($validated['reminder'], $validated['action']));
    }
}
