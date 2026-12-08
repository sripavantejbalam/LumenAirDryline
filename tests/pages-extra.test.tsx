import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHandlers } from '@lumenair/server/handler';
import { App } from '@lumenair/web/App';

function goToPage(name: string) {
  const nav = screen.getByRole('navigation', { name: 'Pages' });
  fireEvent.click(within(nav).getByRole('button', { name }));
}

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('map geometry and empty page states', () => {
  it('synchronizes Leaflet geometry when map container has non-zero dimensions', async () => {
    const handlers = createHandlers();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/health') return Response.json(handlers.health().body);
        const body = JSON.parse(init?.body as string) as Record<string, unknown>;
        const res = await handlers.dispatch(body, { ip: 'leaf-test', bodyBytes: 100 });
        return Response.json(res.body, { status: res.status });
      }),
    );
    const wDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    const hDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 800 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      value: 500,
    });
    try {
      render(<App />);
      await screen.findByText('South Berm', { selector: 'dd' });
      goToPage('Tactical Map');
      await waitFor(() => {
        const img = screen.getByRole('img', { name: /Regional operations map/ });
        expect(img.getAttribute('viewBox')).toBe('0 0 800 500');
      });
    } finally {
      if (wDesc) Object.defineProperty(HTMLElement.prototype, 'clientWidth', wDesc);
      if (hDesc) Object.defineProperty(HTMLElement.prototype, 'clientHeight', hDesc);
    }
  });

  it('renders empty states on Analytics and Manifest pages when dispatch fails', async () => {
    const handlers = createHandlers();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/health') return Promise.resolve(Response.json(handlers.health().body));
        return Promise.resolve(
          Response.json({ error: 'Offline', requestId: 'req-offline' }, { status: 503 }),
        );
      }),
    );
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Offline/);
    goToPage('Relay Analytics');
    expect(screen.getByText(/Dispatch a mission to view sensitivity/i)).toBeInTheDocument();
    goToPage('Cargo & Kits');
    expect(
      screen.getByText(/Choose a scenario and dispatch the swarm to build a manifest/i),
    ).toBeInTheDocument();
    goToPage('Agent Pipeline');
    expect(screen.getByText(/Dispatch a mission to see each agent/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stream live run' }));
    window.location.hash = '#/unknown-route';
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(screen.getByRole('heading', { name: 'Command Home' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Offline/);
  });
});
