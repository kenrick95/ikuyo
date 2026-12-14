<?php

namespace Tests\Feature;

use App\Mail\InboxTaskReminderMail;
use App\Models\Task;
use App\Models\Trip;
use App\Models\User;
use App\Services\TaskReminderService;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\TestCase;

class InboxReminderEmailTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['mail.default' => 'smtp', 'mail.reminder_mailer' => null, 'app.url' => 'https://ikuyo.test']);
    }

    public function test_a_due_reminder_sends_once_even_after_dismiss_and_undo(): void
    {
        Mail::fake();
        [$trip, $task, $user] = $this->fixture();
        $this->actingAs($user)->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 60])->assertOk();

        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertNothingSent();

        $this->travel(1)->hours();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSent(InboxTaskReminderMail::class, function (InboxTaskReminderMail $mail) use ($task, $trip, $user): bool {
            $mail->assertSeeInHtml('Book train tickets');
            $mail->assertSeeInHtml('Asia/Tokyo');
            $mail->assertSeeInHtml("/trip/{$trip->id}/tasks/task/{$task->id}");
            $mail->assertSeeInHtml('/account/edit');

            return $mail->hasTo($user->email);
        });

        $id = $this->patchJson("/api/inbox/task-reminders/{$task->id}/dismiss", [
            'dueAt' => $task->due_at_ms, 'leadMinutes' => 60,
        ])->assertOk()->json('dismissalId');
        $this->deleteJson("/api/inbox/task-reminder-dismissals/{$id}")->assertOk();

        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSentCount(1);
    }

    public function test_account_opt_out_persists_and_keeps_the_inbox_reminder(): void
    {
        Mail::fake();
        [, $task, $user] = $this->fixture();
        $this->actingAs($user)->getJson('/api/users/me')->assertJsonPath('reminderEmailsEnabled', true);
        $this->putJson('/api/users/me/preferences', ['reminderEmailsEnabled' => false])
            ->assertJsonPath('reminderEmailsEnabled', false);
        $this->putJson('/api/users/me/preferences', ['currency' => 'SGD'])
            ->assertJsonPath('reminderEmailsEnabled', false);
        $this->actingAs($user->fresh())->getJson('/api/auth/me')->assertJsonPath('user.reminderEmailsEnabled', false);
        $this->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 1440])->assertOk();

        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertNothingSent();
        $this->getJson('/api/inbox')->assertJsonPath('items.0.taskId', $task->id);
    }

    public function test_verification_activates_an_invited_account_and_allows_reminder_email(): void
    {
        Mail::fake();
        [, $task, $user] = $this->fixture();
        $user->update([
            'activated' => false,
            'email_verified' => false,
            'email_verify_token_hash' => hash('sha256', 'verify-invite'),
            'email_verify_token_at' => now()->addHour()->getTimestampMs(),
        ]);
        $this->actingAs($user)->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 1440])->assertOk();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertNothingSent();

        $this->postJson('/api/auth/confirm-email', ['token' => 'verify-invite'])
            ->assertOk()->assertJsonPath('user.activated', true)->assertJsonPath('user.emailAddressVerified', true);
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSentCount(1);
    }

    public function test_changes_to_a_personal_reminder_keep_delivery_history_for_the_same_due_date(): void
    {
        Mail::fake();
        [, $task, $user] = $this->fixture();
        $path = "/api/tasks/{$task->id}";
        $this->actingAs($user)->putJson($path, ['reminderLeadMinutes' => 1440])->assertOk();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSentCount(1);

        $this->putJson($path, ['reminderLeadMinutes' => 10080])->assertOk();
        $this->patchJson("/api/inbox/task-reminders/{$task->id}/dismiss", [
            'dueAt' => $task->due_at_ms, 'leadMinutes' => 10080,
        ])->assertOk();
        $this->putJson($path, ['reminderLeadMinutes' => 1440])->assertOk();
        $this->putJson($path, ['reminderLeadMinutes' => null])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->putJson($path, ['reminderLeadMinutes' => 1440])->assertOk();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSentCount(1);
        $this->assertDatabaseCount('inbox_item_deliveries', 1);

        $this->putJson("/api/tasks/{$task->id}", ['dueAt' => $task->due_at_ms + 3600000])->assertOk();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSentCount(2);
    }

    public function test_a_logging_fallback_does_not_consume_reminders(): void
    {
        Mail::fake();
        config(['mail.default' => 'failover']);
        [, $task, $user] = $this->fixture();
        $this->actingAs($user)->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 1440])->assertOk();

        $this->artisan('inbox:send-reminder-emails')->assertFailed();
        Mail::assertNothingSent();
        $this->assertDatabaseCount('inbox_item_deliveries', 0);

        config(['mail.reminder_mailer' => 'smtp']);
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSentCount(1);
    }

    public function test_the_sender_requires_a_verified_email_and_current_trip_access(): void
    {
        Mail::fake();
        [$trip, $task, $user] = $this->fixture();
        $this->actingAs($user)->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 1440])->assertOk();
        $this->patchJson('/api/users/me', ['email' => 'replacement@example.test'])->assertOk();

        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertNothingSent();

        $user->refresh()->update(['email_verified' => true]);
        $trip->users()->detach($user->id);
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertNothingSent();
    }

    public function test_the_sender_skips_reminders_in_dismissed_history_or_more_than_a_day_past_due(): void
    {
        Mail::fake();
        [, $task, $user] = $this->fixture();
        $this->actingAs($user)->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 1440])->assertOk();
        $id = $this->patchJson("/api/inbox/task-reminders/{$task->id}/dismiss", [
            'dueAt' => $task->due_at_ms, 'leadMinutes' => 1440,
        ])->assertOk()->json('dismissalId');
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertNothingSent();

        $this->deleteJson("/api/inbox/task-reminder-dismissals/{$id}")->assertOk();
        $this->travel(27)->hours();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertNothingSent();
    }

    public function test_a_transport_failure_can_retry_after_five_minutes(): void
    {
        Exceptions::fake();
        [, $task, $user] = $this->fixture();
        $this->actingAs($user)->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 1440])->assertOk();
        $mailer = Mail::getFacadeRoot();
        Mail::shouldReceive('mailer')->once()->with('smtp')->andReturnSelf();
        Mail::shouldReceive('to')->once()->with($user->email)->andThrow(new RuntimeException('Transport unavailable'));

        $this->artisan('inbox:send-reminder-emails')->assertFailed();
        Exceptions::assertReported(RuntimeException::class);
        $this->assertDatabaseHas('inbox_item_deliveries', ['attempts' => 1, 'sent_at_ms' => null]);
        $this->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 10080])->assertOk();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();

        $this->travel(5)->minutes();
        Mail::swap($mailer);
        Mail::fake();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSentCount(1);
        $this->assertDatabaseHas('inbox_item_deliveries', [
            'attempts' => 2,
            'sent_at_ms' => now()->getTimestampMs(),
        ]);
    }

    #[TestWith([false])]
    #[TestWith([true])]
    public function test_rescheduling_around_the_claim_preserves_the_last_retry(bool $afterClaim): void
    {
        Mail::fake();
        [$trip, $task, $user] = $this->fixture();
        $this->actingAs($user)->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 1440])->assertOk();
        $itemId = DB::table('task_reminders')->where('task_id', $task->id)->value('inbox_item_id');
        $retryAt = now()->getTimestampMs();
        DB::table('inbox_item_deliveries')->insert([
            'inbox_item_id' => $itemId,
            'channel' => 'email',
            'attempts' => 2,
            'next_attempt_at_ms' => $retryAt,
        ]);

        // Simulate a lead edit immediately after the due list or the lease is written.
        $rescheduled = false;
        DB::listen(function (QueryExecuted $query) use ($afterClaim, $trip, $task, $user, &$rescheduled): void {
            $sql = str_replace(['"', '`'], '', $query->sql);
            $shouldReschedule = $afterClaim
                ? str_starts_with($sql, 'update inbox_item_deliveries set attempts')
                : str_starts_with($sql, 'select i.id from tasks');
            if (! $rescheduled && $shouldReschedule) {
                $rescheduled = true;
                app(TaskReminderService::class)->save($user, $task->id, $trip->id, (int) $task->due_at_ms, 0);
            }
        });

        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        $this->assertTrue($rescheduled);
        Mail::assertNothingSent();
        $this->assertDatabaseHas('inbox_item_deliveries', [
            'inbox_item_id' => $itemId,
            'attempts' => 2,
            'next_attempt_at_ms' => $retryAt,
            'sent_at_ms' => null,
        ]);

        $this->travel(2)->hours();
        $this->artisan('inbox:send-reminder-emails')->assertSuccessful();
        Mail::assertSentCount(1);
        $this->assertDatabaseHas('inbox_item_deliveries', ['inbox_item_id' => $itemId, 'attempts' => 3]);
    }

    /** @return array{Trip, Task, User} */
    private function fixture(): array
    {
        $this->travelTo(now()->startOfMinute());
        $user = User::factory()->create(['activated' => true, 'email_verified' => true]);
        $trip = Trip::create([
            'id' => (string) Str::uuid(),
            'title' => 'Tokyo',
            'region' => 'JP',
            'currency' => 'JPY',
            'origin_currency' => 'SGD',
            'timezone' => 'Asia/Tokyo',
            'timestamp_start_ms' => now()->getTimestampMs(),
            'timestamp_end_ms' => now()->addDays(6)->getTimestampMs(),
            'sharing_level' => 0,
        ]);
        $trip->users()->attach($user->id, [
            'id' => (string) Str::uuid(), 'role' => 0, 'created_at_ms' => 1, 'updated_at_ms' => 1,
        ]);
        $list = $trip->taskLists()->create([
            'id' => (string) Str::uuid(), 'title' => 'Before leaving', 'index' => 0, 'status' => 0,
        ]);
        $task = $list->tasks()->create([
            'id' => (string) Str::uuid(), 'title' => 'Book train tickets', 'index' => 0,
            'status' => 0, 'due_at_ms' => now()->addHours(2)->getTimestampMs(),
        ]);

        return [$trip, $task, $user];
    }
}
