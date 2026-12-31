<?php

use App\Mcp\OAuth;
use App\Services\AttachmentStorage;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;

Schedule::command('users:prune-inactive --execute')
    ->dailyAt('03:00')
    ->withoutOverlapping()
    ->when(fn () => (bool) config('accounts.cleanup_enabled'));

Schedule::call(fn () => DB::table('mcp_tool_retries')->where('created_at', '<', now()->subDays(30))->delete())
    ->name('mcp:prune-retries')
    ->daily()
    ->when(OAuth::enabled(...));

Schedule::command('inbox:send-reminder-emails')
    ->everyMinute()
    ->withoutOverlapping(15);

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::call(fn () => app(AttachmentStorage::class)->prune())
    ->name('attachments:prune')
    ->dailyAt('04:00')
    ->withoutOverlapping();
