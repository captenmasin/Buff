<?php

namespace App\Events;

use Native\Mobile\Events\Concerns\BroadcastsGlobally;

class NativeNavigationChanged implements BroadcastsGlobally
{
    public function __construct(
        public string $path,
        public bool $visible,
        public bool $dark,
        public ?string $date = null,
        public int $viewId = 0,
        public string $appearance = 'system',
        public ?string $url = null,
    ) {}
}
