<?php

declare(strict_types=1);

use App\Http\Controllers\CurrentUserController;
use Illuminate\Support\Facades\Route;

// The route the API scaffolding registers, served by a controller: a closure would fail SEC-002.
// Fixtures replace this file with the routes their gates check.
Route::get('user', [CurrentUserController::class, 'show'])->middleware('auth:sanctum');
