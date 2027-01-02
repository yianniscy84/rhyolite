import { describe, expect, it } from 'vitest';
import { extractPromptVariables, renderTemplate } from './templates';

describe('templates utils', () => {
  it('extracts unique prompt variables in order', () => {
    const tpl = 'Status: {{prompt:Status}}\nOwner: {{prompt:Owner}}\nAgain: {{prompt:status}}';
    expect(extractPromptVariables(tpl)).toEqual(['Status', 'Owner']);
  });

  it('renders built-in and prompt placeholders', () => {
    const tpl = '# {{title}}\nDate: {{date}} {{time}}\nFolder: {{folder}}\nStatus: {{prompt:Status}}';
    expect(
      renderTemplate(tpl, {
        title: 'Sprint Plan',
        date: '2027-01-02',
        time: '14:30',
        folder: 'Projects',
        prompts: { Status: 'Active' },
      }),
    ).toBe('# Sprint Plan\nDate: 2027-01-02 14:30\nFolder: Projects\nStatus: Active');
  });

  it('replaces missing prompt values with empty string', () => {
    expect(renderTemplate('Note: {{prompt:Topic}}', {})).toBe('Note: ');
  });
});
