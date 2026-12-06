<?php

use App\Events\OpenOfflineFoods;
use App\Http\Middleware\EnsureBuffAccount;
use App\Models\FoodProduct;
use App\Models\MealEntry;
use App\NativeComponents\NavigationShell;
use App\NativeComponents\OfflineFoods;
use App\Services\BuffApiClient;
use App\Services\BuffCredentialStore;
use App\Services\OfflineFoodCatalogue;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia;
use Native\Mobile\AsyncTask;
use Native\Mobile\Facades\Device;
use Native\Mobile\Testing\Native;
use Symfony\Component\Process\Process;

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

it('searches downloaded names brands and barcodes without contacting the server', function (string $query): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [
        ['op' => 'upsert', 'product' => downloadableOfflineFood(['name' => 'Crème &amp; Almond Milk チーズ'])],
        ['op' => 'upsert', 'product' => downloadableOfflineFood([
            'id' => '40000000-0000-4000-8000-000000000004', 'barcode' => '0012345678906', 'name' => 'Oat Drink', 'brand' => 'Other Foods',
        ])],
    ], count: 2);
    $catalogue->download('GB');
    Http::swap(new Factory);
    Http::preventStrayRequests();

    $this->getJson('/food-products/search?'.http_build_query(['q' => $query]))
        ->assertOk()
        ->assertJsonCount(1, 'products')
        ->assertJsonPath('products.0.barcode', '0012345678905')
        ->assertJsonPath('products.0.name', 'Crème & Almond Milk チーズ');

    Http::assertNothingSent();
    $this->assertDatabaseCount('food_products', 1);
    $this->post('/meals/barcode', [
        'date' => '2026-12-05', 'meal_type' => 'breakfast', 'food_product_id' => FoodProduct::query()->sole()->id,
        'portion_quantity' => 100, 'portion_unit' => 'ml', 'add_method' => 'search',
    ])->assertRedirect();
    $this->assertDatabaseHas('meal_entries', ['name' => 'Crème & Almond Milk チーズ', 'calories' => 50]);
})->with(['partial name' => 'alm', 'case and reordered words' => 'MILK alM', 'brand and name' => 'example almond', 'leading-zero barcode' => '0012345678905', 'accent' => 'creme', 'unicode' => 'チーズ']);

it('falls back to online search when downloaded foods do not match', function (): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    Http::swap(new Factory);
    Http::preventStrayRequests();
    Http::fake(['*/foods/search*' => Http::response(['products' => [downloadableOfflineFood(['name' => 'Oat Drink'])]])]);

    $this->getJson('/food-products/search?q=oat')->assertOk()->assertJsonPath('products.0.name', 'Oat Drink');

    Http::assertSent(fn (ClientRequest $request): bool => $request['q'] === 'oat');
});

it('does not interpret search punctuation as wildcards or operators', function (string $query): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');

    expect($catalogue->search($query))->toBe([]);
})->with(['%', '%%', '_', '"', 'a', 'milk OR oat', 'milk NOT almond', "' OR 1=1 --", 'milk missing']);

it('indexes existing downloads once without downloading them again', function (): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    rename($catalogue->directory().'/GB.sqlite', $catalogue->directory().'/catalogue.sqlite');
    $database = new PDO('sqlite:'.$catalogue->directory().'/catalogue.sqlite');
    $database->exec('DROP TRIGGER products_search_delete');
    $database->exec('DROP TABLE product_search');
    $database = null;
    Http::swap(new Factory);
    Http::preventStrayRequests();

    $this->getJson('/food-products/search?q=almond')->assertOk()->assertJsonPath('products.0.name', 'Almond Milk');
    $this->getJson('/food-products/search?q=milk')->assertOk()->assertJsonPath('products.0.name', 'Almond Milk');

    Http::assertNothingSent();
    expect($catalogue->installed()['version'])->toBe('30000000-0000-4000-8000-000000000003');
});

