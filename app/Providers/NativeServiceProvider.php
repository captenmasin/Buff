<?php

namespace App\Providers;

use BlessedZulu\NativePhpAdmob\AdmobServiceProvider;
use Buff\AppleHealth\AppleHealthServiceProvider;
use Buff\BackgroundTasks\BackgroundTasksServiceProvider;
use Buff\CameraPermissions\CameraPermissionsServiceProvider;
use Buff\HealthConnect\HealthConnectServiceProvider;
use Buff\InAppPurchases\InAppPurchasesServiceProvider;
use Buff\NativeRefresh\NativeRefreshServiceProvider;
use Buff\Navigation\NavigationServiceProvider;
use Illuminate\Support\ServiceProvider;
use Native\Mobile\Providers\BrowserServiceProvider;
use Native\Mobile\UI\NativeUIServiceProvider;
use Nativephp\InAppReviews\InAppReviewsServiceProvider;
use Unloc\NativephpEnhancedSplash\NativephpEnhancedSplashServiceProvider;

class NativeServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        //
    }

    /**
     * @return array<int, class-string<ServiceProvider>>
     */
    public function plugins(): array
    {
        return [
            AppleHealthServiceProvider::class,
            CameraPermissionsServiceProvider::class,
            HealthConnectServiceProvider::class,
            NativeRefreshServiceProvider::class,
            BackgroundTasksServiceProvider::class,
            BrowserServiceProvider::class,
            InAppPurchasesServiceProvider::class,
            AdmobServiceProvider::class,
            NativeUIServiceProvider::class,
            NavigationServiceProvider::class,
            NativephpEnhancedSplashServiceProvider::class,
            InAppReviewsServiceProvider::class,
        ];
    }
}
