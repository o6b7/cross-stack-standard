<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class Order extends Model
{
    /** @var list<string> */
    protected $fillable = ['reference'];
}
