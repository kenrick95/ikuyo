<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class BrowserSignIn
{
    public static function start(Request $request, User $user): void
    {
        Auth::login($user);
        $request->session()->regenerate();
        $request->session()->put('browser_sign_in', [
            'user' => $user->id,
            'at' => now()->timestamp,
        ]);
    }

    public static function isRecent(Request $request, User $user): bool
    {
        $signIn = $request->session()->get('browser_sign_in');

        return is_array($signIn)
            && $signIn['user'] === $user->id
            && $signIn['at'] >= now()->subMinutes(10)->timestamp;
    }
}
