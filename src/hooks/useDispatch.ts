import { useCallback, useRef, useState } from 'react';
import type { DispatchRequestInput, MissionManifest } from '../../shared/types';
import { postDispatch } from '../lib/api';

type DispatchStatus = 'idle' | 'loading' | 'success' | 'error';

interface DispatchState {
  status: DispatchStatus;
  manifest: MissionManifest | null;
  error: string | null;
  dispatch: (request: DispatchRequestInput) => Promise<void>;
}

/** Dispatch lifecycle with request cancellation: a newer dispatch aborts the in-flight one. */
export function useDispatch(): DispatchState {
  const [status, setStatus] = useState<DispatchStatus>('idle');
  const [manifest, setManifest] = useState<MissionManifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const dispatch = useCallback(async (request: DispatchRequestInput) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setStatus('loading');
    setError(null);
    try {
      const result = await postDispatch(request, controller.signal);
      if (controller.signal.aborted) return;
      setManifest(result);
      setStatus('success');
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Dispatch failed');
      setStatus('error');
    }
  }, []);

  return { status, manifest, error, dispatch };
}
