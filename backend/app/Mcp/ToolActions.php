<?php

namespace App\Mcp;

use App\Models\Accommodation;
use App\Models\Activity;
use App\Models\Comment;
use App\Models\CommentGroup;
use App\Models\CommentGroupObject;
use App\Models\Expense;
use App\Models\MacroPlan;
use App\Models\Task;
use App\Models\TaskList;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Passport\AccessToken;
use Laravel\Passport\RefreshToken;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ToolActions
{
    private const ACCOUNT_FIELDS = ['handle', 'preferredRegion', 'preferredCurrency', 'preferredTimeZone'];

    private const CONTENT = [
        'activity' => [Activity::class, 'activities', 'activity', 'activityId'],
        'accommodation' => [Accommodation::class, 'accommodations', 'accommodation', 'accommodationId'],
        'day-plan' => [MacroPlan::class, 'macroplans', 'macroplan', 'dayPlanId'],
        'expense' => [Expense::class, 'expenses', 'expense', 'expenseId'],
    ];

    private const BATCHES = [
        'activity-create-many' => ['activity-create', 'activities'],
        'accommodation-create-many' => ['accommodation-create', 'accommodations'],
        'day-plan-create-many' => ['day-plan-create', 'dayPlans'],
        'expense-create-many' => ['expense-create', 'expenses'],
        'task-list-create-many' => ['task-list-create', 'taskLists'],
        'task-create-many' => ['task-create', 'tasks'],
        'comment-add-many' => ['comment-add', 'comments'],
    ];

    public function __construct(private ToolApi $api, private ToolFields $fields) {}

    /**
     * @param  array<string, mixed>  $input
     * @param  array<string, mixed>  $schema
     * @return array<string, mixed>
     */
    public function arguments(array $input, array $schema, string $prefix = ''): array
    {
        $properties = $schema['properties'];
        foreach ($schema['required'] ?? [] as $field) {
            abort_unless(array_key_exists($field, $input) && $input[$field] !== '', 422, "{$field} is required.");
        }
        foreach ($input as $field => $value) {
            abort_unless(isset($properties[$field]), 422, "Unknown input field: {$field}.");
            $property = $properties[$field];
            $path = $prefix . $field;
            $types = (array) ($property['type'] ?? []);
            $matches = match (true) {
                $value === null => in_array('null', $types, true),
                is_string($value) => in_array('string', $types, true),
                is_int($value) => in_array('integer', $types, true) || in_array('number', $types, true),
                is_float($value) => in_array('number', $types, true),
                is_bool($value) => in_array('boolean', $types, true),
                is_array($value) => in_array('object', $types, true) || in_array('array', $types, true),
                default => false,
            };
            abort_unless($types === [] || $matches, 422, "Invalid value for {$field}.");
            if (isset($property['enum'])) {
                abort_unless(in_array($value, $property['enum'], true), 422, "Invalid value for {$field}.");
            }
            if (is_string($value)) {
                if (isset($property['x-maxUtf8Bytes'])) {
                    $limit = $property['x-maxUtf8Bytes'];
                    abort_if(strlen($value) > $limit, 422, "{$path} must fit within " . number_format($limit) . ' UTF-8 bytes.');
                }
                if (isset($property['maxLength'])) {
                    $limit = $property['maxLength'];
                    abort_if(mb_strlen($value, 'UTF-8') > $limit, 422, "{$path} must be {$limit} characters or fewer.");
                }
            }
            if (is_array($value) && isset($property['items'])) {
                abort_unless(array_is_list($value) && count($value) >= ($property['minItems'] ?? 0)
                    && count($value) <= ($property['maxItems'] ?? 100), 422, "Invalid number of items for {$field}.");
                foreach ($value as $index => $item) {
                    abort_unless(is_array($item), 422, "Invalid item for {$field}.");
                    $this->arguments($item, $property['items'], "{$path}[{$index}].");
                }
            }
            if (is_array($value) && isset($property['properties'])) {
                $this->arguments($value, $property, "{$path}.");
            }
        }

        return $input;
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<array-key, mixed>
     */
    public function run(User $user, string $name, array $input): array
    {
        $key = $input['idempotencyKey'] ?? null;
        unset($input['idempotencyKey']);
        if ($key === null) {
            return $this->execute($user, $name, $input);
        }

        abort_unless(is_string($key) && strlen($key) <= 200 && $key !== '', 422, 'Invalid idempotencyKey.');
        $id = hash('sha256', json_encode([$user->id, $name, $input['tripId'] ?? $input['taskListId'] ?? null, $key], JSON_THROW_ON_ERROR));
        $fingerprint = hash('sha256', json_encode(self::canonical($input), JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($user, $name, $input, $id, $fingerprint): array {
            $retries = DB::table('mcp_tool_retries');
            $retries->insertOrIgnore(['key' => $id, 'fingerprint' => $fingerprint, 'created_at' => now()]);
            $entry = $retries->where('key', $id)->lockForUpdate()->firstOrFail();
            abort_unless($entry->fingerprint === $fingerprint, 409, 'This idempotency key was used with different arguments.');
            if ($entry->result !== null) {
                $result = json_decode($entry->result, true, flags: JSON_THROW_ON_ERROR);
                $tripId = $input['tripId'] ?? ($name === 'trip-create' ? $result['tripId'] : null);
                if ($tripId === null && isset($input['taskListId'])) {
                    $tripId = TaskList::query()->findOrFail($this->id($input, 'taskListId'))->trip_id;
                }
                $this->api->requireWrite($user, Trip::query()->findOrFail($tripId));

                return [...$result, 'idempotentReplay' => true];
            }

            $response = $this->execute($user, $name, $input);
            $retries->where('key', $id)->update(['result' => json_encode($response, JSON_THROW_ON_ERROR)]);

            return $response;
        }, 3);
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<array-key, mixed>
     */
    private function execute(User $user, string $name, array $input): array
    {
        if (isset(self::BATCHES[$name])) {
            [$tool, $field] = self::BATCHES[$name];

            return $this->batch($user, $tool, $input[$field], Arr::except($input, [$field]));
        }

        foreach (self::CONTENT as $family => $definition) {
            if (str_starts_with($name, $family . '-')) {
                return $this->content($user, $family, substr($name, strlen($family) + 1), $definition, $input);
            }
        }

        return match ($name) {
            'auth-get-current-user' => ['authenticated' => true, ...Arr::only($this->api->call($user, 'GET', '/users/me'), self::ACCOUNT_FIELDS)],
            'auth-logout' => $this->disconnect($user, $input),
            'account-update-preferences' => ['ok' => true, 'user' => Arr::only($this->api->call($user, 'PUT', '/users/me/preferences', $input), self::ACCOUNT_FIELDS)],
            'trip-list', 'trip-list-archived' => $this->api->call($user, 'GET', '/trips', [
                'status' => $name === 'trip-list-archived' ? 'archived' : '',
                'limit' => max(1, min(100, $input['limit'] ?? 50)),
                ...Arr::only($input, ['cursor']),
            ]),
            'trip-open', 'trip-get' => ['ok' => true, 'trip' => $this->snapshot($user, $this->id($input, 'tripId'))],
            'trip-create' => $this->created($this->api->call($user, 'POST', '/trips', $this->fields->trip($input)), 'tripId'),
            'trip-update', 'trip-update-sharing', 'trip-update-sections', 'trip-set-archived', 'trip-add-member', 'trip-update-member' => $this->tripWrite($user, $name, $input),
            'trip-participant-create', 'settlement-record', 'settlement-void', 'trip-update-destinations' => $this->tripDetails($user, $name, $input),
            'task-list-create', 'task-list-create-with-tasks', 'task-list-update', 'task-list-delete', 'task-create', 'task-get', 'task-update', 'task-delete' => $this->task($user, $name, $input),
            'comment-list', 'comment-add', 'comment-update', 'comment-delete', 'comment-resolve' => $this->comment($user, $name, $input),
            'place-search' => $this->place($input),
            default => abort(404, 'Unknown Ikuyo tool.'),
        };
    }

    /**
     * @param  list<array<string, mixed>>  $items
     * @param  array<string, mixed>  $defaults
     * @return array<string, mixed>
     */
    private function batch(User $user, string $tool, array $items, array $defaults): array
    {
        $results = [];
        foreach ($items as $index => $item) {
            try {
                $results[] = $this->run($user, $tool, [...$defaults, ...$item]);
            } catch (HttpExceptionInterface|ValidationException|ModelNotFoundException $error) {
                return ['ok' => false, 'atomic' => false, 'committedCount' => count($results), 'failedIndex' => $index, 'results' => $results, 'error' => $error instanceof ModelNotFoundException ? 'The item is unavailable.' : $error->getMessage()];
            }
        }

        return ['ok' => true, 'atomic' => false, 'committedCount' => count($results), 'results' => $results];
    }

    /**
     * @param  array{class-string<Activity|Accommodation|Expense|MacroPlan>, string, string, string}  $definition
     * @param  array<string, mixed>  $input
     * @return array<array-key, mixed>
     */
    private function content(User $user, string $family, string $action, array $definition, array $input): array
    {
        [$model, $path, $section, $key] = $definition;
        $record = $action === 'create' ? null : $model::query()->findOrFail($this->id($input, $key));
        $tripId = $this->id($record ? ['tripId' => $record->trip_id] : $input, 'tripId');
        if ($action === 'get') {
            $trip = $this->snapshot($user, $tripId);

            return ['ok' => true, $section => $this->find($trip[$section], $record->id)];
        }
        $tripModel = Trip::query()->findOrFail($tripId);
        $this->api->requireWrite($user, $tripModel);
        $trip = [
            'timestampStart' => $tripModel->timestamp_start_ms,
            'timestampEnd' => $tripModel->timestamp_end_ms,
            'timeZone' => $tripModel->timezone,
            'currency' => $tripModel->currency,
            'originCurrency' => $tripModel->origin_currency,
        ];
        $url = "/trips/{$tripId}/{$path}";
        if ($action === 'delete') {
            $this->confirm($input);

            return $this->api->call($user, 'DELETE', $url . '/' . $record->id, Arr::only($input, ['expectedRevision']));
        }
        $data = $this->fields->content($family, Arr::except($input, [$key, 'tripId']), $trip, $record?->toArray() ?? []);
        $result = $this->api->call($user, $record ? 'PUT' : 'POST', $record ? $url . '/' . $record->id : $url, $data);

        return $record ? ['ok' => true, $section => $result] : $this->created($result, $key);
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<array-key, mixed>
     */
    private function tripWrite(User $user, string $name, array $input): array
    {
        $id = $this->id($input, 'tripId');
        $base = '/trips/' . $id;
        $this->api->requireWrite($user, Trip::query()->findOrFail($id), $name !== 'trip-update');
        unset($input['tripId']);
        [$method, $path, $data] = match ($name) {
            'trip-update' => ['PUT', $base, $this->fields->trip($input, $this->snapshot($user, $id))],
            'trip-update-sharing' => ['PATCH', $base . '/sharing', $input],
            'trip-update-sections' => ['PATCH', $base . '/sections', array_map(static fn (string $value): bool => $value === 'true', $input)],
            'trip-set-archived' => ['PATCH', $base . '/archive', $input],
            'trip-add-member' => ['POST', $base . '/members', $this->fields->member($input)],
            'trip-update-member' => ['POST', $base . '/members/update', $this->fields->member($input)],
            default => abort(404, 'Unknown trip operation.'),
        };

        $result = $this->api->call($user, $method, $path, $data);
        $result = match ($name) {
            'trip-add-member' => ['user' => Arr::only($result['user'], ['handle'])],
            'trip-update-member' => $result,
            default => $this->withoutAccountDetails($result),
        };

        return ['ok' => true, 'result' => $result];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<array-key, mixed>
     */
    private function tripDetails(User $user, string $name, array $input): array
    {
        $tripId = $this->id($input, 'tripId');
        $base = "/trips/{$tripId}";
        unset($input['tripId']);

        return match ($name) {
            'trip-participant-create' => $this->created($this->api->call($user, 'POST', $base . '/people', [
                'id' => (string) Str::uuid(), 'name' => $input['name'], 'isParticipant' => true,
            ]), 'participantId'),
            'settlement-record' => $this->created($this->api->call($user, 'POST', $base . '/expense-payments', [
                ...$input, 'id' => (string) Str::uuid(),
            ]), 'paymentId'),
            'settlement-void' => $this->voidSettlement($user, $base, $input),
            'trip-update-destinations' => ['ok' => true, ...$this->api->call($user, 'PATCH', $base . '/destinations', [
                'destinations' => array_map($this->fields->destination(...), $input['destinations']),
            ])],
            default => abort(404, 'Unknown trip operation.'),
        };
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<array-key, mixed>
     */
    private function voidSettlement(User $user, string $base, array $input): array
    {
        abort_unless(($input['confirmVoid'] ?? false) === true, 422, 'Confirm voiding the recorded settlement first.');

        return $this->api->call($user, 'DELETE', $base . '/expense-payments/' . $this->id($input, 'paymentId'));
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function task(User $user, string $name, array $input): array
    {
        $task = isset($input['taskId']) ? Task::query()->findOrFail($this->id($input, 'taskId')) : null;
        $list = $task ? TaskList::query()->findOrFail($task->task_list_id)
            : (isset($input['taskListId']) ? TaskList::query()->findOrFail($this->id($input, 'taskListId')) : null);
        $tripId = $this->id($list ? ['tripId' => $list->trip_id] : $input, 'tripId');
        $base = "/trips/{$tripId}/task-lists";
        if ($name === 'task-get') {
            $trip = $this->snapshot($user, $tripId);
            $loadedList = $this->find($trip['taskList'], $list?->id);

            return ['ok' => true, 'task' => $this->find($loadedList['task'], $task?->id)];
        }
        $this->api->requireWrite($user, Trip::query()->findOrFail($tripId));
        if ($name === 'task-list-create-with-tasks') {
            return DB::transaction(function () use ($user, $input, $base): array {
                $new = $this->api->call($user, 'POST', $base, ['title' => $input['title'], 'index' => 0, 'status' => 0]);
                $tasks = [];
                foreach ($input['tasks'] as $index => $taskInput) {
                    $tasks[] = $this->api->call($user, 'POST', $base . '/' . $new['id'] . '/tasks', $this->fields->task($taskInput, index: $index));
                }

                return ['ok' => true, 'taskListId' => $new['id'], 'tasks' => $tasks];
            });
        }
        $listPath = $base . '/' . ($list ? $this->id(['taskListId' => $list->id], 'taskListId') : '');
        $taskPath = $listPath . '/tasks/' . ($task->id ?? '');
        if (str_ends_with($name, '-delete')) {
            $this->confirm($input);

            return $this->api->call($user, 'DELETE', $task ? $taskPath : $listPath);
        }

        return match ($name) {
            'task-list-create' => $this->created($this->api->call($user, 'POST', $base, ['title' => $input['title'], 'index' => 0, 'status' => 0]), 'taskListId'),
            'task-list-update' => ['ok' => true, 'taskList' => $this->api->call($user, 'PUT', $listPath, Arr::only($input, ['title']))],
            'task-create' => $this->created($this->api->call($user, 'POST', $listPath . '/tasks', $this->fields->task($input, index: $list?->tasks()->count() ?? 0)), 'taskId'),
            'task-update' => ['ok' => true, 'task' => $this->api->call($user, 'PUT', $taskPath, $this->fields->task($input, $task?->toArray() ?? []))],
            default => abort(404, 'Unknown task operation.'),
        };
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<array-key, mixed>
     */
    private function comment(User $user, string $name, array $input): array
    {
        $record = isset($input['commentId']) ? Comment::query()->findOrFail($this->id($input, 'commentId')) : null;
        $group = $record ? CommentGroup::query()->findOrFail($record->comment_group_id)
            : (isset($input['commentGroupId']) ? CommentGroup::query()->findOrFail($this->id($input, 'commentGroupId')) : null);
        $tripId = $this->id($group ? ['tripId' => $group->trip_id] : $input, 'tripId');
        if ($name === 'comment-list') {
            $trip = $this->snapshot($user, $tripId);

            return ['ok' => true, 'comments' => $trip['commentGroup']];
        }
        $this->api->requireWrite($user, Trip::query()->findOrFail($tripId));
        $base = "/trips/{$tripId}/comment-groups";
        $target = $base . '/' . ($group ? $this->id(['commentGroupId' => $group->id], 'commentGroupId') : '');
        $comment = $target . '/comments/' . ($record->id ?? '');
        if ($name === 'comment-delete') {
            $this->confirm($input);
        }
        $payload = Arr::only($input, ['content', 'objectType', 'objectId', 'groupId']);
        if ($name === 'comment-add') {
            $payload['objectType'] = array_search($payload['objectType'], ['trip', 'activity', 'accommodation', 'macroplan', 'expense', 'task'], true);
            if (isset($payload['groupId'])) {
                $thread = CommentGroup::query()->where('trip_id', $tripId)->findOrFail($payload['groupId']);
                $object = $thread->object;
                abort_unless($object instanceof CommentGroupObject && $object->object_id === $payload['objectId'] && (int) $object->object_type === $payload['objectType'], 422, 'The thread belongs to a different object.');
            }
        }

        return match ($name) {
            'comment-add' => $this->created($this->api->call($user, 'POST', $base, $payload), 'commentId'),
            'comment-resolve' => $this->api->call($user, 'PATCH', $target . '/status', ['status' => $input['resolved'] ? 1 : 0]),
            'comment-delete' => $this->api->call($user, 'DELETE', $comment),
            'comment-update' => $this->updateComment($user, $comment, $input['content']),
            default => abort(404, 'Unknown comment operation.'),
        };
    }

    /** @return array<array-key, mixed> */
    private function updateComment(User $user, string $path, string $content): array
    {
        $comment = $this->api->call($user, 'PUT', $path, ['content' => $content]);
        $author = $comment['user'] ?? null;

        return [
            ...Arr::only($comment, ['id', 'comment_group_id', 'content', 'created_at_ms', 'updated_at_ms']),
            'user' => is_array($author) ? Arr::only($author, ['handle', 'activated']) : null,
        ];
    }

    /**
     * @return array<array-key, mixed>
     */
    private function snapshot(User $user, string $tripId): array
    {
        return $this->withoutAccountDetails($this->api->call($user, 'GET', '/trips/' . $tripId));
    }

    /**
     * @param  array<array-key, mixed>  $trip
     * @return array<array-key, mixed>
     */
    private function withoutAccountDetails(array $trip): array
    {
        foreach (array_keys($trip['people']) as $index) {
            unset($trip['people'][$index]['userId']);
        }
        foreach (array_keys($trip['tripUser']) as $index) {
            unset($trip['tripUser'][$index]['user']['id'], $trip['tripUser'][$index]['user']['email']);
        }
        foreach ($trip['commentGroup'] as $groupIndex => $group) {
            foreach (array_keys($group['comment']) as $commentIndex) {
                unset($trip['commentGroup'][$groupIndex]['comment'][$commentIndex]['user']['id']);
            }
        }

        return $trip;
    }

    /**
     * @param  array<string, mixed>  $input
     */
    private function id(array $input, string $key): string
    {
        $value = $input[$key] ?? null;
        abort_unless(is_string($value) && preg_match('/^[a-zA-Z0-9_-]{1,40}$/D', $value), 422, "A valid {$key} is required.");

        return $value;
    }

    /**
     * @param  array<string, mixed>  $input
     */
    private function confirm(array $input): void
    {
        abort_unless(($input['confirmDelete'] ?? null) === 'DELETE', 422, 'Confirm deletion with confirmDelete: DELETE.');
    }

    /**
     * @param  array<array-key, mixed>  $rows
     * @return array<string, mixed>
     */
    private function find(array $rows, ?string $id): array
    {
        foreach ($rows as $row) {
            if ($row['id'] === $id) {
                return $row;
            }
        }
        abort(404, 'The item is unavailable in this trip.');
    }

    /**
     * @param  array<array-key, mixed>  $data
     * @return array<string, mixed>
     */
    private function created(array $data, string $field): array
    {
        return ['ok' => true, 'id' => $data['id'], $field => $data['id']];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function disconnect(User $user, array $input): array
    {
        abort_unless(($input['confirmDisconnect'] ?? false) === true, 422, 'Confirm disconnecting Ikuyo first.');
        $token = $user->token();
        abort_unless($token instanceof AccessToken, 401);
        DB::transaction(function () use ($token): void {
            $token->revoke();
            RefreshToken::query()->where('access_token_id', $token->oauth_access_token_id)->update(['revoked' => true]);
        });

        return ['ok' => true];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function place(array $input): array
    {
        $parameters = Validator::make($input, [
            'query' => 'required|string|max:300',
            'country' => 'sometimes|string|size:2|alpha:ascii',
            'limit' => 'sometimes|integer|min:1|max:10',
        ])->validate();
        $key = config('services.maptiler.key');
        abort_unless(filled($key), 503, 'Place search needs a MapTiler key on the Ikuyo server.');
        try {
            $response = Http::acceptJson()->timeout(8)->get(
                'https://api.maptiler.com/geocoding/' . rawurlencode($parameters['query']) . '.json',
                array_filter(['key' => $key, 'country' => isset($parameters['country']) ? strtolower($parameters['country']) : null, 'limit' => $parameters['limit'] ?? 5, 'language' => 'en']),
            );
        } catch (ConnectionException) {
            abort(502, 'Place search is temporarily unavailable.');
        }
        abort_unless($response->successful(), 502, 'Place search is temporarily unavailable.');
        $candidates = [];
        foreach ($response->json('features', []) as $feature) {
            [$longitude, $latitude] = $feature['center'];
            $zoom = isset($feature['bbox']) ? 12 : 15;
            $candidates[] = [
                'id' => $feature['id'], 'name' => $feature['text'], 'canonicalName' => $feature['place_name'],
                'longitude' => $longitude, 'latitude' => $latitude, 'recommendedZoom' => $zoom, 'placeTypes' => $feature['place_type'],
                'place' => ['label' => $feature['place_name'], 'latitude' => $latitude, 'longitude' => $longitude, 'zoom' => $zoom],
            ];
        }

        return ['ok' => true, 'ambiguous' => count($candidates) !== 1, 'candidates' => $candidates];
    }

    /**
     * @param  array<array-key, mixed>  $input
     * @return array<array-key, mixed>
     */
    private static function canonical(array $input): array
    {
        if (! array_is_list($input)) {
            ksort($input);
        }

        return array_map(fn ($value) => is_array($value) ? self::canonical($value) : $value, $input);
    }
}
