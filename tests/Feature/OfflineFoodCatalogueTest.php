<?php

use App\Events\OpenOfflineFoods;
use App\Http\Middleware\EnsureBuffAccount;
use App\Models\FoodProduct;
use App\Models\MealEntry;
use App\NativeComponents\NavigationShell;
use App\NativeComponents\OfflineFoods;
use App\Services\BuffCredentialStore;
use App\Services\OfflineFoodCatalogue;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Native\Mobile\AsyncTask;
use Native\Mobile\Facades\Device;
use Native\Mobile\Testing\Native;

beforeEach(function (): void {
    Storage::fake('local');
    Http::preventStrayRequests();
    app(BuffCredentialStore::class)->store('food-token', ['id' => '10000000-0000-4000-8000-000000000001', 'email_verified' => true]);
});

/** @return array<string, mixed> */
function downloadableOfflineFood(array $overrides = []): array
{
    return array_replace([
        'id' => '20000000-0000-4000-8000-000000000002', 'barcode' => '0012345678905',
        'name' => 'Almond Milk', 'brand' => 'Example', 'image_url' => 'https://images.openfoodfacts.org/almond.jpg',
        'nutrition_unit' => 'ml', 'serving_quantity' => 200, 'serving_unit' => 'ml', 'serving_label' => 'One glass',
        'calories_per_100' => 50, 'protein_per_100' => 2, 'carbs_per_100' => 6, 'fat_per_100' => 2,
    ], $overrides);
}

/** @param list<array<string, mixed>> $records
 * @return array<string, mixed>
 */
function fakeOfflineFoodDownload(string $version, array $records, int $count = 1, string $country = 'GB', ?string $from = null, ?string $failure = null): array
{
    $data = gzencode(implode('', array_map(fn (array $record): string => json_encode($record, JSON_THROW_ON_ERROR)."\n", $records)));
    $artifact = ['bytes' => strlen($data), 'sha256' => hash('sha256', $data)];
    $manifest = [
        'status' => 'ready', 'format' => 1, 'country' => $country, 'version' => $version,
        'generated_at' => '2026-12-03T10:00:00Z', 'products' => $count, 'snapshot' => $artifact,
        'installed_bytes' => 16384,
        'delta' => $from !== null ? ['from_version' => $from, ...$artifact] : null,
    ];
    if ($failure === 'checksum') {
        $manifest['delta']['sha256'] = str_repeat('0', 64);
    }
    Http::swap(new Factory);
    Http::preventStrayRequests();
    Http::fake([
        '*/foods/offline/'.$country => Http::response($manifest),
        '*/foods/offline/'.$country.'/'.$version.'/*' => $failure === 'connection'
            ? Http::failedConnection() : Http::response($data, 200, ['Content-Type' => 'application/gzip']),
    ]);

    return $manifest;
}

it('uses the phone region including script and region overrides without guessing a missing country', function (string $locale, string $country): void {
    expect(app(OfflineFoodCatalogue::class)->deviceCountry($locale))->toBe($country);
})->with([
    ['en-GB', 'GB'], ['en_US', 'US'], ['zh-Hant-TW', 'TW'], ['en-US-u-rg-gbzzzz', 'GB'], ['en', ''], ['en-ZZ', ''],
]);

it('installs foods separately and looks up a leading-zero barcode without any network call', function (): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    $this->assertDatabaseCount('food_products', 0);
    Http::fake(['*' => Http::failedConnection()]);

    $this->postJson('/barcode/lookup', ['barcode' => '0012345678905'])
        ->assertOk()->assertJsonPath('product.name', 'Almond Milk');

    Http::assertNotSent(fn (ClientRequest $request): bool => str_contains($request->url(), '/foods/barcodes/'));
    $this->assertDatabaseHas('food_products', ['barcode' => '0012345678905', 'image_url' => 'https://images.openfoodfacts.org/almond.jpg']);
    $this->post('/meals/barcode', [
        'date' => '2026-12-03', 'meal_type' => 'breakfast', 'food_product_id' => FoodProduct::query()->sole()->id,
        'portion_quantity' => 100, 'portion_unit' => 'ml',
    ])->assertRedirect();

    $catalogue->remove();

    expect($catalogue->installed())->toBeNull();
    expect(MealEntry::query()->sole()->name)->toBe('Almond Milk');
    expect(FoodProduct::query()->sole()->barcode)->toBe('0012345678905');
});

