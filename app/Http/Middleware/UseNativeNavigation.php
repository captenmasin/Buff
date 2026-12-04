<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Native\Mobile\Support\Lane;
use Symfony\Component\HttpFoundation\Response;

class UseNativeNavigation
{
    private static int $viewId = 0;

    public function handle(Request $request, Closure $next): Response
    {
        $nativeRuntime = $request->server('NATIVEPHP_RUNNING') === 'true'
            && in_array($request->server('NATIVEPHP_PLATFORM'), ['android', 'ios'], true);

        if ($nativeRuntime && Lane::isMain()
            && $request->isMethod('GET') && ! $request->ajax()
            && str_contains((string) $request->header('Accept'), 'text/html')
            && ! $request->is('native', 'native/*')) {
            return redirect('/native?'.http_build_query(['destination' => $request->getRequestUri()]));
        }

        if ($nativeRuntime && $request->boolean('native_shell')) {
            $request->session()->put('buff.native_navigation', true);
            self::$viewId = $request->integer('native_view');
        }

        $request->attributes->set('native_navigation', $nativeRuntime
            && (! Lane::isMain() || $request->session()->get('buff.native_navigation', false)));
        $request->attributes->set('native_view', self::$viewId);

        return $next($request);
    }
}
