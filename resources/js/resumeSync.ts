import axios from 'axios';
import {nativeTask, type NativeEvents} from './nativeTask.ts';

export async function resumeSync(nativeEvents?: NativeEvents, timeoutMs = 65_000): Promise<void> {
    if (!nativeEvents) {
        await axios.post('/sync/resume');
        return;
    }

    await nativeTask(async () => (await axios.post('/sync/resume', {background: true})).data, nativeEvents, timeoutMs);
}
