<?php

use App\Models\PendingProgressPhotoUpload;
use App\Services\BuffCredentialStore;
use App\Services\BuffSyncService;
use App\Services\LocalAccountData;
use App\Services\ProgressPhotoUploader;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

beforeEach(function (): void {
    $this->travelTo(now()->setDate(2026, 12, 4));
    Storage::fake('local');
    app(BuffCredentialStore::class)->store('photo-token', ['id' => '10000000-0000-4000-8000-000000000001',
        'name' => 'Mason', 'email' => 'mason@example.com', 'timezone' => 'Europe/London', 'email_verified' => true]);
    Http::preventStrayRequests();
    Http::fake(['*/sync' => Http::response(['acknowledged' => [], 'changes' => [], 'cursor' => 0, 'has_more' => false])]);
});

function standalonePhotoPayload(string $date = '2026-12-04', string $pose = 'front'): array
{
    $photo = UploadedFile::fake()->image('progress.jpg');

    return ['date' => $date, 'poses' => [$pose], 'photos' => ['data:image/jpeg;base64,'.base64_encode($photo->get())]];
}

function standaloneUploadField(ClientRequest $request, string $name): mixed
{
    return collect($request->data())->first(fn ($part): bool => is_array($part) && ($part['name'] ?? null) === $name)['contents'] ?? null;
}

it('uploads photos and their date without creating or changing any measurements', function (): void {
    Http::fake(['*/progress-photos' => Http::response(['photos' => [['id' => 'photo', 'pose' => 'front']]], 201)]);

    $this->postJson('/progress/photos', standalonePhotoPayload())->assertOk()->assertJsonPath('photos.0.id', 'photo');

    $this->assertDatabaseEmpty('body_metrics');
    $this->assertDatabaseEmpty('sync_outboxes');
    $this->assertDatabaseEmpty('pending_progress_photo_uploads');
    Http::assertSent(fn (ClientRequest $request): bool => str_ends_with($request->url(), '/progress-photos') && $request->method() === 'POST'
        && standaloneUploadField($request, 'date') === '2026-12-04' && $request->hasFile('photos[]'));
});

it('saves offline photos durably and lists them without a measurement', function (): void {
    $this->withHeader('X-Buff-Online', 'false')->postJson('/progress/photos', standalonePhotoPayload())->assertOk()->assertJsonPath('pending', true);
    $pending = PendingProgressPhotoUpload::query()->sole();

    $this->getJson('/progress/photos')->assertOk()->assertJsonPath('groups.0.date', '2026-12-04')
        ->assertJsonPath('groups.0.photos.0.id', 'pending:'.$pending->id)->assertJsonPath('groups.0.photos.0.pending', true);

    Storage::disk('local')->assertExists($pending->path);
    $this->assertDatabaseEmpty('body_metrics');
    Http::assertNothingSent();
});

it('keeps only the latest queued photo for a date and pose', function (): void {
    $this->withHeader('X-Buff-Online', 'false')->postJson('/progress/photos', standalonePhotoPayload())->assertOk();
    $path = PendingProgressPhotoUpload::query()->sole()->path;

    $this->postJson('/progress/photos', standalonePhotoPayload())->assertOk();
    $this->postJson('/progress/photos', standalonePhotoPayload('2026-12-04', 'side'))->assertOk();

    $this->assertDatabaseCount('pending_progress_photo_uploads', 2);
    Storage::disk('local')->assertMissing($path);
    $this->getJson('/progress/photos')->assertOk()->assertJsonCount(2, 'groups.0.photos');
});

it('retries queued photos after sync and retains failed uploads', function (): void {
    $this->withHeader('X-Buff-Online', 'false')->postJson('/progress/photos', standalonePhotoPayload())->assertOk();
    $pending = PendingProgressPhotoUpload::query()->sole();
    $this->withHeader('X-Buff-Online', 'true');
    $available = false;
    Http::fake(['*/progress-photos' => function () use (&$available) {
        return $available ? Http::response(['photos' => []], 201) : Http::response(['message' => 'Unavailable'], 503);
    }]);

    request()->headers->set('X-Buff-Online', 'true');
    app(BuffSyncService::class)->sync();
    expect($pending->fresh()->attempts)->toBe(1)->and($pending->fresh()->last_error)->toBe('Unavailable');
    Storage::disk('local')->assertExists($pending->path);

    $available = true;
    request()->headers->set('X-Buff-Online', 'true');
    app(BuffSyncService::class)->sync();
    $this->assertDatabaseEmpty('pending_progress_photo_uploads');
    Storage::disk('local')->assertMissing($pending->path);
    $this->assertDatabaseEmpty('body_metrics');
});

