export interface NativeEvents {
    On: (event: string, callback: (payload: unknown, eventName: string) => void) => void;
    Off: (event: string, callback: (payload: unknown, eventName: string) => void) => void;
}

const finishedEvent = 'Native\\Mobile\\Events\\Async\\AsyncTaskFinished';
const failedEvent = 'Native\\Mobile\\Events\\Async\\AsyncTaskFailed';

export async function nativeTask<T>(dispatch: () => Promise<{task_id?: string}>, nativeEvents: NativeEvents, timeoutMs = 65_000): Promise<T | undefined> {
    let taskId: string | undefined;
    const earlyEvents: {id: string; failed: boolean; result?: T}[] = [];
    let complete!: (result?: T) => void;
    let fail!: (error: Error) => void;
    const completion = new Promise<T | undefined>((resolve, reject) => { complete = resolve; fail = reject; });
    // A native completion can arrive before the dispatch response reaches the web view.
    function receive(payload: unknown, failed: boolean, result?: T): void {
        if (typeof payload === 'string') {
            try { payload = JSON.parse(payload); } catch { return; }
        }
        if (!payload || typeof payload !== 'object' || !('id' in payload) || typeof payload.id !== 'string') return;
        result = 'result' in payload ? payload.result as T : result;
        if (!taskId) {
            earlyEvents.push({id: payload.id, failed, result});
        } else if (payload.id === taskId) {
            if (failed) fail(new Error('Background request failed.'));
            else complete(result);
        }
    }
    const finished = (payload: unknown) => receive(payload, false);
    const failed = (payload: unknown) => receive(payload, true);
    nativeEvents.On(finishedEvent, finished);
    nativeEvents.On(failedEvent, failed);
    let timeout: ReturnType<typeof setTimeout> | undefined;

    try {
        const data = await dispatch();
        taskId = data.task_id;
        if (!taskId) return;
        timeout = setTimeout(() => fail(new Error('Background request timed out.')), timeoutMs);
        for (const event of earlyEvents) receive(event, event.failed, event.result);
        return await completion;
    } finally {
        clearTimeout(timeout);
        nativeEvents.Off(finishedEvent, finished);
        nativeEvents.Off(failedEvent, failed);
    }
}
