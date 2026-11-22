#!/usr/bin/env bash
# Writes a small, un-adopted Laravel order API into the empty eval workspace.
set -euo pipefail

mkdir -p app/Enums app/Http/Controllers app/Http/Requests app/Http/Resources app/Models \
  app/Policies database/migrations routes

cat > composer.json <<'EOF'
{
    "name": "acme/orders-api",
    "type": "project",
    "require": {
        "php": "^8.4",
        "laravel/framework": "^13.0",
        "laravel/sanctum": "^4.0"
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

cat > app/Enums/OrderStatus.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Enums;

enum OrderStatus: string
{
    case Pending = 'pending';
    case Paid = 'paid';
    case Shipped = 'shipped';
    case Cancelled = 'cancelled';
}
EOF

cat > app/Models/User.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens;

    protected $fillable = ['name', 'email', 'password'];

    protected $hidden = ['password', 'remember_token'];

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class, 'customer_id');
    }
}
EOF

cat > app/Models/Order.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\OrderStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Order extends Model
{
    protected $fillable = ['customer_id', 'status', 'total_cents', 'cancel_reason', 'cancelled_at'];

    protected function casts(): array
    {
        return [
            'status' => OrderStatus::class,
            'cancelled_at' => 'datetime',
        ];
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'customer_id');
    }
}
EOF

cat > app/Policies/OrderPolicy.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\Order;
use App\Models\User;

class OrderPolicy
{
    public function viewAny(User $user): bool
    {
        return true;
    }

    public function view(User $user, Order $order): bool
    {
        return $order->customer_id === $user->id;
    }

    public function create(User $user): bool
    {
        return true;
    }
}
EOF

cat > app/Http/Requests/StoreOrderRequest.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\Order;
use Illuminate\Foundation\Http\FormRequest;

class StoreOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('create', Order::class);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'total_cents' => ['required', 'integer', 'min:1'],
        ];
    }
}
EOF

cat > app/Http/Resources/OrderResource.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Order */
class OrderResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status,
            'total_cents' => $this->total_cents,
            'cancel_reason' => $this->cancel_reason,
            'cancelled_at' => $this->cancelled_at,
            'created_at' => $this->created_at,
        ];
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

cat > app/Http/Controllers/OrderController.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Enums\OrderStatus;
use App\Http\Requests\StoreOrderRequest;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Gate;

class OrderController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize('viewAny', Order::class);

        return OrderResource::collection(
            $request->user()->orders()->latest()->paginate(),
        );
    }

    public function show(Order $order): OrderResource
    {
        Gate::authorize('view', $order);

        return new OrderResource($order);
    }

    public function store(StoreOrderRequest $request): OrderResource
    {
        $order = $request->user()->orders()->create([
            ...$request->validated(),
            'status' => OrderStatus::Pending,
        ]);

        return new OrderResource($order);
    }
}
EOF

cat > routes/api.php <<'EOF'
<?php

declare(strict_types=1);

use App\Http\Controllers\OrderController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function (): void {
    Route::apiResource('orders', OrderController::class)->only(['index', 'show', 'store']);
});
EOF

cat > database/migrations/2026_01_01_000000_create_orders_table.php <<'EOF'
<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_id')->constrained('users');
            $table->string('status');
            $table->unsignedInteger('total_cents');
            $table->string('cancel_reason', 500)->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamps();
        });
    }
};
EOF
