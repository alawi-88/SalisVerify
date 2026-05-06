import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sidebar } from '../Sidebar';

// Mock auth-context
const mockLogout = jest.fn();
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    user: { id: '1', email: 'admin@salis.com', name: 'Platform Admin', role: 'super_admin' },
    logout: mockLogout,
  }),
}));

// Mock next/link
jest.mock('next/link', () => {
  return function MockLink({ children, href, ...props }: Record<string, unknown>) {
    return <a href={href as string} {...props}>{children as React.ReactNode}</a>;
  };
});

// Mock next/navigation
jest.mock('next/navigation', () => ({
  usePathname: () => '/',
}));

// Mock clsx
jest.mock('clsx', () => ({
  clsx: (...args: unknown[]) => args.filter(Boolean).join(' '),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Sidebar', () => {
  it('renders navigation links', () => {
    render(<Sidebar />);

    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Tenants')).toBeInTheDocument();
    expect(screen.getByText('Providers')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();
    expect(screen.getByText('Platform Stats')).toBeInTheDocument();
    expect(screen.getByText('Audit Logs')).toBeInTheDocument();
  });

  it('renders user info', () => {
    render(<Sidebar />);

    expect(screen.getByText('Platform Admin')).toBeInTheDocument();
    expect(screen.getByText('admin@salis.com')).toBeInTheDocument();
    // Avatar shows first letter
    expect(screen.getByText('P')).toBeInTheDocument();
  });

  it('renders SALIS branding', () => {
    render(<Sidebar />);

    expect(screen.getAllByText('SALIS').length).toBeGreaterThan(0);
    expect(screen.getByText('Admin Console')).toBeInTheDocument();
  });

  it('renders version', () => {
    render(<Sidebar />);

    expect(screen.getByText(/Salis Platform v/)).toBeInTheDocument();
  });

  it('calls logout when Sign out is clicked', async () => {
    const user = userEvent.setup();
    render(<Sidebar />);

    await user.click(screen.getByText('Sign out'));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('renders mobile overlay when isOpen is true', () => {
    const onClose = jest.fn();
    const { container } = render(<Sidebar isOpen={true} onClose={onClose} />);

    // Should have the backdrop overlay
    const backdrop = container.querySelector('.fixed.inset-0');
    expect(backdrop).toBeInTheDocument();
  });

  it('does not render mobile overlay when isOpen is false', () => {
    const { container } = render(<Sidebar isOpen={false} onClose={jest.fn()} />);

    // Should not have the backdrop overlay
    const backdrop = container.querySelector('.fixed.inset-0.bg-black\\/50');
    expect(backdrop).not.toBeInTheDocument();
  });
});
