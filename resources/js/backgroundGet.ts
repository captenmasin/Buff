import axios, {type AxiosResponse} from 'axios';
import {enforceAxiosStatus} from './axiosStatus.ts';
import {nativeTask} from './nativeTask.ts';

export function backgroundGet<T>(url: string): Promise<AxiosResponse<T>> {
    return backgroundRequest<T>('get', url);
}

export function backgroundPost<T>(url: string): Promise<AxiosResponse<T>> {
    return backgroundRequest<T>('post', url);
}

async function backgroundRequest<T>(method: 'get' | 'post', url: string): Promise<AxiosResponse<T>> {
    if (typeof document === 'undefined' || !document.documentElement.hasAttribute('data-native-navigation')) {
        return axios.request<T>({method, url});
    }

    const events = await import('#nativephp');
    let response!: AxiosResponse;
    const result = await nativeTask<{status: number; data: T}>(async () => {
        response = await axios.request({method, url, params: {background: true}});
        return response.data;
    }, events);

    return result ? enforceAxiosStatus({...response, ...result}) : response;
}
