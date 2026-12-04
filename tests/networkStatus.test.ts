import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import axios from 'axios';
import { isNavigatorOnline } from '../resources/js/networkStatus.ts';

test('treats an explicit offline navigator as offline', () => {
    assert.equal(isNavigatorOnline({ onLine: false }), false);
});

test('treats a connected navigator as online', () => {
    assert.equal(isNavigatorOnline({ onLine: true }), true);
});

test('assumes online when connectivity is unknown', () => {
    assert.equal(isNavigatorOnline({}), true);
    assert.equal(isNavigatorOnline(undefined), true);
});

test('passes current connectivity to local saves through the shared HTTP client', async () => {
    const source = readFileSync(new URL('../resources/js/app.ts', import.meta.url), 'utf8');
    const interceptor = source.match(/axios\.interceptors\.request\.use\([^]*?\n\}\);/)?.[0];
    assert.ok(interceptor);
    const headers: unknown[] = [];
    let online = false;
    const client = axios.create({adapter: async (config) => {
        headers.push(config.headers.get('X-Buff-Online'));
        return {data: {}, status: 200, statusText: 'OK', headers: {}, config};
    }});
    new Function('axios', 'isNavigatorOnline', interceptor)(client, () => online);

    await client.post('/meals/custom');
    online = true;
    await client.post('/sync/resume');

    assert.deepEqual(headers, ['false', 'true']);
    assert.match(source, /http\.setClient\(axiosAdapter\(axios\)\)/);
});
