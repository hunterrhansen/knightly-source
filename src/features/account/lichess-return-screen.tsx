import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useFoundation } from '../../lib/auth/auth-provider';
import { Body, Page } from '../../ui';
import { keepLichessReturn } from './lichess-sign-in';

/** Where Lichess sends you back to. Linked accounts finishes the count. */
export function LichessReturnScreen() {
  const router = useRouter();
  const { phase } = useFoundation();
  useEffect(keepLichessReturn, []);
  useEffect(() => {
    if (phase !== 'signed-in') return;
    // Android opens this over the settings page that asked.
    if (router.canGoBack()) router.back();
    else router.replace('/account-settings?section=connections');
  }, [phase, router]);
  return (
    <Page safeArea title="Lichess">
      <Body>Returning to Knightly…</Body>
    </Page>
  );
}
