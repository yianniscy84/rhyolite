import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { LoginPage } from './LoginPage';

vi.mock('../api', () => ({
  api: {
    login: vi.fn(),
    register: vi.fn(),
  },
}));

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('signs in when in login mode', async () => {
    const onSuccess = vi.fn();
    vi.mocked(api.login).mockResolvedValue({
      authenticated: true,
      username: 'alice',
      role: 'admin',
    });

    render(<LoginPage mode="login" theme="dark" onToggleTheme={vi.fn()} onSuccess={onSuccess} />);

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(api.login).toHaveBeenCalledWith('alice', 'secret123', true);
      expect(onSuccess).toHaveBeenCalledWith('alice', 'admin', false);
    });
  });

  it('shows first-run admin registration and validates matching passwords', async () => {
    const onSuccess = vi.fn();
    vi.mocked(api.register).mockResolvedValue({
      authenticated: true,
      username: 'admin',
      role: 'admin',
    });

    render(<LoginPage mode="register" theme="dark" onToggleTheme={vi.fn()} onSuccess={onSuccess} />);

    expect(screen.getByRole('heading', { name: 'Create admin account' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
    expect(api.register).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(api.register).toHaveBeenCalledWith('admin', 'password123', true);
      expect(onSuccess).toHaveBeenCalledWith('admin', 'admin', true);
    });
  });

  it('toggles between sign in and registration when allowRegistration is true', () => {
    render(
      <LoginPage
        mode="login"
        allowRegistration
        theme="dark"
        onToggleTheme={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('hides self-registration link when allowRegistration is false', () => {
    render(
      <LoginPage
        mode="login"
        allowRegistration={false}
        theme="dark"
        onToggleTheme={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument();
  });
});
