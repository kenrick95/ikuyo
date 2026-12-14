# Ikuyo Inbox

The Inbox gives each user a saved list of reminders and requests across trips.
Each entry opens its source. Routine edits to trip content stay outside the Inbox.

## First release

- A user can set one personal reminder on any dated, open task in a trip they belong to.
- The reminder can appear at the due time, one hour before, one day before, or one week before.
- Reminders are off by default. Set the lead time in **Edit Task**. Viewers can edit only their personal reminder.
- The navbar bell opens a preview of up to three active reminders, with the earliest due date first. **View all** opens the full Inbox.
- The full Inbox has **Active** and **Dismissed** tabs. Each tab loads 20 entries at a time. **Load more** fetches the next batch.
- **Dismiss** moves a reminder to the **Dismissed** tab. Choose **Undo** in the confirmation toast to restore it. The tab shows the most recent dismissal first.
- A change to the due date reschedules the reminder. The earlier dismissal remains in the history.
- Completed tasks, tasks without a due date, and archived trips cannot produce active reminders. Prior dismissals stay visible while the user can access the task.
- Users with a verified email address also receive the task reminders they set by email. Turn off **Task reminder emails** under **Account → Notifications** to keep reminders in the Inbox only.
- If your email address still needs verification, use **Send verification email** in the same settings section.

## Storage

- `inbox_items` stores entries for each recipient. Each entry has a source type, source ID, visibility time, sort time, and dismissal time.
- `task_reminders` stores each user's lead time for a task and points to its current Inbox entry.
- Each task loads with the signed-in member’s reminder lead time. One task update saves all changed fields together. Changing only the reminder leaves shared fields and timestamps untouched.
- Task edits reschedule the Inbox entry. The Inbox checks the current task and trip access before it returns an entry.

Open the Inbox or the preview to fetch entries whose visibility time has passed.

## Email delivery

- The existing Laravel scheduler runs `inbox:send-reminder-emails` every minute. See the [backend setup](../backend/README.md) for the cron entry. Set `MAIL_REMINDER_MAILER` to a delivery mailer such as `smtp` or `sendmail` if the default mailer has a logging fallback.
- The sender checks the account preference and current Inbox eligibility before sending. It skips tasks more than 24 hours past due.
- `inbox_item_deliveries` tracks attempts and successful sends by entry and channel. A failed send can be retried twice. Undoing a dismissal or changing the lead time preserves delivery history for the same due date.

## Later releases

- Add entries for trips shared with the user and for expense settlement requests.
- Consider reminders for trip departures and an opt-in for individual activities.
- Add mentions and comments as new types in `inbox_items`.
- Add Web Push as a separate delivery option after the in-app Inbox. It needs a service worker and browser push subscriptions.
