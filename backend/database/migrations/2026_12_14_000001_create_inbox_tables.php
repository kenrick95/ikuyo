<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('reminder_emails_enabled')->default(true);
        });

        Schema::create('inbox_items', function (Blueprint $table): void {
            $table->id();
            $table->string('user_id', 40);
            $table->string('trip_id', 40)->nullable();
            $table->string('type', 40);
            $table->string('source_id', 40);
            $table->bigInteger('available_at_ms');
            $table->bigInteger('sort_at_ms');
            $table->bigInteger('dismissed_at_ms')->nullable();
            $table->index(['user_id', 'dismissed_at_ms', 'sort_at_ms', 'id']);
            $table->index(['type', 'source_id']);
            $table->index(['type', 'dismissed_at_ms', 'available_at_ms'], 'inbox_items_due_index');
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('trip_id')->references('id')->on('trips')->cascadeOnDelete();
        });

        Schema::create('task_reminders', function (Blueprint $table): void {
            $table->string('user_id', 40);
            $table->string('task_id', 40);
            $table->unsignedSmallInteger('lead_minutes');
            $table->foreignId('inbox_item_id')->nullable()->constrained('inbox_items')->nullOnDelete();
            $table->primary(['user_id', 'task_id']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('task_id')->references('id')->on('tasks')->cascadeOnDelete();
        });

        Schema::create('inbox_item_deliveries', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('inbox_item_id')->constrained()->cascadeOnDelete();
            $table->string('channel', 16);
            $table->unsignedTinyInteger('attempts');
            $table->bigInteger('next_attempt_at_ms');
            $table->bigInteger('sent_at_ms')->nullable();
            $table->unique(['inbox_item_id', 'channel']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inbox_item_deliveries');
        Schema::dropIfExists('task_reminders');
        Schema::dropIfExists('inbox_items');
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('reminder_emails_enabled'));
    }
};
