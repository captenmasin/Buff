import axios from 'axios';
import {nativeTask, type NativeEvents} from './nativeTask.ts';

interface SyncResult {
    status?: string;
    busy?: boolean;
    has_more?: boolean;
}

export async function resumeSync(nativeEvents?: NativeEvents, timeoutMs = 65_000, onProgress?: () => Promise<void>): Promise<void> {
    let busySince: number | undefined;

    while (true) {
        const result = nativeEvents
            ? await nativeTask<SyncResult>(async () => (await axios.post('/sync/resume', {background: true})).data, nativeEvents, timeoutMs)
            : (await axios.post<SyncResult>('/sync/resume')).data;

        if (result?.status && result.status !== 'Success') {
            throw new Error('Buff could not sync. Try again.');
        }

        if (!result?.busy && !result?.has_more) return;

        await onProgress?.();

        if (result.busy) {
            busySince ??= Date.now();
            if (Date.now() - busySince >= timeoutMs) throw new Error('Buff sync is still busy. Try again.');
            await new Promise(resolve => setTimeout(resolve, Math.min(1000, timeoutMs)));
        } else {
            busySince = undefined;
        }
    }
}
