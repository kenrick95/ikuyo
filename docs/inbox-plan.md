# Ikuyo Inbox

The Inbox gives each user a saved list of reminders and requests across trips.
Each entry opens its source. Dismiss removes the entry from the user's Inbox.
Routine edits to activities and other trip content stay outside the Inbox.

## First release

- A user can set one personal reminder on any dated, open task in a trip they belong to.
- The reminder can appear at the due time, one hour before, one day before, or one week before.
- Reminders are off by default. The task dialog provides the reminder setting and shows when the reminder appears.
- The Inbox shows a reminder after its scheduled time. It stays there until the user dismisses it or the task becomes ineligible.
- A change to the due date reschedules the reminder. The new due date can appear even if the user dismissed the previous reminder.
- The Inbox uses current task and trip data. Completed tasks, tasks without due dates, archived trips, and trips the user can no longer access are ineligible.

The server stores each user's reminder preference and dismissal. It calculates
which reminders to show when the user opens the Inbox. This release needs no
background job.

## Later releases

- Add entries for trips shared with the user and for expense settlement requests.
- Consider reminders for trip departures and an opt-in for individual activities.
- Add Web Push as a separate delivery option after the in-app Inbox. It needs a service worker and browser push subscriptions.
