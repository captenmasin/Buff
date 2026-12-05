import {nextTick, shallowRef, watch, type ObjectDirective} from 'vue';
import {toast} from '@yusufceng1z/ding-vue';

export interface FormFeedback {
    errors: Record<string, string | undefined>;
    processing?: boolean;
    setError?: (field: string, message: string) => unknown;
    clearErrors?: (...fields: string[]) => unknown;
}

interface FeedbackState {
    model: ReturnType<typeof shallowRef<FormFeedback | undefined>>;
    summary: boolean;
    toastOnly: boolean;
    summaryElement: HTMLElement | null;
    button: HTMLElement | null;
    armed: boolean;
    reported: boolean;
    attempting: boolean;
    attemptTimer: ReturnType<typeof setTimeout> | null;
    toastId: string | null;
    nativeErrors: Record<string, string>;
    generated: Map<string, HTMLElement>;
    stop: () => void;
}

const forms = new WeakMap<HTMLFormElement, FeedbackState>();
let errorId = 0;

function errorMessages(state: FeedbackState): Record<string, string> {
    return {...state.nativeErrors, ...Object.fromEntries(Object.entries(state.model.value?.errors ?? {}).filter(([, message]) => Boolean(message)))};
}

function submitButton(form: HTMLFormElement): HTMLElement | null {
    return form.querySelector('button[type="submit"], button:not([type]), input[type="submit"]');
}

function clearValidationToast(state: FeedbackState): void {
    if (state.toastId === null) return;
    toast.dismiss(state.toastId, {immediate: true});
    state.toastId = null;
}

export function reportFormError(form: HTMLFormElement | null, message: string): void {
    if (!form?.isConnected || !message) return;
    const state = forms.get(form);
    if (state?.reported) return;
    if (state) {
        state.reported = true;
        state.armed = false;
    }
    if (!state?.summary) {
        const toastId = toast.error(message, {duration: 4000});
        if (state) state.toastId = toastId;
    }
    const button = state?.button?.isConnected ? state.button : submitButton(form);
    if (!button) return;
    button.classList.remove('form-feedback-shake');
    void button.offsetWidth;
    button.classList.add('form-feedback-shake');
}

export function fieldValidationMessage(input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
    const label = input.labels?.[0];
    const labelText = label?.querySelector('.field-label, span:not(.text-destructive)')?.textContent || label?.textContent;
    const name = (labelText || input.getAttribute('aria-label') || input.name || 'This field').trim();
    if (input.validity.valueMissing) return `${name} is required.`;
    if (input.validity.typeMismatch && input.type === 'email') return 'Enter a valid email address.';
    if (input.validity.rangeUnderflow) return `${name} must be at least ${(input as HTMLInputElement).min}.`;
    if (input.validity.rangeOverflow) return `${name} must be at most ${(input as HTMLInputElement).max}.`;
    return input.validationMessage || `Check ${name.toLowerCase()}.`;
}

