import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';
import {resumeSync} from '../resources/js/resumeSync.ts';
import {nativeTask} from '../resources/js/nativeTask.ts';

const finished = 'Native\\Mobile\\Events\\Async\\AsyncTaskFinished';
const failed = 'Native\\Mobile\\Events\\Async\\AsyncTaskFailed';

test('returns the matching background photo response, including early delivery', async () => {
    for (const early of [false, true]) {
        const events = bridge();
        const result = {status: 429, data: {message: 'Try again.'}};
        const task = nativeTask(async () => {
            events.emit(finished, {id: 'other', result: 'ignored'});
            if (early) events.emit(finished, {id: 'photos', result});
            else setTimeout(() => events.emit(finished, {id: 'photos', result}), 0);
            return {task_id: 'photos'};
        }, events);
        assert.deepEqual(await task, result);
        assert.equal(events.listeners.size, 0);
    }
});

function bridge() {
    const listeners = new Map<string, (payload: unknown, eventName: string) => void>();
    return {
        listeners,
        On: (event: string, callback: (payload: unknown, eventName: string) => void) => { listeners.set(event, callback); },
        Off: (event: string) => { listeners.delete(event); },
        emit: (event: string, payload: unknown) => listeners.get(event)?.(payload, event),
    };
}

test('waits for matching native sync completion, including before the HTTP response', async () => {
    const original = axios.defaults.adapter;
    try {
        for (const early of [false, true]) {
            const events = bridge();
            let dispatched!: () => void;
            const request = new Promise<void>(resolve => { dispatched = resolve; });
            axios.defaults.adapter = async config => {
                assert.deepEqual(JSON.parse(config.data), {background: true});
                events.emit(finished, {id: 'unrelated'});
                if (early) events.emit(finished, JSON.stringify({id: 'sync-task'}));
                dispatched();
                return {config, data: {task_id: 'sync-task'}, status: 202, statusText: 'Accepted', headers: {}};
            };
            let completed = false;
            const sync = resumeSync(events).then(() => { completed = true; });
            await request;
            if (!early) {
                await Promise.resolve();
                assert.equal(completed, false);
                events.emit(finished, {id: 'sync-task'});
            }
            await sync;
            assert.equal(events.listeners.size, 0);
        }
    } finally { axios.defaults.adapter = original; }
});

test('cleans up after native failure, timeout, HTTP failure, and synchronous responses', async () => {
    const original = axios.defaults.adapter;
    try {
        for (const outcome of ['failed', 'timeout', 'http', 'synchronous']) {
            const events = bridge();
            axios.defaults.adapter = async config => {
                if (outcome === 'http') throw new Error('Offline');
                if (outcome === 'failed') events.emit(failed, {id: 'sync-task'});
                return {config, data: outcome === 'synchronous' ? {skipped: 'offline'} : {task_id: 'sync-task'}, status: 200, statusText: 'OK', headers: {}};
            };
            const sync = resumeSync(events, 5);
            if (outcome === 'synchronous') await sync;
            else await assert.rejects(sync);
            assert.equal(events.listeners.size, 0);
        }
    } finally { axios.defaults.adapter = original; }
});

test('retries a busy sync and refreshes restored pages before requesting the next page', async (t) => {
    t.mock.timers.enable({apis: ['setTimeout']});
    const original = axios.defaults.adapter;
    try {
        for (const native of [false, true]) {
            const events = bridge();
            const responses = [{status: 'Success', busy: true}, {status: 'Success', has_more: true}, {status: 'Success', has_more: false}];
            let requests = 0;
            let refreshes = 0;
            axios.defaults.adapter = async config => {
                const result = responses[requests++];
                assert.ok(result, 'Unexpected extra sync request');
                if (native) events.emit(finished, {id: `sync-${requests}`, result});
                return {config, data: native ? {task_id: `sync-${requests}`} : result, status: 200, statusText: 'OK', headers: {}};
            };
            const sync = resumeSync(native ? events : undefined, 65_000, async () => {
                refreshes++;
                assert.equal(refreshes, requests);
            });
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(requests, 1);
            t.mock.timers.tick(1000);
            await sync;
            assert.equal(requests, 3);
            assert.equal(refreshes, 2);
            assert.equal(events.listeners.size, 0);
        }
    } finally { axios.defaults.adapter = original; }
});

test('stops retrying a stuck sync and rejects a failed native sync result', async (t) => {
    t.mock.timers.enable({apis: ['setTimeout', 'Date'], now: 0});
    const original = axios.defaults.adapter;
    try {
        axios.defaults.adapter = async config => ({config, data: {busy: true}, status: 200, statusText: 'OK', headers: {}});
        const stuck = assert.rejects(resumeSync(undefined, 5), /still busy/);
        await new Promise(resolve => setImmediate(resolve));
        t.mock.timers.tick(5);
        await stuck;

        const events = bridge();
        axios.defaults.adapter = async config => {
            events.emit(finished, {id: 'sync-failed', result: {status: 'Failed'}});
            return {config, data: {task_id: 'sync-failed'}, status: 202, statusText: 'Accepted', headers: {}};
        };
        await assert.rejects(resumeSync(events), /could not sync/);
        assert.equal(events.listeners.size, 0);
    } finally { axios.defaults.adapter = original; }
});
