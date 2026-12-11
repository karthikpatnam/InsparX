// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminRouteGuard } from '../src/App';
import { Claims } from '../src/components/Claims';
import { NotificationBell } from '../src/components/NotificationBell';
import { I18nProvider } from '../src/context/I18nContext';
import * as NotificationContext from '../src/context/NotificationContext';
import { api } from '../src/services/api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Phase 4 Frontend RTL Tests', () => {
  it('NotificationBell displays unread badge, dropdown items, and marks all read', async () => {
    const markAllRead = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(NotificationContext, 'useNotifications').mockReturnValue({
      notifications: [
        {
          id: 'n1',
          userId: 'u1',
          type: 'PAYOUT',
          title: 'UPI Payout Settled (₹255)',
          body: 'Heavy rain payout transferred.',
          read: false,
          createdAt: new Date().toISOString(),
        },
      ],
      unreadCount: 2,
      connected: true,
      loading: false,
      refresh: vi.fn(),
      markAllRead,
      markRead: vi.fn(),
    });

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    );

    expect(screen.getByTestId('notification-badge')).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('button', { name: /notifications/i }));
    expect(screen.getByText('UPI Payout Settled (₹255)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /mark all read/i }));
    expect(markAllRead).toHaveBeenCalledTimes(1);
  });

  it('Claims form omits ZERO_TOUCH option, validates empty title, and submits MANUAL claim', async () => {
    vi.spyOn(api, 'getClaims').mockResolvedValue({
      success: true,
      autoProcessedRate: '0%',
      paidThisMonth: '₹0',
      paidThisMonthValue: 0,
      paidTotal: '₹0',
      paidTotalValue: 0,
      coverageLimit: 35000,
      coverageRemaining: 35000,
      pendingCount: 0,
      approvedReadyCount: 0,
      history: [],
    });

    const createSpy = vi.spyOn(api, 'createClaim').mockResolvedValue({
      success: true,
      autoProcessedRate: '0%',
      paidThisMonth: '₹0',
      paidThisMonthValue: 0,
      paidTotal: '₹0',
      paidTotalValue: 0,
      coverageLimit: 35000,
      coverageRemaining: 35000,
      pendingCount: 1,
      approvedReadyCount: 0,
      history: [
        {
          id: 'c1',
          claimNumber: 'CLM-123456',
          icon: 'CloudRain',
          title: 'Waterlogging in Andheri',
          category: 'WEATHER',
          triggerSource: 'MANUAL',
          status: 'PENDING',
          detail: 'Submitted for telemetry verification',
          amountValue: 255,
          amount: '₹255',
          disruptionHours: 3,
        },
      ],
    });

    render(
      <I18nProvider>
        <MemoryRouter>
          <Claims />
        </MemoryRouter>
      </I18nProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /file manual claim/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /file manual claim/i }));
    expect(screen.queryByText(/zero-touch telemetry \(auto-approve\)/i)).not.toBeInTheDocument();

    const titleInput = screen.getByLabelText(/disruption event title/i);
    fireEvent.change(titleInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /submit claim/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/enter a disruption event title/i);
    expect(createSpy).not.toHaveBeenCalled();

    fireEvent.change(titleInput, { target: { value: 'Waterlogging in Andheri' } });
    fireEvent.click(screen.getByRole('button', { name: /submit claim/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        title: 'Waterlogging in Andheri',
        category: 'WEATHER',
        disruptionHours: 3,
        triggerSource: 'MANUAL',
      });
    });
  });

  it('AdminRouteGuard blocks worker role and permits admin role', () => {
    const { rerender } = render(
      <AdminRouteGuard user={{ role: 'worker' }}>
        <div>Secret Admin Content</div>
      </AdminRouteGuard>
    );
    expect(screen.getByText(/admin access required/i)).toBeInTheDocument();
    expect(screen.queryByText('Secret Admin Content')).not.toBeInTheDocument();

    rerender(
      <AdminRouteGuard user={{ role: 'admin' }}>
        <div>Secret Admin Content</div>
      </AdminRouteGuard>
    );
    expect(screen.getByText('Secret Admin Content')).toBeInTheDocument();
  });
});
