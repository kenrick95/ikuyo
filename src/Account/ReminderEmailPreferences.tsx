import { Button, Flex, Heading, Switch, Text } from '@radix-ui/themes';
import type { SubmitEvent } from 'react';
import { useCallback, useId, useState } from 'react';
import { postMutation } from '../data/apiClient';
import { useBoundStore } from '../data/store';
import { type DbUser, dbUpdateUserPreferences } from '../User/db';

export function ReminderEmailPreferences({ user }: { user: DbUser }) {
  const publishToast = useBoundStore((state) => state.publishToast);
  const refreshCurrentUser = useBoundStore((state) => state.refreshCurrentUser);
  const idReminderEmails = useId();
  const needsVerification = Boolean(user.email) && !user.emailAddressVerified;
  const [reminderEmailsDraft, setReminderEmailsDraft] = useState<boolean>();
  const [isSavingReminderEmails, setIsSavingReminderEmails] = useState(false);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const sendEmailVerification = useCallback(async () => {
    setIsSendingVerification(true);
    try {
      await postMutation('/api/auth/send-email-verification', {});
      setVerificationSent(true);
      publishToast({
        root: {},
        title: { children: 'Verification email sent' },
        close: {},
      });
    } catch (error) {
      publishToast({
        root: {},
        title: { children: 'Could not send verification email' },
        description: {
          children: error instanceof Error ? error.message : undefined,
        },
        close: {},
      });
    } finally {
      setIsSendingVerification(false);
    }
  }, [publishToast]);

  const handleReminderEmailsForm = useCallback(
    async (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (reminderEmailsDraft === undefined) return;
      setIsSavingReminderEmails(true);
      try {
        await dbUpdateUserPreferences({
          reminderEmailsEnabled: reminderEmailsDraft,
        });
        await refreshCurrentUser();
        setReminderEmailsDraft(undefined);
        publishToast({
          root: {},
          title: { children: 'Email preference saved' },
          close: {},
        });
      } catch (error) {
        publishToast({
          root: { duration: Number.POSITIVE_INFINITY },
          title: { children: 'Could not save email preference' },
          description: {
            children: error instanceof Error ? error.message : undefined,
          },
          close: {},
        });
      } finally {
        setIsSavingReminderEmails(false);
      }
    },
    [publishToast, refreshCurrentUser, reminderEmailsDraft],
  );

  return (
    <>
      <Heading as="h2" mt="6">
        Notifications
      </Heading>
      <form onSubmit={handleReminderEmailsForm}>
        <Flex direction="column" gap="2" mt="3">
          <Flex align="center" gap="2">
            <Switch
              id={idReminderEmails}
              checked={
                reminderEmailsDraft ?? user.reminderEmailsEnabled ?? true
              }
              onCheckedChange={setReminderEmailsDraft}
              disabled={isSavingReminderEmails}
            />
            <Text as="label" htmlFor={idReminderEmails}>
              Task reminder emails
            </Text>
          </Flex>
          {needsVerification && (
            <Flex direction="column" align="start" gap="2">
              <Button
                type="button"
                variant="soft"
                size="2"
                loading={isSendingVerification}
                disabled={verificationSent}
                onClick={sendEmailVerification}
              >
                {verificationSent
                  ? 'Verification email sent'
                  : 'Send verification email'}
              </Button>
            </Flex>
          )}
        </Flex>
        <Flex gap="3" mt="5">
          <Button
            type="submit"
            size="2"
            variant="solid"
            loading={isSavingReminderEmails}
            disabled={reminderEmailsDraft === undefined}
          >
            Save Email Preference
          </Button>
        </Flex>
      </form>
    </>
  );
}
