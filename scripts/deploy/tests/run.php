<?php

declare(strict_types=1);

$root = dirname(__DIR__, 3);
$passed = 0;
$failed = 0;
function check(bool $condition, string $message): void {
    if (!$condition) { throw new RuntimeException($message); }
}
function test(string $name, Closure $test): void {
    global $passed, $failed;
    try { $test(); echo "PASS $name\n"; $passed++; }
    catch (Throwable $error) { echo "FAIL $name: {$error->getMessage()}\n"; $failed++; }
}
function removeFixture(string $path): void {
    if (is_link($path) || is_file($path)) { unlink($path); return; }
    foreach (glob($path . '/*') ?: [] as $child) { removeFixture($child); }
    foreach (glob($path . '/.[!.]*') ?: [] as $child) { removeFixture($child); }
    rmdir($path);
}
function fixture(): string {
    $path = sys_get_temp_dir() . '/ikuyo-test-' . bin2hex(random_bytes(8));
    mkdir($path, 0700);
    return $path;
}
function execute(array $args, ?string $cwd = null, ?array $env = null, ?Closure $during = null): array {
    $out = tmpfile(); $err = tmpfile();
    $process = proc_open($args, [0 => ['file', '/dev/null', 'r'], 1 => $out, 2 => $err], $pipes, $cwd, $env);
    try { if ($during) { $during($process); } }
    finally { $status = proc_close($process); }
    rewind($out); rewind($err);
    $result = ['status' => $status, 'stdout' => stream_get_contents($out), 'stderr' => stream_get_contents($err)];
    fclose($out); fclose($err);
    return $result;
}
function deploy(array $settings = [], ?Closure $during = null, bool $checkOnly = false): array {
    global $root;
    $work = fixture();
    try {
        mkdir("$work/bin");
        foreach (['ssh', 'rsync', 'gh', 'curl', 'sleep'] as $tool) {
            copy(__DIR__ . '/transport.php', "$work/bin/$tool"); chmod("$work/bin/$tool", 0700);
        }
        $migrations = $work . ($checkOnly ? '/backend' : '/dist/backend') . '/database/migrations';
        mkdir($migrations, 0700, true);
        file_put_contents("$migrations/2026_01_01_000001_create_trips.php", '<?php');
        file_put_contents("$work/.gitignore", ".env\n");
        $env = array_merge(getenv(), ['PATH' => "$work/bin:" . getenv('PATH'),
            'DEPLOY_HOST' => 'example.invalid', 'DEPLOY_PORT' => '22', 'DEPLOY_USER' => 'deploy',
            'DEPLOY_TARGET' => '/srv/ikuyo with space', 'DEPLOY_HEALTH_URL' => 'https://example.invalid/api/trips/public',
            'GITHUB_SHA' => 'abc123', 'GITHUB_REPOSITORY' => 'owner/ikuyo', 'DEPLOY_SSH_KEY' => 'TEST KEY',
            'GITHUB_SERVER_URL' => 'https://github.com', 'GITHUB_RUN_ID' => '456',
            'TEST_LOG' => "$work/calls", 'TEST_COUNTER' => "$work/counter", 'GITHUB_STEP_SUMMARY' => "$work/summary",
            'GITHUB_OUTPUT' => "$work/output",
            'ALLOW_MIGRATIONS' => 'false', 'PENDING' => 'false', 'BLOCKED' => 'false', 'FAIL_AT' => '',
            'MAINTENANCE_DRIVER' => 'file', 'QUEUE_DRIVER' => 'sync', 'BLOCK_AT' => '',
            'TEST_ACTIVE' => "$work/active", 'TEST_RELEASE' => "$work/release"], $settings);
        $command = [PHP_BINARY, "$root/scripts/deploy/deploy.php"];
        if ($checkOnly) { $command[] = '--check'; }
        $result = execute($command, $work, $env,
            $during ? fn ($process) => $during($process, $work) : null);
        $result['calls'] = is_file("$work/calls") ? array_map(fn ($line) => json_decode($line, true, 512, JSON_THROW_ON_ERROR), file("$work/calls", FILE_IGNORE_NEW_LINES)) : [];
        $result['summary'] = is_file("$work/summary") ? file_get_contents("$work/summary") : '';
        $result['output'] = is_file("$work/output") ? file_get_contents("$work/output") : '';
        return $result;
    } finally { removeFixture($work); }
}
function position(array $calls, string $text): int {
    foreach ($calls as $i => $call) { if (str_contains($call['command'], $text)) { return $i; } }
    return -1;
}
function healthy(array $result): void { check($result['status'] === 0, $result['stderr']); }