it('applies new changed and removed products using the matching incremental update', function (): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    $first = '30000000-0000-4000-8000-000000000003';
    $second = '40000000-0000-4000-8000-000000000004';
    fakeOfflineFoodDownload($first, [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    $replacement = downloadableOfflineFood(['barcode' => '0012345678906', 'name' => 'Oat Milk']);
    fakeOfflineFoodDownload($second, [
        ['op' => 'upsert', 'product' => $replacement], ['op' => 'delete', 'barcode' => '0012345678905'],
    ], from: $first);

    $catalogue->download('GB');

    expect($catalogue->lookup('0012345678905'))->toBeNull();
    expect($catalogue->lookup('0012345678906')['name'])->toBe('Oat Milk');
    expect($catalogue->installed()['version'])->toBe($second);
    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/'.$second.'/delta'));
});

it('preserves the working database after an invalid or interrupted update', function (string $failure): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    $first = '30000000-0000-4000-8000-000000000003';
    $second = '40000000-0000-4000-8000-000000000004';
    fakeOfflineFoodDownload($first, [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    $records = $failure === 'invalid nutrition'
        ? [['op' => 'upsert', 'product' => downloadableOfflineFood(['fat_per_100' => -1])]]
        : [['op' => 'delete', 'barcode' => '0012345678905']];
    fakeOfflineFoodDownload($second, $records, from: $first, failure: $failure);

    expect(fn () => $catalogue->download('GB'))->toThrow(ValidationException::class);
    expect($catalogue->installed()['version'])->toBe($first);
    expect($catalogue->lookup('0012345678905')['name'])->toBe('Almond Milk');
})->with(['invalid nutrition', 'wrong row count', 'checksum', 'connection']);

it('uses a full snapshot when switching countries or the update base is too old', function (string $country): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    $first = '30000000-0000-4000-8000-000000000003';
    $second = '40000000-0000-4000-8000-000000000004';
    fakeOfflineFoodDownload($first, [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    $records = [['op' => 'upsert', 'product' => downloadableOfflineFood(['barcode' => '0012345678906'])]];
    fakeOfflineFoodDownload($second, $records, country: $country, from: '50000000-0000-4000-8000-000000000005');

    $catalogue->download($country);

    expect($catalogue->installed()['country'])->toBe($country);
    expect($catalogue->lookup('0012345678905'))->toBeNull();
    expect($catalogue->lookup('0012345678906'))->not->toBeNull();
    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/'.$second.'/snapshot'));
})->with(['FR', 'GB']);

it('checks automatically once a day only for an opted-in installed country', function (): void {
    $this->travelTo('2026-12-03 12:00:00');
    $catalogue = app(OfflineFoodCatalogue::class);
    $catalogue->refreshIfDue();
    Http::assertNothingSent();
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    $catalogue->saveSettings(['automatic_updates' => false]);
    $this->travel(2)->days();
    $catalogue->refreshIfDue();
    Http::assertSentCount(2);
    $catalogue->saveSettings(['automatic_updates' => true]);

    $catalogue->refreshIfDue();
    $catalogue->refreshIfDue();

    Http::assertSentCount(3);
});

it('renders an opt-in native download screen for the device region and permits country changes', function (): void {
    AsyncTask::fake();
    Device::shouldReceive('getInfo')->andReturn(json_encode(['language' => 'en-GB']));
    Http::fake([
        '*/foods/offline/GB' => Http::response(['status' => 'preparing', 'country' => 'GB'], 202),
        '*/foods/offline/FR' => Http::response(['status' => 'preparing', 'country' => 'FR'], 202),
    ]);

    Native::test(OfflineFoods::class)
        ->assertSee('Offline foods')->assertSee('Preparing this country’s food download…')
        ->assertSet('country', 'GB')
        ->set('selectedCountry', 'France')->assertSet('country', 'FR')
        ->set('automaticUpdates', false);

    expect(app(OfflineFoodCatalogue::class)->settings()['automatic_updates'])->toBeFalse();
    expect(app(OfflineFoodCatalogue::class)->installed())->toBeNull();
    Http::assertNotSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/snapshot'));
});

it('opens the native food download screen from settings and native deep links', function (): void {
    Native::test(NavigationShell::class)
        ->emitNative(OpenOfflineFoods::class, [])
        ->assertSet('source', '/settings?native_shell=1&native_view=0')
        ->assertNavigatedTo('/native/offline-foods');
    Native::test(NavigationShell::class)
        ->emitNative('__deeplink', ['uri' => '/native/offline-foods'])
        ->assertNavigatedTo('/native/offline-foods');
});

it('allows the settings action only within the signed-in native shell', function (): void {
    Event::fake([OpenOfflineFoods::class]);
    $this->postJson('/native/offline-foods/open')->assertForbidden();
    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'ios'])
        ->withSession(['buff.native_navigation' => true])
        ->postJson('/native/offline-foods/open')->assertNoContent();
    Event::assertDispatchedTimes(OpenOfflineFoods::class, 1);
});

it('opens offline foods after signing in from another PHP lane', function (): void {
    $this->withMiddleware(EnsureBuffAccount::class);
    Event::fake([OpenOfflineFoods::class]);
    app(BuffCredentialStore::class)->clear();
    (new BuffCredentialStore)->store('new-food-token', ['id' => '1']);

    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
        ->withSession(['buff.native_navigation' => true])
        ->postJson('/native/offline-foods/open')->assertNoContent();

    Event::assertDispatchedTimes(OpenOfflineFoods::class, 1);
    expect(app(BuffCredentialStore::class)->token())->toBe('new-food-token');
});

it('blocks offline foods after signing out from another PHP lane', function (): void {
    $this->withMiddleware(EnsureBuffAccount::class);
    Event::fake([OpenOfflineFoods::class]);
    (new BuffCredentialStore)->clear();

    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'android'])
        ->withSession(['buff.native_navigation' => true])
        ->postJson('/native/offline-foods/open')->assertRedirect('/account/login');

    Event::assertNotDispatched(OpenOfflineFoods::class);
    expect(app(BuffCredentialStore::class)->account())->toBeNull();
});