it('keeps search results current after incremental changes and removals', function (): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    $first = '30000000-0000-4000-8000-000000000003';
    fakeOfflineFoodDownload($first, [
        ['op' => 'upsert', 'product' => downloadableOfflineFood()],
        ['op' => 'upsert', 'product' => downloadableOfflineFood(['barcode' => '0012345678906', 'name' => 'Oat Milk'])],
    ], count: 2);
    $catalogue->download('GB');
    fakeOfflineFoodDownload('40000000-0000-4000-8000-000000000004', [
        ['op' => 'upsert', 'product' => downloadableOfflineFood(['name' => 'Soya Drink'])],
        ['op' => 'delete', 'barcode' => '0012345678906'],
    ], from: $first);

    $catalogue->download('GB');

    expect($catalogue->search('milk'))->toBe([]);
    expect($catalogue->search('soya')[0]['barcode'])->toBe('0012345678905');
});

it('searches all downloaded countries and deduplicates barcodes before limiting results', function (): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [
        ['op' => 'upsert', 'product' => downloadableOfflineFood()],
        ['op' => 'upsert', 'product' => downloadableOfflineFood(['barcode' => '0012345678906', 'name' => 'Oat Milk'])],
    ], count: 2);
    $catalogue->download('GB');
    fakeOfflineFoodDownload('40000000-0000-4000-8000-000000000004', [
        ['op' => 'upsert', 'product' => downloadableOfflineFood(['name' => 'French Milk'])],
        ['op' => 'upsert', 'product' => downloadableOfflineFood(['barcode' => '0012345678907', 'name' => 'Soya Milk'])],
    ], count: 2, country: 'FR');
    $catalogue->download('FR');

    $matches = $catalogue->search('milk', 3);

    expect(array_column($matches, 'name'))->toBe(['French Milk', 'Soya Milk', 'Oat Milk']);
    expect($catalogue->search('milk', 1))->toHaveCount(1);
    $catalogue->remove('FR');
    expect(array_column($catalogue->search('milk'), 'name'))->toBe(['Almond Milk', 'Oat Milk']);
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
    expect($catalogue->search('milk')[0]['name'])->toBe('Almond Milk');
})->with(['invalid nutrition', 'wrong row count', 'checksum', 'connection']);

it('uses a full snapshot for another country or an old update base while retaining other countries', function (string $country, ?string $originalName): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    $first = '30000000-0000-4000-8000-000000000003';
    $second = '40000000-0000-4000-8000-000000000004';
    fakeOfflineFoodDownload($first, [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    $records = [['op' => 'upsert', 'product' => downloadableOfflineFood(['barcode' => '0012345678906'])]];
    fakeOfflineFoodDownload($second, $records, country: $country, from: '50000000-0000-4000-8000-000000000005');

    $catalogue->download($country);

    expect($catalogue->installed()['country'])->toBe($country);
    expect($catalogue->lookup('0012345678905')['name'] ?? null)->toBe($originalName);
    expect($catalogue->lookup('0012345678906'))->not->toBeNull();
    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/'.$second.'/snapshot'));
})->with([['FR', 'Almond Milk'], ['GB', null]]);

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
        ->assertSee('Offline barcodes')->assertSee('Preparing this country’s food download…')
        ->assertSet('country', 'GB')
        ->set('selectedCountry', 'France')->assertSet('country', 'FR')
        ->set('automaticUpdates', false);

    expect(app(OfflineFoodCatalogue::class)->settings()['automatic_updates'])->toBeFalse();
    expect(app(OfflineFoodCatalogue::class)->installed())->toBeNull();
    Http::assertNotSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/snapshot'));
});

it('opens offline barcodes inside the settings panel from legacy native entry points', function (): void {
    Native::test(NavigationShell::class)
        ->emitNative(OpenOfflineFoods::class, [])
        ->assertSet('source', '/settings/offline-barcodes?native_shell=1&native_view=1');
    Native::test(NavigationShell::class)
        ->emitNative('__deeplink', ['uri' => '/native/offline-foods'])
        ->assertSet('source', '/settings/offline-barcodes?native_shell=1&native_view=1');
});

