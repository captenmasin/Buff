import type {VisitOptions} from '@inertiajs/core';

export function pageTransitionDirection(from: string, to: string): 1 | -1 {
    const tabs = ['/', '/progress', '/workouts'];
    const previousTab = tabs.indexOf(from);
    const nextTab = tabs.indexOf(to);

    if (previousTab >= 0 && nextTab >= 0) {
        return nextTab < previousTab ? -1 : 1;
    }

    return from.startsWith(`${to.replace(/\/$/, '')}/`) || nextTab >= 0 ? -1 : 1;
}

export function pageVisitOptions(href: string, options: VisitOptions): VisitOptions {
    const from = window.location.pathname;
    const to = new URL(href, window.location.href).pathname;
    const switchingTabs = ['/', '/progress', '/workouts', '/settings'].includes(to)
        || (to.startsWith('/settings/') && from !== '/settings' && !from.startsWith('/settings/'));
    const switchingSettingsColumns = !!document.querySelector('.settings-columns')
        && (to === '/settings' || to.startsWith('/settings/'));
    const animate = (options.method ?? 'get') === 'get' && !options.async
        && !switchingTabs
        && !switchingSettingsColumns
        && from !== to && !document.documentElement.hasAttribute('data-reduce-motion')
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (animate) {
        document.documentElement.style.setProperty('--page-slide-direction', String(pageTransitionDirection(from, to)));
    }

    return {viewTransition: animate};
}

export function focusPage(element: Element): void {
    const target = element.querySelector<HTMLElement>('h1') ?? element as HTMLElement;
    target.setAttribute('tabindex', '-1');
    target.focus({preventScroll: true});
}
