import Foundation
import UIKit
import UserNotifications

private let reminderQueue = DispatchQueue(label: "com.buff.reminders")
private let reminderIDs = ["breakfast", "lunch", "dinner", "supplements"]
private let reminderPrefix = "buff-reminder-v2-"
private let reminderConfigKey = "buff.reminders.v2"
private let reminderCategory = "BUFF_REMINDERS"
private let snoozeAction = "BUFF_REMINDER_SNOOZE"
private let skipAction = "BUFF_REMINDER_SKIP"

private struct ReminderSetting {
    let id: String
    let enabled: Bool
    let hour: Int
    let minute: Int
    let days: Set<Int>
    let name: String
}

enum ReminderFunctions {
    class Configure: BridgeFunction {
        func execute(parameters: [String: Any]) throws -> [String: Any] {
            let reminders = try parseReminders(parameters)
            let center = UNUserNotificationCenter.current()
            let status = try reminderAuthorization(center)
            let count = reminders.filter(\.enabled).count
            let requestPermission = parameters["request_permission"] as? Bool ?? true
            try reminderQueue.sync {
                let previous = UserDefaults.standard.dictionary(forKey: reminderConfigKey)
                let oldReminders = previous?["reminders"] as? NSDictionary
                let newReminders = parameters["reminders"] as? NSDictionary
                let oldSkipped = UserDefaults.standard.dictionary(forKey: "buff.reminder.skipped")
                let oldSnoozed = UserDefaults.standard.dictionary(forKey: "buff.reminder.snoozed")
                if oldReminders != newReminders {
                    UserDefaults.standard.removeObject(forKey: "buff.reminder.skipped")
                    UserDefaults.standard.removeObject(forKey: "buff.reminder.snoozed")
                }
                if count == 0 || status == .authorized || status == .provisional || status == .ephemeral {
                    do { try scheduleReminders(parameters) }
                    catch {
                        UserDefaults.standard.set(oldSkipped, forKey: "buff.reminder.skipped")
                        UserDefaults.standard.set(oldSnoozed, forKey: "buff.reminder.snoozed")
                        throw error
                    }
                }
                UserDefaults.standard.set(parameters, forKey: reminderConfigKey)
            }
            if count > 0 && status == .notDetermined && requestPermission {
                center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
                    if granted { reminderQueue.async { if let latest = UserDefaults.standard.dictionary(forKey: reminderConfigKey) { try? scheduleReminders(latest) } } }
                }
                return BridgeResponse.success(data: ["status": "permission_requested"])
            }
            return BridgeResponse.success(data: ["status": count == 0 ? "disabled" : status == .denied ? "notifications_disabled" : status == .notDetermined ? "not_determined" : "scheduled"])
        }
    }
    class Status: BridgeFunction {
        func execute(parameters: [String: Any]) throws -> [String: Any] {
            let status = try reminderAuthorization(UNUserNotificationCenter.current())
            return BridgeResponse.success(data: ["status": status == .notDetermined ? "not_determined" : status == .denied ? "notifications_disabled" : "enabled"])
        }
    }
    class OpenSettings: BridgeFunction {
        func execute(parameters: [String: Any]) throws -> [String: Any] {
            DispatchQueue.main.async {
                if let url = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(url) }
            }
            return BridgeResponse.success(data: ["status": "opened"])
        }
    }
    class Test: BridgeFunction {
        func execute(parameters: [String: Any]) throws -> [String: Any] {
            let center = UNUserNotificationCenter.current()
            let status = try reminderAuthorization(center)
            if status == .notDetermined {
                center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
                    if granted { reminderQueue.async { try? sendReminderTest() } }
                }
                return BridgeResponse.success(data: ["status": "permission_requested"])
            }
            if status == .denied { return BridgeResponse.success(data: ["status": "notifications_disabled"]) }
            try sendReminderTest()
            return BridgeResponse.success(data: ["status": "sent"])
        }
    }
    class Action: BridgeFunction {
        func execute(parameters: [String: Any]) throws -> [String: Any] {
            guard let id = parameters["reminder"] as? String, reminderIDs.contains(id),
                  let action = parameters["action"] as? String, ["skip", "snooze"].contains(action) else {
                throw BridgeError.invalidParameters("Invalid reminder action")
            }
            try reminderQueue.sync { try actOnReminder(id, action: action, date: reminderDate(Date())) }
            return BridgeResponse.success(data: ["status": action == "skip" ? "skipped" : "snoozed"])
        }
    }
}