it('manages device downloads and preferences through the settings panel in production', function (): void {
    AsyncTask::fake();
    Device::shouldReceive('getInfo')->andReturn(json_encode(['language' => 'en-GB']));
    $manifest = fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'ios'])
        ->withSession(['buff.native_navigation' => true, '_token' => 'offline-test'])
        ->withHeaders(['X-CSRF-TOKEN' => 'offline-test', 'X-Requested-With' => 'XMLHttpRequest']);
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    app()->instance('env', 'production');

    $this->get('/settings/offline-barcodes?native_shell=1')->assertInertia(fn (AssertableInertia $page) => $page
        ->component('Settings/OfflineBarcodes')->where('nativeDownloads', true)
        ->where('browserDownloadsAvailable', true)->where('downloadCountry', 'GB')->where('automaticUpdates', true));
    $this->postJson('/settings/offline-barcodes/check', ['country' => 'GB'])->assertOk()->assertJsonPath('manifest.version', $manifest['version']);
    $download = '60000000-0000-4000-8000-000000000006';
    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB', 'download_id' => $download])
        ->assertAccepted()->assertJsonPath('pending', true);
    $this->getJson('/settings/offline-barcodes/progress/'.$download)
        ->assertOk()->assertJsonPath('stage', 'finished')->assertJsonPath('catalogues.0.products', 1);
    $this->patchJson('/settings/offline-barcodes/preferences', ['automatic_updates' => false])
        ->assertOk()->assertJsonPath('automatic_updates', false);
    $this->patchJson('/settings/offline-barcodes/preferences', ['automatic_updates' => 'invalid'])
        ->assertUnprocessable()->assertJsonValidationErrors('automatic_updates');
    expect(app(OfflineFoodCatalogue::class)->settings()['automatic_updates'])->toBeFalse();
    $this->deleteJson('/settings/offline-barcodes/download', ['country' => 'GB'])->assertOk()->assertJsonPath('catalogues', []);
});

it('reports native background download failures and interrupted tasks for retry', function (): void {
    AsyncTask::fake();
    Http::fake(['*/foods/offline/GB' => Http::response([], 503)]);
    $this->withServerVariables(['NATIVEPHP_RUNNING' => 'true', 'NATIVEPHP_PLATFORM' => 'ios'])
        ->withSession(['buff.native_navigation' => true]);
    $this->withCredentials()->withCookie(config('session.cookie'), session()->getId());
    $download = '60000000-0000-4000-8000-000000000006';
    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB', 'download_id' => $download])->assertAccepted();
    $this->getJson('/settings/offline-barcodes/progress/'.$download)
        ->assertOk()->assertJsonPath('stage', 'failed')->assertJsonPath('error', 'Offline food downloads are unavailable. Try again later.');
    $this->getJson('/settings/offline-barcodes/progress/70000000-0000-4000-8000-000000000007')
        ->assertOk()->assertJsonPath('stage', 'failed');
    expect(app(OfflineFoodCatalogue::class)->installed())->toBeNull();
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
        ->assertSee('Download items')
        ->press('download')->assertSet('busy', false)
        ->assertSee('United Kingdom · 1 items saved')
        ->press('remove')->assertSet('installed', null);

    $this->assertDatabaseCount('food_products', 0);
    $this->assertDatabaseCount('meal_entries', 0);
});

it('checks installs and removes browser test downloads using the barcode catalogue', function (): void {
    $manifest = fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);

    $this->postJson('/settings/offline-barcodes/check', ['country' => 'GB'])
        ->assertOk()->assertJsonPath('manifest.version', $manifest['version'])->assertJsonPath('installed', null);
    expect(app(OfflineFoodCatalogue::class)->installed())->toBeNull();

    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB'])
        ->assertOk()->assertJsonPath('installed.products', 1);
    $this->get('/settings/offline-barcodes')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('browserDownloadsAvailable', true)->where('downloadCountry', 'GB')->where('installedCatalogue.version', $manifest['version']));
    $this->postJson('/barcode/lookup', ['barcode' => '0012345678905'])->assertOk()->assertJsonPath('product.name', 'Almond Milk');
    Http::assertNotSent(fn (ClientRequest $request): bool => str_contains($request->url(), '/foods/barcodes/'));

    $this->deleteJson('/settings/offline-barcodes/download')->assertOk()->assertJsonPath('installed', null);
    expect(app(OfflineFoodCatalogue::class)->installed())->toBeNull();
    $this->assertDatabaseHas('food_products', ['barcode' => '0012345678905']);
});

