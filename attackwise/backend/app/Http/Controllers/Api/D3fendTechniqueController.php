<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\D3fendService;
use Illuminate\Http\JsonResponse;

/** Live D3FEND defenses for one ATT&CK technique, read from the D3FEND API. */
final class D3fendTechniqueController extends Controller
{
    public function __invoke(string $attackId, D3fendService $d3fend): JsonResponse
    {
        return response()->json(['data' => $d3fend->technique($attackId)]);
    }
}
