import { Cross2Icon, MagnifyingGlassIcon } from '@radix-ui/react-icons';
import { Button, Flex, Heading, IconButton, TextField } from '@radix-ui/themes';
import { type FormEvent, useCallback, useMemo } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { type Attachment, AttachmentRow } from '../Attachment/AttachmentRow';
import { LoadState } from './components';
import { useAdminPage } from './data';
import { useAdminLinks } from './navigation';
import styles from './PageAdmin.module.css';

const base = '/api/admin/attachments';

type AdminFile = Attachment & {
  tripId: string;
  uploader: string | null;
};

export default function PageAdminFiles() {
  const id = new URLSearchParams(useSearch()).get('id') ?? '';
  const [, navigate] = useLocation();
  const links = useAdminLinks();

  const files = useAdminPage<AdminFile>(
    id ? `${base}?id=${encodeURIComponent(id)}` : base,
  );
  const { data, reload } = files;
  const findFile = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const value = String(new FormData(e.currentTarget).get('id')).trim();
      if (value === id) reload();
      else
        navigate(
          value
            ? `~/admin/files?id=${encodeURIComponent(value)}`
            : '~/admin/files',
        );
    },
    [id, reload, navigate],
  );
  const rows = useMemo(
    () =>
      data?.data.map((file) => (
        <div key={file.id} className={styles.fileRow}>
          <AttachmentRow
            file={file}
            base={base}
            onDeleted={reload}
            adminTrip={links.trip(file.tripId)}
            uploader={file.uploader ?? 'Deleted user'}
          />
        </div>
      )),
    [data, links, reload],
  );
  return (
    <section className={styles.panel} aria-label="Trip files">
      <Flex justify="between" align="center" wrap="wrap" gap="2" mb="3">
        <Heading as="h1" size="5">
          Files
        </Heading>
        <form onSubmit={findFile}>
          <TextField.Root
            aria-label="Attachment ID"
            placeholder="Find by file ID"
            name="id"
            defaultValue={id}
          >
            {id && (
              <TextField.Slot>
                <IconButton
                  variant="ghost"
                  color="gray"
                  asChild
                  size="1"
                  aria-label="Show all files"
                >
                  <Link to="~/admin/files">
                    <Cross2Icon />
                  </Link>
                </IconButton>
              </TextField.Slot>
            )}
            <TextField.Slot side="right">
              <IconButton
                type="submit"
                variant="ghost"
                color="gray"
                aria-label="Find file"
                size="1"
              >
                <MagnifyingGlassIcon />
              </IconButton>
            </TextField.Slot>
          </TextField.Root>
        </form>
      </Flex>
      <LoadState
        loading={files.loading}
        error={files.error}
        onRetry={files.reload}
        empty={files.data?.data.length === 0 ? 'No files found.' : undefined}
      />
      {rows}
      {files.data?.nextCursor && (
        <Button
          mt="3"
          color="gray"
          variant="soft"
          disabled={files.loading || files.loadingMore}
          onClick={files.loadMore}
        >
          Load more files
        </Button>
      )}
    </section>
  );
}