it('returns preparing status without claiming a browser download is installed', function (): void {
    Http::fake(['*/foods/offline/GB' => Http::response(['status' => 'preparing', 'country' => 'GB'], 202)]);

    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB'])
        ->assertOk()->assertJsonPath('manifest.status', 'preparing')->assertJsonPath('installed', null);
    expect(app(OfflineFoodCatalogue::class)->installed())->toBeNull();
    Http::assertSentCount(1);
});

it('rejects invalid browser download countries before contacting the API', function (string $action): void {
    $this->postJson('/settings/offline-barcodes/'.$action, ['country' => '../GB'])->assertUnprocessable()->assertJsonValidationErrors('country');
    Http::assertNothingSent();
})->with(['check', 'download']);

it('keeps an installed browser catalogue when an update fails validation', function (): void {
    $first = '30000000-0000-4000-8000-000000000003';
    fakeOfflineFoodDownload($first, [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB'])->assertOk();
    fakeOfflineFoodDownload('40000000-0000-4000-8000-000000000004', [['op' => 'upsert', 'product' => downloadableOfflineFood()]], from: $first, failure: 'checksum');

    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB'])
        ->assertUnprocessable()->assertJsonValidationErrors('catalogue');
    expect(app(OfflineFoodCatalogue::class)->installed()['version'])->toBe($first);
});

it('does not expose browser catalogue mutations outside local testing', function (): void {
    $this->withSession(['_token' => 'offline-foods-test-token'])->withHeaders(['X-CSRF-TOKEN' => 'offline-foods-test-token']);
    app()->instance('env', 'production');
    $this->postJson('/settings/offline-barcodes/check', ['country' => 'GB'])->assertNotFound();
    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB'])->assertNotFound();
    $this->deleteJson('/settings/offline-barcodes/download')->assertNotFound();
    $this->patchJson('/settings/offline-barcodes/preferences', ['automatic_updates' => false])->assertNotFound();
    $this->getJson('/settings/offline-barcodes/progress/60000000-0000-4000-8000-000000000006')->assertNotFound();
    $this->get('/settings/offline-barcodes')->assertInertia(fn (AssertableInertia $page) => $page
        ->where('browserDownloadsAvailable', false)->where('installedCatalogue', null)->where('downloadCountry', null));
    Http::assertNothingSent();
});

it('requires a signed-in account for browser catalogue requests', function (): void {
    $this->withMiddleware(EnsureBuffAccount::class);
    app(BuffCredentialStore::class)->clear();
    $this->postJson('/settings/offline-barcodes/check', ['country' => 'GB'])->assertRedirect('/account/login');
    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB'])->assertRedirect('/account/login');
    $this->deleteJson('/settings/offline-barcodes/download')->assertRedirect('/account/login');
    $this->patchJson('/settings/offline-barcodes/preferences', ['automatic_updates' => false])->assertRedirect('/account/login');
    $this->getJson('/settings/offline-barcodes/progress/60000000-0000-4000-8000-000000000006')->assertRedirect('/account/login');
    Http::assertNothingSent();
});

it('reports transferred bytes against the expected download size', function (): void {
    $progress = [];
    Http::fake(['*/download-progress' => function (ClientRequest $request, array $options) {
        $options['progress'](100, 25);
        $options['progress'](100, 100);

        return Http::response('test');
    }]);
    $result = app(BuffApiClient::class)->download('download-progress', Storage::disk('local')->path('test-download'), 100,
        function (int $downloaded, int $total) use (&$progress): void {
            $progress[] = [$downloaded, $total];
        });
    expect($result->successful())->toBeTrue();
    expect($progress)->toBe([[25, 100], [100, 100]]);
    Http::assertSentCount(1);
});

it('rejects invalid download progress identifiers before contacting the API', function (): void {
    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB', 'download_id' => '../other-session'])
        ->assertUnprocessable()->assertJsonValidationErrors('download_id');
    Http::assertNothingSent();
});

it('reports saving separately and completes progress only after the catalogue is installed', function (): void {
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $events = [];
    $catalogue = app(OfflineFoodCatalogue::class);
    $catalogue->download('GB', function (string $stage, int $percent) use (&$events, $catalogue): void {
        $events[] = [$stage, $percent, $catalogue->installed() !== null];
    });

    expect($events)->toBe([['downloading', 0, false], ['saving', 100, false], ['complete', 100, true]]);
});

it('exposes download progress only in the session that started it', function (): void {
    $this->withCredentials()->withCookie(config('session.cookie'), str_repeat('a', 40));
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $id = '60000000-0000-4000-8000-000000000006';
    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB', 'download_id' => $id])->assertOk();
    $this->getJson('/settings/offline-barcodes/progress/'.$id)->assertOk()->assertExactJson(['stage' => 'complete', 'percent' => 100]);

    session()->invalidate();
    $this->withCookie(config('session.cookie'), session()->getId());

    $this->getJson('/settings/offline-barcodes/progress/'.$id)->assertOk()->assertExactJson(['stage' => 'downloading', 'percent' => 0]);
});

it('makes intermediate download progress visible to a separate request before completion', function (): void {
    $cacheDirectory = Storage::disk('local')->path('progress-cache');
    config(['cache.default' => 'file', 'cache.stores.file.path' => $cacheDirectory]);
    Cache::forgetDriver('file');
    $id = '60000000-0000-4000-8000-000000000006';
    $records = [['op' => 'upsert', 'product' => downloadableOfflineFood()]];
    $compressed = gzencode(json_encode($records[0], JSON_THROW_ON_ERROR)."\n");
    $manifest = fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', $records);
    Http::swap(new Factory);
    Http::preventStrayRequests();
    Http::fake([
        '*/foods/offline/GB' => Http::response($manifest),
        '*/foods/offline/GB/'.$manifest['version'].'/snapshot' => function (ClientRequest $request, array $options) use ($compressed, $cacheDirectory, $id) {
            $options['progress'](strlen($compressed), intdiv(strlen($compressed), 2));
            $reader = new Process([PHP_BINARY, '-r', <<<'PHP'
                require getcwd().'/vendor/autoload.php';
                $app = require getcwd().'/bootstrap/app.php';
                $app->make(\Illuminate\Contracts\Console\Kernel::class)->bootstrap();
                config(['cache.default' => 'file', 'cache.stores.file.path' => $argv[1]]);
                $session = new \Illuminate\Session\Store('progress-test', new \Illuminate\Session\ArraySessionHandler(120));
                $session->setId($argv[2]);
                $request = \Illuminate\Http\Request::create('/');
                $request->setLaravelSession($session);
                echo app(\App\Http\Controllers\BrowserOfflineFoodController::class)->progress($request, $argv[3])->getContent();
                PHP,
                $cacheDirectory, session()->getId(), $id,
            ], base_path(), ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => ':memory:']);
            $reader->mustRun();
            $progress = json_decode($reader->getOutput(), true, flags: JSON_THROW_ON_ERROR);
            expect($progress['stage'])->toBe('downloading');
            expect($progress['percent'])->toBeGreaterThan(0)->toBeLessThan(100);

            return Http::response($compressed, 200, ['Content-Type' => 'application/gzip']);
        },
    ]);

    $this->postJson('/settings/offline-barcodes/download', ['country' => 'GB', 'download_id' => $id])->assertOk();
    Http::assertSentCount(2);
});

it('keeps legacy downloads readable when adding and removing another country in the browser', function (): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    rename($catalogue->directory().'/GB.sqlite', $catalogue->directory().'/catalogue.sqlite');
    $frenchProduct = downloadableOfflineFood(['barcode' => '0012345678906', 'name' => 'French Milk']);
    fakeOfflineFoodDownload('40000000-0000-4000-8000-000000000004', [['op' => 'upsert', 'product' => $frenchProduct]], country: 'FR');

    $this->postJson('/settings/offline-barcodes/download', ['country' => 'FR'])
        ->assertOk()->assertJsonCount(2, 'catalogues');
    expect($catalogue->lookup('0012345678905')['name'])->toBe('Almond Milk');
    expect($catalogue->lookup('0012345678906')['name'])->toBe('French Milk');
    expect($catalogue->installed('GB')['country'])->toBe('GB');
    $this->get('/settings/offline-barcodes')->assertInertia(fn (AssertableInertia $page) => $page->has('installedCatalogues', 2));

    $this->deleteJson('/settings/offline-barcodes/download', ['country' => 'FR'])
        ->assertOk()->assertJsonCount(1, 'catalogues')->assertJsonPath('catalogues.0.country', 'GB');
    expect($catalogue->lookup('0012345678906'))->toBeNull();
    expect($catalogue->lookup('0012345678905')['name'])->toBe('Almond Milk');
    expect(is_file($catalogue->directory().'/catalogue.sqlite'))->toBeTrue();
});

