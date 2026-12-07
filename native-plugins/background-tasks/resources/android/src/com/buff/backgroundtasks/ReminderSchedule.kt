package com.buff.backgroundtasks

import java.util.concurrent.TimeUnit

internal fun isReminderFresh(scheduledAt: Long, now: Long = System.currentTimeMillis()): Boolean =
    scheduledAt > 0 && now >= scheduledAt && now - scheduledAt <= TimeUnit.HOURS.toMillis(1)
