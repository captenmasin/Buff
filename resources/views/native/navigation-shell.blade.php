@if (isIos())
    <native:webview php fullscreen :src="$source" />
@else
    <native:column class="flex-1 w-full bg-theme-background">
        <native:webview php :src="$source" class="flex-1 w-full" />
    </native:column>
@endif