it('updates a legacy country in place without deleting another country or its shared barcodes', function (): void {
    $catalogue = app(OfflineFoodCatalogue::class);
    $first = '30000000-0000-4000-8000-000000000003';
    $second = '40000000-0000-4000-8000-000000000004';
    $third = '50000000-0000-4000-8000-000000000005';
    fakeOfflineFoodDownload($first, [
        ['op' => 'upsert', 'product' => downloadableOfflineFood()],
        ['op' => 'upsert', 'product' => downloadableOfflineFood(['barcode' => '0012345678906'])],
    ], count: 2);
    $catalogue->download('GB');
    rename($catalogue->directory().'/GB.sqlite', $catalogue->directory().'/catalogue.sqlite');
    fakeOfflineFoodDownload($second, [['op' => 'upsert', 'product' => downloadableOfflineFood(['name' => 'French Milk'])]], country: 'FR');
    $catalogue->download('FR');
    fakeOfflineFoodDownload($third, [['op' => 'delete', 'barcode' => '0012345678905']], from: $first);

    $catalogue->download('GB');

    expect($catalogue->installed('GB')['version'])->toBe($third);
    expect($catalogue->installed('FR')['version'])->toBe($second);
    expect($catalogue->lookup('0012345678905')['name'])->toBe('French Milk');
    expect(is_file($catalogue->directory().'/catalogue.sqlite'))->toBeFalse();
    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/'.$third.'/delta'));

    $catalogue->remove('GB');
    expect($catalogue->lookup('0012345678905')['name'])->toBe('French Milk');
    expect($catalogue->lookup('0012345678906'))->toBeNull();
});

