<?php

namespace App\Http\Controllers;

use Inertia\Inertia;
use Inertia\Response;

class DevController extends Controller
{
    public function __invoke(): Response
    {
        abort_unless(config('buff.dev_tools_enabled'), 404);

        return Inertia::render('Dev');
    }
}
