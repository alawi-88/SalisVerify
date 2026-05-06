import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoginPage from '../page';

// Mock auth-context
const mockLogin = jest.fn();
let mockIsLoading = false;
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    login: mockLogin,
    isLoading: mockIsLoading,
    user: null,
    isAuthenticated: false,
    logout: jest.fn(),
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockIsLoading = false;
  mockLogin.mockReset();
});

describe('LoginPage', () => {
  it('renders login form with email and password fields', () => {
    render(<LoginPage />);

    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('renders SALIS branding', () => {
    render(<LoginPage />);

    expect(screen.getByText('SALIS')).toBeInTheDocument();
    expect(screen.getByText('Admin Console')).toBeInTheDocument();
  });

  it('shows loading spinner when auth is loading', () => {
    mockIsLoading = true;
    const { container } = render(<LoginPage />);

    // Should show spinner, not form
    expect(container.querySelector('.animate-spin')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('submit button is disabled when fields are empty', () => {
    render(<LoginPage />);

    const button = screen.getByRole('button', { name: 'Sign in' });
    expect(button).toBeDisabled();
  });

  it('submit button enables when both fields have values', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'admin@salis.com');
    await user.type(screen.getByLabelText('Password'), 'password123');

    const button = screen.getByRole('button', { name: 'Sign in' });
    expect(button).not.toBeDisabled();
  });

  it('calls login with email and password on submit', async () => {
    mockLogin.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'admin@salis.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('admin@salis.com', 'password123');
    });
  });

  it('displays error message when login fails', async () => {
    mockLogin.mockRejectedValue(new Error('Invalid email or password'));
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'admin@salis.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByText('Invalid email or password')).toBeInTheDocument();
    });
  });

  it('shows "Signing in..." text during submission', async () => {
    // Make login hang to keep isSubmitting true
    mockLogin.mockImplementation(() => new Promise(() => {}));
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(screen.getByLabelText('Email'), 'admin@salis.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByText('Signing in...')).toBeInTheDocument();
    });
  });
});
