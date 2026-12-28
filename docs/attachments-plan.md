# Private trip attachments

Open a saved activity, accommodation, day plan or task and choose **Attach file**.
Open **Files** under a saved comment to view attachments. Only the comment's
author can add files to it.

## Access and reports

Current and future trip owners and editors with verified email addresses can
list and download files. The uploader and the trip owner can permanently remove
them while they have access. Archiving stops uploads. It leaves downloads and
removal available. Removing a member revokes their access and leaves their
previous uploads on the trip.

Viewers, guests and public or unlisted link visitors have no file access.
Trip snapshots, sync, duplication and assistant tools omit attachments. Each
download requires a browser session and a CSRF-protected POST. Files have no
public URL or inline preview. Ikuyo checks extensions, detected types and file
signatures. It does not scan for malware, sanitize PDF content or strip image
metadata. Treat downloaded files as untrusted.

1. Choose **Report by email** from the file menu. The email to
   [contact@kenrick95.org](mailto:contact@kenrick95.org) includes the attachment
   ID in its subject. Describe the issue without sending a copy.
2. In **Admin → Files**, paste the ID and choose **Find file**. Check the
   uploader, time and trip. Only download the file if necessary for review.
3. Choose **Delete file** and confirm to block new downloads permanently.
   The rest of the trip is unaffected. List access, individual downloads and
   takedowns through Admin are recorded in **Audit history**. File deletion
   cannot be undone through trip or content restoration.

## Hosting

Use the existing migration gate through `php scripts/deploy/deploy.php`.
The migration creates file metadata and a shared byte counter. The existing
single-copy deployment excludes `backend/storage`.

- Use a private, writable directory outside the web root for
  `ATTACHMENTS_PATH` where possible. The default is
  `backend/storage/app/attachments`, protected by the root
  [Apache rules](../.htaccess). Verify that HTTP requests to this directory
  are denied. Never link it to public storage. Back up the directory and
  database together and check for prior takedowns before serving restored files.
- Verify PHP Fileinfo is enabled. Set `upload_max_filesize` to at least
  `5M` and allow multipart overhead in `post_max_size` and web server
  request limits (for example `6M`). Bound request sizes at the host because
  PHP processes temporary uploads before application throttling.
- Set `ATTACHMENTS_LIMIT_MIB` to a safe ceiling for the hosting account.
  The default is 256 MiB. Set it to 0 to pause uploads. Leave room for
  temporary files, filesystem overhead, backups, logs and builds. The cap
  measures stored file bytes. It does not measure free space on the host.
- Keep the [Laravel scheduler](../backend/README.md) running. File removal
  blocks access in the database before deleting the bytes. Daily cleanup at
  04:00 application time retries failed deletes, removes orphaned writes
  older than one hour, and purges files with missing or deleted parents,
  trips or uploaders. Restoring a parent after cleanup cannot restore files.

| Limit | Value |
| --- | --- |
| File | One PDF, JPEG or PNG up to 5 MiB per request |
| Item or comment | 3 files |
| Trip | 25 MiB |
| Uploader across trips | 100 MiB |
| Upload requests | 10 per minute per IP and 20 per day per account |
| Download requests | 20 per minute per IP and 100 per day per account |

Monitor disk use, bandwidth and PHP worker load. File transfers pass through
Laravel.
