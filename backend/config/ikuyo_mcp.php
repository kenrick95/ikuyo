<?php

return [
    'enabled' => env('IKUYO_MCP_ENABLED'),
    'client_id' => env('IKUYO_MCP_CLIENT_ID'),
    'extra_redirect_uris' => array_values(array_filter(array_map(trim(...), explode(',', (string) env('IKUYO_MCP_EXTRA_REDIRECT_URIS', ''))))),
];
