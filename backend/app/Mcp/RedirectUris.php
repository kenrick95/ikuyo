<?php

namespace App\Mcp;

class RedirectUris
{
    public static function clientLabel(string $uri): ?string
    {
        if (strlen($uri) > 2048 || str_contains($uri, '\\') || ! filter_var($uri, FILTER_VALIDATE_URL)) {
            return null;
        }

        if (self::isLoopback($uri)) {
            return 'local app';
        }

        foreach ([
            'ChatGPT' => '~\Ahttps://chatgpt\.com/(?:connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]{1,128})\z~',
            'Claude' => '~\Ahttps://claude\.ai/api/mcp/auth_callback\z~',
            'Gemini' => '~\Ahttps://oauth-redirect(?:-sandbox|-test)?\.googleusercontent\.com/[ra]/[A-Za-z0-9_-]{1,512}\z~',
            'Meta Muse' => '~\Ahttps://(?:agent\.meta\.ai|muse\.ai)/api/hatch/oauth/callback\z~',
        ] as $label => $pattern) {
            if (preg_match($pattern, $uri)) {
                return $label;
            }
        }

        if (str_starts_with($uri, 'https://') && ! strpbrk($uri, '@?#')
            && in_array($uri, config('ikuyo_mcp.extra_redirect_uris'), true)) {
            $host = parse_url($uri, PHP_URL_HOST);

            return is_string($host) ? $host : null;
        }

        return null;
    }

    public static function isLoopback(string $uri): bool
    {
        return preg_match('#\Ahttp://(?:localhost|127\.0\.0\.1|\[::1\]):([1-9][0-9]{0,4})/(?:[A-Za-z0-9_~-]+/)*[A-Za-z0-9_~-]*\z#', $uri, $matches) === 1
            && (int) $matches[1] <= 65535;
    }
}
