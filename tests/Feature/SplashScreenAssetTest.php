<?php

use Illuminate\Filesystem\Filesystem;

it('ships a high-resolution PNG splash screen', function (string $filename): void {
    $imageSize = getimagesize(public_path($filename));

    expect($imageSize)->not->toBeFalse()
        ->and(array_slice($imageSize, 0, 3))->toBe([2160, 3840, IMAGETYPE_PNG]);
})->with([
    'light mode' => 'splash.png',
    'dark mode' => 'splash-dark.png',
]);

it('builds a vector launch image for iOS', function (): void {
    $files = new Filesystem;
    $buildPath = storage_path('framework/testing/splash-ios-'.uniqid());
    $imageset = $buildPath.'/NativePHP/Assets.xcassets/LaunchImage.imageset';
    $files->ensureDirectoryExists($imageset);
    $files->copy(public_path('splash.png'), $imageset.'/splash.png');

    try {
        $this->artisan('nativephp:enhanced-splash:prepare', [
            '--platform' => 'ios',
            '--build-path' => $buildPath,
        ])->assertSuccessful();

        $contents = json_decode($files->get($imageset.'/Contents.json'), true, flags: JSON_THROW_ON_ERROR);

        expect($contents['images'])->toBe([
            ['idiom' => 'universal', 'filename' => 'splash.svg'],
            ['idiom' => 'universal', 'filename' => 'splash-dark.svg', 'appearances' => [['appearance' => 'luminosity', 'value' => 'dark']]],
        ]);
        expect($contents['properties']['preserves-vector-representation'])->toBeTrue();
        expect($files->get($imageset.'/splash.svg'))->toBe($files->get(public_path('splash.svg')));
        expect($files->get($imageset.'/splash-dark.svg'))->toBe($files->get(public_path('splash-dark.svg')));
        expect($files->glob($imageset.'/*.png'))->toBeEmpty();
    } finally {
        $files->deleteDirectory($buildPath);
    }
});

it('shows the full-logo Android splash alongside Buff shell integrations', function (): void {
    $files = new Filesystem;
    $buildPath = storage_path('framework/testing/splash-android-'.uniqid());
    $files->copyDirectory(base_path('vendor/nativephp/mobile/resources/androidstudio'), $buildPath);

    try {
        $this->artisan('nativephp:enhanced-splash:prepare', [
            '--platform' => 'android',
            '--build-path' => $buildPath,
        ])->assertSuccessful();

        $this->artisan('native-shell:install', [
            '--platform' => 'android',
            '--build-path' => $buildPath,
            '--app-id' => 'com.mason.buff',
        ])->assertSuccessful();

        $activityPath = $buildPath.'/app/src/main/java/com/nativephp/mobile/ui/MainActivity.kt';
        $activity = $files->get($activityPath);

        expect($activity)
            ->toContain('visible = showSplash,')
            ->toContain('.background(if (isSystemInDarkTheme()) Color(0xFF000000) else Color(0xFFB6FF51)), // enhanced-splash')
            ->not->toContain('installSplashScreen()')
            ->toContain('fun finishPullRefresh()');

        foreach (['values' => '#FFB6FF51', 'values-night' => '#FF000000'] as $directory => $color) {
            expect($files->get($buildPath.'/app/src/main/res/'.$directory.'/enhanced_splash.xml'))
                ->toContain('<item name="android:windowSplashScreenBackground">'.$color.'</item>');
        }

        expect($files->get($buildPath.'/app/src/main/AndroidManifest.xml'))
            ->toContain('android:theme="@style/Theme.AndroidPHP.Splash"');

        $this->artisan('nativephp:enhanced-splash:prepare', [
            '--platform' => 'android',
            '--build-path' => $buildPath,
        ])->assertSuccessful();

        expect($files->get($activityPath))->toBe($activity);
    } finally {
        $files->deleteDirectory($buildPath);
    }
});

it('uses contrasting splash backgrounds and logos for each appearance', function (string $filename, array $background, array $logo): void {
    $image = imagecreatefrompng(public_path($filename));

    foreach ([[0, 0], [2159, 3839]] as [$x, $y]) {
        expect(imagecolorsforindex($image, imagecolorat($image, $x, $y)))
            ->toBe($background);
    }

    expect(imagecolorsforindex($image, imagecolorat($image, 700, 1700)))
        ->toBe($logo);

    expect(imagecolorsforindex($image, imagecolorat($image, 1590, 2050)))
        ->toBe($logo);
})->with([
    'light mode' => ['splash.png', ['red' => 182, 'green' => 255, 'blue' => 81, 'alpha' => 0], ['red' => 15, 'green' => 17, 'blue' => 37, 'alpha' => 0]],
    'dark mode' => ['splash-dark.png', ['red' => 0, 'green' => 0, 'blue' => 0, 'alpha' => 0], ['red' => 182, 'green' => 255, 'blue' => 81, 'alpha' => 0]],
]);
