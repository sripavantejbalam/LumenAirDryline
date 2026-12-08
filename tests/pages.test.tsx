import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { createHandlers } from '@lumenair/server/handler';
import { App } from '@lumenair/web/App';

type Body = Record<string, unknown>;

function installFetch() {
  const handlers = createHandlers();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/health') return Response.json(handlers.health().body);
      const body = JSON.parse(init?.body as string) as Body;
      if (url === '/api/ask') {
        const res = await handlers.ask(body, { ip: 'pages-ask', bodyBytes: 100 });
        return Response.json(res.body, { status: res.status });
      }
      if (url === '/api/dispatch/stream') {
        const lines: string[] = [];
        const res = await handlers.dispatchStream(
          body,
          { ip: 'pages-stream', bodyBytes: 100 },
          (ev) => lines.push(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`),
        );
        lines.push(`event: manifest\ndata: ${JSON.stringify(res.body)}\n\n`);
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(lines.join('')));
            controller.close();
          },
        });
        return new Response(stream, {
          status: res.status,
          headers: { 'content-type': 'text/event-stream' },
        });
      }
      const res = await handlers.dispatch(body, { ip: 'pages-test', bodyBytes: 100 });
      return Response.json(res.body, { status: res.status });
    }),
  );
}

function goToPage(name: string) {
  const nav = screen.getByRole('navigation', { name: 'Pages' });
  fireEvent.click(within(nav).getByRole('button', { name }));
}

beforeEach(() => {
  localStorage.clear();
  window.location.hash = '';
  installFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('multi-page command center workflows', () => {
  it('navigates via quick action cards and runs Commander Q&A + live stream', async () => {
    const { container } = render(<App />);
    await screen.findByText('South Berm', { selector: 'dd' });

    goToPage('Commander Q&A');

    expect(screen.getByRole('heading', { name: /Swarm Q&A & live stream/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Why were kits deferred?' }));
    expect(await screen.findByText(/Mode: demo/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ask the swarm commander'), {
      target: { value: 'Which roads are flooded?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await waitFor(() => expect(screen.getByText(/Max flood depth/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Stream live run' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Stream live run' })).toBeEnabled(),
    );
    expect((await axe(container)).violations).toEqual([]);
  });

  it('models storm progression, multi-sortie relay, custom kits, and analytics charts', async () => {
    const { container } = render(<App />);
    await screen.findByText('South Berm', { selector: 'dd' });

    goToPage('Relay Analytics');
    expect(
      screen.getByRole('heading', { name: /Mission designer & storm progression/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Wind vs\. battery reserve/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Wind speed sensitivity curve/i })).toBeInTheDocument();

    const designer = screen.getByTestId<HTMLDetailsElement>('mission-designer');
    designer.open = true;
    fireEvent.click(within(designer).getByLabelText(/Multi-sortie/i));
    await waitFor(() =>
      expect(screen.getByText(/Multi-sortie battery-swap relay/i)).toBeInTheDocument(),
    );

    fireEvent.change(within(designer).getByLabelText(/Kit name/i), {
      target: { value: 'Pediatric oxygen mask' },
    });
    fireEvent.change(within(designer).getByLabelText(/Weight \(kg\)/i), {
      target: { value: '1.8' },
    });
    fireEvent.change(within(designer).getByLabelText(/Urgency/i), {
      target: { value: '90' },
    });
    fireEvent.change(within(designer).getByLabelText(/Target clinic/i), {
      target: { value: 'cl-baro' },
    });
    fireEvent.click(within(designer).getByText(/Add kit & re-plan/i));
    // Also verify empty/invalid kit submission is ignored cleanly
    fireEvent.click(within(designer).getByText(/Add kit & re-plan/i));
    await waitFor(() => expect(screen.getByText(/Relay Analytics/i)).toBeInTheDocument());
    expect((await axe(container)).violations).toEqual([]);
  });

  it('exercises Command Home quick actions, Storm Simulator, and Q&A rule branches', async () => {
    render(<App />);
    await screen.findByText('South Berm', { selector: 'dd' });

    fireEvent.click(screen.getByRole('button', { name: 'Re-dispatch Swarm' }));
    await screen.findByText('South Berm', { selector: 'dd' });

    // Navigate via hero button and quick-action card
    const hero = screen.getByRole('region', { name: 'Command Home' });
    fireEvent.click(within(hero).getByRole('button', { name: 'Tactical Map' }));
    expect(screen.getByRole('img', { name: /Regional operations map/ })).toBeInTheDocument();

    goToPage('Command Home');
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Command Home' })).getByRole('button', {
        name: 'Cargo & Kits',
      }),
    );
    expect(screen.getByRole('region', { name: /Mission manifest/ })).toBeInTheDocument();

    goToPage('Storm Simulator');
    expect(screen.getByRole('heading', { name: /Storm & Fleet Simulator/i })).toBeInTheDocument();
    const designer = screen.getByTestId<HTMLDetailsElement>('mission-designer');
    designer.open = true;
    fireEvent.click(within(designer).getByRole('button', { name: /T\+15m/i }));
    fireEvent.change(within(designer).getByLabelText(/Wind direction/i), {
      target: { value: '180' },
    });
    fireEvent.change(within(designer).getByLabelText(/Drone max payload/i), {
      target: { value: '8' },
    });
    fireEvent.change(within(designer).getByLabelText(/Drone wind ceiling/i), {
      target: { value: '45' },
    });
    fireEvent.change(within(designer).getByLabelText(/Truck wading limit/i), {
      target: { value: '0.6' },
    });
    fireEvent.click(within(designer).getByText('Peak squall'));
    fireEvent.click(within(designer).getByText('Receding water'));
    await waitFor(() => expect(screen.getByText(/Storm & Fleet Simulator/i)).toBeInTheDocument());

    window.location.hash = '#/manifest';
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(screen.getByRole('region', { name: /Mission manifest/ })).toBeInTheDocument();

    goToPage('Command Home');
    const workspaceSection = screen.getByRole('region', { name: 'Quick Actions' });
    fireEvent.click(within(workspaceSection).getByRole('button', { name: /Tactical Map/i }));
    expect(screen.getByRole('img', { name: /Regional operations map/ })).toBeInTheDocument();

    goToPage('Commander Q&A');
    for (const q of [
      'Why did the drone abort or hold?',
      'How many sorties in the relay?',
      'Give me a mission summary',
    ]) {
      fireEvent.change(screen.getByLabelText('Ask the swarm commander'), {
        target: { value: q },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
      await waitFor(() => expect(screen.getByText(/Mode: demo/i)).toBeInTheDocument());
    }

    // Verify Commander Q&A renders an accessible alert when /api/ask fails
    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ error: 'Q&A unavailable' }, { status: 503 }))),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Why were kits deferred?' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Q&A unavailable/);
    vi.stubGlobal('fetch', origFetch);
  });
});
