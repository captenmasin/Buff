<?php

namespace App\Http\Controllers;

use App\BodyMetricPhotoPose;
use App\Services\PhotoDataUrlNormalizer;
use App\Services\ProgressPhotoUploader;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;
use Illuminate\Validation\ValidationException;

class ProgressPhotoController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return $this->buffApiBackgroundResponse($request, static fn () => app(ProgressPhotoUploader::class)->groups());
    }

    public function store(Request $request, PhotoDataUrlNormalizer $normalizer, ProgressPhotoUploader $photos): JsonResponse
    {
        $normalizer->normalize($request);
        $validated = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'photos' => ['required', 'array', 'min:1', 'max:3'],
            'photos.*' => ['required', File::image()->types(['jpg', 'jpeg', 'png', 'webp'])->max(5 * 1024)],
            'poses' => ['required', 'array', 'min:1', 'max:3'],
            'poses.*' => ['required', 'distinct', Rule::enum(BodyMetricPhotoPose::class)],
        ]);
        if (count($validated['photos']) !== count($validated['poses'])) {
            throw ValidationException::withMessages(['poses' => ['Each photo must have a pose.']]);
        }

        return $this->buffApiResponse($photos->upload($validated['date'], $validated['photos'], $validated['poses']));
    }

    public function destroy(string $photo, ProgressPhotoUploader $photos): JsonResponse
    {
        return $this->buffApiResponse($photos->delete($photo));
    }
}
