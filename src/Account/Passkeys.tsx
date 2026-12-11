import {
  AlertDialog,
  Button,
  Flex,
  Heading,
  Spinner,
  Text,
  TextField,
} from '@radix-ui/themes';
import {
  memo,
  type SubmitEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  addPasskey,
  type PasskeyList,
  passkeysEndpoint,
  supportsPasskeys,
  syncPasskeys,
} from '../Auth/passkeys';
import { apiRequest, deleteMutation, mutate } from '../data/apiClient';
import { assertWritable } from '../data/backendConfig';
import { useBoundStore } from '../data/store';
import styles from './Passkeys.module.css';

type Passkey = PasskeyList['data'][number];

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function Passkeys() {
  const publishToast = useBoundStore((state) => state.publishToast);
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const removalButton = useRef<HTMLButtonElement>(null);
  const [list, setList] = useState<PasskeyList>();
  const [loadFailed, setLoadFailed] = useState(false);
  const loadRequest = useRef<AbortController>(null);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState<Passkey>();
  const [removing, setRemoving] = useState<Passkey>();

  const loadPasskeys = useCallback(() => {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    setLoadFailed(false);
    apiRequest<PasskeyList>(passkeysEndpoint, { signal: controller.signal })
      .then((list) => {
        if (!controller.signal.aborted) {
          setList(list);
          syncPasskeys(list);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
  }, []);

  useEffect(() => {
    loadPasskeys();
    return () => loadRequest.current?.abort();
  }, [loadPasskeys]);

  const save = useCallback(
    async (
      action: () => Promise<PasskeyList>,
      success: string,
      failureTitle: string,
    ) => {
      setSaving(true);
      try {
        const updated = await action();
        setList(updated);
        publishToast({ root: {}, title: { children: success }, close: {} });
        return updated;
      } catch (failure) {
        publishToast({
          root: { duration: Number.POSITIVE_INFINITY },
          title: { children: failureTitle },
          description: {
            children:
              failure instanceof DOMException &&
              failure.name === 'NotAllowedError'
                ? 'Passkey setup didn’t complete. Try again when you’re ready.'
                : failure instanceof Error
                  ? failure.message
                  : 'Try again.',
          },
          close: {},
        });
      } finally {
        setSaving(false);
      }
    },
    [publishToast],
  );

  const rename = useCallback(
    async (event: SubmitEvent<HTMLFormElement>, passkey: Passkey) => {
      event.preventDefault();
      const name = String(new FormData(event.currentTarget).get('name')).trim();
      if (!name) {
        publishToast({
          root: {},
          title: { children: 'Enter a name for this passkey' },
          close: {},
        });
        return;
      }
      const updated = await save(
        async () => {
          assertWritable('renaming a passkey');
          return mutate<PasskeyList>(`${passkeysEndpoint}/${passkey.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ name }),
          });
        },
        'Passkey renamed',
        'Could not rename passkey',
      );
      if (updated) setRenaming(undefined);
    },
    [publishToast, save],
  );

  const handleAdd = useCallback(() => {
    void save(addPasskey, 'Passkey added', 'Could not add passkey');
  }, [save]);

  const cancelRename = useCallback(() => setRenaming(undefined), []);

  const beginRemoval = useCallback(
    (passkey: Passkey, button: HTMLButtonElement) => {
      removalButton.current = button;
      setRemoving(passkey);
    },
    [],
  );

  const remove = useCallback(async () => {
    if (!removing) return;
    const updated = await save(
      () => deleteMutation<PasskeyList>(`${passkeysEndpoint}/${removing.id}`),
      'Passkey removed',
      'Could not remove passkey',
    );
    setRemoving(undefined);
    if (updated) syncPasskeys(updated);
  }, [removing, save]);

  const handleRemovalOpenChange = useCallback(
    (open: boolean) => {
      if (!open && !saving) setRemoving(undefined);
    },
    [saving],
  );

  const restoreRemovalFocus = useCallback((event: Event) => {
    event.preventDefault();
    if (removalButton.current?.isConnected) {
      removalButton.current.focus();
    } else {
      heading.current?.focus();
    }
  }, []);

  return (
    <Flex asChild direction="column" gap="3" mt="6">
      <section aria-labelledby={title}>
        <Flex align="center" justify="between" gap="3" wrap="wrap">
          <Heading as="h2" id={title} ref={heading} tabIndex={-1}>
            Passkeys
          </Heading>
          {list && supportsPasskeys() && (
            <Button
              type="button"
              size="2"
              disabled={saving}
              onClick={handleAdd}
            >
              Add a passkey
            </Button>
          )}
        </Flex>
        {loadFailed ? (
          <Flex align="center" gap="3" wrap="wrap">
            <Text role="alert" size="2">
              Could not load your passkeys.
            </Text>
            <Button type="button" variant="soft" onClick={loadPasskeys}>
              Try again
            </Button>
          </Flex>
        ) : !list ? (
          <Spinner aria-label="Loading passkeys" />
        ) : list.data.length === 0 ? (
          <Text size="2" color="gray">
            You haven’t added any passkeys.
          </Text>
        ) : (
          <ul className={styles.grid}>
            {list.data.map((passkey) => (
              <PasskeyEntry
                key={passkey.id}
                passkey={passkey}
                renaming={renaming?.id === passkey.id}
                saving={saving}
                onRename={setRenaming}
                onRenameSubmit={rename}
                onCancelRename={cancelRename}
                onRemove={beginRemoval}
              />
            ))}
          </ul>
        )}
        <AlertDialog.Root
          open={Boolean(removing)}
          onOpenChange={handleRemovalOpenChange}
        >
          <AlertDialog.Content onCloseAutoFocus={restoreRemovalFocus}>
            <AlertDialog.Title>Remove this passkey?</AlertDialog.Title>
            <AlertDialog.Description size="2">
              {removing?.name} will no longer sign in to Ikuyo.
            </AlertDialog.Description>
            <Flex gap="3" mt="4" justify="end">
              <AlertDialog.Cancel>
                <Button type="button" variant="soft" disabled={saving}>
                  Cancel
                </Button>
              </AlertDialog.Cancel>
              <Button
                type="button"
                color="red"
                loading={saving}
                onClick={remove}
              >
                Remove passkey
              </Button>
            </Flex>
          </AlertDialog.Content>
        </AlertDialog.Root>
      </section>
    </Flex>
  );
}

const PasskeyEntry = memo(function PasskeyEntry({
  passkey,
  renaming,
  saving,
  onRename,
  onRenameSubmit,
  onCancelRename,
  onRemove,
}: {
  passkey: Passkey;
  renaming: boolean;
  saving: boolean;
  onRename: (passkey: Passkey) => void;
  onRenameSubmit: (
    event: SubmitEvent<HTMLFormElement>,
    passkey: Passkey,
  ) => Promise<void>;
  onCancelRename: () => void;
  onRemove: (passkey: Passkey, button: HTMLButtonElement) => void;
}) {
  const nameId = useId();
  const renameButton = useRef<HTMLButtonElement>(null);
  const wasRenaming = useRef(false);

  useLayoutEffect(() => {
    if (
      wasRenaming.current &&
      !renaming &&
      document.activeElement === document.body
    ) {
      renameButton.current?.focus();
    }
    wasRenaming.current = renaming;
  }, [renaming]);

  const { createdAt, lastUsedAt } = passkey;
  const dateSummary = useMemo(() => {
    const added = `Added ${dateFormat.format(new Date(createdAt))}`;
    return lastUsedAt
      ? `${added} · Last used ${dateFormat.format(new Date(lastUsedAt))}`
      : added;
  }, [createdAt, lastUsedAt]);

  return (
    <Flex asChild className={styles.entry} direction="column" gap="2">
      <li>
        <Text className={styles.name} weight="medium" wrap="pretty">
          {passkey.name}
        </Text>
        <Text size="2" color="gray">
          {dateSummary}
        </Text>
        {renaming ? (
          <form onSubmit={(event) => void onRenameSubmit(event, passkey)}>
            <Flex direction="column" align="start" gap="2">
              <Text as="label" htmlFor={nameId} size="2">
                Passkey name
              </Text>
              <TextField.Root
                id={nameId}
                name="name"
                defaultValue={passkey.name}
                maxLength={80}
                required
                autoFocus
              />
              <Flex gap="3">
                <Button type="submit" size="2" loading={saving}>
                  Save
                </Button>
                <Button
                  type="button"
                  size="2"
                  variant="soft"
                  disabled={saving}
                  onClick={onCancelRename}
                >
                  Cancel
                </Button>
              </Flex>
            </Flex>
          </form>
        ) : (
          <Flex gap="4" wrap="wrap" mt="auto" pt="2">
            <Button
              ref={renameButton}
              type="button"
              size="2"
              variant="ghost"
              color="gray"
              disabled={saving}
              aria-label={`Rename ${passkey.name}`}
              onClick={() => onRename(passkey)}
            >
              Rename
            </Button>
            <Button
              type="button"
              size="2"
              variant="ghost"
              color="gray"
              disabled={saving}
              aria-label={`Remove ${passkey.name}`}
              onClick={(event) => onRemove(passkey, event.currentTarget)}
            >
              Remove
            </Button>
          </Flex>
        )}
      </li>
    </Flex>
  );
});
