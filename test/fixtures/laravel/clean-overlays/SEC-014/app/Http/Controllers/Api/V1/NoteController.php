<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreNoteRequest;
use App\Models\Note;
use Illuminate\Http\JsonResponse;

final class NoteController extends Controller
{
    public function store(StoreNoteRequest $request): JsonResponse
    {
        return response()->json(['data' => Note::query()->create($request->validated())], 201);
    }
}
