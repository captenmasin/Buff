import '../css/app.css';

import { axiosAdapter } from '@inertiajs/core';
import { createInertiaApp, http, router } from '@inertiajs/vue3';
import axios from 'axios';
import { createApp, h } from 'vue';
import {Toaster} from '@yusufceng1z/ding-vue';
import AppShell from './Layouts/AppShell.vue';
import {installNativeNavigation} from './nativeNavigation';
import { applyAppearance, applyReducedMotion, watchSystemAppearance, watchSystemReducedMotion } from './appearance';
import { enforceAxiosStatus } from './axiosStatus';
import {formFeedback} from './formFeedback';
import {installSettingsNavigation} from './settingsNavigation';
import {isNavigatorOnline} from './networkStatus';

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
    progress: { color: 'var(--brand-violet)' },
    title: (title) => (title ? `${title} - Buff` : 'Buff'),
    // @ts-ignore
    resolve: async (name) => {
        const pages = import.meta.glob('./Pages/**/*.vue');
        const page = await pages[`./Pages/${name}.vue`]() as {default: {layout?: unknown}};

        if (!Object.prototype.hasOwnProperty.call(page.default, 'layout')) {
            page.default.layout = AppShell;
        }

        return page;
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
    },
});
