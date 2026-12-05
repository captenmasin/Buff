<native:top-bar title="Offline barcodes" back />
<native:scroll-view class="w-full h-full bg-theme-background">
    <native:column class="w-full gap-5 p-5">
        <native:text class="text-theme-on-surface">Download items to scan barcodes without an internet connection.</native:text>
        <native:select label="Country" placeholder="Choose a country" native:model="selectedCountry" :options="array_values($countries)" :disabled="$busy" />
        @if ($busy)
            <native:activity-indicator />
            <native:text class="text-theme-on-surface-variant">{{ $activity }}</native:text>
        @elseif ($preparing)
            <native:text class="text-theme-on-surface-variant">Preparing this country’s food download…</native:text>
        @elseif ($manifest)
            @if (($manifest['products'] ?? 0) === 0)
                <native:text class="text-theme-on-surface-variant">No foods are available for this country yet.</native:text>
            @elseif (! $current)
                <native:text class="text-theme-on-surface">{{ number_format($manifest['products']) }} items · {{ $size }} download</native:text>
                <native:text class="text-theme-on-surface-variant">About {{ $installedSize }} on this device</native:text>
                <native:button :label="$downloadLabel" @tap="download" />
            @endif
        @endif
        @if ($error !== '')
            <native:text class="text-theme-destructive">{{ $error }}</native:text>
        @endif
        <native:button label="Check for updates" variant="secondary" @tap="check" :disabled="$busy || $country === ''" />
        <native:toggle label="Automatically download updates" native:model="automaticUpdates" />
        <native:text class="text-theme-on-surface-variant">Updates download when you open Buff and use your internet connection. Food images need a connection unless already cached.</native:text>
        @foreach ($installedCountries as $code => $download)
            <native:column native:key="download-{{ $code }}" class="gap-2">
                <native:text class="text-theme-on-surface">{{ $countries[$code] ?? $code }} · {{ number_format($download['products']) }} items saved</native:text>
                <native:text class="text-theme-on-surface-variant">Updated {{ \Illuminate\Support\Carbon::parse($download['generated_at'])->format('j M Y') }}</native:text>
                <native:button label="Remove download" a11y-label="Remove {{ $countries[$code] ?? $code }} download" variant="destructive" @tap="remove('{{ $code }}')" :disabled="$busy" />
            </native:column>
        @endforeach
        <native:text class="text-theme-on-surface-variant">Item data: Open Food Facts · ODbL 1.0</native:text>
    </native:column>
</native:scroll-view>
