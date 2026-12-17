#!/usr/bin/env bash
# Writes a small, un-adopted Laravel catalogue API with spatie/laravel-query-builder installed.
set -euo pipefail

mkdir -p app/Enums app/Http/Controllers app/Http/Resources app/Models routes

cat > composer.json <<'EOF'
{
    "name": "acme/catalogue-api",
    "type": "project",
    "require": {
        "php": "^8.4",
        "laravel/framework": "^13.0",
        "laravel/sanctum": "^4.0",
        "spatie/laravel-query-builder": "^6.3"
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

cat > app/Enums/ProductStatus.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Enums;

enum ProductStatus: string
{
    case Draft = 'draft';
    case Active = 'active';
    case Archived = 'archived';
}
EOF

cat > app/Models/Product.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\ProductStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Product extends Model
{
    protected $fillable = ['category_id', 'name', 'status', 'price_cents'];

    protected function casts(): array
    {
        return ['status' => ProductStatus::class];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }
}
EOF

cat > app/Models/Category.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Category extends Model
{
    protected $fillable = ['name'];
}
EOF

cat > app/Http/Resources/ProductResource.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Product */
class ProductResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'category_id' => $this->category_id,
            'name' => $this->name,
            'status' => $this->status,
            'price_cents' => $this->price_cents,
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

cat > app/Http/Controllers/ProductController.php <<'EOF'
<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Http\Resources\ProductResource;
use App\Models\Product;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class ProductController extends Controller
{
    public function index(): AnonymousResourceCollection
    {
        return ProductResource::collection(Product::query()->latest()->paginate());
    }

    public function show(Product $product): ProductResource
    {
        return new ProductResource($product);
    }
}
EOF

cat > routes/api.php <<'EOF'
<?php

declare(strict_types=1);

use App\Http\Controllers\ProductController;
use Illuminate\Support\Facades\Route;

Route::apiResource('products', ProductController::class)->only(['index', 'show']);
EOF
