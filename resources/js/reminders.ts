export type ReminderId = 'breakfast' | 'lunch' | 'dinner' | 'supplements';
export type ReminderSetting = {enabled: boolean; time: string; days: number[]; name?: string};
export type ReminderSettings = Record<ReminderId, ReminderSetting>;
export type NotificationStatus = {status: string};
export const reminderOptions: Array<{id: ReminderId; label: string}> = [
    {id: 'breakfast', label: 'Breakfast'}, {id: 'lunch', label: 'Lunch'},
    {id: 'dinner', label: 'Dinner'}, {id: 'supplements', label: 'Supplements'},
];
export const reminderDays = [
    {value: 1, label: 'Monday', short: 'M'}, {value: 2, label: 'Tuesday', short: 'T'},
    {value: 3, label: 'Wednesday', short: 'W'}, {value: 4, label: 'Thursday', short: 'T'},
    {value: 5, label: 'Friday', short: 'F'}, {value: 6, label: 'Saturday', short: 'S'},
    {value: 7, label: 'Sunday', short: 'S'},
];
export function reminderSettingsValid(settings: ReminderSettings): boolean {
    return reminderOptions.every(({id}) => {
        const item = settings[id];
        return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(item.time)
            && item.days.length > 0 && item.days.length <= 7
            && item.days.every(day => Number.isInteger(day) && day >= 1 && day <= 7)
            && (id !== 'supplements' || !item.enabled || Boolean(item.name?.trim()))
            && (item.name?.length ?? 0) <= 80;
    });
}
