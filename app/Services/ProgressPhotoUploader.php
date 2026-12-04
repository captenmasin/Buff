<?php

namespace App\Services;

use App\BodyMetricPhotoPose;
use App\BuffApiStatus;
use App\Models\PendingBodyMetricPhotoUpload;
use App\Models\PendingProgressPhotoUpload;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Throwable;

class ProgressPhotoUploader
{
    public function __construct(private readonly BuffApiClient $api, private readonly BodyMetricPhotoUploader $legacyPhotos, private readonly BuffCredentialStore $credentials) {}

    /** @param array<int, UploadedFile> $photos
     * @param  array<int, string>  $poses
     */
    public function upload(string $date, array $photos, array $poses): BuffApiResult
    {
        return Cache::lock('progress-photo-uploads', 120)->block(5, function () use ($date, $photos, $poses): BuffApiResult {
            if (request()->header('X-Buff-Online') !== 'false') {
                $result = $this->api->uploadProgressPhotos($date, $photos, $poses);
                if ($result->status !== BuffApiStatus::ConnectionFailed) {
                    if ($result->successful()) {
                        $this->pendingQuery()->whereDate('date', $date)->whereIn('pose', $poses)
                            ->get()->each(fn (PendingProgressPhotoUpload $pending) => $this->discard($pending));
                    }

                    return $result;
                }
            }
            $this->stage($date, $photos, $poses);

            return BuffApiResult::success(['pending' => true]);
        });
    }

    public function groups(): BuffApiResult
    {
        $offline = request()->header('X-Buff-Online') === 'false';
        $result = $offline
            ? new BuffApiResult(BuffApiStatus::ConnectionFailed)
            : $this->api->get('progress-photos');
        $groups = collect($result->successful() ? ($result->data['groups'] ?? []) : [])->keyBy('date');
        $pending = [];
        foreach (PendingBodyMetricPhotoUpload::query()->with('bodyMetric')->get()->unique('body_metric_id') as $upload) {
            if ($upload->bodyMetric) {
                foreach ($this->legacyPhotos->pendingPhotosFor($upload->bodyMetric) as $photo) {
                    $pending[] = ['date' => $upload->bodyMetric->date->toDateString(), 'photo' => $photo];
                }
            }
        }
        foreach ($this->pendingQuery()->oldest()->get() as $upload) {
            if (Storage::disk('local')->exists($upload->path)) {
                $mime = mime_content_type(Storage::disk('local')->path($upload->path)) ?: 'image/jpeg';
                $pending[] = ['date' => $upload->date->toDateString(), 'photo' => [
                    'id' => 'pending:'.$upload->id, 'pose' => $upload->pose, 'mime_type' => $mime,
                    'url' => "data:{$mime};base64,".base64_encode(Storage::disk('local')->get($upload->path)), 'pending' => true]];
            }
        }
        if (! $result->successful() && $pending === [] && ! $offline) {
            return $result;
        }
        foreach ($pending as $item) {
            $date = $item['date'];
            $group = $groups->get($date, ['id' => $date, 'date' => $date, 'photos' => []]);
            $group['photos'] = collect([$item['photo'], ...$group['photos']])->unique(fn (array $photo): string => $photo['pose'] ?? $photo['id'])
                ->sortBy(fn (array $photo): int => BodyMetricPhotoPose::sortKey($photo['pose'] ?? null))->values()->all();
            $groups->put($date, $group);
        }

        return BuffApiResult::success(['groups' => $groups->sortKeysDesc()->values()->all(), 'pending' => $pending !== []]);
    }

    public function flushPending(): void
    {
        Cache::lock('progress-photo-uploads', 120)->get(function (): void {
            foreach ($this->pendingQuery()->oldest()->get()->groupBy(fn ($photo): string => $photo->date->toDateString()) as $date => $pending) {
                $files = [];
                $poses = [];
                foreach ($pending as $photo) {
                    if (! Storage::disk('local')->exists($photo->path)) {
                        continue;
                    }
                    $files[] = new UploadedFile(Storage::disk('local')->path($photo->path), $photo->original_name, null, null, true);
                    $poses[] = $photo->pose;
                }
                if ($files === []) {
                    continue;
                }
                $result = $this->api->uploadProgressPhotos($date, $files, $poses);
                foreach ($pending as $photo) {
                    if ($result->successful() && in_array($photo->pose, $poses, true)) {
                        $this->discard($photo);
                    } else {
                        $photo->increment('attempts');
                        $photo->update(['last_error' => $result->message ?? $result->status->name]);
                    }
                }
            }
        });
    }

    public function delete(string $id): BuffApiResult
    {
        if (! str_starts_with($id, 'pending:')) {
            return $this->api->delete('progress-photos/'.rawurlencode($id));
        }

        return Cache::lock('progress-photo-uploads', 120)->block(5, function () use ($id): BuffApiResult {
            $this->discard($this->pendingQuery()->findOrFail(substr($id, 8)));

            return BuffApiResult::success([]);
        });
    }

    public function discardAll(): void
    {
        Cache::lock('progress-photo-uploads', 120)->block(5, function (): void {
            PendingProgressPhotoUpload::query()->get()->each(fn (PendingProgressPhotoUpload $photo) => $this->discard($photo));
        });
    }

    /** @param array<int, UploadedFile> $photos
     * @param  array<int, string>  $poses
     */
    private function stage(string $date, array $photos, array $poses): void
    {
        $stored = [];
        $superseded = [];
        try {
            foreach ($photos as $index => $photo) {
                $path = $photo->store('progress-photo-uploads', 'local');
                if (! is_string($path) || $path === '') {
                    throw ValidationException::withMessages(['photos' => ['Progress photos could not be stored. Try again.']]);
                }
                $stored[] = ['account_id' => (string) ($this->credentials->account()['id'] ?? ''), 'date' => $date, 'pose' => $poses[$index], 'path' => $path, 'original_name' => $photo->getClientOriginalName()];
            }
            DB::transaction(function () use ($stored, &$superseded): void {
                foreach ($stored as $photo) {
                    $old = $this->pendingQuery()->whereDate('date', $photo['date'])->where('pose', $photo['pose'])->first();
                    if ($old) {
                        $superseded[] = $old->path;
                    }
                    if ($old) {
                        $old->update([...$photo, 'attempts' => 0, 'last_error' => null]);
                    } else {
                        $this->pendingQuery()->create([...$photo, 'attempts' => 0, 'last_error' => null]);
                    }
                }
            });
        } catch (Throwable $exception) {
            Storage::disk('local')->delete(array_column($stored, 'path'));
            throw $exception;
        }
        Storage::disk('local')->delete($superseded);
    }

    private function pendingQuery(): Builder
    {
        return PendingProgressPhotoUpload::query()->where('account_id', (string) ($this->credentials->account()['id'] ?? ''));
    }

    private function discard(PendingProgressPhotoUpload $photo): void
    {
        Storage::disk('local')->delete($photo->path);
        $photo->delete();
    }
}
