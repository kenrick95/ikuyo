<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attachments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('storage_key')->unique();
            $table->string('trip_id', 40);
            $table->string('user_id', 40)->index();
            $table->string('entity', 24);
            $table->string('parent_id', 40);
            $table->string('name', 160);
            $table->unsignedInteger('size');
            $table->bigInteger('created_at_ms')->index();
            $table->boolean('removed')->default(false);
            $table->index(['trip_id', 'entity', 'parent_id']);
        });
        Schema::create('attachment_storage', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->unsignedBigInteger('bytes');
        });
        DB::table('attachment_storage')->insert(['id' => 1, 'bytes' => 0]);
    }

    public function down(): void
    {
        Schema::dropIfExists('attachments');
        Schema::dropIfExists('attachment_storage');
    }
};
