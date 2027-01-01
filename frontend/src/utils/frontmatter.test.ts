import { describe, expect, it } from 'vitest';
import { parseFrontmatter, setFrontmatterProperty } from './frontmatter';

describe('frontmatter utilities', () => {
  it('parses block lists, inline lists, quotes, numbers, booleans, and dates', () => {
    const content = [
      '---',
      'title: "Hello: World"',
      'status: active',
      'priority: 3',
      'pinned: true',
      'date: 2027-01-01',
      'tags:',
      '- project',
      '- alpha',
      'aliases: [Alpha, "Alpha One"]',
      '---',
      '',
      '# Body',
    ].join('\n');
    const parsed = parseFrontmatter(content);
    expect(parsed.data).toEqual({
      title: 'Hello: World',
      status: 'active',
      priority: 3,
      pinned: true,
      date: '2027-01-01',
      tags: ['project', 'alpha'],
      aliases: ['Alpha', 'Alpha One'],
    });
    expect(parsed.body).toBe('\n\n# Body');
  });

  it('updates one property and keeps unknown blocks byte-for-byte', () => {
    const unknown = 'custom:\n  nested: true\n  list: [a, b]';
    const content = `---\ntitle: Test\ntags:\n- one\n- two\n${unknown}\nstatus: draft\n---\n\n# Body\n`;
    const updated = setFrontmatterProperty(content, 'status', 'active');
    expect(updated).toContain(unknown);
    expect(updated).toContain('title: Test');
    expect(updated).toContain('tags:\n- one\n- two');
    expect(updated).toContain('status: active');
    expect(parseFrontmatter(updated).data.status).toBe('active');
    expect(parseFrontmatter(updated).body).toBe('\n\n# Body\n');
  });

  it('adds, serializes, and removes frontmatter properties', () => {
    const added = setFrontmatterProperty('# Note\n', 'aliases', ['One', 'Two']);
    expect(added).toBe('---\naliases:\n- One\n- Two\n---\n\n# Note\n');

    const dated = setFrontmatterProperty(added, 'date', '2027-01-02');
    expect(dated).toContain('date: "2027-01-02"');
    expect(parseFrontmatter(dated).data.date).toBe('2027-01-02');

    const removed = setFrontmatterProperty(
      setFrontmatterProperty(dated, 'aliases', undefined),
      'date',
      undefined,
    );
    expect(removed).toBe('# Note\n');
  });

  it('quotes values that YAML would otherwise read as another type', () => {
    const content = setFrontmatterProperty('Body', 'status', 'true');
    expect(content).toContain('status: "true"');
    expect(parseFrontmatter(content).data.status).toBe('true');
  });
});
