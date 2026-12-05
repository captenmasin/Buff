<?php

namespace App\Observers;

use App\Models\MealEntry;
use App\Services\MealReminderBridge;
use Illuminate\Contracts\Events\ShouldHandleEventsAfterCommit;

class MealReminderObserver implements ShouldHandleEventsAfterCommit
{
    public function saved(MealEntry $entry): void
    {
        app(MealReminderBridge::class)->refresh();
    }

    public function deleted(MealEntry $entry): void
    {
        app(MealReminderBridge::class)->refresh();
    }
}
