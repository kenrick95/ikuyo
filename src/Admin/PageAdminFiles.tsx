import { Button, Flex, Heading, Text, TextField } from '@radix-ui/themes';
import { Link, useLocation, useSearch } from 'wouter';
import { type Attachment, AttachmentRow } from '../Attachment/AttachmentRow';
import { LoadState } from './components';
import { useAdminPage } from './data';
import { useAdminLinks } from './navigation';
import styles from './PageAdmin.module.css';

type AdminFile = Omit<Attachment, 'canDelete'> & {
  tripId: string;
  uploader: string | null;
  createdAt: number;
};

export default function PageAdminFiles() {
  const id = new URLSearchParams(useSearch()).get('id') ?? '';
  const [, navigate] = useLocation();
  const links = useAdminLinks();
  const base = '/api/admin/attachments';
  const files = useAdminPage<AdminFile>(
    id ? `${base}?id=${encodeURIComponent(id)}` : base,
  );
  return (
    <section className={styles.panel} aria-label="Trip files">
      <Heading as="h1" size="6" mb="3">
        Files
      </Heading>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get('id')).trim();
          if (value === id) files.reload();
          else
            navigate(
              value
                ? `~/admin/files?id=${encodeURIComponent(value)}`
                : '~/admin/files',
            );
        }}
      >
        <Flex gap="2" mb="3" wrap="wrap">
          <TextField.Root
            className={styles.search}
            aria-label="Attachment ID"
            placeholder="Attachment ID"
            name="id"
            defaultValue={id}
          />
          <Button type="submit">Find file</Button>
          {id && (
            <Button asChild variant="outline">
              <Link to="~/admin/files">Show all</Link>
            </Button>
          )}
        </Flex>
      </form>
      <LoadState
        loading={files.loading}
        error={files.error}
        onRetry={files.reload}
        empty={files.data?.data.length === 0 ? 'No files found.' : undefined}
      />
      {files.data?.data.map((file) => (
        <div key={file.id} className={styles.row}>
          <div className={styles.contentLabel}>
            <AttachmentRow
              file={{ ...file, canDelete: true }}
              base={base}
              onDeleted={files.reload}
              admin
            />
            <Text as="p" size="1" color="gray" mt="2">
              {file.uploader ?? 'Deleted user'} ·{' '}
              {new Date(Number(file.createdAt)).toLocaleString()} ·{' '}
              <Link to={links.trip(file.tripId)}>View trip</Link>
            </Text>
            <Text size="1" color="gray">
              {file.id}
            </Text>
          </div>
        </div>
      ))}
      {files.data?.nextCursor && (
        <Button
          mt="3"
          variant="outline"
          disabled={files.loading || files.loadingMore}
          onClick={() => void files.loadMore()}
        >
          Load more files
        </Button>
      )}
    </section>
  );
}
