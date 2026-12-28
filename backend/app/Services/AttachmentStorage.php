<?php

namespace App\Services;

use App\Enums\CommentObjectType;
use App\Models\Attachment;
use App\Models\Comment;
use App\Models\CommentGroupObject;
use App\Models\Task;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

class AttachmentStorage
{
    public function parentExists(Trip $trip, string $entity, string $id, ?User $author = null): bool
    {
        if ($entity === 'comments') {
            $comment = Comment::whereKey($id)->whereHas('commentGroup', fn ($q) => $q->where('trip_id', $trip->id))->first();
            if (! $comment || ($author && $comment->user_id !== $author->id)) {
                return false;
            }
            $target = CommentGroupObject::where('comment_group_id', $comment->comment_group_id)->first();
            $type = $target ? CommentObjectType::tryFrom((int) $target->object_type) : null;

            return $target && $type && $this->parentExists($trip, $type->entityName(), $target->object_id);
        }

        return match ($entity) {
            'trips' => $trip->id === $id,
            'activities' => $trip->activities()->whereKey($id)->exists(),
            'accommodations' => $trip->accommodations()->whereKey($id)->exists(),
            'macroplans' => $trip->macroPlans()->whereKey($id)->exists(),
            'expenses' => $trip->expenses()->whereKey($id)->exists(),
            'tasks' => Task::whereKey($id)->whereHas('taskList', fn ($q) => $q->where('trip_id', $trip->id))->exists(),
            default => false,
        };
    }

    public function store(Trip $trip, User $user, string $entity, string $parent, UploadedFile $file): Attachment
    {
        $size = (int) $file->getSize();
        // The lifecycle middleware already holds the actor and trip locks.
        $files = Attachment::where('trip_id', $trip->id);
        abort_if((clone $files)->sum('size') + $size > 25 * 1024 * 1024, 422, 'This trip has a 25 MiB attachment limit.');
        abort_if($files->where('entity', $entity)->where('parent_id', $parent)->count() >= 3, 422, 'This item already has three files.');
        abort_if(Attachment::where('user_id', $user->id)->sum('size') + $size > 100 * 1024 * 1024, 422, 'Your attachments have a 100 MiB limit.');

        $limit = (int) config('filesystems.disks.attachments.limit_mib') * 1024 * 1024;
        abort_unless($limit >= $size && DB::table('attachment_storage')->where('id', 1)
            ->where('bytes', '<=', $limit - $size)->increment('bytes', $size) === 1, 507, 'Attachment storage is full.');

        $stem = pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME);
        $stem = trim((string) preg_replace('/[^\pL\pM\pN _()-]/u', '_', $stem));
        $record = Attachment::create([
            'id' => (string) Str::uuid(), 'storage_key' => (string) Str::uuid(),
            'trip_id' => $trip->id, 'user_id' => $user->id,
            'entity' => $entity, 'parent_id' => $parent, 'size' => $size,
            'name' => mb_substr($stem ?: 'attachment', 0, 150) . '.' . strtolower($file->getClientOriginalExtension()),
            'created_at_ms' => now()->getTimestampMs(),
        ]);
        $stored = Storage::disk('attachments')->putFileAs('files', $file, $record->storage_key, 'private');
        abort_if($stored === false, 503, 'Unable to save the attachment.');

        return $record;
    }

    public function remove(Attachment $file): void
    {
        $file->update(['removed' => true]);
        DB::afterCommit(fn () => $this->purge($file->id));
    }

    private function purge(string $id): void
    {
        try {
            DB::transaction(function () use ($id): void {
                $file = Attachment::where('removed', true)->lockForUpdate()->find($id);
                if ($file) {
                    if (! Storage::disk('attachments')->delete('files/' . $file->storage_key)) {
                        throw new \RuntimeException('Unable to remove attachment.');
                    }
                    DB::table('attachment_storage')->where('id', 1)->decrement('bytes', $file->size);
                    $file->delete();
                }
            });
        } catch (Throwable $error) {
            // A takedown remains effective while the scheduler retries disk cleanup.
            report($error);
        }
    }

    public function prune(): void
    {
        foreach (Attachment::lazyById() as $file) {
            if ($file->removed) {
                $this->purge($file->id);

                continue;
            }
            DB::transaction(function () use ($file): void {
                $trip = Trip::withTrashed()->lockForUpdate()->find($file->trip_id);
                if (! $trip || $trip->trashed() || ! $file->uploader()->exists() || ! $this->parentExists($trip, $file->entity, $file->parent_id)) {
                    $this->remove($file);
                }
            });
        }

        // A failed commit can leave bytes without a row. Ignore in-flight writes.
        $disk = Storage::disk('attachments');
        foreach ($disk->files('files') as $path) {
            if (Str::isUuid(basename($path)) && ! Attachment::where('storage_key', basename($path))->exists() && $disk->lastModified($path) < now()->subHour()->timestamp) {
                $disk->delete($path);
            }
        }
    }
}
