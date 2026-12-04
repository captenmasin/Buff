<?php

namespace App\Http\Controllers;

use App\Events\NativeNavigationChanged;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class NativeNavigationController extends Controller
{
    public function __invoke(Request $request): Response
    {
        abort_unless($request->attributes->get('native_navigation'), 403);

        $validated = $request->validate([
            'path' => ['required', 'string', 'max:2048', 'regex:~^/(?!/)[^?#]*$~'],
            'visible' => ['required', 'boolean'],
            'dark' => ['required', 'boolean'],
            'url' => ['nullable', 'string', 'max:4096', 'regex:~^/(?!/)[^\x00]*$~'],
            'appearance' => ['sometimes', 'in:system,light,dark'],
            'view_id' => ['required', 'integer', 'min:0'],
            'date' => ['nullable', 'date_format:Y-m-d'],
        ]);

        event(new NativeNavigationChanged(
            path: $validated['path'],
            visible: $validated['visible'],
            dark: $validated['dark'],
            date: $validated['date'] ?? null,
            viewId: $validated['view_id'],
            appearance: $validated['appearance'] ?? 'system',
            url: $validated['url'] ?? null,
        ));

        return response()->noContent();
    }
}
