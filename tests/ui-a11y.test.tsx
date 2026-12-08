import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { createHandlers } from '@lumenair/server/handler';
import { getScenario } from '@lumenair/core/scenarios';
import { App } from '@lumenair/web/App';
import { manifestToMarkdown } from '@lumenair/web/lib/exportManifest';
import { createProjector } from '@lumenair/web/lib/projection';

type Body = Record<string, unknown>;
let requests: Body[] = [];
let dispatchStatus = 200;
let healthOk = true;

function installFetch() {
  const handlers = createHandlers();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/health') {
        return healthOk
          ? Response.json(handlers.health().body)
          : Promise.reject(new Error('offline'));
      }
      const body = JSON.parse(init?.body as string) as Body;
      requests.push(body);
      if (dispatchStatus !== 200) {
        return Response.json(
          { error: 'Rate limit exceeded', requestId: 'abcdef1234' },
          { status: dispatchStatus },
        );
      }
      const result = await handlers.dispatch(body, { ip: `ui-${requests.length}`, bodyBytes: 100 });
      return Response.json(result.body, { status: result.status });
    }),
  );
}

async function renderReady() {
  const view = render(<App />);
  await screen.findByText('South Berm', { selector: 'dd' });
  return view;
}

function goToPage(name: string) {
  const nav = screen.getByRole('navigation', { name: 'Pages' });
  fireEvent.click(within(nav).getByRole('button', { name }));
}

beforeEach(() => {
  requests = [];
  dispatchStatus = 200;
  healthOk = true;
  localStorage.clear();
  window.location.hash = '';
  installFetch();
});
afterEach(() => vi.unstubAllGlobals());

describe('command center accessibility', () => {
  it('has landmarks, a skip link and zero axe violations before and after dispatch', async () => {
    const { container } = render(<App />);
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main',
    );
    expect(screen.getByRole('complementary')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);

    await screen.findByText('South Berm', { selector: 'dd' });
    goToPage('Tactical Map');
    expect(screen.getByRole('img', { name: /Regional operations map/ })).toBeInTheDocument();
    goToPage('Agent Pipeline');
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    goToPage('Cargo & Kits');
    expect(screen.getByRole('table', { name: /Loaded kits/ })).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('re-dispatches when a road is blocked or wind is raised', async () => {
    await renderReady();
    goToPage('Road Network');
    const road = screen.getByRole('button', { name: /Westward Fork – South Berm/ });
    expect(road).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(road);
    expect(road).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ overrides: { blockedEdgeIds: ['r4'] } }),
    );
    goToPage('Command Home');
    expect(await screen.findByText('East Berm', { selector: 'dd' })).toBeInTheDocument();

    goToPage('Road Network');
    fireEvent.click(screen.getByRole('button', { name: '+ 5 km/h' }));
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ overrides: { windKmh: 23 } }));
    expect(screen.getByLabelText('Current wind speed')).toHaveTextContent('23 km/h');
    fireEvent.click(screen.getByRole('button', { name: '− 5 km/h' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset what-if changes' }));
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ overrides: { blockedEdgeIds: [] } }),
    );
    fireEvent.click(road);
    fireEvent.click(road);
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ overrides: { blockedEdgeIds: [] } }),
    );
  });

  it('switches scenario, mode and note', async () => {
    await renderReady();
    fireEvent.click(screen.getByRole('radio', { name: /Gale Stand-down/ }));
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ scenarioId: 'high-wind-abort' }));
    goToPage('Tactical Map');
    await screen.findByText(/truck-only, ETA/);
    goToPage('Cargo & Kits');
    expect(screen.getAllByText(/WIND_LIMIT/).length).toBeGreaterThan(0);

    goToPage('Command Home');
    fireEvent.click(screen.getByRole('radio', { name: 'Live AI (Gemini)' }));
    fireEvent.change(screen.getByLabelText('Operator crisis note'), {
      target: { value: 'Bridge out' },
    });
    expect(screen.getByText(/10\/\s*500 characters/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dispatch swarm' }));
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({
        mode: 'live',
        note: 'Bridge out',
        scenarioId: 'high-wind-abort',
      }),
    );
    expect(screen.getByText(/No server API key configured/)).toBeInTheDocument();
  });

  it('restores a persisted theme', async () => {
    localStorage.setItem('lumenair-theme', 'light');
    await renderReady();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('toggles the theme and persists it', async () => {
    await renderReady();
    const toggle = screen.getByRole('button', { name: 'Light mode' });
    act(() => toggle.click());
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('lumenair-theme')).toBe('light');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('exports the manifest as JSON and Markdown', async () => {
    const createObjectURL = vi.fn(() => 'blob:x');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    await renderReady();
    goToPage('Cargo & Kits');
    const manifest = screen.getByRole('region', { name: /Mission manifest/ });
    fireEvent.click(within(manifest).getByRole('button', { name: 'Export JSON' }));
    fireEvent.click(within(manifest).getByRole('button', { name: 'Export Markdown' }));
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    expect(click).toHaveBeenCalledTimes(2);
    click.mockRestore();
  });

  it('announces errors with role=alert and handles an offline health check', async () => {
    dispatchStatus = 429;
    healthOk = false;
    const { container } = render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Rate limit exceeded (ref abcdef12)',
    );
    expect(screen.getByText('Server status unknown')).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('UI helpers', () => {
  it('renders a Markdown manifest', async () => {
    const res = await createHandlers().dispatch(
      { scenarioId: 'high-wind-abort' },
      { ip: 'md', bodyBytes: 10 },
    );
    const md = manifestToMarkdown(res.body as never, getScenario('high-wind-abort'));
    expect(md).toContain('# Mission MSN-');
    expect(md).toContain('## Deferred kits');
    expect(md).toContain('WIND_LIMIT');
  });

  it('projects coordinates into the viewport', () => {
    const project = createProjector(
      [
        { lat: 0, lon: 0 },
        { lat: 1, lon: 1 },
      ],
      { width: 100, height: 100, padding: 10 },
    );
    const a = project({ lat: 1, lon: 0 });
    expect(a.y).toBeCloseTo(10, 0);
    const single = createProjector([{ lat: 5, lon: 5 }], { width: 100, height: 100, padding: 0 });
    expect(Number.isFinite(single({ lat: 5, lon: 5 }).x)).toBe(true);
  });
});
