<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mcp\Connections;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class McpConnectionController extends Controller
{
    public function index(Request $request, Connections $connections): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return response()->json(['data' => $connections->activeFor($user)], headers: ['Cache-Control' => 'no-store']);
    }

    public function destroy(Request $request, string $clientId, Connections $connections): Response
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        $connections->revoke($user, $clientId);

        return response()->noContent()->header('Cache-Control', 'no-store');
    }
}