func handleReminderResponse(_ response: UNNotificationResponse) -> Bool {
    guard [snoozeAction, skipAction].contains(response.actionIdentifier),
          let id = response.notification.request.content.userInfo["reminder_id"] as? String,
          let date = response.notification.request.content.userInfo["reminder_date"] as? String else { return false }
    reminderQueue.async { try? actOnReminder(id, action: response.actionIdentifier == snoozeAction ? "snooze" : "skip", date: date) }
    return true
}

private func reminderDate(_ date: Date) -> String {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.calendar = Calendar(identifier: .gregorian)
    formatter.timeZone = .current
    formatter.dateFormat = "yyyy-MM-dd"
    return formatter.string(from: date)
}

private func parseReminders(_ parameters: [String: Any]) throws -> [ReminderSetting] {
    guard let config = parameters["reminders"] as? [String: Any], Set(config.keys) == Set(reminderIDs) else {
        throw BridgeError.invalidParameters("All four reminders are required")
    }
    return try reminderIDs.map { id in
        guard let row = config[id] as? [String: Any], let enabled = row["enabled"] as? Bool,
              let time = row["time"] as? String, time.range(of: "^(?:[01][0-9]|2[0-3]):[0-5][0-9]$", options: .regularExpression) != nil,
              let days = row["days"] as? [Int], !days.isEmpty, days.count <= 7,
              Set(days).count == days.count, days.allSatisfy({ (1...7).contains($0) }) else {
            throw BridgeError.invalidParameters("Invalid reminder")
        }
        let name = (row["name"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if id == "supplements" && (name.count > 80 || (enabled && name.isEmpty)) { throw BridgeError.invalidParameters("Enter a supplement name") }
        let parts = time.split(separator: ":").compactMap { Int($0) }
        return ReminderSetting(id: id, enabled: enabled, hour: parts[0], minute: parts[1], days: Set(days), name: name)
    }
}

private func reminderAuthorization(_ center: UNUserNotificationCenter) throws -> UNAuthorizationStatus {
    let semaphore = DispatchSemaphore(value: 0)
    var result: UNAuthorizationStatus = .notDetermined
    center.getNotificationSettings { settings in result = settings.authorizationStatus; semaphore.signal() }
    guard semaphore.wait(timeout: .now() + 5) == .success else { throw BridgeError.executionFailed("Notification status timed out") }
    return result
}

private func addReminderRequest(_ request: UNNotificationRequest, center: UNUserNotificationCenter) throws {
    let semaphore = DispatchSemaphore(value: 0)
    var failure: Error?
    center.add(request) { error in failure = error; semaphore.signal() }
    guard semaphore.wait(timeout: .now() + 5) == .success else { throw BridgeError.executionFailed("Reminder scheduling timed out") }
    if let failure { throw BridgeError.executionFailed(failure.localizedDescription) }
}

private func pendingReminders(_ center: UNUserNotificationCenter) throws -> [UNNotificationRequest] {
    let semaphore = DispatchSemaphore(value: 0)
    var pending: [UNNotificationRequest] = []
    center.getPendingNotificationRequests { requests in pending = requests.filter { $0.identifier.hasPrefix(reminderPrefix) }; semaphore.signal() }
    guard semaphore.wait(timeout: .now() + 5) == .success else { throw BridgeError.executionFailed("Reminder lookup timed out") }
    return pending
}

private func scheduleReminders(_ parameters: [String: Any]) throws {
    let settings = try parseReminders(parameters)
    let center = UNUserNotificationCenter.current()
    let actions = [UNNotificationAction(identifier: snoozeAction, title: "Snooze 30 min", options: []), UNNotificationAction(identifier: skipAction, title: "Skip today", options: [])]
    center.setNotificationCategories([UNNotificationCategory(identifier: reminderCategory, actions: actions, intentIdentifiers: [], options: [])])
    let logged = Set((parameters["logged_meals"] as? [[String: String]] ?? []).compactMap { entry -> String? in
        guard let date = entry["date"], let meal = entry["meal"] else { return nil }
        return "\(meal)-\(date)"
    })
    let skipped = UserDefaults.standard.dictionary(forKey: "buff.reminder.skipped") as? [String: String] ?? [:]
    let snoozed = UserDefaults.standard.dictionary(forKey: "buff.reminder.snoozed") ?? [:]
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    let now = Date()
    var requests: [UNNotificationRequest] = []
    // shortcut: iOS queues 14 days locally, refreshed on launch, resume and meal writes; use remote push if delivery must continue after longer inactivity.
    for offset in 0..<14 {
        guard let day = calendar.date(byAdding: .day, value: offset, to: now) else { continue }
        let date = reminderDate(day)
        let weekday = (calendar.component(.weekday, from: day) + 5) % 7 + 1
        for setting in settings where setting.enabled && setting.days.contains(weekday) {
            guard skipped[setting.id] != date, !logged.contains("\(setting.id)-\(date)"),
                  let fire = calendar.date(bySettingHour: setting.hour, minute: setting.minute, second: 0, of: day), fire > now else { continue }
            requests.append(reminderRequest(setting, fire: fire, date: date))
        }
    }
    for setting in settings where setting.enabled {
        if let item = snoozed[setting.id] as? [String: Any], let timestamp = item["at"] as? Double, let date = item["date"] as? String,
           timestamp > now.timeIntervalSince1970, !logged.contains("\(setting.id)-\(date)") {
            requests.append(reminderRequest(setting, fire: Date(timeIntervalSince1970: timestamp), date: date))
        }
    }
    let previous = try pendingReminders(center)
    do {
        for request in requests { try addReminderRequest(request, center: center) }
    } catch {
        center.removePendingNotificationRequests(withIdentifiers: requests.filter { new in !previous.contains { $0.identifier == new.identifier } }.map(\.identifier))
        for request in previous { try? addReminderRequest(request, center: center) }
        throw error
    }
    let desired = Set(requests.map(\.identifier))
    center.removePendingNotificationRequests(withIdentifiers: previous.filter { !desired.contains($0.identifier) }.map(\.identifier))
    center.removePendingNotificationRequests(withIdentifiers: ["breakfast", "lunch", "dinner"].map { "buff-meal-reminder-\($0)" })
    center.removeDeliveredNotifications(withIdentifiers: ["breakfast", "lunch", "dinner"].map { "buff-meal-reminder-\($0)" })
    let semaphore = DispatchSemaphore(value: 0)
    center.getDeliveredNotifications { notifications in
        let obsolete = notifications.filter { notification in
            guard let id = notification.request.content.userInfo["reminder_id"] as? String, let date = notification.request.content.userInfo["reminder_date"] as? String else { return false }
            return logged.contains("\(id)-\(date)") || !settings.contains { $0.id == id && $0.enabled }
        }.map { $0.request.identifier }
        center.removeDeliveredNotifications(withIdentifiers: obsolete)
        semaphore.signal()
    }
    _ = semaphore.wait(timeout: .now() + 5)
}

private func reminderRequest(_ setting: ReminderSetting, fire: Date, date: String) -> UNNotificationRequest {
    let content = UNMutableNotificationContent()
    content.title = setting.id == "supplements" ? "Supplements" : setting.id.capitalized
    content.body = setting.id == "supplements" ? "Time to take \(setting.name)." : "Time to log your \(setting.id) in Buff."
    content.sound = .default
    content.categoryIdentifier = reminderCategory
    let url = setting.id == "supplements" ? "/settings/reminders" : "/add?mode=food&meal=\(setting.id)&date=\(date)"
    content.userInfo = ["notification_url": url, "reminder_id": setting.id, "reminder_date": date]
    let components = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day, .hour, .minute], from: fire)
    return UNNotificationRequest(identifier: "\(reminderPrefix)\(setting.id)-\(date)", content: content, trigger: UNCalendarNotificationTrigger(dateMatching: components, repeats: false))
}

