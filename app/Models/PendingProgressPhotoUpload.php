<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class PendingProgressPhotoUpload extends Model
{
    use HasUuids;

    protected $fillable = ['account_id', 'date', 'pose', 'path', 'original_name', 'attempts', 'last_error'];

    protected function casts(): array
    {
        return ['date' => 'date', 'attempts' => 'integer'];
    }
}
