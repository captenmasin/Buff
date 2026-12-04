import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';
import {backgroundGet, backgroundPost} from '../resources/js/backgroundGet.ts';

test('returns native photo payloads and preserves HTTP errors for existing callers', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const adapter = axios.defaults.adapter;
    const document = Object.assign(new EventTarget(), {documentElement: {hasAttribute: () => true}});
    Object.defineProperty(globalThis, 'document', {configurable: true, value: document});
    try {
        for (const status of [200, 404, 429, 503]) {
            const data = {photos: [{id: 'photo'}], message: 'Try again.'};
            axios.defaults.adapter = async config => {
                assert.equal(config.params.background, true);
                const event = Object.assign(new Event('native-event'), {detail: {
                    event: 'Native\\Mobile\\Events\\Async\\AsyncTaskFinished',
                    payload: {id: 'photos', result: {status, data}},
                }});
                document.dispatchEvent(event);
                return {config, data: {task_id: 'photos'}, status: 202, statusText: 'Accepted', headers: {}};
            };
            if (status === 200) assert.deepEqual((await backgroundGet('/progress/photos')).data, data);
            else await assert.rejects(backgroundGet('/progress/photos'), error => axios.isAxiosError(error) && error.response?.status === status && error.response?.data.message === 'Try again.');
        }
        axios.defaults.adapter = async config => ({config, data: {data: {id: 'account'}}, status: 200, statusText: 'OK', headers: {}});
        assert.deepEqual((await backgroundPost('/subscription/refresh')).data, {data: {id: 'account'}});
    } finally {
        axios.defaults.adapter = adapter;
        if (original) Object.defineProperty(globalThis, 'document', original);
        else Reflect.deleteProperty(globalThis, 'document');
    }
});
