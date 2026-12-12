<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('task_reminders', function (Blueprint $table): void {
            $table->string('user_id', 40);
            $table->string('task_id', 40);
            $table->unsignedSmallInteger('lead_minutes');
            $table->bigInteger('dismissed_due_at_ms')->nullable();
            $table->primary(['user_id', 'task_id']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('task_id')->references('id')->on('tasks')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('task_reminders');
    }
};