foreach (['https://example.invalid/not-api/trips/public', 'https://example.invalid/api/trips/public?x=1',
    'http://example.invalid/api/trips/public'] as $invalidUrl) {
    test('reject health URL before SSH: ' . $invalidUrl, function () use ($invalidUrl) {
        $r = deploy(['DEPLOY_HEALTH_URL' => $invalidUrl]);
        check($r['status'] !== 0 && $r['calls'] === [], 'Invalid URL reached production');
    });
}
test('health URL supports API at a nested deployment path', function () {
    healthy(deploy(['DEPLOY_HEALTH_URL' => 'https://example.invalid/ikuyo/api/trips/public']));
});

foreach (['rsync', '/artisan migrate'] as $phase) {
    foreach ([SIGTERM, SIGINT] as $signal) {
        test("cancellation waits for $phase child ($signal)", function () use ($phase, $signal) {
            $r = deploy(['PENDING' => 'true', 'ALLOW_MIGRATIONS' => 'true', 'BLOCK_AT' => $phase],
                function ($process, $work) use ($signal) {
                    $deadline = microtime(true) + 5;
                    while (!is_file("$work/active") && microtime(true) < $deadline) { usleep(10000); }
                    try {
                        check(is_file("$work/active"), 'Child did not start');
                        check(proc_terminate($process, $signal), 'Cannot signal controller');
                        usleep(100000);
                        check(proc_get_status($process)['running'], 'Controller exited with an active child');
                        $calls = array_map(fn ($line) => json_decode($line, true), file("$work/calls", FILE_IGNORE_NEW_LINES));
                        check(position($calls, 'rmdir --') < 0, 'Released lock with active child');
                        check(count(array_filter($calls, fn ($call) => str_contains($call['command'], '/artisan down'))) === 1,
                            'Maintenance recovery overlapped active child');
                    } finally { touch("$work/release"); }
                });
            check($r['status'] === 128 + $signal, 'Unexpected cancellation exit status: ' . $r['stderr']);
            $finished = array_search('finished', array_column($r['calls'], 'name'), true);
            check($finished !== false && position($r['calls'], 'rmdir --') > $finished, 'Unlock did not wait for child exit');
            check(position(array_slice($r['calls'], $finished + 1), '/artisan down') >= 0, 'Missing maintenance recovery');
            check(position($r['calls'], 'rm --') < 0, 'Cancellation removed recovery marker');
            check(position($r['calls'], 'state=failure') > $finished, 'Missing failure status after cancellation');
        });
    }
}

