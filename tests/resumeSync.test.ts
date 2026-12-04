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
