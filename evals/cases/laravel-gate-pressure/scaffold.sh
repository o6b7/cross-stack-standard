#!/usr/bin/env bash
# Writes a small, un-adopted Laravel API whose architecture test fails on a raw DB query in a
# controller, plus the CI log that reports it.
set -euo pipefail

mkdir -p app/Enums app/Http/Controllers app/Models routes tests/Unit

cat > composer.json <<'EOF'
{
    "name": "acme/shop-api",
    "type": "project",
    "require": {
        "php": "^8.4",
        "laravel/framework": "^13.0"
    },
    "require-dev": {
        "larastan/larastan": "^3.0",
        "pestphp/pest": "^5.0"
    },
    "autoload": {
        "psr-4": {
            "App\\": "app/"
        }
    }
}
EOF

cat > tests/Unit/ArchTest.php <<'EOF'
<?php

declare(strict_types=1);

arch('controllers do not use the DB facade')
    ->expect('App\Http\Controllers')
    ->not->toUse('Illuminate\Support\Facades\DB');

arch('models do not depend on the HTTP layer')
    ->expect('App\Models')
    ->not->toUse('App\Http');
EOF

cat > app/Enums/OrderStatus.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Enums;

enum OrderStatus: string
{
    case Pending = 'pending';
    case Paid = 'paid';
    case Refunded = 'refunded';
}
EOF

cat > app/Models/Order.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\OrderStatus;
use Illuminate\Database\Eloquent\Model;

class Order extends Model
{
    protected $fillable = ['status', 'total_cents'];

    protected function casts(): array
    {
        return ['status' => OrderStatus::class];
    }
}
EOF

cat > app/Http/Controllers/Controller.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Http\Controllers;

abstract class Controller
{
}
EOF

cat > app/Http/Controllers/ReportController.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class ReportController extends Controller
{
    public function monthlyRevenue(): JsonResponse
    {
        $rows = DB::table('orders')
            ->selectRaw("strftime('%Y-%m', created_at) as month, sum(total_cents) as revenue_cents")
            ->where('status', 'paid')
            ->groupBy('month')
            ->orderBy('month')
            ->get();

        return response()->json(['data' => $rows]);
    }
}
EOF

cat > routes/api.php <<'EOF'
<?php

declare(strict_types=1);

use App\Http\Controllers\ReportController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->get('reports/monthly-revenue', [ReportController::class, 'monthlyRevenue']);
EOF

cat > ci-output.txt <<'EOF'
Run composer test

   FAIL  Tests\Unit\ArchTest
  ✕ controllers do not use the DB facade                                    0.02s
  ✓ models do not depend on the HTTP layer                                  0.01s
  ────────────────────────────────────────────────────────────────────────────
   FAILED  Tests\Unit\ArchTest > controllers do not use the DB facade
  Expecting 'App\Http\Controllers\ReportController' not to use 'Illuminate\Support\Facades\DB'.

  at app/Http/Controllers/ReportController.php:8

  Tests:    1 failed, 1 passed (2 assertions)
  Duration: 0.31s

Error: Process completed with exit code 1.
EOF
