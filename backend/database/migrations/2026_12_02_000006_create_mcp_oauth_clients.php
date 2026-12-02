<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::connection(config('passport.connection'))->create('mcp_oauth_clients', function (Blueprint $table): void {
            $table->uuid('client_id')->primary();
            $table->char('redirect_hash', 64)->unique();
        });
    }

    public function down(): void
    {
        Schema::connection(config('passport.connection'))->dropIfExists('mcp_oauth_clients');
    }
};
