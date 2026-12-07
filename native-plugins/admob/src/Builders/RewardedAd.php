<?php

declare(strict_types=1);

namespace BlessedZulu\NativePhpAdmob\Builders;

class RewardedAd extends AdBuilder
{
    public const FORMAT = 'rewarded';

    protected function format(): string
    {
        return self::FORMAT;
    }

    public function load(string $customData = ''): self
    {
        $this->dispatch('Admob.LoadRewarded', ['custom_data' => $customData]);

        return $this;
    }

    public function isReady(): bool
    {
        $response = $this->dispatch('Admob.RewardedReady');

        return (bool) ($response['data']['ready'] ?? false);
    }

    public function show(string $customData = ''): self
    {
        $this->present($customData);

        return $this;
    }

    /** @return array{success: bool, data?: mixed, error?: ?string} */
    public function present(string $customData): array
    {
        if (! $this->passesFrequencyCap()) {
            return ['success' => false, 'error' => 'ad_show_throttled'];
        }

        $result = $this->dispatch('Admob.ShowRewarded', ['custom_data' => $customData]);
        if (($result['success'] ?? false) === true) {
            $this->recordShow();
        }

        return $result;
    }
}
