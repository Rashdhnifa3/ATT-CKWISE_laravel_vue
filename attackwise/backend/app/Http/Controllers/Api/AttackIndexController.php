<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AttackDataService;
use Illuminate\Http\JsonResponse;

final class AttackIndexController extends Controller
{
    public function __invoke(AttackDataService $attack): JsonResponse
    {
        return response()->json(['data' => $attack->index()]);
    }
}
