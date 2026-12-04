export function pageTransitionDirection(from: string, to: string): 1 | -1 {
    const tabs = ['/', '/progress', '/workouts'];
    const previousTab = tabs.indexOf(from);
    const nextTab = tabs.indexOf(to);

    if (previousTab >= 0 && nextTab >= 0) {
        return nextTab < previousTab ? -1 : 1;
    }

    return from.startsWith(`${to.replace(/\/$/, '')}/`) || nextTab >= 0 ? -1 : 1;
}

export function disableLeavingPage(element: Element): void {
    (element as HTMLElement).inert = true;
}

export function focusPage(element: Element): void {
    const target = element.querySelector<HTMLElement>('h1') ?? element as HTMLElement;
    target.setAttribute('tabindex', '-1');
    target.focus({preventScroll: true});
}
