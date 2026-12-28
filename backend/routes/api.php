<?php

use App\Http\Controllers\Api\AdminController;
use App\Http\Controllers\Api\AttachmentController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CommentController;
use App\Http\Controllers\Api\ContentController;
use App\Http\Controllers\Api\ExpenseLedgerController;
use App\Http\Controllers\Api\GoogleAuthController;
use App\Http\Controllers\Api\InboxController;
use App\Http\Controllers\Api\McpConnectionController;
use App\Http\Controllers\Api\MetadataController;
use App\Http\Controllers\Api\PasskeyController;
use App\Http\Controllers\Api\SyncController;
use App\Http\Controllers\Api\TaskController;
use App\Http\Controllers\Api\TripController;
use App\Http\Controllers\Api\TripPeopleController;
use App\Http\Controllers\Api\UserController;
use App\Http\Middleware\SerializePasskeySignIn;
use Illuminate\Support\Facades\Route;

// The `/api` prefix is applied by bootstrap/app.php.
Route::middleware('web')->get('/csrf-token', fn () => response()->json([
    'token' => csrf_token(),
]));

Route::middleware(['web', 'throttle:60,1', 'auth.lifecycle'])->prefix('auth')->group(function (): void {
    Route::get('/me', [AuthController::class, 'me']);
    Route::get('/google', [GoogleAuthController::class, 'configuration']);
    Route::post('/google', [GoogleAuthController::class, 'start']);
    Route::get('/google/callback', [GoogleAuthController::class, 'callback']);
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/register', [AuthController::class, 'register']);
    // Check whether an email is known and whether it needs a password before
    // showing the login form (avoids confusing legacy users with a password field
    // when they never set one). Generic for unknown emails to avoid enumeration.
    Route::post('/lookup', [AuthController::class, 'lookup']);
    Route::post('/guest', [AuthController::class, 'guest']);
    Route::post('/logout', [AuthController::class, 'logout'])->middleware('auth');
    Route::post('/upgrade', [AuthController::class, 'upgrade'])->middleware('auth');
    Route::post('/forgot', [AuthController::class, 'forgot']);
    Route::post('/reset', [AuthController::class, 'reset']);
    Route::post('/send-email-verification', [AuthController::class, 'sendEmailVerification'])->middleware('auth');
    Route::post('/confirm-email', [AuthController::class, 'confirmEmail']);
    Route::post('/change-email', [AuthController::class, 'changeEmail'])->middleware('auth');
});

Route::middleware(['web', 'throttle:60,1'])->prefix('auth')->group(function (): void {
    Route::post('/passkeys/login/options', [PasskeyController::class, 'loginOptions'])->block();
    Route::post('/passkeys/login', [PasskeyController::class, 'login'])->middleware(SerializePasskeySignIn::class)->block();
    Route::middleware('auth:web')->prefix('passkeys')->group(function (): void {
        Route::get('/', [PasskeyController::class, 'index']);
        Route::post('/registration/options', [PasskeyController::class, 'registrationOptions'])->block();
        Route::post('/registration', [PasskeyController::class, 'register'])->block();
        Route::patch('/{id}', [PasskeyController::class, 'rename'])->whereNumber('id')->middleware('auth.lifecycle');
        Route::delete('/{id}', [PasskeyController::class, 'destroy'])->whereNumber('id')->middleware('auth.lifecycle');
    });
});

