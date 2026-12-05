<?php

namespace App\Models;

class AppPreference extends SyncedModel
{
    public const ID = '00000000-0000-0000-0000-000000000001';

    public const WEIGHT_UNITS = ['kg', 'lb'];

    public const DISPLAY_WEIGHT_UNITS = ['kg', 'lb', 'st_lb'];

    public const HEIGHT_UNITS = ['cm', 'in'];

    public const MEASUREMENT_UNITS = ['cm', 'in'];

    public const EAT_BACK = ['all', 'half', 'none'];

    private const DEFAULT_MEAL_REMINDERS = [
        'breakfast' => ['enabled' => false, 'time' => '08:00'],
        'lunch' => ['enabled' => false, 'time' => '12:00'],
        'dinner' => ['enabled' => false, 'time' => '18:00'],
    ];

    protected $fillable = [
        'id',
        'weight_unit',
        'weight_display_unit',
        'height_unit',
        'measurement_unit',
        'meal_reminders',
        'reminder_options',
        'eat_back',
    ];

    protected $attributes = [
        'weight_unit' => 'kg',
        'height_unit' => 'cm',
        'measurement_unit' => 'cm',
        'eat_back' => 'all',
    ];

    protected function casts(): array
    {
        return [
            'meal_reminders' => 'array',
            'reminder_options' => 'array',
        ];
    }

    public static function current(): self
    {
        return self::query()->firstOrCreate(['id' => self::ID]);
    }

    public function displayWeightUnit(): string
    {
        return $this->weight_unit === 'lb' && $this->weight_display_unit === 'st_lb' ? 'st_lb' : $this->weight_unit;
    }

    /**
     * Keep the synced weight unit compatible with released apps.
     *
     * @return array{weight_unit: string, weight_display_unit: string|null}
     */
    public static function weightUnitAttributes(string $unit): array
    {
        return [
            'weight_unit' => $unit === 'st_lb' ? 'lb' : $unit,
            'weight_display_unit' => $unit === 'st_lb' ? 'st_lb' : null,
        ];
    }

    public function mealReminders(): array
    {
        $storedReminders = is_array($this->meal_reminders) ? $this->meal_reminders : [];
        $reminders = [];

        foreach (self::DEFAULT_MEAL_REMINDERS as $meal => $defaults) {
            $stored = is_array($storedReminders[$meal] ?? null) ? $storedReminders[$meal] : [];
            $enabled = $stored['enabled'] ?? null;
            $time = $stored['time'] ?? null;

            $reminders[$meal] = [
                'enabled' => is_bool($enabled) ? $enabled : $defaults['enabled'],
                'time' => is_string($time) && preg_match('/\A(?:[01]\d|2[0-3]):[0-5]\d\z/', $time) === 1
                    ? $time
                    : $defaults['time'],
            ];
        }

        return $reminders;
    }

    /** @return array<string, array{enabled: bool, time: string, days: list<int>, name?: string}> */
    public function reminders(): array
    {
        $options = is_array($this->reminder_options) ? $this->reminder_options : [];
        $reminders = $this->mealReminders();
        $supplement = is_array($options['supplements'] ?? null) ? $options['supplements'] : [];
        $name = is_string($supplement['name'] ?? null) ? mb_substr(trim($supplement['name']), 0, 80) : '';
        $reminders['supplements'] = [
            'enabled' => ($supplement['enabled'] ?? false) === true && $name !== '',
            'time' => is_string($supplement['time'] ?? null) && preg_match('/\A(?:[01]\d|2[0-3]):[0-5]\d\z/', $supplement['time']) === 1 ? $supplement['time'] : '09:00',
            'name' => $name,
        ];
        foreach ($reminders as $id => &$reminder) {
            $days = is_array($options[$id]['days'] ?? null) ? $options[$id]['days'] : range(1, 7);
            $days = array_values(array_unique(array_filter($days, fn (mixed $day): bool => is_int($day) && $day >= 1 && $day <= 7)));
            sort($days);
            $reminder['days'] = $days === [] ? range(1, 7) : $days;
        }

        return $reminders;
    }

    public function eatBack(): string
    {
        return in_array($this->eat_back, self::EAT_BACK, true) ? $this->eat_back : 'all';
    }
}
