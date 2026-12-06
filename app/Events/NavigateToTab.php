<?php

namespace App\Events;

use Native\Mobile\Events\Contracts\DispatchableFromNative;

class NavigateToTab implements DispatchableFromNative
{
    public function __construct(public string $path, public int $viewId) {}
}
