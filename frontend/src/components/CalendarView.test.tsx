import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CalendarView } from './CalendarView';
import type { NoteSummary } from '../types';

describe('CalendarView', () => {
  it('shows existing daily notes for the current month and opens dates on click', () => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayStr = `${yyyy}-${mm}-${dd}`;

    const notes: NoteSummary[] = [
      { path: `Daily/${todayStr}.md`, title: todayStr, folder: 'Daily', tags: ['daily'], mtime: 1 },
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

    expect(screen.getByText(/1 daily note/i)).toBeInTheDocument();
    expect(screen.getByText(todayStr)).toBeInTheDocument();

    fireEvent.click(screen.getByTitle(`Open Daily/${todayStr}.md`));
    expect(onSelectNote).not.toHaveBeenCalled();
    expect(onOpenDate).toHaveBeenCalledWith(todayStr);

    fireEvent.click(screen.getByText(todayStr));
    expect(onSelectNote).toHaveBeenCalledWith(`Daily/${todayStr}.md`);
  });
});
