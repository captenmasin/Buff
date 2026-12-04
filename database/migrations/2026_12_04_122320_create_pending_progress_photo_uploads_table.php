<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pending_progress_photo_uploads', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('account_id');
            $table->date('date');
            $table->string('pose', 16);
            $table->string('path');
            $table->string('original_name');
            $table->unsignedInteger('attempts')->default(0);
            $table->text('last_error')->nullable();
            $table->timestamps();
            $table->unique(['account_id', 'date', 'pose']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pending_progress_photo_uploads');
    }
};
