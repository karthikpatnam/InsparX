// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '../src/components/LoginPage';
import { api } from '../src/services/api';

beforeEach(() => {
  vi.spyOn(api, 'getAuthConfig').mockResolvedValue({
    success: true,
    googleClientId: null,
    supabaseUrl: null,
    supabaseAnonKey: null,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LoginPage UX, Password Suggest, Google Suggest & Auto-Detect', () => {
  it('exposes proper form/input autocomplete attributes for browser password suggestions', async () => {
    render(
      <MemoryRouter>
        <LoginPage onLogin={vi.fn()} />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/email or mobile number/i);
    const passwordInput = screen.getByLabelText(/^password$/i);

    expect(emailInput).toHaveAttribute('name', 'username');
    expect(emailInput).toHaveAttribute('autocomplete', 'username');
    expect(passwordInput).toHaveAttribute('name', 'password');
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    const signupEmail = screen.getByLabelText(/email address/i);
    const signupPassword = screen.getByLabelText(/^password$/i);
    const confirmPassword = screen.getByLabelText(/confirm password/i);

    expect(signupEmail).toHaveAttribute('autocomplete', 'username');
    expect(signupPassword).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmPassword).toHaveAttribute('autocomplete', 'new-password');
  });

  it('shows email domain suggestions and fills selected domain', async () => {
    render(
      <MemoryRouter>
        <LoginPage onLogin={vi.fn()} />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/email or mobile number/i);
    fireEvent.change(emailInput, { target: { value: 'rahul' } });

    const gmailChip = screen.getByRole('button', { name: 'rahul@gmail.com' });
    expect(gmailChip).toBeInTheDocument();
    fireEvent.click(gmailChip);

    expect(emailInput).toHaveValue('rahul@gmail.com');
  });

  it('auto-detects 10-digit mobile number and triggers OTP flow on submit', async () => {
    const sendOtpSpy = vi.spyOn(api, 'sendOTP').mockResolvedValue({
      success: true,
      message: 'OTP sent successfully',
      otpToken: 'tok-123',
      demoOtp: '654321',
    });

    render(
      <MemoryRouter>
        <LoginPage onLogin={vi.fn()} />
      </MemoryRouter>
    );

    const input = screen.getByLabelText(/email or mobile number/i);
    fireEvent.change(input, { target: { value: '9876543210' } });

    expect(screen.getByText(/mobile detected/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /send otp code/i }));

    await waitFor(() => {
      expect(sendOtpSpy).toHaveBeenCalledWith('9876543210');
    });
    expect(screen.getByText('654321')).toBeInTheDocument();
  });

  it('generates a strong suggested password in Create account mode', async () => {
    render(
      <MemoryRouter>
        <LoginPage onLogin={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    fireEvent.click(screen.getByRole('button', { name: /suggest password/i }));

    const pw = (screen.getByLabelText(/^password$/i) as HTMLInputElement).value;
    const confirm = (screen.getByLabelText(/confirm password/i) as HTMLInputElement).value;

    expect(pw.length).toBeGreaterThanOrEqual(12);
    expect(pw).toMatch(/[A-Za-z]/);
    expect(pw).toMatch(/[0-9]/);
    expect(confirm).toBe(pw);
  });

  it('signs in with email and password and does not render demo login buttons', async () => {
    const loginSpy = vi.spyOn(api, 'loginWithEmail').mockResolvedValue({
      success: true,
      token: 'jwt-123',
      user: { email: 'rider@insparx.in', role: 'worker', onboarded: true },
    });
    const onLogin = vi.fn();

    render(
      <MemoryRouter>
        <LoginPage onLogin={onLogin} />
      </MemoryRouter>
    );

    expect(screen.queryByRole('button', { name: /worker demo/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /admin access/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /partner portal/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/email or mobile number/i), {
      target: { value: 'rider@insparx.in' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith({
        email: 'rider@insparx.in',
        password: 'StrongPass1',
      });
      expect(onLogin).toHaveBeenCalledTimes(1);
    });
  });
});
