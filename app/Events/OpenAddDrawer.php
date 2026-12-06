<?php

namespace App\Events;

use Native\Mobile\Events\Contracts\DispatchableFromNative;

class OpenAddDrawer implements DispatchableFromNative
{
    public function __construct(public int $viewId) {}
}
