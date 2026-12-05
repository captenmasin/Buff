<?php

use App\Models\AppPreference;
use App\Models\MealEntry;
use App\Models\SyncOutbox;
use App\Services\MealReminderBridge;
use Inertia\Testing\AssertableInertia as Assert;

function reminderSettingsPayload(): array
{
    return [
        'breakfast' => ['enabled' => true, 'time' => '08:30', 'days' => [1, 2, 3, 4, 5]],
        'lunch' => ['enabled' => false, 'time' => '12:00', 'days' => range(1, 7)],
        'dinner' => ['enabled' => true, 'time' => '19:00', 'days' => [6, 7]],
        'supplements' => ['enabled' => true, 'time' => '09:00', 'days' => range(1, 7), 'name' => 'Creatine'],
    ];
}

it('syncs repeat days and supplements while preserving the legacy meal-reminder fields', function (): void {
    $calls = [];
    app()->instance(MealReminderBridge::class, new MealReminderBridge(nativeCaller: function (string $method, string $json) use (&$calls): string {
        $calls[] = [$method, json_decode($json, true)];

        return json_encode(['status' => 'scheduled']);
    }));
    $payload = reminderSettingsPayload();

    $this->put('/settings/reminders', $payload)->assertRedirect()->assertSessionHas('save_status', 'Saved');

    expect(AppPreference::current()->fresh()->reminders())->toEqual($payload)
        ->and($calls[0][0])->toBe('BackgroundTasks.ConfigureReminders')
        ->and($calls[0][1]['reminders'])->toEqual($payload);
    $synced = SyncOutbox::query()->where('record_id', AppPreference::ID)->sole()->payload;
    expect($synced['reminder_options']['supplements'])->toEqual($payload['supplements'])
        ->and($synced['reminder_options']['breakfast']['days'])->toBe([1, 2, 3, 4, 5])
        ->and(array_keys($synced['meal_reminders']))->toBe(['breakfast', 'lunch', 'dinner'])
        ->and($synced['meal_reminders']['breakfast'])->toBe(['enabled' => true, 'time' => '08:30']);
    $this->get('/settings/reminders')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('reminders.supplements.name', 'Creatine')
        ->where('reminders.breakfast.days', [1, 2, 3, 4, 5])
    );
});

it('rejects missing names and invalid repeat days before scheduling', function (string $field, mixed $value): void {
    $calls = 0;
    app()->instance(MealReminderBridge::class, new MealReminderBridge(nativeCaller: function () use (&$calls): string {
        $calls++;

        return json_encode(['status' => 'scheduled']);
    }));
    $payload = reminderSettingsPayload();
    data_set($payload, $field, $value);

    $this->put('/settings/reminders', $payload)->assertSessionHasErrors($field);

    expect($calls)->toBe(0);
})->with([
    ['supplements.name', ''], ['supplements.name', str_repeat('x', 81)],
    ['breakfast.days', []], ['breakfast.days.0', 0], ['breakfast.days.0', 8],
]);

it('preserves saved reminders when native scheduling fails', function (): void {
    $before = AppPreference::current()->reminders();
    app()->instance(MealReminderBridge::class, new MealReminderBridge(nativeCaller: fn (): string => json_encode(['status' => 'error'])));

    $this->put('/settings/reminders', reminderSettingsPayload())->assertSessionHasErrors('reminders');

    expect(AppPreference::current()->fresh()->reminders())->toBe($before);
});

it('passes logged meals to native scheduling and refreshes without requesting permission', function (): void {
    MealEntry::query()->create([
        'date' => today(), 'meal_type' => 'breakfast', 'source_type' => 'manual', 'name' => 'Breakfast',
        'portion_quantity' => 1, 'portion_unit' => 'serving', 'calories' => 300, 'protein_g' => 10, 'carbs_g' => 40, 'fat_g' => 10,
    ]);
    $parameters = null;
    app()->instance(MealReminderBridge::class, new MealReminderBridge(nativeCaller: function (string $method, string $json) use (&$parameters): string {
        $parameters = json_decode($json, true);

        return json_encode(['status' => 'scheduled']);
    }));

    $this->postJson('/settings/reminders/refresh')->assertOk()->assertJsonPath('status', 'scheduled');

    expect($parameters['request_permission'])->toBeFalse()
        ->and($parameters['logged_meals'])->toContain(['date' => today()->toDateString(), 'meal' => 'breakfast']);
});

it('exposes notification status, test, settings and temporary actions through the native bridge', function (): void {
    $calls = [];
    app()->instance(MealReminderBridge::class, new MealReminderBridge(nativeCaller: function (string $method, string $json) use (&$calls): string {
        $calls[] = [$method, json_decode($json, true)];

        return json_encode(['status' => 'enabled']);
    }));

    $this->getJson('/settings/reminders/status')->assertOk()->assertJsonPath('status', 'enabled');
    $this->postJson('/settings/reminders/test')->assertOk();
    $this->postJson('/settings/reminders/notification-settings')->assertOk();
    $this->postJson('/settings/reminders/action', ['reminder' => 'supplements', 'action' => 'snooze'])->assertOk();

    expect(array_column($calls, 0))->toBe(['BackgroundTasks.ReminderStatus', 'BackgroundTasks.TestReminder', 'BackgroundTasks.ReminderSettings', 'BackgroundTasks.ReminderAction'])
        ->and($calls[3][1])->toBe(['reminder' => 'supplements', 'action' => 'snooze']);
    $this->postJson('/settings/reminders/action', ['reminder' => 'unknown', 'action' => 'delete'])->assertUnprocessable();
});

it('normalizes malformed local reminder options safely', function (): void {
    AppPreference::current()->update(['reminder_options' => [
        'breakfast' => ['days' => [1, 1, 3, 9, '5']],
        'supplements' => ['enabled' => true, 'name' => '', 'time' => 'bad', 'days' => []],
    ]]);

    $reminders = AppPreference::current()->fresh()->reminders();

    expect($reminders['breakfast']['days'])->toBe([1, 3])
        ->and($reminders['supplements'])->toBe(['enabled' => false, 'time' => '09:00', 'name' => '', 'days' => range(1, 7)]);
});

it('shows app-only availability when the development bridge has no connected device', function (): void {
    app()->instance(MealReminderBridge::class, new MealReminderBridge(nativeCaller: fn (): string => json_encode(['status' => 'error', 'code' => 'NO_DEVICE'])));

    $this->getJson('/settings/reminders/status')->assertOk()->assertExactJson(['status' => 'unsupported']);
});
