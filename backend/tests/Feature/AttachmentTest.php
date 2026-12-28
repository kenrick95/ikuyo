<?php

namespace Tests\Feature;

use App\Models\Trip;
use App\Models\User;
use App\Services\AttachmentStorage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class AttachmentTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Trip $trip;

    private string $base;

    private const PDF = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n";

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('attachments');
        config(['filesystems.disks.attachments.limit_mib' => 256]);
        $this->trip = Trip::create([
            'id' => (string) Str::uuid(), 'title' => 'Trip', 'region' => 'JP', 'currency' => 'JPY',
            'timezone' => 'Asia/Tokyo', 'timestamp_start_ms' => 1, 'timestamp_end_ms' => 2, 'sharing_level' => 3,
        ]);
        $this->owner = $this->member(0);
        $this->trip->activities()->create(['id' => 'a', 'title' => 'Book', 'location' => 'Tokyo']);
        $this->base = '/api/trips/' . $this->trip->id . '/attachments';
    }

    private function member(?int $role): User
    {
        $name = Str::random(10);
        $user = User::create(['id' => (string) Str::uuid(), 'handle' => $name, 'email' => $name . '@example.com', 'activated' => true, 'email_verified' => true]);
        if ($role !== null) {
            $this->trip->users()->attach($user->id, ['id' => (string) Str::uuid(), 'role' => $role, 'created_at_ms' => 1, 'updated_at_ms' => 1]);
        }

        return $user;
    }

    private function upload(string $parent = 'activities/a'): string
    {
        return $this->actingAs($this->owner)->postJson($this->base . '/' . $parent, [
            'file' => UploadedFile::fake()->createWithContent('Ticket.pdf', self::PDF),
        ])->assertCreated()->json('id');
    }

    public function test_comment_attachments_are_unavailable_even_to_the_author(): void
    {
        $group = $this->trip->commentGroups()->create(['id' => 'g', 'status' => 0]);
        $group->object()->create(['id' => 'g', 'object_type' => 1, 'object_id' => 'a']);
        $group->comments()->create(['id' => 'c', 'user_id' => $this->owner->id, 'content' => 'Confirmation']);
        $this->actingAs($this->owner);
        $this->postJson($this->base . '/comments/c', ['file' => UploadedFile::fake()->createWithContent('file.pdf', self::PDF)])->assertNotFound();
        $this->getJson($this->base . '/comments/c')->assertNotFound();
        $this->getJson($this->base . '/comments?ids[]=c')->assertNotFound();

        $id = $this->upload();
        DB::table('attachments')->where('id', $id)->update(['entity' => 'comments', 'parent_id' => 'c']);
        $this->postJson($this->base . '/' . $id . '/download')->assertNotFound();
        app(AttachmentStorage::class)->prune();
        $this->assertDatabaseCount('attachments', 0);
        $this->assertTrue($group->comments()->whereKey('c')->exists());
    }

    public function test_all_four_parents_are_private_and_download_only(): void
    {
        $this->trip->accommodations()->create(['id' => 'h', 'name' => 'Hotel', 'check_in_ms' => 1, 'check_out_ms' => 2]);
        $this->trip->macroPlans()->create(['id' => 'm', 'name' => 'Plan', 'timestamp_start_ms' => 1, 'timestamp_end_ms' => 2]);
        $list = $this->trip->taskLists()->create(['id' => 'l', 'title' => 'List', 'index' => 0, 'status' => 0]);
        $list->tasks()->create(['id' => 't', 'title' => 'Book', 'index' => 0, 'status' => 0, 'description' => '']);
        $editor = $this->member(1);
        foreach (['activities/a', 'accommodations/h', 'macroplans/m', 'tasks/t'] as $parent) {
            $id = $this->upload($parent);
            $this->actingAs($editor)->getJson($this->base . '/' . $parent)->assertOk()->assertJsonPath('0.id', $id)->assertJsonPath('0.canDelete', false);
            $this->postJson($this->base . '/' . $id . '/download')->assertOk()->assertDownload('Ticket.pdf')
                ->assertHeader('Cache-Control', 'no-store, private')->assertHeader('X-Content-Type-Options', 'nosniff')
                ->assertStreamedContent(self::PDF);
        }
        $this->deleteJson($this->base . '/' . $id)->assertForbidden();
        $this->getJson('/api/trips/' . $this->trip->id)->assertOk()->assertDontSee('Ticket.pdf');
        $this->trip->activities()->first()->delete();
        $this->getJson($this->base . '/activities/a')->assertNotFound();
        $list->delete();
        $this->getJson($this->base . '/tasks/t')->assertNotFound();
        app(AttachmentStorage::class)->prune();
        $this->assertDatabaseCount('attachments', 2);
        $this->assertCount(2, Storage::disk('attachments')->allFiles());
    }

    public function test_public_link_viewer_unverified_revoked_and_cross_trip_access_are_denied(): void
    {
        $path = $this->base . '/activities/a';
        $this->getJson($path)->assertUnauthorized();
        $id = $this->upload();
        $download = $this->base . '/' . $id . '/download';
        $this->getJson($download)->assertStatus(405);
        $editor = $this->member(1);
        $editor->update(['email_verified' => false]);
        foreach ([$this->member(null), $this->member(2), $editor] as $user) {
            $this->actingAs($user)->getJson($path)->assertNotFound();
            $this->postJson($download)->assertNotFound();
            $this->postJson($path)->assertNotFound();
        }
        $other = $this->trip->replicate();
        $other->id = (string) Str::uuid();
        $other->save();
        $other->users()->attach($this->owner->id, ['id' => (string) Str::uuid(), 'role' => 0, 'created_at_ms' => 1, 'updated_at_ms' => 1]);
        $this->actingAs($this->owner)->postJson(str_replace($this->trip->id, $other->id, $download))->assertNotFound();
        $this->postJson(str_replace($this->trip->id, $other->id, $path))->assertNotFound();
        $this->trip->update(['archived_at_ms' => 123]);
        $this->postJson($path)->assertConflict();
        $this->postJson($download)->assertOk();
        $this->trip->users()->detach($this->owner->id);
        $this->postJson($download)->assertNotFound();
    }

    public function test_admin_can_find_download_and_permanently_remove_a_reported_file(): void
    {
        $id = $this->upload();
        $other = $this->upload();
        $key = DB::table('attachments')->where('id', $id)->value('storage_key');
        $otherKey = DB::table('attachments')->where('id', $other)->value('storage_key');
        $path = '/api/admin/attachments';
        $this->getJson($path)->assertForbidden();
        $this->postJson("$path/$id/download")->assertForbidden();
        $this->deleteJson("$path/$id")->assertForbidden();
        $admin = $this->member(null);
        $admin->update(['role' => 'admin']);
        $this->actingAs($admin)->getJson("$path?id=$id")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $id);
        $this->postJson("$path/$id/download")->assertStreamedContent(self::PDF);
        $this->deleteJson("$path/$id")->assertOk();
        foreach (['view', 'download', 'delete'] as $action) {
            $this->assertDatabaseHas('admin_audit_events', ['actor_user_id' => $admin->id, 'target_type' => 'attachment', 'target_id' => $id, 'action' => $action]);
        }
        $this->assertStringNotContainsString('Ticket.pdf', DB::table('admin_audit_events')->get()->toJson());
        $this->actingAs($this->owner)->postJson($this->base . '/' . $id . '/download')->assertNotFound();
        Storage::disk('attachments')->assertMissing('files/' . $key)->assertExists('files/' . $otherKey);
        $this->assertDatabaseHas('attachment_storage', ['bytes' => strlen(self::PDF)]);
        $this->deleteJson($this->base . '/' . $other)->assertOk();
        $this->assertDatabaseHas('attachment_storage', ['bytes' => 0]);
    }

    public function test_trip_limit_is_shared_and_deleted_uploaders_files_are_pruned(): void
    {
        $id = $this->upload();
        DB::table('attachments')->where('id', $id)->update(['size' => 25 * 1024 * 1024]);
        DB::table('attachment_storage')->update(['bytes' => 25 * 1024 * 1024]);
        $editor = $this->member(1);
        $this->actingAs($editor)->postJson($this->base . '/activities/a', [
            'file' => UploadedFile::fake()->createWithContent('another.pdf', self::PDF),
        ])->assertUnprocessable();
        $this->owner->delete();
        $this->getJson($this->base . '/activities/a')->assertExactJson([]);
        $this->postJson($this->base . '/' . $id . '/download')->assertNotFound();
        app(AttachmentStorage::class)->prune();
        $this->assertDatabaseCount('attachments', 0);
        $this->assertDatabaseHas('attachment_storage', ['bytes' => 0]);
        $this->assertEmpty(Storage::disk('attachments')->allFiles());
    }

    public function test_validation_and_limits(): void
    {
        $path = $this->base . '/activities/a';
        $this->actingAs($this->owner);
        foreach ([['bad.pdf', '<html>'], ['bad.jpg', self::PDF], ['bad.php', self::PDF], ['bad.png', 'fake']] as [$name, $content]) {
            $this->postJson($path, ['file' => UploadedFile::fake()->createWithContent($name, $content)])->assertUnprocessable();
        }
        $this->postJson($path, ['file' => UploadedFile::fake()->create('large.pdf', 5121)])->assertUnprocessable();
        config(['filesystems.disks.attachments.limit_mib' => 0]);
        $this->postJson($path, ['file' => UploadedFile::fake()->createWithContent('ticket.pdf', self::PDF)])->assertStatus(507);
        $this->assertDatabaseCount('attachments', 0);
        config(['filesystems.disks.attachments.limit_mib' => 256]);
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZfoAAAAASUVORK5CYII=');
        $this->postJson($path, ['file' => UploadedFile::fake()->createWithContent('test.png', $png)])->assertCreated();
        $this->upload();
        $this->upload();
        $this->postJson($path, ['file' => UploadedFile::fake()->createWithContent('fourth.pdf', self::PDF)])->assertUnprocessable();
        $this->assertDatabaseCount('attachments', 3);
    }
}