it('checks every downloaded country for automatic updates without changing the selected country', function (): void {
    $this->travelTo('2026-12-05 12:00:00');
    $catalogue = app(OfflineFoodCatalogue::class);
    $gb = fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    $fr = fakeOfflineFoodDownload('40000000-0000-4000-8000-000000000004', [['op' => 'upsert', 'product' => downloadableOfflineFood()]], country: 'FR');
    $catalogue->download('FR');
    $catalogue->saveSettings(['country' => 'GB', 'last_checked_at' => now()->subDays(2)->toIso8601String()]);
    Http::swap(new Factory);
    Http::preventStrayRequests();
    Http::fake(['*/foods/offline/GB' => Http::response($gb), '*/foods/offline/FR' => Http::response($fr)]);

    $catalogue->refreshIfDue();
    $catalogue->refreshIfDue();

    Http::assertSentCount(2);
    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/GB'));
    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/FR'));
    expect($catalogue->settings()['country'])->toBe('GB');
});

it('shows native downloads for every country and removes only the requested one', function (): void {
    AsyncTask::fake();
    $catalogue = app(OfflineFoodCatalogue::class);
    $gb = fakeOfflineFoodDownload('30000000-0000-4000-8000-000000000003', [['op' => 'upsert', 'product' => downloadableOfflineFood()]]);
    $catalogue->download('GB');
    fakeOfflineFoodDownload('40000000-0000-4000-8000-000000000004', [['op' => 'upsert', 'product' => downloadableOfflineFood(['barcode' => '0012345678906'])]], country: 'FR');
    $catalogue->download('FR');
    $catalogue->saveSettings(['country' => 'GB']);
    Http::fake(['*/foods/offline/GB' => Http::response($gb)]);

    Native::test(OfflineFoods::class)
        ->assertSee('United Kingdom · 1 items saved')->assertSee('France · 1 items saved')
        ->call('remove', 'FR')->assertSee('United Kingdom · 1 items saved')->assertDontSee('France · 1 items saved');

    expect($catalogue->installed('FR'))->toBeNull();
    expect($catalogue->installed('GB')['country'])->toBe('GB');
});