function syncInlineErrors(form: HTMLFormElement, state: FeedbackState): void {
    const controls = [...form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input[name], select[name], textarea[name]')];
    for (const control of controls) {
        if (state.nativeErrors[control.name] && control.validity.valid) {
            delete state.nativeErrors[control.name];
            state.model.value?.clearErrors?.(control.name);
        }
    }
    const errors = errorMessages(state);
    for (const [field, element] of state.generated) {
        if (!errors[field]) {
            element.remove();
            state.generated.delete(field);
        }
    }
    for (const control of controls) {
        const message = errors[control.name];
        control.setAttribute('aria-invalid', String(Boolean(message)));
        const generated = state.generated.get(control.name);
        if (!message) {
            const describedBy = control.getAttribute('aria-describedby')?.split(' ').filter(id => !id.startsWith('form-feedback-'));
            if (describedBy?.length) control.setAttribute('aria-describedby', describedBy.join(' '));
            else control.removeAttribute('aria-describedby');
            continue;
        }
        const rendered = [...form.querySelectorAll<HTMLElement>('.text-destructive')].find(element => element !== generated && element !== state.summaryElement && element.textContent?.trim() === message);
        if (rendered && generated) {
            generated.remove();
            state.generated.delete(control.name);
        }
        let error = rendered ?? generated;
        if (!error) {
            error = document.createElement('span');
            error.className = state.summary || state.toastOnly ? 'sr-only' : 'mt-1 block text-sm text-destructive';
            if (!state.summary && !state.toastOnly) error.setAttribute('role', 'alert');
            const wrapper = control.closest('label') ?? control.closest('[data-form-field]') ?? control;
            wrapper.insertAdjacentElement('afterend', error);
            state.generated.set(control.name, error);
        }
        if (state.toastOnly) {
            error.classList.add('sr-only');
            error.removeAttribute('role');
        }
        error.textContent = message;
        error.id ||= `form-feedback-${++errorId}`;
        const label = control.labels?.[0];
        const title = label?.querySelector<HTMLElement>('.field-label, span:not(.text-destructive)');
        if (title && label.contains(error)) {
            title.id ||= `form-feedback-label-${++errorId}`;
            control.setAttribute('aria-labelledby', title.id);
        }
        const describedBy = new Set((control.getAttribute('aria-describedby') || '').split(' ').filter(id => id && id !== generated?.id));
        describedBy.add(error.id);
        control.setAttribute('aria-describedby', [...describedBy].join(' '));
    }
    const names = new Set([...form.querySelectorAll<HTMLInputElement>('[name]')].map(control => control.name));
    for (const [field, message] of Object.entries(errors)) {
        if (!message || names.has(field)) continue;
        const generated = state.generated.get(field);
        const existing = [...form.querySelectorAll<HTMLElement>('.text-destructive')].find(element => element !== generated && element !== state.summaryElement && element.textContent?.trim() === message);
        if (existing) {
            if (state.toastOnly) {
                existing.classList.add('sr-only');
                existing.removeAttribute('role');
            }
            generated?.remove();
            state.generated.delete(field);
            continue;
        }
        let error = generated;
        if (!error) {
            error = document.createElement('span');
            error.className = state.summary || state.toastOnly ? 'sr-only' : 'mb-3 block text-sm text-destructive';
            if (!state.summary && !state.toastOnly) error.setAttribute('role', 'alert');
            form.prepend(error);
            state.generated.set(field, error);
        }
        error.textContent = message;
    }
    if (state.summary) syncErrorSummary(form, state, errors);
}

function syncErrorSummary(form: HTMLFormElement, state: FeedbackState, errors: Record<string, string>): void {
    const messages = Object.values(errors).filter(Boolean);
    for (const element of form.querySelectorAll<HTMLElement>('.text-destructive')) {
        if (element === state.summaryElement) continue;
        const children = [...element.children];
        if (messages.includes(element.textContent?.trim() ?? '')
            || (children.length && children.every(child => messages.includes(child.textContent?.trim() ?? '')))) {
            element.classList.add('sr-only');
            element.removeAttribute('role');
        }
    }
    if (!messages.length) {
        state.summaryElement?.remove();
        state.summaryElement = null;
        return;
    }
    if (!state.summaryElement?.isConnected) {
        const summary = document.createElement('p');
        summary.className = 'mb-3 text-sm text-destructive';
        summary.setAttribute('role', 'alert');
        summary.setAttribute('data-form-error-summary', '');
        const button = submitButton(form);
        const actions = button?.closest('[data-form-actions]') ?? button;
        if (actions) actions.insertAdjacentElement('beforebegin', summary);
        else form.append(summary);
        state.summaryElement = summary;
    }
    if (state.summaryElement.textContent !== messages[0]) state.summaryElement.textContent = messages[0];
}

export const formFeedback: ObjectDirective<HTMLFormElement, FormFeedback | undefined> = {
    mounted(form, binding) {
        const model = shallowRef(binding.value);
        const state: FeedbackState = {model, summary: Boolean(binding.modifiers?.summary || form.closest('[data-app-sheet]')), toastOnly: Boolean(binding.modifiers?.toast), summaryElement: null, button: null, armed: false, reported: false, attempting: false, attemptTimer: null, toastId: null, nativeErrors: {}, generated: new Map(), stop: () => {}};
        forms.set(form, state);
        const sync = () => {
            if (!form.isConnected) return;
            syncInlineErrors(form, state);
            const message = Object.values(errorMessages(state)).find(Boolean);
            if (!message) clearValidationToast(state);
            if (state.armed && message) reportFormError(form, message);
        };
        const beginAttempt = (button: HTMLElement | null = null) => {
            clearValidationToast(state);
            state.button = button;
            state.armed = true;
            state.reported = false;
            state.attempting = true;
            state.nativeErrors = {};
            model.value?.clearErrors?.();
            if (state.attemptTimer !== null) clearTimeout(state.attemptTimer);
            state.attemptTimer = setTimeout(() => {
                state.attempting = false;
                state.attemptTimer = null;
                void nextTick(sync);
            }, 0);
        };
        const click = (event: MouseEvent) => {
            const button = (event.target as Element).closest<HTMLButtonElement | HTMLInputElement>('button, input[type="submit"]');
            if (button?.form === form && button.type === 'submit') beginAttempt(button);
        };
        const keydown = (event: KeyboardEvent) => {
            const control = event.target as HTMLInputElement;
            if (event.key === 'Enter' && !event.isComposing && control.tagName === 'INPUT' && control.form === form) beginAttempt();
        };
        const invalid = (event: Event) => {
            const input = event.target as HTMLInputElement;
            if (input.form !== form || !state.attempting) return;
            event.preventDefault();
            const field = input.name || input.id;
            const message = fieldValidationMessage(input);
            state.nativeErrors[field] = message;
            if (input.name) model.value?.setError?.(input.name, message);
        };
        const submit = (event: SubmitEvent) => {
            if (!state.attempting) beginAttempt(event.submitter as HTMLElement | null);
            void nextTick(sync);
        };
        const input = (event: Event) => {
            clearValidationToast(state);
            const control = event.target as HTMLInputElement;
            if (!control.name) return;
            if (!model.value?.processing) state.armed = false;
            delete state.nativeErrors[control.name];
            model.value?.clearErrors?.(control.name);
            void nextTick(() => syncInlineErrors(form, state));
        };
        const animationEnd = (event: AnimationEvent) => (event.target as HTMLElement).classList.remove('form-feedback-shake');
        form.addEventListener('invalid', invalid, true);
        form.addEventListener('click', click, true);
        form.addEventListener('keydown', keydown, true);
        form.addEventListener('submit', submit, true);
        form.addEventListener('input', input);
        form.addEventListener('change', input);
        form.addEventListener('animationend', animationEnd);
        const stopWatch = watch(() => model.value?.errors, sync, {deep: true, flush: 'post'});
        state.stop = () => {
            state.armed = false;
            clearValidationToast(state);
            if (state.attemptTimer !== null) clearTimeout(state.attemptTimer);
            stopWatch();
            form.removeEventListener('invalid', invalid, true);
            form.removeEventListener('click', click, true);
            form.removeEventListener('keydown', keydown, true);
            form.removeEventListener('submit', submit, true);
            form.removeEventListener('input', input);
            form.removeEventListener('change', input);
            form.removeEventListener('animationend', animationEnd);
            for (const error of state.generated.values()) error.remove();
            state.summaryElement?.remove();
        };
        syncInlineErrors(form, state);
    },
    updated(form, binding) {
        const state = forms.get(form);
        if (state) {
            state.model.value = binding.value;
            syncInlineErrors(form, state);
        }
    },
    beforeUnmount(form) {
        forms.get(form)?.stop();
        forms.delete(form);
    },
};
