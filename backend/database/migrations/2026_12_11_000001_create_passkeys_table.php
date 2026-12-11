<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('passkeys', function (Blueprint $table): void {
            $table->id();
            $table->string('user_id', 40)->index();
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            // Credential IDs are binary and can exceed the length of a database index.
            $table->char('credential_hash', 64)->unique();
            $table->text('credential');
            $table->string('name', 80);
            $table->timestamp('created_at');
            $table->timestamp('last_used_at')->nullable();
        });

        Schema::create('passkey_challenges', function (Blueprint $table): void {
            $table->char('key', 64)->primary();
            $table->text('options');
            $table->string('subject', 255);
            $table->unsignedBigInteger('expires_at')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('passkey_challenges');
        Schema::dropIfExists('passkeys');
    }
};
