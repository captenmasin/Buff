import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {useForm} from '@inertiajs/vue3';
import {computed, nextTick, ref} from 'vue';
import {reminderDays, reminderOptions, reminderSettingsValid} from '../resources/js/reminders.ts';

const source = readFileSync(new URL('../resources/js/Pages/Settings/Reminders.vue', import.meta.url), 'utf8');
const original = {
    breakfast: {enabled: false, time: '08:00', days: [1, 2, 3, 4, 5, 6, 7]},
    lunch: {enabled: false, time: '12:00', days: [1, 2, 3, 4, 5, 6, 7]},
    dinner: {enabled: true, time: '21:51', days: [1, 2, 3, 4, 5, 6, 7]},
    supplements: {enabled: false, time: '09:00', days: [1, 2, 3, 4, 5, 6, 7], name: ''},
};
function editor(message = 'Saved') {
    const script = source.slice(source.indexOf('const form ='), source.indexOf('</script>'));
    const notifications: Array<[string, string]> = [];
    const requests: unknown[] = [];
    const state = new Function('useForm', 'props', 'usePage', 'computed', 'ref', 'onMounted', 'onBeforeUnmount', 'axios', 'document', 'toast', 'reminderOptions', 'reminderDays', 'reminderSettingsValid', `
        ${stripTypeScriptTypes(script)}
        return {form, valid, toggleDay, saveReminders, reminderAction, notificationAction};
    `)(useForm, {reminders: structuredClone(original), notificationStatus: {status: 'enabled'}}, () => ({props: {flash: {save_status: message}}}), computed, ref, () => {}, () => {}, {
        get: async () => ({data: {status: 'enabled'}}),
        post: async (url: string, payload: unknown) => { requests.push([url, payload]); return {data: {status: url.endsWith('/test') ? 'sent' : 'snoozed'}}; },
    }, {visibilityState: 'visible'}, Object.fromEntries(['success', 'info', 'error'].map(kind => [kind, (text: string) => notifications.push([kind, text])])), reminderOptions, reminderDays, reminderSettingsValid);
    return {...state, notifications, requests};
}

test('changes to times, days and supplements stay unsaved and Reset restores them', async context => {
    const {form, toggleDay, notifications} = editor();
    const put = context.mock.method(form, 'put', () => {});
    form.breakfast.time = '09:30';
    toggleDay('dinner', 7);
    form.supplements.enabled = true;
    form.supplements.name = 'Creatine';
    await nextTick();
    assert.equal(form.isDirty, true);
    assert.equal(put.mock.callCount(), 0);
    assert.deepEqual(notifications, []);

    form.setError('supplements.name', 'Enter a name.');
    form.resetAndClearErrors();
    await nextTick();
    assert.deepEqual(form.data(), original);
    assert.equal(form.isDirty, false);
    assert.deepEqual(form.errors, {});
});
for (const message of ['Saved', 'Saved, but notifications are off.', 'Saved. Allow notifications when prompted.']) {
    test(`saving reminders handles ${message} and adopts the new baseline`, async context => {
        const {form, saveReminders, notifications} = editor(message);
        const put = context.mock.method(form, 'put', () => {});
        form.supplements.enabled = true;
        form.supplements.name = 'Creatine';
        await nextTick();
        saveReminders();
        assert.equal(put.mock.callCount(), 1);
        const [path, options] = put.mock.calls[0].arguments;
        assert.equal(path, '/settings/reminders');
        assert.equal(form.isDirty, true);
        options.onSuccess();
        await nextTick();
        assert.equal(form.isDirty, false);
        assert.deepEqual(notifications, [[message === 'Saved' ? 'success' : 'info', message]]);
        form.supplements.name = 'Vitamin D';
        form.resetAndClearErrors();
        assert.equal(form.supplements.name, 'Creatine');
    });
}
test('incomplete names, empty repeat days, unchanged forms and active requests cannot submit', async context => {
    const {form, toggleDay, saveReminders, valid} = editor();
    const put = context.mock.method(form, 'put', () => {});
    saveReminders();
    form.supplements.enabled = true;
    await nextTick();
    assert.equal(valid.value, false);
    saveReminders();
    form.supplements.name = 'Creatine';
    for (const day of [...form.supplements.days]) toggleDay('supplements', day);
    await nextTick();
    assert.equal(valid.value, false);
    saveReminders();
    toggleDay('supplements', 1);
    await nextTick();
    assert.equal(valid.value, true);
    form.processing = true;
    saveReminders();
    assert.equal(put.mock.callCount(), 0);
});
test('test notifications and temporary actions use separate requests and do not change the saved schedule', async () => {
    const {form, reminderAction, notificationAction, requests, notifications} = editor();
    await notificationAction('test');
    await reminderAction('dinner', 'snooze');
    assert.deepEqual(requests, [['/settings/reminders/test', undefined], ['/settings/reminders/action', {reminder: 'dinner', action: 'snooze'}]]);
    assert.deepEqual(form.data(), original);
    assert.deepEqual(notifications, [['success', 'Test notification sent'], ['success', 'Snoozed for 30 minutes']]);
});