it('rejects another country manifest before downloading any product data', function (): void {
    $manifest = fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $manifest['country'] = 'FR';
    Http::swap(new Factory);
    Http::preventStrayRequests();
    Http::fake(['*/foods/offline/GB' => Http::response($manifest)]);

    expect(fn () => app(OfflineFoodCatalogue::class)->download('GB'))->toThrow(ValidationException::class);
    expect(app(OfflineFoodCatalogue::class)->installed())->toBeNull();
    Http::assertSentCount(1);
});

it('shows a useful message when food downloads are not deployed yet', function (): void {
    AsyncTask::fake();
    Device::shouldReceive('getInfo')->andReturn(json_encode(['language' => 'en-GB']));
    Http::fake(['*/foods/offline/GB' => Http::response(['message' => 'The route api/v1/foods/offline/GB could not be found.'], 404)]);

    Native::test(OfflineFoods::class)->assertSee('Offline food downloads are unavailable. Try again later.');
    expect(app(OfflineFoodCatalogue::class)->installed())->toBeNull();
});

it('downloads and removes foods through native controls without importing the full catalogue into meals', function (): void {
    AsyncTask::fake();
    Device::shouldReceive('getInfo')->andReturn(json_encode(['language' => 'en-GB']));
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);

    Native::test(OfflineFoods::class)
        ->assertSee('Download foods')
        ->press('download')->assertSet('busy', false)
        ->assertSee('Your food download is up to date.')
        ->press('remove')->assertSet('installed', null);

    $this->assertDatabaseCount('food_products', 0);
    $this->assertDatabaseCount('meal_entries', 0);
});
