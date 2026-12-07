package com.buff.backgroundtasks

import com.nativephp.mobile.bridge.BridgeError
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.ZonedDateTime

class ReminderScheduleTest {
    private val dinner = ZonedDateTime.parse("2026-12-06T21:51:00Z").toInstant().toEpochMilli()

    @Test fun acceptsOnTimeAndBrieflyDelayedReminders() {
        assertTrue(isReminderFresh(dinner, dinner))
        assertTrue(isReminderFresh(dinner, ZonedDateTime.parse("2026-12-06T22:51:00Z").toInstant().toEpochMilli()))
    }

    @Test fun dropsDinnerRemindersDeliveredOvernight() {
        assertFalse(isReminderFresh(dinner, ZonedDateTime.parse("2026-12-07T04:13:00Z").toInstant().toEpochMilli()))
        assertFalse(isReminderFresh(dinner, dinner + 3_600_001))
    }

    @Test fun dropsEarlyAndLegacyJobsWithoutAScheduledOccurrence() {
        assertFalse(isReminderFresh(dinner, dinner - 1))
        assertFalse(isReminderFresh(0, dinner))
    }

    @Test fun acceptsTheNestedJsonObjectsSentByTheNativePhpBridge() {
        val parameters = JSONObject("""{
            "reminders": {
                "breakfast": {"enabled": false, "time": "08:00", "days": [1,2,3,4,5,6,7]},
                "lunch": {"enabled": false, "time": "12:00", "days": [1,2,3,4,5,6,7]},
                "dinner": {"enabled": true, "time": "21:51", "days": [1,2,3,4,5,6,7]},
                "supplements": {"enabled": false, "time": "08:00", "days": [1,2,3,4,5,6,7], "name": ""}
            }
        }""")

        val config = parseReminderConfig(mapOf("reminders" to parameters.get("reminders")))

        assertEquals("21:51", config.getJSONObject("dinner").getString("time"))
        assertTrue(config.getJSONObject("dinner").getBoolean("enabled"))
    }

    @Test(expected = BridgeError.InvalidParameters::class)
    fun rejectsIncompleteReminderConfiguration() {
        parseReminderConfig(mapOf("reminders" to JSONObject("""{"dinner": {"enabled": true, "time": "21:51", "days": [1]}}""")))
    }
}