Route::middleware(['web', 'trip.lifecycle', 'admin.audit'])->group(function (): void {
    Route::middleware(['auth', 'admin'])->prefix('admin')->group(function (): void {
        Route::get('/attachments', [AttachmentController::class, 'adminIndex']);
        Route::post('/attachments/{attachment}/download', [AttachmentController::class, 'adminDownload'])->whereUuid('attachment')->middleware('throttle:attachment-download');
        Route::delete('/attachments/{attachment}', [AttachmentController::class, 'adminDestroy'])->whereUuid('attachment');
        Route::get('/audit-events', [AdminController::class, 'auditEvents']);
        Route::get('/users', [AdminController::class, 'users']);
        Route::get('/users/{user}', [AdminController::class, 'user']);
        Route::get('/users/{user}/trips', [AdminController::class, 'trips']);
        Route::delete('/users/{user}', [AdminController::class, 'deleteUser']);
        Route::post('/users/{user}/restore', [AdminController::class, 'restoreUser']);
        Route::get('/trips/{trip}/content', [AdminController::class, 'content']);
        Route::get('/trips/{trip}', [AdminController::class, 'trip']);
        Route::delete('/trips/{trip}', [AdminController::class, 'deleteTrip']);
        Route::post('/trips/{trip}/restore', [AdminController::class, 'restoreTrip']);
        Route::delete('/trips/{trip}/content/{entity}/{entityId}', [AdminController::class, 'deleteContent']);
        Route::post('/trips/{trip}/content/{entity}/{entityId}/restore', [AdminController::class, 'restoreContent']);
    });
    Route::middleware('auth')->prefix('trips/{trip}/attachments')->group(function (): void {
        $kinds = ['activities', 'accommodations', 'macroplans', 'tasks', 'comments'];
        Route::get('/comments', [AttachmentController::class, 'index'])->defaults('kind', 'comments');
        Route::get('/{kind}/{parent}', [AttachmentController::class, 'index'])->whereIn('kind', $kinds);
        Route::post('/{kind}/{parent}', [AttachmentController::class, 'store'])->whereIn('kind', $kinds)->middleware('throttle:attachment-upload');
        Route::post('/{attachment}/download', [AttachmentController::class, 'download'])->whereUuid('attachment')->middleware('throttle:attachment-download');
        Route::delete('/{attachment}', [AttachmentController::class, 'destroy'])->whereUuid('attachment');
    });
    Route::get('/trips/public', [TripController::class, 'publicIndex']);
    Route::get('/metadata/trips/{trip}', [MetadataController::class, 'trip'])->middleware('throttle:120,1');
    Route::get('/sync', SyncController::class)->middleware('throttle:120,1');
    Route::middleware('auth')->group(function (): void {
        Route::get('/inbox', [InboxController::class, 'index']);
        Route::patch('/inbox/task-reminders/{task}/dismiss', [InboxController::class, 'dismissTaskReminder']);
        Route::delete('/inbox/task-reminder-dismissals/{dismissal}', [InboxController::class, 'undoDismissal'])->whereNumber('dismissal');
    });
    Route::get('/trips', [TripController::class, 'index'])->middleware('auth');
    Route::get('/trips/{trip}', [TripController::class, 'show'])
        ->middleware('trip.access:view');
    Route::post('/activities/{activity}/drag-end', [ContentController::class, 'activityDragEndById'])
        ->middleware('auth');
    Route::post('/activities/{activity}/duplicate', [ContentController::class, 'activityDuplicateById'])
        ->middleware('auth');
    Route::put('/activities/{activity}', [ContentController::class, 'activityUpdate'])
        ->middleware('auth');
    Route::delete('/activities/{activity}', [ContentController::class, 'activityDestroy'])
        ->middleware('auth');
    Route::put('/{entity}/{entityId}', [ContentController::class, 'byIdUpdate'])
        ->whereIn('entity', ['activities', 'accommodations', 'macroplans', 'expenses'])
        ->middleware('auth');
    Route::delete('/{entity}/{entityId}', [ContentController::class, 'byIdDestroy'])
        ->whereIn('entity', ['activities', 'accommodations', 'macroplans', 'expenses'])
        ->middleware('auth');

    Route::post('/trips', [TripController::class, 'store'])->middleware('auth');
    Route::delete('/trips/{trip}', [TripController::class, 'destroy'])
        ->middleware(['auth', 'trip.access:manage']);

    Route::put('/trips/{trip}', [TripController::class, 'update'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::patch('/trips/{trip}/destinations', [TripController::class, 'updateDestinations'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::post('/trips/{trip}/duplicate', [TripController::class, 'duplicate'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::patch('/trips/{trip}/archive', [TripController::class, 'archive'])
        ->middleware(['auth', 'trip.access:manage']);
    Route::patch('/trips/{trip}/sharing', [TripController::class, 'sharing'])
        ->middleware(['auth', 'trip.access:manage']);
    Route::patch('/trips/{trip}/sections', [TripController::class, 'sections'])
        ->middleware(['auth', 'trip.access:manage', 'trip.writable']);

    Route::get('/trips/{trip}/expense-history', [ExpenseLedgerController::class, 'history'])->middleware('trip.access:view');
    Route::patch('/trips/{trip}/people/{person}', [TripPeopleController::class, 'update'])->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::post('/trips/{trip}/people/lookup', [TripPeopleController::class, 'lookup'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable', 'throttle:20,1']);
    Route::post('/trips/{trip}/people', [TripPeopleController::class, 'store'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::post('/trips/{trip}/expense-payments', [ExpenseLedgerController::class, 'storePayment'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::delete('/trips/{trip}/expense-payments/{payment}', [ExpenseLedgerController::class, 'voidPayment'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::get('/trips/{trip}/{entity}', [ContentController::class, 'index'])
        ->whereIn('entity', ['activities', 'accommodations', 'macroplans', 'expenses'])
        ->middleware('trip.access:view');
    Route::patch('/trips/{trip}/activities/batch', [ContentController::class, 'activityBatchUpdate'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::post('/trips/{trip}/{entity}', [ContentController::class, 'store'])
        ->whereIn('entity', ['activities', 'accommodations', 'macroplans', 'expenses'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::put('/trips/{trip}/{entity}/{entityId}', [ContentController::class, 'update'])
        ->whereIn('entity', ['activities', 'accommodations', 'macroplans', 'expenses'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::delete('/trips/{trip}/{entity}/{entityId}', [ContentController::class, 'destroy'])
        ->whereIn('entity', ['activities', 'accommodations', 'macroplans', 'expenses'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::post('/trips/{trip}/activities/{activity}/drag-end', [ContentController::class, 'activityDragEnd'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::post('/trips/{trip}/activities/{activity}/duplicate', [ContentController::class, 'activityDuplicate'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);

    Route::post('/task-lists/{taskList}/tasks', [TaskController::class, 'storeTaskById'])
        ->middleware('auth');
    Route::put('/task-lists/{taskList}', [TaskController::class, 'updateListById'])
        ->middleware('auth');
    Route::patch('/tasks/{task}/index', [TaskController::class, 'reorderById'])
        ->middleware('auth');
    Route::post('/tasks/{task}/move', [TaskController::class, 'moveById'])
        ->middleware('auth');
    Route::put('/tasks/{task}', [TaskController::class, 'updateById'])
        ->middleware('auth');
    Route::delete('/tasks/{task}', [TaskController::class, 'destroyById'])
        ->middleware('auth');
    Route::delete('/task-lists/{taskList}', [TaskController::class, 'destroyListById'])
        ->middleware('auth');

    Route::post('/trips/{trip}/task-lists', [TaskController::class, 'storeList'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::put('/trips/{trip}/task-lists/{taskList}', [TaskController::class, 'updateList'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::delete('/trips/{trip}/task-lists/{taskList}', [TaskController::class, 'destroyList'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::post('/trips/{trip}/task-lists/{taskList}/tasks', [TaskController::class, 'storeTask'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::put('/trips/{trip}/task-lists/{taskList}/tasks/{task}', [TaskController::class, 'updateTask'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::delete('/trips/{trip}/task-lists/{taskList}/tasks/{task}', [TaskController::class, 'destroyTask'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::patch('/trips/{trip}/tasks/reorder', [TaskController::class, 'reorderTasks'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::patch('/trips/{trip}/task-lists/reorder', [TaskController::class, 'reorderLists'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::post('/trips/{trip}/tasks/{task}/move', [TaskController::class, 'moveTask'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);

    Route::patch('/comment-groups/{group}/status', [CommentController::class, 'updateStatusById'])
        ->middleware('auth');
    Route::put('/comments/{comment}', [CommentController::class, 'updateById'])
        ->middleware('auth');
    Route::delete('/comments/{comment}', [CommentController::class, 'destroyById'])
        ->middleware('auth');

    Route::post('/trips/{trip}/comment-groups', [CommentController::class, 'store'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::patch('/trips/{trip}/comment-groups/{group}/status', [CommentController::class, 'updateStatus'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::put('/trips/{trip}/comment-groups/{group}/comments/{comment}', [CommentController::class, 'update'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);
    Route::delete('/trips/{trip}/comment-groups/{group}/comments/{comment}', [CommentController::class, 'destroy'])
        ->middleware(['auth', 'trip.access:edit', 'trip.writable']);

    Route::get('/users/me', [UserController::class, 'me'])->middleware('auth');
    Route::get('/users/me/mcp-connections', [McpConnectionController::class, 'index'])->middleware('auth:web');
    Route::delete('/users/me/mcp-connections/{clientId}', [McpConnectionController::class, 'destroy'])
        ->whereUuid('clientId')->middleware('auth:web');
    Route::delete('/users/me', [UserController::class, 'destroy'])->middleware('auth');
    Route::post('/users/check-email', [UserController::class, 'checkEmail']);
    Route::put('/users/me/preferences', [UserController::class, 'updatePreferences'])->middleware('auth');
    Route::patch('/users/me', [UserController::class, 'update'])->middleware('auth');
    Route::post('/trips/{trip}/members', [UserController::class, 'addMember'])
        ->middleware(['auth', 'trip.access:manage']);
    Route::patch('/trips/{trip}/members/{member}', [UserController::class, 'updateMember'])
        ->middleware(['auth', 'trip.access:manage']);
    Route::post('/trips/{trip}/members/update', [UserController::class, 'updateMemberByIdentity'])
        ->middleware(['auth', 'trip.access:manage']);
    Route::delete('/members/{member}', [UserController::class, 'removeMemberById'])
        ->middleware('auth');
    Route::delete('/trips/{trip}/members/{member}', [UserController::class, 'removeMember'])
        ->middleware(['auth', 'trip.access:manage']);
});
