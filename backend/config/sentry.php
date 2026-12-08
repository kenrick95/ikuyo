<?php

return [
    'dsn' => env('SENTRY_LARAVEL_DSN'),

    'data_collection' => [
        'user_info' => false,
        'cookies' => ['mode' => 'off'],
        'http_headers' => [
            'request' => ['mode' => 'off'],
            'response' => ['mode' => 'off'],
        ],
        'http_bodies' => [],
        'url_query_params' => ['mode' => 'off'],
        'database_query_data' => false,
        'stack_frame_variables' => false,
    ],
];
