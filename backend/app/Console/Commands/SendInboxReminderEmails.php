<?php

namespace App\Console\Commands;

use App\Mail\InboxTaskReminderMail;
use App\Services\TaskReminderService;
use Illuminate\Console\Command;
use Illuminate\Database\ConfigurationUrlParser;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Throwable;

class SendInboxReminderEmails extends Command
{
    private const CHANNEL = 'email';

    private const MAX_ATTEMPTS = 3;

    protected $signature = 'inbox:send-reminder-emails {--limit=25 : Maximum reminders considered per run}';

    protected $description = 'Email due Inbox task reminders';

    public function handle(TaskReminderService $reminders): int
    {
        $limit = filter_var($this->option('limit'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 100]]);
        if ($limit === false) {
            $this->error('Limit must be between 1 and 100.');

            return self::FAILURE;
        }
        $mailer = (string) (config('mail.reminder_mailer') ?: config('mail.default'));
        if (in_array(config("mail.mailers.{$mailer}.transport"), ['log', 'array'], true)) {
            return self::SUCCESS;
        }
        if (! $this->deliversEmail($mailer)) {
            $this->error('Set MAIL_REMINDER_MAILER to a delivery mailer without a log or array fallback.');

            return self::FAILURE;
        }

        $now = now()->getTimestampMs();
        $items = $this->eligible($reminders)
            ->leftJoin('inbox_item_deliveries as delivery', fn ($join) => $join
                ->on('delivery.inbox_item_id', '=', 'i.id')->where('delivery.channel', self::CHANNEL))
            ->whereNull('delivery.sent_at_ms')
            ->where(fn (Builder $query) => $query->whereNull('delivery.id')
                ->orWhere(fn (Builder $query) => $query->where('delivery.attempts', '<', self::MAX_ATTEMPTS)
                    ->where('delivery.next_attempt_at_ms', '<=', $now)))
            ->orderBy('i.available_at_ms')->orderBy('i.id')->limit($limit)->pluck('i.id');

        $failed = false;
        foreach ($items as $itemId) {
            $claim = $this->claim($reminders, (int) $itemId);
            if ($claim === null) {
                continue;
            }

            $delivery = DB::table('inbox_item_deliveries')->where('id', $claim['id'])
                ->where('attempts', $claim['attempt'])
                ->where('next_attempt_at_ms', $claim['leaseUntil'])
                ->whereNull('sent_at_ms');
            // Check the latest account preference and source permissions after claiming.
            $item = $this->eligible($reminders)->where('i.id', $itemId)
                ->first(['recipient.email', 'tasks.id as task_id', 'tasks.title as task_title',
                    'tasks.due_at_ms', 'trips.id as trip_id', 'trips.title as trip_title', 'trips.timezone']);
            if ($item === null) {
                // Eligibility changed before sending. Restore the retry budget and timing.
                if ($claim['previousRetryAt'] === null) {
                    $delivery->delete();
                } else {
                    $delivery->update([
                        'attempts' => $claim['attempt'] - 1,
                        'next_attempt_at_ms' => $claim['previousRetryAt'],
                    ]);
                }

                continue;
            }

            try {
                Mail::mailer($mailer)->to($item->email)->send(new InboxTaskReminderMail(
                    $item->task_title, $item->trip_title, (int) $item->due_at_ms, $item->timezone,
                    url('/trip/' . rawurlencode($item->trip_id) . '/tasks/task/' . rawurlencode($item->task_id)),
                    url('/account/edit'),
                ));
            } catch (Throwable $error) {
                $delivery->update(['next_attempt_at_ms' => now()->addMinutes(5)->getTimestampMs()]);
                report($error);
                $failed = true;

                continue;
            }

            $delivery->update(['sent_at_ms' => now()->getTimestampMs()]);
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }

    private function eligible(TaskReminderService $reminders): Builder
    {
        return $reminders->activeItems()
            ->where('recipient.email_verified', true)
            ->whereNull('recipient.pending_email')
            ->where('recipient.reminder_emails_enabled', true)
            ->whereNotNull('recipient.email')->where('recipient.email', '<>', '')
            ->where('tasks.due_at_ms', '>=', now()->subDay()->getTimestampMs());
    }

    /** @param list<string> $visited */
    private function deliversEmail(string $mailer, array $visited = []): bool
    {
        $config = config("mail.mailers.{$mailer}");
        if (! is_array($config) || in_array($mailer, $visited, true)) {
            return false;
        }
        $transport = isset($config['url'])
            ? (new ConfigurationUrlParser)->parseConfiguration($config)['driver'] ?? null
            : $config['transport'] ?? null;
        if (in_array($transport, ['failover', 'roundrobin'], true)) {
            $children = $config['mailers'] ?? [];

            return $children !== [] && array_all($children, fn (string $child) => $this->deliversEmail($child, [...$visited, $mailer]));
        }

        return is_string($transport) && ! in_array($transport, ['log', 'array'], true);
    }

    /** @return array{id: int, attempt: int, leaseUntil: int, previousRetryAt: ?int}|null */
    private function claim(TaskReminderService $reminders, int $itemId): ?array
    {
        return DB::transaction(function () use ($reminders, $itemId): ?array {
            // Serialize claims for this item even if someone runs the command outside cron.
            if (DB::table('inbox_items')->where('id', $itemId)->lockForUpdate()->value('id') === null) {
                return null;
            }
            if (! $this->eligible($reminders)->where('i.id', $itemId)->exists()) {
                return null;
            }

            $query = DB::table('inbox_item_deliveries')->where('inbox_item_id', $itemId)
                ->where('channel', self::CHANNEL);
            $delivery = $query->lockForUpdate()->first();
            $attempt = (int) ($delivery->attempts ?? 0) + 1;
            if ($delivery && ($delivery->sent_at_ms !== null || $delivery->next_attempt_at_ms > now()->getTimestampMs() || $attempt > self::MAX_ATTEMPTS)) {
                return null;
            }

            // Leave a lease so an interrupted process can be retried on a later run.
            $leaseUntil = now()->addMinutes(15)->getTimestampMs();
            $data = [
                'attempts' => $attempt,
                'next_attempt_at_ms' => $leaseUntil,
            ];
            if ($delivery) {
                $query->update($data);
                $id = (int) $delivery->id;
            } else {
                $id = DB::table('inbox_item_deliveries')->insertGetId($data + [
                    'inbox_item_id' => $itemId,
                    'channel' => self::CHANNEL,
                ]);
            }

            return [
                'id' => $id,
                'attempt' => $attempt,
                'leaseUntil' => $leaseUntil,
                'previousRetryAt' => $delivery === null ? null : (int) $delivery->next_attempt_at_ms,
            ];
        }, 3);
    }
}
