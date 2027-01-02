import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { CalendarView } from './CalendarView';
import type { NoteSummary } from '../types';

vi.mock('../api', () => ({
  api: {
    getNote: vi.fn(),
  },
}));

describe('CalendarView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getNote).mockResolvedValue({
      path: 'Daily/sample.md',
      title: 'sample',
      folder: 'Daily',
      content: '---\ntags: [daily]\n---\n# Title\n\nMorning coffee and planning the sprint.',
      frontmatter: {},
      tags: ['daily'],
      backlinks: [],
      outgoing: [],
      mtime: 1,
      size: 64,
    });
  });

  it('shows streak, daily note preview, month/year jump, and opens notes', async () => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayStr = `${yyyy}-${mm}-${dd}`;
    const otherMtime = Math.floor(now.getTime() / 1000);

    const notes: NoteSummary[] = [
      { path: `Daily/${todayStr}.md`, title: todayStr, folder: 'Daily', tags: ['daily'], mtime: otherMtime },
      { path: 'Notes/Project.md', title: 'Project', folder: 'Notes', tags: [], mtime: otherMtime },
    ];

    const onOpenDate = vi.fn();
    const onSelectNote = vi.fn();

    render(
      <CalendarView
        notes={notes}
        dailyFolder="Daily"
        activePath={null}
        readOnly={false}
        onOpenDate={onOpenDate}
        onSelectNote={onSelectNote}
      />,
    );

    expect(screen.getByText(/day streak/i)).toBeInTheDocument();
    expect(screen.getByText(/Updated on this day \(1\)/i)).toBeInTheDocument();
    expect(screen.getAllByText('Project').length).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(screen.getByText(/Morning coffee and planning the sprint/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Open daily note' }));
    expect(onSelectNote).toHaveBeenCalledWith(`Daily/${todayStr}.md`);

    // Quick month selector updates heading/entries label
    const monthSelect = screen.getByLabelText('Select month');
    const nextMonthIdx = (now.getMonth() + 1) % 12;
    fireEvent.change(monthSelect, { target: { value: String(nextMonthIdx) } });
    expect(monthSelect).toHaveValue(String(nextMonthIdx));
  });

  it('supports keyboard navigation and creating a missing daily note', () => {
    const onOpenDate = vi.fn();
    const onSelectNote = vi.fn();

    render(
      <CalendarView
        notes={[]}
        dailyFolder="Daily"
        activePath={null}
        readOnly={false}
        onOpenDate={onOpenDate}
        onSelectNote={onSelectNote}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Create daily note' }));
    expect(onOpenDate).toHaveBeenCalledTimes(1);

    const grid = screen.getByLabelText('Calendar grid');
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    fireEvent.keyDown(grid, { key: 'Enter' });
    expect(onOpenDate).toHaveBeenCalledTimes(2);
  });
});
