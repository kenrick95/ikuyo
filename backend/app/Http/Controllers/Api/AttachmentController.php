<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attachment;
use App\Models\Trip;
use App\Models\User;
use App\Services\AttachmentStorage;
use App\Services\TripAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AttachmentController extends Controller
{
    private const HEADERS = ['Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff'];

    public function __construct(private AttachmentStorage $storage, private TripAccessService $access) {}

    private function role(Trip $trip, User $user): int
    {
        $role = $this->access->role($trip, $user);
        abort_unless($user->email && $user->email_verified && ($role === 0 || $role === 1), 404);

        return $role;
    }

    public function index(Request $request, Trip $trip, string $kind, ?string $parent = null): JsonResponse
    {
        $user = $request->user();
        $owner = $this->role($trip, $user) === 0;
        if ($parent !== null) {
            abort_unless($this->storage->parentExists($trip, $kind, $parent), 404);
            $ids = [$parent];
        } else {
            $ids = $request->validate(['ids' => ['required', 'array', 'max:40'], 'ids.*' => ['required', 'string', 'max:40']])['ids'];
        }
        $files = Attachment::where('trip_id', $trip->id)->where('entity', $kind)->whereIn('parent_id', $ids)
            ->where('removed', false)->has('uploader')->orderBy('created_at_ms')->get();
        if ($parent === null) {
            // Check only comments with files, once even when they have multiple attachments.
            $active = $files->pluck('parent_id')->unique()->filter(fn ($id) => $this->storage->parentExists($trip, $kind, $id));
            $files = $files->whereIn('parent_id', $active, true)->values();
        }

        return response()->json($files->map(fn (Attachment $file) => [
            'id' => $file->id, 'name' => $file->name, 'parentId' => $file->parent_id, 'createdAt' => $file->created_at_ms,
            'canDelete' => $owner || $file->user_id === $user->id,
        ]), 200, self::HEADERS);
    }

    public function store(Request $request, Trip $trip, string $kind, string $parent): JsonResponse
    {
        $user = $request->user();
        $this->role($trip, $user);
        $this->access->ensureContentWritable($trip);
        abort_unless($this->storage->parentExists($trip, $kind, $parent, $user), 404);
        $request->validate(['file' => ['required', 'file', 'max:5120']]);
        /** @var UploadedFile $file */
        $file = $request->file('file');
        abort_unless($this->supported($file), 422, 'Choose a PDF, JPEG or PNG file.');
        $record = $this->storage->store($trip, $user, $kind, $parent, $file);

        return response()->json(['id' => $record->id], 201, self::HEADERS);
    }

    private function supported(UploadedFile $file): bool
    {
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($file->getPathname());
        $extension = strtolower($file->getClientOriginalExtension());
        if ($extension === 'pdf' && $mime === 'application/pdf') {
            $pdf = $file->get();

            return str_starts_with($pdf, '%PDF-') && str_ends_with(rtrim($pdf), '%%EOF');
        }
        $image = @getimagesize($file->getPathname());

        return $image !== false && match ($extension) {
            'jpg', 'jpeg' => $mime === 'image/jpeg' && $image[2] === IMAGETYPE_JPEG,
            'png' => $mime === 'image/png' && $image[2] === IMAGETYPE_PNG,
            default => false,
        };
    }

    private function findFile(Trip $trip, string $id): Attachment
    {
        $file = Attachment::where('trip_id', $trip->id)->where('removed', false)->has('uploader')->findOrFail($id);
        abort_unless($this->storage->parentExists($trip, $file->entity, $file->parent_id), 404);

        return $file;
    }

    public function download(Request $request, Trip $trip, string $attachment): StreamedResponse
    {
        $this->role($trip, $request->user());

        return $this->stream($this->findFile($trip, $attachment));
    }

    private function stream(Attachment $file): StreamedResponse
    {
        $disk = Storage::disk('attachments');
        abort_unless($disk->exists('files/' . $file->storage_key), 404);

        return $disk->download('files/' . $file->storage_key, $file->name, self::HEADERS + [
            'Content-Type' => 'application/octet-stream',
            'Cross-Origin-Resource-Policy' => 'same-origin',
        ]);
    }

    public function destroy(Request $request, Trip $trip, string $attachment): JsonResponse
    {
        $owner = $this->role($trip, $request->user()) === 0;
        $file = $this->findFile($trip, $attachment);
        abort_unless($owner || $file->user_id === $request->user()->id, 403);
        $this->storage->remove($file);

        return response()->json(['ok' => true]);
    }

    public function adminIndex(Request $request): JsonResponse
    {
        $id = $request->validate(['id' => ['sometimes', 'uuid']])['id'] ?? null;
        $page = Attachment::where('removed', false)->when($id, fn ($q) => $q->whereKey($id))
            ->with('uploader')->orderByDesc('created_at_ms')->orderByDesc('id')->cursorPaginate(25);

        return response()->json([
            'data' => array_map(fn (Attachment $file) => [
                'id' => $file->id, 'name' => $file->name, 'tripId' => $file->trip_id,
                'uploader' => $file->uploader?->handle, 'createdAt' => $file->created_at_ms,
            ], $page->items()),
            'nextCursor' => $page->nextCursor()?->encode(),
            'hasMore' => $page->hasMorePages(),
        ], 200, self::HEADERS);
    }

    public function adminDownload(string $attachment): StreamedResponse
    {
        $file = Attachment::where('removed', false)->findOrFail($attachment);

        return $this->stream($this->findFile(Trip::findOrFail($file->trip_id), $attachment));
    }

    public function adminDestroy(string $attachment): JsonResponse
    {
        $this->storage->remove(Attachment::where('removed', false)->lockForUpdate()->findOrFail($attachment));

        return response()->json(['ok' => true]);
    }
}
