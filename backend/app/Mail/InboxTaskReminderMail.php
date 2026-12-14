<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Support\Carbon;

class InboxTaskReminderMail extends Mailable
{
    public function __construct(
        public readonly string $taskTitle,
        public readonly string $tripTitle,
        public readonly int $dueAt,
        public readonly string $timeZone,
        public readonly string $taskUrl,
        public readonly string $accountUrl,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Task reminder from Ikuyo');
    }

    public function content(): Content
    {
        return new Content(
            view: 'mail.inbox-task-reminder',
            with: ['dueDate' => Carbon::createFromTimestampMs($this->dueAt, $this->timeZone)->format('j M Y, H:i')],
        );
    }
}
