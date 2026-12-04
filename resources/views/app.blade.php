<!DOCTYPE html>
<html @if(request()->attributes->get('native_navigation')) data-native-navigation data-native-platform="{{ request()->server('NATIVEPHP_PLATFORM') }}" data-native-view="{{ request()->attributes->get('native_view', 0) }}" @endif lang="{{ str_replace('_', '-', app()->getLocale()) }}">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content">
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#171818">
        <meta name="color-scheme" content="light dark">
        <meta name="csrf-token" content="{{ csrf_token() }}">
        <title inertia>{{ config('app.name', 'Buff') }}</title>
        <link rel="icon" type="image/png" href="/icon.png">
        @vite(['resources/css/app.css', 'resources/js/app.ts'])
        @inertiaHead
    </head>
    <body>
        @inertia
    </body>
</html>
