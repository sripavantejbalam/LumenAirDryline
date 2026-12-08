import { useCallback, useRef, useState } from 'react';
import type {
  AgentName,
  AgentTraceStep,
  DispatchRequestInput,
  MissionManifest,
} from '@lumenair/core/types';
import { postDispatch, streamDispatch, type StreamEvent } from '../../application/api';

type DispatchStatus = 'idle' | 'loading' | 'success' | 'error';

interface DispatchState {
  status: DispatchStatus;
  manifest: MissionManifest | null;
  error: string | null;
  activeAgent: AgentName | null;
  streamingTrace: readonly AgentTraceStep[];
  dispatch: (request: DispatchRequestInput) => Promise<void>;
  dispatchStream: (request: DispatchRequestInput) => Promise<void>;
}

/** Dispatch lifecycle with request cancellation and optional SSE streaming. */
export function useDispatch(): DispatchState {
  const [status, setStatus] = useState<DispatchStatus>('idle');
  const [manifest, setManifest] = useState<MissionManifest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeAgent, setActiveAgent] = useState<AgentName | null>(null);
  const [streamingTrace, setStreamingTrace] = useState<AgentTraceStep[]>([]);
  const inFlight = useRef<AbortController | null>(null);

  const dispatch = useCallback(async (request: DispatchRequestInput) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setStatus('loading');
    setError(null);
    setActiveAgent(null);
    setStreamingTrace([]);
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

  const dispatchStream = useCallback(async (request: DispatchRequestInput) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setStatus('loading');
    setError(null);
    setActiveAgent(null);
    setStreamingTrace([]);
    const onEvent = (ev: StreamEvent) => {
      if (ev.type === 'agent:start') setActiveAgent(ev.agent);
      else if (ev.type === 'agent:done') setStreamingTrace((prev) => [...prev, ev.step]);
    };
    try {
      const result = await streamDispatch(request, onEvent, controller.signal);
      if (controller.signal.aborted) return;
      setActiveAgent(null);
      setManifest(result);
      setStatus('success');
    } catch (err) {
      if (controller.signal.aborted) return;
      setActiveAgent(null);
      setError(err instanceof Error ? err.message : 'Stream dispatch failed');
      setStatus('error');
    }
  }, []);

  return { status, manifest, error, activeAgent, streamingTrace, dispatch, dispatchStream };
}
