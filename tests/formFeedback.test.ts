import assert from 'node:assert/strict';
import test from 'node:test';
import {nextTick, reactive} from 'vue';
import {toast} from '@yusufceng1z/ding-vue';
import {fieldValidationMessage, formFeedback, reportFormError} from '../resources/js/formFeedback.ts';

class Element extends EventTarget {
    attributes = new Map<string, string>();
    classes = new Set<string>();
    classList = {add: (name: string) => this.classes.add(name), remove: (name: string) => this.classes.delete(name)};
    isConnected = true;
    type = 'submit';
    tagName = 'BUTTON';
    offsetWidth = 120;
    textContent = '';
    className = '';
    id = '';
    form: Form;
    setAttribute(name: string, value: string) { this.attributes.set(name, value); }
    getAttribute(name: string) { return this.attributes.get(name) ?? null; }
    removeAttribute(name: string) { this.attributes.delete(name); }
    remove() { this.form.errors = this.form.errors.filter(error => error !== this); }
    closest() { return null; }
    insertAdjacentElement(_position: string, element: Element) { this.form.prepend(element); }
}

class Field extends Element {
    name = 'email';
    type = 'email';
    tagName = 'INPUT';
    min = '1';
    max = '100';
    validity = {valueMissing: false, typeMismatch: false, rangeUnderflow: false, rangeOverflow: false};
    validationMessage = 'Please check this value.';
    labels = [{textContent: 'Email', querySelector: () => ({textContent: 'Email'}), contains: () => false}];
}

class Form extends Element {
    button = new Element();
    fields = [new Field()];
    errors: Element[] = [];
    constructor() {
        super();
        this.button.form = this;
        this.button.closest = () => this.button;
        for (const field of this.fields) field.form = this;
    }
    querySelector() { return this.button; }
    querySelectorAll(selector: string) { return selector === '.text-destructive' ? this.errors : this.fields; }
    prepend(element: Element) { element.form = this; this.errors.unshift(element); }
}

function emit(form: Form, type: string, target: Element = form, submitter: Element = form.button) {
    const event = new Event(type, {cancelable: true});
    Object.defineProperty(event, 'target', {value: target});
    Object.defineProperty(event, 'submitter', {value: submitter});
    form.dispatchEvent(event);
    return event;
}

function mount(context: test.TestContext, initialErrors: Record<string, string> = {}) {
    const originalDocument = globalThis.document;
    Object.defineProperty(globalThis, 'document', {configurable: true, value: {createElement: () => new Element()}});
    const messages: string[] = [];
    const durations: number[] = [];
    const dismissed: string[] = [];
    context.mock.method(toast, 'error', (message, options) => {
        messages.push(message);
        durations.push(options?.duration);
        return `validation-${messages.length}`;
    });
    context.mock.method(toast, 'dismiss', (id, options) => {
        assert.equal(options?.immediate, true);
        dismissed.push(id);
    });
    const model = reactive({
        errors: {...initialErrors},
        setError(field: string, message: string) { this.errors[field] = message; },
        clearErrors(...fields: string[]) {
            if (!fields.length) this.errors = {};
            for (const field of fields) delete this.errors[field];
        },
    });
    const form = new Form();
    (formFeedback.mounted as Function)(form, {value: model});
    context.after(() => {
        (formFeedback.beforeUnmount as Function)(form);
        Object.defineProperty(globalThis, 'document', {configurable: true, value: originalDocument});
    });
    return {form, field: form.fields[0], model, messages, durations, dismissed};
}

test('shows one specific toast, inline error and submit shake for a native validation attempt', async context => {
    const {form, field, model, messages} = mount(context);
    field.validity.valueMissing = true;
    emit(form, 'click', form.button);

    const invalid = emit(form, 'invalid', field);
    await nextTick();

    assert.equal(invalid.defaultPrevented, true);
    assert.deepEqual(messages, ['Email is required.']);
    assert.equal(model.errors.email, 'Email is required.');
    assert.equal(form.errors[0].textContent, 'Email is required.');
    assert.equal(field.getAttribute('aria-invalid'), 'true');
    assert.equal(field.getAttribute('aria-describedby'), form.errors[0].id);
    assert.equal(form.button.classes.has('form-feedback-shake'), true);
    reportFormError(form as any, 'Email is required.');
    assert.equal(messages.length, 1);
    emit(form, 'animationend', form.button);
    assert.equal(form.button.classes.has('form-feedback-shake'), false);
});

test('clears corrected errors without showing another toast and replays feedback on the next attempt', async context => {
    const {form, field, model, messages} = mount(context);
    field.validity.valueMissing = true;
    emit(form, 'click', form.button);
    emit(form, 'invalid', field);
    await nextTick();

    emit(form, 'input', field);
    await nextTick();

    assert.deepEqual(model.errors, {});
    assert.equal(form.errors.length, 0);
    assert.equal(field.getAttribute('aria-invalid'), 'false');
    assert.equal(field.getAttribute('aria-describedby'), null);
    assert.equal(messages.length, 1);
    await new Promise(resolve => setTimeout(resolve, 0));
    emit(form, 'click', form.button);
    emit(form, 'invalid', field);
    await nextTick();
    assert.equal(messages.length, 2);
});

