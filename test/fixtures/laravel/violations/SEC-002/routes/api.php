<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\CancelOrderController;
use App\Http\Controllers\Api\V1\OrderController;
use App\Http\Controllers\Api\V1\VerifyEmailController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::apiResource('orders', OrderController::class);
    Route::get('orders/{order}/archive', [OrderController::class, 'archive']);
    Route::post('orders/{order}/cancel', CancelOrderController::class);
    Route::get('email/verify/{id}/{hash}', VerifyEmailController::class)->middleware('signed');
});
