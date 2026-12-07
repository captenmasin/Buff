import '../css/app.css';

import { axiosAdapter } from '@inertiajs/core';
import { createInertiaApp, http, router } from '@inertiajs/vue3';
import axios from 'axios';
import { createApp, h, type DefineComponent } from 'vue';
import {Toaster} from '@yusufceng1z/ding-vue';
import AppShell from './Layouts/AppShell.vue';
import {installNativeNavigation} from './nativeNavigation';
import {installNativeSheetClose} from './nativeSheetClose';
import { applyAppearance, applyReducedMotion, watchSystemAppearance, watchSystemReducedMotion } from './appearance';
import { enforceAxiosStatus } from './axiosStatus';
import {formFeedback} from './formFeedback';
import {installSettingsNavigation} from './settingsNavigation';
import {pageVisitOptions} from './pageTransitions';
import {isNavigatorOnline} from './networkStatus';
import {installReviewPrompts} from './reviewPrompts';

axios.defaults.headers.common['X-Requested-With'] = 'XMLHttpRequest';
axios.defaults.headers.common['X-CSRF-TOKEN'] = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
axios.interceptors.request.use((request) => {
    request.headers.set('X-Buff-Online', String(isNavigatorOnline()));

    return request;
});
axios.interceptors.response.use(enforceAxiosStatus);
http.setClient(axiosAdapter(axios));
applyAppearance();
applyReducedMotion();
watchSystemAppearance();
watchSystemReducedMotion();
(window as typeof window & { router?: typeof router }).router = router;

createInertiaApp({
    dev: import.meta.env.DEV,
    defaults: {visitOptions: pageVisitOptions},
    progress: { color: 'var(--brand-violet)' },
    title: (title) => (title ? `${title} - Buff` : 'Buff'),
    resolve: async (name) => {
        const pages = import.meta.glob<{default: DefineComponent}>('./Pages/**/*.vue');
        const page = await pages[`./Pages/${name}.vue`]();

        if (!Object.prototype.hasOwnProperty.call(page.default, 'layout')) {
            page.default.layout = AppShell;
        }

        return page.default;
    },
    setup({ el, App, props, plugin }) {
        installSettingsNavigation(props.initialPage.url);
        createApp({ render: () => [h(App, props), h(Toaster, {position: 'bottom-center', theme: 'dark'})] })
            .use(plugin)
            .directive('form-feedback', formFeedback)
            // Open glyphs use weight="regular" to avoid shaded background shapes.
            .provide('weight', 'duotone')
            .provide('size', 24)
            .mount(el);

        installNativeNavigation(props.initialPage);
        installNativeSheetClose();
        installReviewPrompts(props.initialPage);
        requestAnimationFrame(() => requestAnimationFrame(() => {
            const nativeWindow = window as Window & {webkit?: {messageHandlers?: {buffContentReady?: {postMessage: (body: null) => void}}}};
            nativeWindow.webkit?.messageHandlers?.buffContentReady?.postMessage(null);
        }));
    },
});
