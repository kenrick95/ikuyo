<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('accommodations', function (Blueprint $table): void {
            $table->json('room_plan')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('accommodations', function (Blueprint $table): void {
            $table->dropColumn('room_plan');
        });
    }
};