it('preserves the local draft on cloud validation failures and never stages invalid files', function (): void {
    Http::fake(['*/progress-photos' => Http::response(['message' => 'Upload rejected.'], 422)]);

    $this->postJson('/progress/photos', standalonePhotoPayload())->assertUnprocessable()->assertJsonPath('message', 'Upload rejected.');
    $this->postJson('/progress/photos', standalonePhotoPayload('2026-12-05'))->assertUnprocessable()->assertJsonValidationErrors('date');
    $this->postJson('/progress/photos', ['date' => '2026-12-04', 'poses' => ['front'], 'photos' => ['data:image/jpeg;base64,bad']])
        ->assertUnprocessable()->assertJsonValidationErrors('photos.0');

    $this->assertDatabaseEmpty('pending_progress_photo_uploads');
    expect(Storage::disk('local')->allFiles('progress-photo-uploads'))->toBe([]);
});

it('merges queued replacements with cloud collections by date and pose', function (): void {
    $this->withHeader('X-Buff-Online', 'false')->postJson('/progress/photos', standalonePhotoPayload())->assertOk();
    $this->withHeader('X-Buff-Online', 'true');
    Http::fake(['*/progress-photos' => Http::response(['groups' => [
        ['id' => '2026-12-04', 'date' => '2026-12-04', 'photos' => [['id' => 'old-front', 'pose' => 'front'], ['id' => 'side', 'pose' => 'side']]],
        ['id' => '2026-12-03', 'date' => '2026-12-03', 'photos' => [['id' => 'earlier', 'pose' => 'front']]],
    ]])]);

    $this->getJson('/progress/photos')->assertOk()->assertJsonCount(2, 'groups')->assertJsonCount(2, 'groups.0.photos')
        ->assertJsonPath('groups.0.photos.0.pending', true)->assertJsonPath('groups.0.photos.1.id', 'side');
});

it('can delete a queued photo and wipes private queued files on account reset', function (): void {
    $this->withHeader('X-Buff-Online', 'false')->postJson('/progress/photos', standalonePhotoPayload())->assertOk();
    $photo = PendingProgressPhotoUpload::query()->sole();

    $this->deleteJson('/progress/photos/'.rawurlencode('pending:'.$photo->id))->assertOk();
    Storage::disk('local')->assertMissing($photo->path);
    $this->assertDatabaseEmpty('pending_progress_photo_uploads');
    $this->getJson('/progress/photos')->assertOk()->assertJsonCount(0, 'groups');

    $this->postJson('/progress/photos', standalonePhotoPayload())->assertOk();
    $path = PendingProgressPhotoUpload::query()->sole()->path;
    app(LocalAccountData::class)->wipe();
    $this->assertDatabaseEmpty('pending_progress_photo_uploads');
    Storage::disk('local')->assertMissing($path);
});

it('does not show or upload another account’s queued photos', function (): void {
    $this->withHeader('X-Buff-Online', 'false')->postJson('/progress/photos', standalonePhotoPayload())->assertOk();
    $photo = PendingProgressPhotoUpload::query()->sole();
    app(BuffCredentialStore::class)->store('other-token', ['id' => '20000000-0000-4000-8000-000000000002',
        'name' => 'Other', 'email' => 'other@example.com', 'timezone' => 'Europe/London', 'email_verified' => true]);
    Http::fake(['*/progress-photos' => Http::response(['groups' => []])]);

    $this->withHeader('X-Buff-Online', 'true')->getJson('/progress/photos')->assertOk()->assertJsonCount(0, 'groups');
    $this->deleteJson('/progress/photos/'.rawurlencode('pending:'.$photo->id))->assertNotFound();
    app(ProgressPhotoUploader::class)->flushPending();

    $this->assertModelExists($photo);
    Storage::disk('local')->assertExists($photo->path);
    Http::assertNotSent(fn (ClientRequest $request): bool => $request->method() === 'POST' && str_ends_with($request->url(), '/progress-photos'));
});

it('does not report an offline save when the photo cannot be stored', function (): void {
    $disk = Mockery::mock();
    $disk->shouldReceive('putFileAs')->once()->andReturnFalse();
    $disk->shouldReceive('delete')->with([])->once()->andReturnTrue();
    Storage::shouldReceive('disk')->with('local')->andReturn($disk);

    $this->withHeader('X-Buff-Online', 'false')->postJson('/progress/photos', standalonePhotoPayload())
        ->assertUnprocessable()->assertJsonValidationErrors('photos');

    $this->assertDatabaseEmpty('pending_progress_photo_uploads');
    $this->assertDatabaseEmpty('body_metrics');
    Http::assertNothingSent();
});
