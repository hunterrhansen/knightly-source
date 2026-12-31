import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  configured,
  exchange,
  mergeRuns,
  type Run,
  type StudyIdentity,
  totals,
} from '../../lib/api/study-sync';
import { readStudy, updateStudy } from '../../lib/study-store';

export function localDay(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

/** The calendar day, kept current while a screen stays open. */
export function useToday() {
  const [day, setDay] = useState(() => localDay(new Date()));
  useEffect(() => {
    const refresh = () => setDay(localDay(new Date()));
    const timer = setInterval(refresh, 10000);
    const sub = AppState.addEventListener('change', refresh);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return day;
}

const storeKey = (owner?: string) => `knightly.study.v1.${owner ?? 'guest'}`;

/** Moves of the day's game followed on this device, read again whenever the
 * screen returns; undefined until the first read. */
export function useGameProgress(owner: string | undefined, day: string) {
  const [read, setRead] = useState<{ key: string; ply: number }>();
  const key = `${storeKey(owner)}/${day}`;
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const show = (ply: number) => active && setRead({ key, ply });
      readStudy(storeKey(owner))
        .then((old) =>
          show(totals(mergeRuns([], old ? JSON.parse(old) : []), day).ply),
        )
        // Unreadable progress only means the game starts from its first move.
        .catch(() => show(0));
      return () => {
        active = false;
      };
    }, [key, owner, day]),
  );
  return read?.key === key ? read.ply : undefined;
}

export function useStudyProgress(
  identity: StudyIdentity | undefined,
  day: string,
) {
  const key = storeKey(identity?.owner);
  const [rows, setRows] = useState<Run[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState('Saved locally');
  const session = useRef(identity);
  session.current = identity;
  const ledger = useRef<Run[]>([]);
  const [id] = useState(
    () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
  );
  const pending = useRef<AbortController | null>(null);
  const persist = useCallback(
    async (incoming: Run[]) => {
      ledger.current = mergeRuns(ledger.current, incoming);
      setRows(ledger.current);
      try {
        let merged: Run[] = [];
        await updateStudy(key, (old) => {
          merged = mergeRuns(ledger.current, old ? JSON.parse(old) : []);
          return JSON.stringify(merged);
        });
        ledger.current = mergeRuns(ledger.current, merged);
        setRows(ledger.current);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    },
    [key],
  );
  const sync = useCallback(async () => {
    const user = session.current;
    if (!user || !configured || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    setStatus('Syncing…');
    try {
      const snapshot = ledger.current;
      const remote = await exchange(user, snapshot, controller.signal);
      if (controller.signal.aborted) return;
      const dirty = ledger.current !== snapshot;
      await persist(remote);
      setStatus(dirty ? 'Saved locally' : 'Last sync succeeded');
    } catch {
      setStatus('Saved locally · Sync pending');
    } finally {
      clearTimeout(timeout);
      pending.current = null;
    }
  }, [persist]);
  useEffect(() => {
    let active = true;
    void persist([]).then(() => {
      if (active) {
        setReady(true);
        void sync();
      }
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void sync();
    }, 30000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sync();
    });
    return () => {
      active = false;
      clearInterval(interval);
      sub.remove();
      pending.current?.abort();
    };
  }, [persist, sync]);
  const record = useCallback(
    (change: { ply?: number; seconds?: number; solved?: number }) => {
      const old = ledger.current.find((r) => r.id === id);
      const run = {
        day,
        id,
        ply: change.ply ?? 0,
        seconds: (old?.seconds ?? 0) + (change.seconds ?? 0),
        solved: (old?.solved ?? 0) + (change.solved ?? 0),
      };
      setStatus('Saved locally');
      void persist([run]);
    },
    [day, id, persist],
  );
  return {
    ready,
    record,
    sync,
    canSync: !!identity && configured,
    ...totals(rows, day),
    status: failed
      ? 'Device storage unavailable · Progress may be lost'
      : !identity
        ? 'Guest · Saved only on this device'
        : !configured
          ? 'Saved on this device · Sync not configured'
          : status,
  };
}