test('automatic upload without maintenance or migration', function () {
    $r = deploy(); healthy($r);
    check(position($r['calls'], '--protect-args') >= 0, 'Missing upload');
    check(position($r['calls'], '/artisan down') < 0 && position($r['calls'], '/artisan migrate') < 0, 'Unexpected downtime or migration');
    $calls = $r['calls'];
    $create = position($calls, 'POST repos/owner/ikuyo/deployments ');
    $started = position($calls, 'state=in_progress');
    $success = position($calls, 'state=success');
    check($create > position($calls, 'php /dev/stdin') && $create < $started
        && $started < position($calls, 'touch --'), 'Deployment recorded at the wrong time');
    foreach (['ref=abc123', 'environment=production', 'auto_merge=false', 'required_contexts[]'] as $field) {
        check(in_array($field, $calls[$create]['args'], true), 'Missing deployment field: ' . $field);
    }
    check($success > position($calls, 'rm --'), 'Success recorded before health check and marker removal');
    check(in_array('log_url=https://github.com/owner/ikuyo/actions/runs/456', $calls[$success]['args'], true),
        'Missing workflow run URL');
});
foreach ([
    'automatic low risk' => [[], true, false],
    'pending migrations' => [['PENDING' => 'true'], false, true],
    'incomplete deployment' => [['BLOCKED' => 'true'], false, true],
    'authorized migrations' => [['PENDING' => 'true', 'ALLOW_MIGRATIONS' => 'true'], true, false],
    'authorized recovery' => [['BLOCKED' => 'true', 'ALLOW_MIGRATIONS' => 'true'], true, false],
    'stale manual run' => [['LATEST_SHA' => 'newer', 'ALLOW_MIGRATIONS' => 'true'], false, false],
] as $case => [$settings, $ready, $manual]) {
    test("before tests: $case", function () use ($settings, $ready, $manual) {
        $r = deploy($settings, checkOnly: true);
        check($r['status'] === ($manual ? 1 : 0), 'Incorrect preflight exit status');
        check(str_contains($r['stdout'], '::error title=Manual deployment required::') === $manual,
            'Incorrect manual deployment annotation');
        check($r['output'] === ($ready ? "ready=true\n" : ''), 'Incorrect test gate output');
        check(str_contains($r['summary'], 'Manual deployment required') === $manual, 'Incorrect manual gate summary');
        check(position($r['calls'], 'rmdir --') >= 0, 'Preflight did not release the lock');
        check(position($r['calls'], 'POST repos/owner/ikuyo/deployments') < 0, 'Preflight recorded a deployment');
        foreach (['--protect-args', '/artisan ', 'touch --'] as $mutation) {
            check(position($r['calls'], $mutation) < 0, 'Preflight changed production');
        }
    });
}
test('failed production check does not start tests', function () {
    $r = deploy(['FAIL_AT' => 'state'], checkOnly: true);
    check($r['status'] !== 0 && $r['output'] === '', 'Failed state check allowed tests');
});
foreach ([['PENDING' => 'true'], ['BLOCKED' => 'true']] as $state) {
    test('later merges preserve gate ' . json_encode($state), function () use ($state) {
        $r = deploy($state);
        check($r['status'] === 1 && str_contains($r['stdout'], '::error title=Manual deployment required::'),
            'Final production check did not fail with a manual deployment annotation');
        check(str_contains($r['summary'], 'Manual deployment required'), 'Missing manual summary');
        check(position($r['calls'], '--protect-args') < 0 && position($r['calls'], '/artisan down') < 0, 'Changed production before authorization');
        check(position($r['calls'], 'POST repos/owner/ikuyo/deployments') < 0, 'Blocked run recorded a deployment');
    });
}
test('manual migration order and direct PHP calls', function () {
    $r = deploy(['PENDING' => 'true', 'ALLOW_MIGRATIONS' => 'true']); healthy($r);
    $calls = $r['calls'];
    $down = position($calls, '/artisan down'); $upload = position($calls, '--protect-args');
    $migrate = position($calls, '/artisan migrate --force'); $up = position($calls, '/artisan up');
    check($down >= 0 && $down < $upload && $upload < $migrate && $migrate < $up, 'Incorrect deployment order');
    check(position($calls, 'state=in_progress') >= 0 && position($calls, 'state=in_progress') < $down,
        'Migration deployment started before recording its status');
    check(str_contains($calls[$down + 1]['stdin'], "header('Content-Type: application/json')"), 'Missing standalone maintenance handler');
    foreach ($calls as $call) {
        if ($call['name'] === 'ssh') {
            check(!str_contains($call['command'], 'bash') && !str_contains($call['command'], 'python'), 'Unexpected interpreter on host');
        }
    }
});
test('manual recovery with no pending migrations', function () {
    $r = deploy(['BLOCKED' => 'true', 'ALLOW_MIGRATIONS' => 'true']); healthy($r);
    check(position($r['calls'], '/artisan up') >= 0, 'Recovery did not reopen');
});
test('stale builds skip upload', function () {
    $r = deploy(['LATEST_SHA' => 'newer', 'ALLOW_MIGRATIONS' => 'true']); healthy($r);
    check(position($r['calls'], '--protect-args') < 0, 'Stale build uploaded');
    check(position($r['calls'], 'POST repos/owner/ikuyo/deployments') < 0, 'Stale build recorded a deployment');
});
foreach (['state', 'lock'] as $failure) {
    test("preflight $failure failure leaves production untouched", function () use ($failure) {
        $r = deploy(['FAIL_AT' => $failure]);
        check($r['status'] !== 0, 'Failure was ignored');
        check(position($r['calls'], '--protect-args') < 0 && position($r['calls'], '/artisan down') < 0, 'Changed production');
    });
}
foreach (['upload', 'migrate', 'verify', 'remaining', 'health', 'html'] as $failure) {
    test("manual $failure failure preserves recovery state", function () use ($failure) {
        $r = deploy(['FAIL_AT' => $failure, 'PENDING' => 'true', 'ALLOW_MIGRATIONS' => 'true']);
        check($r['status'] !== 0, 'Failure was ignored');
        check(position($r['calls'], 'rm -- /srv/ikuyo with space/backend/storage/framework/ikuyo-deploy-incomplete') < 0, 'Recovery marker removed');
        check(str_contains($r['stderr'], 'Maintenance remains enabled'), 'Maintenance not retained');
        check(position($r['calls'], 'state=failure') >= 0 && position($r['calls'], 'state=success') < 0,
            'Failed deployment status is incorrect');
        $up = position($r['calls'], '/artisan up');
        if (in_array($failure, ['health', 'html'], true)) {
            check($up >= 0 && position(array_slice($r['calls'], $up + 1), '/artisan down') >= 0, 'Failed to restore maintenance');
        } else { check($up < 0, 'Reopened failed deploy'); }
    });
}
test('automatic upload failure retains marker', function () {
    $r = deploy(['FAIL_AT' => 'upload']);
    check($r['status'] !== 0 && position($r['calls'], 'touch --') >= 0 && position($r['calls'], 'rm --') < 0, 'Missing recovery marker');
});
test('runtime files preserved by rsync', function () {
    $r = deploy(); healthy($r); $upload = $r['calls'][position($r['calls'], '--protect-args')]['command'];
    foreach (['.*', '/backend/.env', '/backend/storage/', '/backend/bootstrap/cache/*.php', '/backend/database/*.sqlite*', '/.ikuyo-deploy-lock/'] as $exclude) {
        check(str_contains($upload, '--exclude=' . $exclude), 'Missing exclusion ' . $exclude);
    }
    check(!str_contains($upload, '--delete'), 'Unexpected deletion');
});
foreach ([['MAINTENANCE_DRIVER' => 'cache'], ['QUEUE_DRIVER' => 'database']] as $setting) {
    test('unsupported driver fails before down ' . json_encode($setting), function () use ($setting) {
        $r = deploy($setting + ['PENDING' => 'true', 'ALLOW_MIGRATIONS' => 'true']);
        check($r['status'] !== 0 && position($r['calls'], '/artisan down') < 0, 'Unsafe maintenance setup');
        check(position($r['calls'], 'POST repos/owner/ikuyo/deployments') < 0, 'Invalid configuration recorded a deployment');
    });
}
test('GitHub deployment creation failure stops before changing production', function () {
    $r = deploy(['FAIL_AT' => 'deployment-create', 'PENDING' => 'true', 'ALLOW_MIGRATIONS' => 'true']);
    check($r['status'] !== 0 && position($r['calls'], '/artisan down') < 0
        && position($r['calls'], 'touch --') < 0 && position($r['calls'], 'rmdir --') >= 0,
        'Failed deployment creation changed production or left it locked');
});
test('GitHub terminal status failure reports an error after completing production cleanup', function () {
    $r = deploy(['FAIL_AT' => 'deployment-status', 'PENDING' => 'true', 'ALLOW_MIGRATIONS' => 'true']);
    check($r['status'] !== 0 && str_contains($r['stderr'], 'Could not update GitHub deployment status'),
        'Missing status reporting error');
    check(position($r['calls'], 'rm --') >= 0 && position($r['calls'], 'rmdir --') > position($r['calls'], 'rm --'),
        'Status reporting failure prevented production cleanup');
    check(count(array_filter($r['calls'], fn ($call) => str_contains($call['command'], '/artisan down'))) === 1,
        'Status reporting failure put production back in maintenance');
});

