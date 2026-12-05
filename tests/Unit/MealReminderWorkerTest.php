<?php

it('schedules Android meal reminders while the device is idle', function (): void {
    $manifest = file_get_contents(__DIR__.'/../../native-plugins/background-tasks/nativephp.json');
    $worker = file_get_contents(__DIR__.'/../../native-plugins/background-tasks/resources/android/src/com/buff/backgroundtasks/BackgroundTaskFunctions.kt');
    $notificationIcon = file_get_contents(__DIR__.'/../../native-plugins/background-tasks/resources/android/res/drawable/buff_notification.xml');

    expect($manifest)
        ->toContain('BackgroundTasks.RegisterMealReminders')
        ->toContain('android.permission.POST_NOTIFICATIONS')
        ->toContain('android.permission.RECEIVE_BOOT_COMPLETED')
        ->toContain('com.buff.backgroundtasks.MealReminderReceiver')
        ->toContain('"init_function": "com.buff.backgroundtasks.startBackgroundTaskNotifications"')
        ->toContain('"android/res/drawable/buff_notification.xml": "res/drawable/buff_notification.xml"')
        ->and($worker)
        ->toContain('ActivityCompat.requestPermissions(')
        ->toContain('!hasPermission && !permissionAlreadyRequested')
        ->toContain('class MealReminderReceiver : BroadcastReceiver()')
        ->toContain('Intent.ACTION_BOOT_COMPLETED')
        ->toContain('preferences.getBoolean(MEAL_ALARM_MIGRATED_KEY, false)')
        ->toContain('setAndAllowWhileIdle(')
        ->toContain('AlarmManager.RTC_WAKEUP')
        ->toContain('OneTimeWorkRequestBuilder<MealReminderWorker>()')
        ->toContain('setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)')
        ->toContain('ZonedDateTime.now()')
        ->not->toContain('setInitialDelay(Duration.between(now, next)')
        ->toContain('"meal-reminder:check --meal=$mealId --date=$localDate --result=${resultFile.absolutePath}"')
        ->toContain('resultFile.readText()')
        ->toContain('MEAL_DUE_PREFIX + mealId -> showMealReminder')
        ->toContain('MEAL_LOGGED_PREFIX + mealId -> Unit')
        ->not->toContain('MEAL_REMINDER_MAX_RETRIES')
        ->not->toContain('output.contains(MEAL_DUE_PREFIX + mealId)')
        ->toContain('return@withContext Result.retry()')
        ->toContain('NotificationCompat.Builder(context, MEAL_NOTIFICATION_CHANNEL_ID)')
        ->toContain('R.drawable.buff_notification')
        ->not->toContain('android.R.drawable.ic_dialog_info')
        ->toContain('"notification_url", "/add?mode=food&meal=$mealId"')
        ->toContain('MEAL_TIME_PATTERN.matches(time)')
        ->and($notificationIcon)
        ->toContain('<vector')
        ->toContain('android:fillColor="#FFFFFFFF"');
});

it('registers daily iOS meal notifications', function (): void {
    $manifest = file_get_contents(__DIR__.'/../../native-plugins/background-tasks/nativephp.json');
    $notifications = file_get_contents(__DIR__.'/../../native-plugins/background-tasks/resources/ios/Sources/BackgroundTaskFunctions.swift');

    expect($manifest)
        ->toContain('"platforms": ["android", "ios"]')
        ->toContain('"ios": "BackgroundTaskFunctions.RegisterMealReminders"')
        ->toContain('"init_function": "BackgroundTasksNotifications.start"')
        ->and($notifications)
        ->toContain('import UserNotifications')
        ->toContain('Set(reminders.keys) == Set(mealIds)')
        ->toContain('parseTime(time)')
        ->toContain('UNUserNotificationCenter.current().requestAuthorization')
        ->toContain('UNCalendarNotificationTrigger(dateMatching: components, repeats: true)')
        ->toContain('removePendingNotificationRequests(withIdentifiers: reminderIdentifiers)')
        ->toContain('"notification_url": "/add?mode=food&meal=\(reminder.id)"')
        ->toContain('UNUserNotificationCenterDelegate')
        ->toContain('DeepLinkRouter.shared.handle(url: url)');
});

it('registers actionable reminders on both platforms without replacing the legacy bridge', function (): void {
    $manifest = json_decode(file_get_contents(__DIR__.'/../../native-plugins/background-tasks/nativephp.json'), true);
    $functions = array_column($manifest['bridge_functions'], null, 'name');
    foreach (['ConfigureReminders', 'ReminderStatus', 'ReminderSettings', 'TestReminder', 'ReminderAction'] as $name) {
        expect($functions['BackgroundTasks.'.$name])->toHaveKeys(['android', 'ios']);
    }
    expect($functions)->toHaveKey('BackgroundTasks.RegisterMealReminders');
    $android = file_get_contents(__DIR__.'/../../native-plugins/background-tasks/resources/android/src/com/buff/backgroundtasks/ReminderFunctions.kt');
    $ios = file_get_contents(__DIR__.'/../../native-plugins/background-tasks/resources/ios/Sources/ReminderFunctions.swift');
    expect($android)->toContain('setAndAllowWhileIdle', 'setExpedited', 'Intent.ACTION_TIMEZONE_CHANGED', 'Skip today', 'Snooze 30 min', 'BUFF_MEAL_REMINDER_LOGGED:')
        ->and($ios)->toContain('repeats: false', 'removeDeliveredNotifications', 'logged.contains', 'Skip today', 'Snooze 30 min')
        ->not->toContain('repeats: true');
});
