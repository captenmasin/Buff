<?php

namespace App\Http\Controllers;

use App\Events\OpenOfflineFoods;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class OpenOfflineFoodsController extends Controller
{
    public function __invoke(Request $request): Response
    {
        abort_unless($request->attributes->get('native_navigation'), 403);
        event(new OpenOfflineFoods);

        return response()->noContent();
    }
}