private func actOnReminder(_ id: String, action: String, date: String) throws {
    guard date == reminderDate(Date()), reminderIDs.contains(id), let parameters = UserDefaults.standard.dictionary(forKey: reminderConfigKey),
          let setting = try parseReminders(parameters).first(where: { $0.id == id && $0.enabled }) else { return }
    var skipped = UserDefaults.standard.dictionary(forKey: "buff.reminder.skipped") as? [String: String] ?? [:]
    var snoozed = UserDefaults.standard.dictionary(forKey: "buff.reminder.snoozed") ?? [:]
    skipped[id] = date
    snoozed.removeValue(forKey: id)
    if action == "snooze" {
        let fire = Date().addingTimeInterval(30 * 60)
        snoozed[id] = ["at": fire.timeIntervalSince1970, "date": date]
    }
    UserDefaults.standard.set(skipped, forKey: "buff.reminder.skipped")
    UserDefaults.standard.set(snoozed, forKey: "buff.reminder.snoozed")
    try scheduleReminders(parameters)
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["\(reminderPrefix)\(setting.id)-\(date)"])
}

private func sendReminderTest() throws {
    let content = UNMutableNotificationContent()
    content.title = "Buff reminders"
    content.body = "Your reminder notifications are working."
    content.sound = .default
    try addReminderRequest(UNNotificationRequest(identifier: "buff-reminder-test", content: content, trigger: nil), center: UNUserNotificationCenter.current())
}
