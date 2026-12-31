import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SearchPanel, TagsPanel, TasksPanel } from './SidebarPanels';

describe('SidebarPanels', () => {
  it('supports search filter chips and keyboard selection', () => {
    const onQueryChange = vi.fn();
    const onActiveIndexChange = vi.fn();
    const onSelectNote = vi.fn();

    render(
      <SearchPanel
        query="welcome"
        results={[
          {
            path: 'Welcome.md',
            title: 'Welcome',
            folder: '',
            tags: ['tour'],
            snippet: 'Welcome to Rhyolite',
            score: 100,
          },
        ]}
        activeIndex={0}
        onQueryChange={onQueryChange}
        onClear={vi.fn()}
        onActiveIndexChange={onActiveIndexChange}
        onSelectNote={onSelectNote}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'has:task' }));
    expect(onQueryChange).toHaveBeenCalledWith('welcome has:task');

    const input = screen.getByPlaceholderText(/Search or tag:/i);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelectNote).toHaveBeenCalledWith('Welcome.md');
  });

  it('groups tasks by note and filters them', () => {
    const onToggleTask = vi.fn();
    const onSelectNote = vi.fn();

    render(
      <TasksPanel
        tasks={[
          { path: 'A.md', title: 'Alpha', line: 1, text: 'Buy milk', checked: false },
          { path: 'A.md', title: 'Alpha', line: 2, text: 'Walk dog', checked: true },
        ]}
        filter=""
        showCompleted
        readOnly={false}
        onFilterChange={vi.fn()}
        onShowCompletedChange={vi.fn()}
        onToggleTask={onToggleTask}
        onSelectNote={onSelectNote}
      />,
    );

    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Buy milk'));
    expect(onToggleTask).toHaveBeenCalledWith('A.md', 1);
  });

  it('renders tag pills and matching notes', () => {
    const onSelectTag = vi.fn();
    const onSelectNote = vi.fn();

    render(
      <TagsPanel
        tags={[{ tag: 'tour', count: 1, notes: ['Tour/Intro.md'] }]}
        selectedTag="tour"
        activeTagObj={{ tag: 'tour', count: 1, notes: ['Tour/Intro.md'] }}
        onSelectTag={onSelectTag}
        onSelectNote={onSelectNote}
      />,
    );

    fireEvent.click(screen.getByText('Intro'));
    expect(onSelectNote).toHaveBeenCalledWith('Tour/Intro.md');
  });
});
