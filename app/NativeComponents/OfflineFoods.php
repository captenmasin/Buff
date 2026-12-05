<?php

namespace App\NativeComponents;

use App\Services\OfflineFoodCatalogue;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Native\Mobile\Attributes\Poll;
use Native\Mobile\Edge\NativeComponent;
use Native\Mobile\Exceptions\AsyncTaskException;
use Throwable;

class OfflineFoods extends NativeComponent
{
    public string $country = '';

    public string $selectedCountry = '';

    public bool $automaticUpdates = true;

    public bool $busy = false;

    public string $activity = '';

    public bool $preparing = false;

    public string $error = '';

    /** @var array<string, mixed>|null */
    public ?array $manifest = null;

    /** @var array<string, mixed>|null */
    public ?array $installed = null;

    /** @var array<string, array<string, mixed>> */
    public array $installedCountries = [];

    public function mount(): void
    {
        $catalogue = app(OfflineFoodCatalogue::class);
        $settings = $catalogue->settings();
        $this->country = $settings['country'] ?? $catalogue->deviceCountry();
        $this->selectedCountry = config('offline-food-countries')[$this->country] ?? '';
        $this->automaticUpdates = (bool) $settings['automatic_updates'];
        $this->installedCountries = $catalogue->installedCountries();
        $this->installed = $this->installedCountries[$this->country] ?? null;
        if ($this->country !== '') {
            $this->check();
        }
    }

    public function updatedCountry(): void
    {
        $this->manifest = null;
        $this->installed = $this->installedCountries[$this->country] ?? null;
        $this->preparing = false;
        $this->check();
    }

    public function updatedSelectedCountry(): void
    {
        $this->country = array_search($this->selectedCountry, config('offline-food-countries'), true) ?: '';
        $this->updatedCountry();
    }

    public function updatedAutomaticUpdates(): void
    {
        app(OfflineFoodCatalogue::class)->saveSettings(['automatic_updates' => $this->automaticUpdates]);
    }

    #[Poll(10000)]
    public function poll(): void
    {
        if ($this->preparing && ! $this->busy) {
            $this->check();
        }
    }

    public function check(): void
    {
        if ($this->busy || $this->country === '') {
            return;
        }
        $country = $this->country;
        $this->busy = true;
        $this->activity = 'Checking download…';
        $this->error = '';
        $this->async(static fn (): array => app(OfflineFoodCatalogue::class)->check($country))
            ->finished(function (array $manifest) use ($country): void {
                $this->busy = false;
                if ($this->country === $country) {
                    $this->manifest = $manifest;
                    $this->preparing = ($manifest['status'] ?? '') === 'preparing';
                } else {
                    $this->check();
                }
            })
            ->failed(function (Throwable $exception): void {
                $this->busy = false;
                $this->preparing = false;
                $this->error = $this->errorMessage($exception, 'Could not check this food download. Try again.');
            });
    }

    public function download(): void
    {
        if ($this->busy || $this->country === '') {
            return;
        }
        $country = $this->country;
        $this->busy = true;
        $this->activity = 'Downloading items…';
        $this->error = '';
        $this->async(static fn (): array => app(OfflineFoodCatalogue::class)->download($country))
            ->timeout(1200)
            ->finished(function (array $manifest): void {
                $this->busy = false;
                $this->preparing = ($manifest['status'] ?? '') === 'preparing';
                $this->manifest = $manifest;
                $this->installedCountries = app(OfflineFoodCatalogue::class)->installedCountries();
                $this->installed = $this->installedCountries[$this->country] ?? null;
            })
            ->failed(function (Throwable $exception): void {
                $this->busy = false;
                $this->error = $this->errorMessage($exception, 'Could not download foods. Try again.');
            });
    }

    public function remove(?string $country = null): void
    {
        if ($this->busy) {
            return;
        }
        try {
            app(OfflineFoodCatalogue::class)->remove($country ?? $this->country);
            $this->installedCountries = app(OfflineFoodCatalogue::class)->installedCountries();
            $this->installed = $this->installedCountries[$this->country] ?? null;
            $this->error = '';
        } catch (Throwable $exception) {
            $this->error = $this->errorMessage($exception, 'Could not remove this download. Try again.');
        }
    }

    private function errorMessage(Throwable $exception, string $fallback): string
    {
        return $exception instanceof ValidationException
            || ($exception instanceof AsyncTaskException && $exception->originalClass === ValidationException::class)
                ? $exception->getMessage() : $fallback;
    }

    public function render(): View
    {
        $sameCountry = ($this->installed['country'] ?? null) === $this->country;
        $current = $sameCountry && ($this->installed['version'] ?? null) === ($this->manifest['version'] ?? null);
        $delta = $sameCountry && isset($this->manifest['delta'])
            && $this->manifest['delta']['from_version'] === ($this->installed['version'] ?? null);
        $size = $this->manifest[$delta ? 'delta' : 'snapshot']['bytes'] ?? 0;

        return view('native.offline-foods', [
            'countries' => config('offline-food-countries'), 'current' => $current,
            'size' => $this->fileSize($size),
            'installedSize' => $this->fileSize($this->manifest['installed_bytes'] ?? 0),
            'downloadLabel' => $sameCountry ? 'Download update' : 'Download items',
        ]);
    }

    private function fileSize(int $bytes): string
    {
        return $bytes < 1000000 ? number_format($bytes / 1000, 1).' KB' : number_format($bytes / 1000000, 1).' MB';
    }
}
