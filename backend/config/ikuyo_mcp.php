<?php

return [
    'enabled' => env('IKUYO_MCP_ENABLED'),
    'allowed_user_ids' => array_values(array_filter(array_map('trim', explode(',', (string) env('IKUYO_MCP_ALLOWED_USER_IDS', ''))))),
    'client_id' => env('IKUYO_MCP_CLIENT_ID'),
];