test('ignores errors on mount, then reports new server errors against the submitted form', async context => {
    const {form, model, messages} = mount(context, {email: 'An earlier error.'});
    await nextTick();
    assert.deepEqual(messages, []);
    emit(form, 'submit');
    await nextTick();
    assert.deepEqual(messages, []);

    model.setError('email', 'This email is already registered.');
    await nextTick();

    assert.deepEqual(messages, ['This email is already registered.']);
    assert.equal(form.errors[0].textContent, 'This email is already registered.');
    assert.equal(form.button.classes.has('form-feedback-shake'), true);
});

test('supports forms with local errors and keeps empty model values from hiding browser errors', async context => {
    const {form, field, messages} = mount(context);
    (formFeedback.updated as Function)(form, {value: {errors: {email: ''}}});
    field.validity.typeMismatch = true;
    emit(form, 'click', form.button);

    emit(form, 'invalid', field);
    await nextTick();

    assert.deepEqual(messages, ['Enter a valid email address.']);
    emit(form, 'input', field);
    emit(form, 'click', form.button);
    emit(form, 'submit');
    (formFeedback.updated as Function)(form, {value: {errors: {email: 'The service rejected this address.'}}});
    await nextTick();
    assert.equal(messages.at(-1), 'The service rejected this address.');
});

test('reports form-level rejection inline and stops observing errors after unmount', async context => {
    const {form, model, messages} = mount(context);
    emit(form, 'submit');

    model.setError('account', 'Your session expired. Sign in again.');
    await nextTick();

    assert.equal(form.errors[0].textContent, 'Your session expired. Sign in again.');
    assert.equal(form.errors[0].getAttribute('role'), 'alert');
    (formFeedback.beforeUnmount as Function)(form);
    model.setError('email', 'A late response.');
    await nextTick();
    assert.equal(messages.length, 1);
    assert.equal(form.errors.length, 0);
});

test('uses field labels and bounds in browser validation messages', () => {
    const field = new Field();
    field.validity.rangeUnderflow = true;
    assert.equal(fieldValidationMessage(field as any), 'Email must be at least 1.');
    field.validity.rangeUnderflow = false;
    field.validity.rangeOverflow = true;
    assert.equal(fieldValidationMessage(field as any), 'Email must be at most 100.');
    field.validity.rangeOverflow = false;
    assert.equal(fieldValidationMessage(field as any), 'Please check this value.');
});

test('reuses Vue-rendered inline errors instead of leaving duplicate fallback messages', async context => {
    const {form, field, model} = mount(context);
    field.validity.valueMissing = true;
    emit(form, 'click', form.button);
    emit(form, 'invalid', field);
    await nextTick();
    assert.equal(form.errors.length, 1);
    const rendered = new Element();
    rendered.textContent = 'Email is required.';
    form.prepend(rendered);

    (formFeedback.updated as Function)(form, {value: model});

    assert.deepEqual(form.errors, [rendered]);
    assert.equal(field.getAttribute('aria-describedby'), rendered.id);
});

test('groups multiple invalid controls into one toast per submission attempt', async context => {
    const {form, field, messages} = mount(context);
    const password = new Field();
    password.name = 'password';
    password.form = form;
    password.labels = [{textContent: 'Password', querySelector: () => ({textContent: 'Password'}), contains: () => false}];
    form.fields.push(password);
    field.validity.valueMissing = password.validity.valueMissing = true;
    emit(form, 'click', form.button);

    emit(form, 'invalid', field);
    await nextTick();
    emit(form, 'invalid', password);
    await nextTick();

    assert.deepEqual(messages, ['Email is required.']);
    assert.equal(form.errors.length, 2);
});

test('still reports a rejected pending save after the user edits a field', async context => {
    const {form, field, model, messages} = mount(context);
    (model as any).processing = true;
    emit(form, 'submit');
    emit(form, 'input', field);

    model.setError('email', 'This address cannot be used.');
    await nextTick();

    assert.deepEqual(messages, ['This address cannot be used.']);
});

test('does not turn background constraint checks into submit feedback', async context => {
    const {form, field, messages} = mount(context);
    field.validity.valueMissing = true;

    const checked = emit(form, 'invalid', field);
    await nextTick();

    assert.equal(checked.defaultPrevented, false);
    assert.deepEqual(messages, []);
    assert.equal(form.errors.length, 0);
});

test('removes its validation notification when leaving a form without dismissing other notifications', async context => {
    const {form, model, durations, dismissed} = mount(context);
    emit(form, 'submit');
    model.setError('email', 'Enter an email address.');
    await nextTick();

    assert.deepEqual(durations, [4000]);
    assert.deepEqual(dismissed, []);
    (formFeedback.beforeUnmount as Function)(form);

    assert.deepEqual(dismissed, ['validation-1']);
});

test('removes stale notifications on input, external error correction and resubmission', async context => {
    const {form, field, model, dismissed, messages} = mount(context);
    const reject = async () => {
        await new Promise(resolve => setTimeout(resolve, 0));
        emit(form, 'submit');
        model.setError('email', 'Enter an email address.');
        await nextTick();
    };
    await reject();
    emit(form, 'input', field);
    await nextTick();
    assert.deepEqual(dismissed, ['validation-1']);

    await reject();
    model.clearErrors();
    await nextTick();
    assert.deepEqual(dismissed, ['validation-1', 'validation-2']);

    await reject();
    await new Promise(resolve => setTimeout(resolve, 0));
    emit(form, 'submit');
    await nextTick();
    assert.deepEqual(dismissed, ['validation-1', 'validation-2', 'validation-3']);
    assert.equal(messages.length, 3);
});