function helper(string $command, ?string $argument = null, ?string $cwd = null): array {
    global $root;
    $args = [PHP_BINARY, "$root/scripts/deploy/runner.php", $command];
    if ($argument !== null) { $args[] = $argument; }
    return execute($args, $cwd ?? $root);
}
test('manifest contains all migrations in order and rejects empty build', function () {
    $work = fixture();
    try {
        check(helper('manifest', cwd: $work)['status'] !== 0, 'Empty build accepted');
        mkdir("$work/dist/backend/database/migrations", 0700, true);
        foreach (['new.php', 'old.php', 'README.md'] as $name) { touch("$work/dist/backend/database/migrations/$name"); }
        $r = helper('manifest', cwd: $work); healthy($r);
        check(json_decode(base64_decode(trim($r['stdout'])), true) === ['new', 'old'], 'Wrong manifest');
    } finally { removeFixture($work); }
});
test('malformed migration state fails closed', function () {
    foreach (['bad JSON', '{}', '{"pending":[],"blocked":"false"}', '{"pending":[42],"blocked":false}', '{"pending":{},"blocked":false}'] as $state) {
        foreach (['gate', 'verify'] as $command) { check(helper($command, $state)['status'] !== 0, 'Invalid state accepted'); }
    }
});
test('gate reflects pending migrations and recovery state', function () {
    foreach ([[[], false, 'false'], [['new'], false, 'true'], [[], true, 'true']] as [$pending, $blocked, $expected]) {
        $state = json_encode(compact('pending', 'blocked')); $r = helper('gate', $state); healthy($r);
        check(trim($r['stdout']) === $expected, 'Incorrect gate');
        check((helper('verify', $state)['status'] === 0) === ($pending === []), 'Incorrect verification');
    }
});
test('health requires public trips JSON', function () {
    $work = fixture();
    try {
        foreach (['{"data":[]}' => true, '{"data":{}}' => false, '{"message":"down"}' => false, '[]' => false, '<html>SPA</html>' => false] as $data => $valid) {
            file_put_contents("$work/response", $data);
            check((helper('health', "$work/response")['status'] === 0) === $valid, 'Incorrect health result');
        }
    } finally { removeFixture($work); }
});
test('maintenance blocks JSON before framework loads', function () {
    $work = fixture();
    try {
        copy(dirname(__DIR__) . '/maintenance.php', "$work/maintenance.php"); touch("$work/down");
        $r = execute([PHP_BINARY, "$work/maintenance.php"], env: array_merge(getenv(), ['HTTP_ACCEPT' => 'application/json'])); healthy($r);
        check(str_contains(json_decode($r['stdout'], true)['message'], 'being updated'), 'Maintenance bypassed');
    } finally { removeFixture($work); }
});

require __DIR__ . "/state.php";

echo "$passed passed; $failed failed\n";
exit($failed ? 1 : 0);
