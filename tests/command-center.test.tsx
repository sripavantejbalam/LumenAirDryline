import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { createHandlers } from '@lumenair/server/handler';
import { App } from '@lumenair/web/App';

type Body = Record<string, unknown>;
let requests: Body[] = [];

function installFetch() {
  const handlers = createHandlers();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/health') return Response.json(handlers.health().body);
      const body = JSON.parse(init?.body as string) as Body;
      requests.push(body);
      const result = await handlers.dispatch(body, {
        ip: `feat-${requests.length}`,
        bodyBytes: 100,
      });
      return Response.json(result.body, { status: result.status });
    }),
  );
}

function goToPage(name: string) {
  const nav = screen.getByRole('navigation', { name: 'Pages' });
  fireEvent.click(within(nav).getByRole('button', { name }));
}

beforeEach(() => {
  requests = [];
  localStorage.clear();
  window.location.hash = '';
  installFetch();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('command center features', () => {
  it('shows what a what-if re-plan changed, with a ghost of the previous route', async () => {
    const { container } = render(<App />);
    await screen.findByText('South Berm', { selector: 'dd' });
    goToPage('Road Network');
    fireEvent.click(screen.getByRole('button', { name: /Westward Fork – South Berm/ }));
    goToPage('Tactical Map');
    expect(
      await screen.findByText(/Compared with the previous plan: .*handoff moved/),
    ).toBeInTheDocument();
    expect(screen.getByText('Previous plan')).toBeInTheDocument();
    expect(screen.getByText('was South Berm')).toBeInTheDocument();
    expect(container.querySelector('.ghost-route')).not.toBeNull();
    expect((await axe(container)).violations).toEqual([]);

    // Switching scenario clears the comparison.
    goToPage('Command Home');
    fireEvent.click(screen.getByRole('radio', { name: /Two-Post Sort/ }));
    await waitFor(() => expect(screen.queryByText(/Compared with the previous plan/)).toBeNull());
  });

  it('closes a road when it is clicked on the chart and explains features on hover', async () => {
    const { container } = render(<App />);
    await screen.findByText('South Berm', { selector: 'dd' });
    goToPage('Tactical Map');
    await screen.findByText(/Mission MSN-.* ready/);
    const hit = container.querySelector('[data-edge="r4"]')!;
    fireEvent.mouseEnter(hit);
    expect(container.querySelector('.map-tip')).toHaveTextContent('Click to close');
    fireEvent.click(hit);
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ overrides: { blockedEdgeIds: ['r4'] } }),
    );
    expect(screen.getByText(/All \d+ roads, 1 closed by you/)).toBeInTheDocument();

    const canvas = container.querySelector('.chart-canvas')!;
    fireEvent.mouseLeave(canvas);
    expect(container.querySelector('.map-tip')).toBeNull();

    const zone = container.querySelector('.sounding')!.parentElement!;
    fireEvent.mouseEnter(zone);
    expect(container.querySelector('.map-tip')).toHaveTextContent('Floodwater');
    fireEvent.mouseLeave(zone);
    const nodeGroup = screen.getAllByText('Hale Post', { selector: 'text' })[0]!.parentElement!;
    fireEvent.mouseEnter(nodeGroup);
    expect(container.querySelector('.map-tip')).toHaveTextContent('Clinic');
    fireEvent.mouseLeave(nodeGroup);
    expect(container.querySelector('.map-tip')).toBeNull();
  });

  it('plays the mission back, scrubs, pauses and returns to the full plan', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = render(<App />);
    await screen.findByText('South Berm', { selector: 'dd' });
    goToPage('Tactical Map');
    await screen.findByText(/Mission MSN-.* ready/);
    const region = screen.getByRole('region', { name: /Regional operations map/ });
    expect(within(region).getByText('Press play to watch the mission unfold.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Play mission' }));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getAllByText(/^Truck driving to South Berm$/).length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.vehicle').length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

    const slider = screen.getByRole('slider', { name: 'Mission time' });
    const max = Number(slider.getAttribute('max'));
    fireEvent.change(slider, { target: { value: String(max - 1) } });
    expect(screen.getAllByText(/^Drone returning to South Berm$/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Drone battery/)).toBeInTheDocument();
    expect(container.querySelectorAll('.vehicle').length).toBe(2);
    expect((await axe(container)).violations).toEqual([]);

    // Playing to the end stops; playing again restarts from zero.
    fireEvent.click(screen.getByRole('button', { name: 'Play mission' }));
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getAllByText(/Mission complete/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Play mission' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Play mission' }));
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getAllByText(/^Truck driving to/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Show full plan' }));
    expect(container.querySelectorAll('.vehicle').length).toBe(0);
  });

  it('prints a handover and explains when a held mission cannot be played back', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    render(<App />);
    await screen.findByText('South Berm', { selector: 'dd' });
    goToPage('Cargo & Kits');
    fireEvent.click(screen.getByRole('button', { name: 'Print handover' }));
    expect(print).toHaveBeenCalledOnce();

    // Close every road out of the depot: nothing can move, so the mission holds.
    goToPage('Road Network');
    for (const name of [/Highmere Stores – Crest Fork/, /Highmere Stores – Westward Fork/]) {
      fireEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(requests.length).toBeGreaterThan(1));
    }
    goToPage('Tactical Map');
    expect(await screen.findByText(/Nothing to play back/)).toBeInTheDocument();
  });
});
