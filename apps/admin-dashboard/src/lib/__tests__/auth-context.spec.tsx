import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider, useAuth } from '../auth-context';
import { adminApi } from '../api';

// Mock the api module
jest.mock('../api', () => ({
  adminApi: {
    auth: {
      login: jest.fn(),
      refresh: jest.fn(),
      logout: jest.fn(),
      me: jest.fn(),
    },
  },
}));

// Mock next/navigation
const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), prefetch: jest.fn() }),
  usePathname: () => '/',
}));

const mockedApi = adminApi as jest.Mocked<typeof adminApi>;

// Test component that exposes auth state
function TestConsumer() {
  const { user, isLoading, isAuthenticated, login, logout } = useAuth();
  return (
    <div>
      <div data-testid="loading">{isLoading ? 'loading' : 'ready'}</div>
      <div data-testid="authenticated">{isAuthenticated ? 'yes' : 'no'}</div>
      <div data-testid="user">{user ? user.email : 'none'}</div>
      <button data-testid="login" onClick={() => login('test@test.com', 'pass')}>Login</button>
      <button data-testid="logout" onClick={() => logout()}>Logout</button>
    </div>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  mockPush.mockClear();
});

describe('AuthProvider', () => {
  it('starts in loading state when token exists', () => {
    localStorage.setItem('adminToken', 'some-token');
    (mockedApi.auth.me as jest.Mock).mockImplementation(() => new Promise(() => {})); // never resolves
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );
    expect(screen.getByTestId('loading')).toHaveTextContent('loading');
  });

  it('sets not authenticated when no token exists', async () => {
    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );
    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('ready');
    });
    expect(screen.getByTestId('authenticated')).toHaveTextContent('no');
  });

  it('validates session from stored token on mount', async () => {
    localStorage.setItem('adminToken', 'fake-token');
    (mockedApi.auth.me as jest.Mock).mockResolvedValue({
      id: '1',
      email: 'admin@salis.com',
      name: 'Admin',
      role: 'super_admin',
    });

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('ready');
    });
    expect(screen.getByTestId('authenticated')).toHaveTextContent('yes');
    expect(screen.getByTestId('user')).toHaveTextContent('admin@salis.com');
    expect(mockedApi.auth.me).toHaveBeenCalled();
  });

  it('redirects to login when me() fails and no refresh token', async () => {
    localStorage.setItem('adminToken', 'expired-token');
    (mockedApi.auth.me as jest.Mock).mockRejectedValue(new Error('Unauthorized'));

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('ready');
    });
    expect(screen.getByTestId('authenticated')).toHaveTextContent('no');
    expect(mockPush).toHaveBeenCalledWith('/login');
  });

  it('attempts refresh when me() fails but refresh token exists', async () => {
    localStorage.setItem('adminToken', 'expired-token');
    localStorage.setItem('adminRefreshToken', 'valid-refresh');
    (mockedApi.auth.me as jest.Mock)
      .mockRejectedValueOnce(new Error('Unauthorized'))
      .mockResolvedValueOnce({
        id: '1',
        email: 'admin@salis.com',
        name: 'Admin',
        role: 'super_admin',
      });
    (mockedApi.auth.refresh as jest.Mock).mockResolvedValue({
      accessToken: 'new-token',
      refreshToken: 'new-refresh',
    });

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('yes');
    });
    expect(mockedApi.auth.refresh).toHaveBeenCalledWith('valid-refresh');
    expect(localStorage.setItem).toHaveBeenCalledWith('adminToken', 'new-token');
  });

  it('login stores tokens and sets user', async () => {
    const user = userEvent.setup();
    (mockedApi.auth.me as jest.Mock).mockRejectedValue(new Error('No token'));
    (mockedApi.auth.login as jest.Mock).mockResolvedValue({
      accessToken: 'access-123',
      refreshToken: 'refresh-123',
      expiresIn: 3600,
      user: { id: '1', email: 'test@test.com', name: 'Test', role: 'admin' },
    });

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('ready');
    });

    await user.click(screen.getByTestId('login'));

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('yes');
    });
    expect(localStorage.setItem).toHaveBeenCalledWith('adminToken', 'access-123');
    expect(localStorage.setItem).toHaveBeenCalledWith('adminRefreshToken', 'refresh-123');
    expect(mockPush).toHaveBeenCalledWith('/');
  });

  it('logout clears tokens and redirects', async () => {
    const user = userEvent.setup();
    localStorage.setItem('adminToken', 'fake-token');
    (mockedApi.auth.me as jest.Mock).mockResolvedValue({
      id: '1',
      email: 'admin@salis.com',
      name: 'Admin',
      role: 'super_admin',
    });
    (mockedApi.auth.logout as jest.Mock).mockResolvedValue(undefined);

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('yes');
    });

    await user.click(screen.getByTestId('logout'));

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('no');
    });
    expect(localStorage.removeItem).toHaveBeenCalledWith('adminToken');
    expect(localStorage.removeItem).toHaveBeenCalledWith('adminRefreshToken');
    expect(mockPush).toHaveBeenCalledWith('/login');
  });

  it('logout still clears tokens when API call fails', async () => {
    const user = userEvent.setup();
    localStorage.setItem('adminToken', 'fake-token');
    (mockedApi.auth.me as jest.Mock).mockResolvedValue({
      id: '1',
      email: 'admin@salis.com',
      name: 'Admin',
      role: 'super_admin',
    });
    (mockedApi.auth.logout as jest.Mock).mockRejectedValue(new Error('Network error'));

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('yes');
    });

    await user.click(screen.getByTestId('logout'));

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('no');
    });
    expect(localStorage.removeItem).toHaveBeenCalledWith('adminToken');
    expect(mockPush).toHaveBeenCalledWith('/login');
  });
});

describe('useAuth', () => {
  it('throws when used outside AuthProvider', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => render(<TestConsumer />)).toThrow('useAuth must be used within AuthProvider');

    consoleError.mockRestore();
  });
});
