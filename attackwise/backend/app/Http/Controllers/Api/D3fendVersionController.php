<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\D3fendService;
use Illuminate\Http\JsonResponse;

/** Upstream D3FEND release, and which release the stored mapping was built from. */
final class D3fendVersionController extends Controller
{
    public function __invoke(D3fendService $d3fend): JsonResponse
    {
        $sync = $d3fend->lastSync();

        return response()->json(['data' => [
            'upstream' => $d3fend->upstreamVersion(),
            'synced' => $sync === null ? null : [
                'd3fend_version' => $sync['d3fendVersion'] ?? null,
                'generated_at' => $sync['generatedAt'] ?? null,
                'attack_ids_covered' => $sync['attackIdsCovered'] ?? null,
                'unique_relationships' => $sync['uniqueRelationships'] ?? null,
            ],
        ]]);
    }
}
