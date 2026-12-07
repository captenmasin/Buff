<?php

declare(strict_types=1);

namespace BlessedZulu\NativePhpAdmob\Support;

use InvalidArgumentException;

/**
 * Google's reserved test ad unit IDs.
 *
 * These IDs always serve safe demo ads and are how Google asks developers to
 * test integrations without risking policy violations. They are universal -
 * the same IDs work across every AdMob account, every app, every region.
 *
 * Source: https://developers.google.com/admob/android/test-ads
 *         https://developers.google.com/admob/ios/test-ads
 */
class TestAdUnits
{
    public const BANNER = 'ca-app-pub-3940256099942544/6300978111';

    public const BANNER_IOS = 'ca-app-pub-3940256099942544/2435281174';

    public const INTERSTITIAL = 'ca-app-pub-3940256099942544/1033173712';

    public const REWARDED_IOS = 'ca-app-pub-3940256099942544/1712485313';

    public const REWARDED = 'ca-app-pub-3940256099942544/5224354917';

    public const REWARDED_INTERSTITIAL = 'ca-app-pub-3940256099942544/5354046379';

    public const APP_OPEN_ANDROID = 'ca-app-pub-3940256099942544/9257395921';

    public const APP_OPEN_IOS = 'ca-app-pub-3940256099942544/5662855259';

    /*
     * Back-compat default for callers that don't pass a platform - resolves to
     * the Android App Open ID. Platform-aware callers should use forPlatform().
     */
    public const APP_OPEN = self::APP_OPEN_ANDROID;

    public static function for(string $format): string
    {
        return match ($format) {
            'banner' => self::BANNER,
            'interstitial' => self::INTERSTITIAL,
            'rewarded' => self::REWARDED,
            'rewarded_interstitial' => self::REWARDED_INTERSTITIAL,
            'app_open' => self::APP_OPEN,
            default => throw new InvalidArgumentException("Unknown ad format [{$format}]."),
        };
    }

    /**
     * Resolves platform-specific demo units for banners and App Open.
     * $platform is 'ios' | 'android' | null.
     */
    public static function forPlatform(string $format, ?string $platform): string
    {
        if ($format === 'banner' && $platform === 'ios') {
            return self::BANNER_IOS;
        }

        if ($format === 'rewarded' && $platform === 'ios') {
            return self::REWARDED_IOS;
        }

        if ($format === 'app_open') {
            return $platform === 'ios' ? self::APP_OPEN_IOS : self::APP_OPEN_ANDROID;
        }

        return self::for($format);
    }
}
