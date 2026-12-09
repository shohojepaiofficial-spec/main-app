import { api } from "@/lib/api";
import { DeliveryLocation, MarketingOptIn, PathaoRef, User } from "@/models";

export interface AuthResponse {
  token: string;
  refreshToken: string;
  user: User;
}

// A login/oauth-sync/reset-password request returns this instead of a real
// session when the account has two-step verification enabled — see
// AuthModal's "twoFactor" mode and useOAuthBridge.ts.
export interface TwoFactorChallenge {
  twoFactorRequired: true;
  tempToken: string;
}

export type LoginResult = AuthResponse | TwoFactorChallenge;

export const loginWithEmail = async (email: string, password: string): Promise<LoginResult> => {
  const { data } = await api.post<LoginResult>("/auth/login", { email, password });
  return data;
};

export const verifyTwoFactorLogin = async (tempToken: string, code: string, remember?: boolean): Promise<AuthResponse> => {
  const { data } = await api.post<AuthResponse>("/auth/2fa/verify-login", { tempToken, code, ...(remember ? { remember: true } : {}) });
  return data;
};

export interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
}

export const setupTwoFactor = async (): Promise<TwoFactorSetup> => {
  const { data } = await api.post<TwoFactorSetup>("/auth/2fa/setup");
  return data;
};

export const replaceTwoFactor = async (code: string): Promise<TwoFactorSetup> => {
  const { data } = await api.post<TwoFactorSetup>("/auth/2fa/replace", { code });
  return data;
};

export const confirmTwoFactorReplacement = async (code: string): Promise<AuthResponse & { message: string; backupCodes: string[] }> => {
  const { data } = await api.post<AuthResponse & { message: string; backupCodes: string[] }>("/auth/2fa/replace/confirm", { code });
  return data;
};

export const confirmTwoFactor = async (
  code: string
): Promise<AuthResponse & { message: string; backupCodes: string[] }> => {
  const { data } = await api.post<AuthResponse & { message: string; backupCodes: string[] }>("/auth/2fa/confirm", {
    code,
  });
  return data;
};

export const disableTwoFactor = async (code: string): Promise<AuthResponse & { message: string }> => {
  const { data } = await api.post<AuthResponse & { message: string }>("/auth/2fa/disable", { code });
  return data;
};

export const registerWithEmail = async (
  name: string,
  email: string,
  password: string
): Promise<AuthResponse> => {
  const { data } = await api.post<AuthResponse>("/auth/register", { name, email, password });
  return data;
};

// Refreshes role/permissions for an already-logged-in user — see useRefreshUser.
export const getCurrentUser = async (): Promise<User> => {
  const { data } = await api.get<User>("/auth/me");
  return data;
};

export const updateProfile = async (input: {
  name: string;
  phone?: string;
  image?: File;
}): Promise<User> => {
  const formData = new FormData();
  formData.append("name", input.name);
  formData.append("phone", input.phone ?? "");
  if (input.image) formData.append("image", input.image);

  const { data } = await api.patch<User>("/auth/profile", formData);
  return data;
};

export const changePassword = async (currentPassword: string, newPassword: string): Promise<void> => {
  await api.patch("/auth/password", { currentPassword, newPassword });
};

export const updateDeliveryLocation = async (input: Omit<DeliveryLocation, "pathao"> & { pathao?: PathaoRef }): Promise<User> => {
  const { data } = await api.patch<User>("/auth/delivery-location", input);
  return data;
};

// Always resolves — the server replies the same way whether or not the
// email is registered, so this can't be used to check who has an account.
export const forgotPassword = async (email: string): Promise<{ message: string }> => {
  const { data } = await api.post<{ message: string }>("/auth/forgot-password", { email });
  return data;
};

export const resetPassword = async (token: string, password: string): Promise<LoginResult> => {
  const { data } = await api.post<LoginResult>("/auth/reset-password", { token, password });
  return data;
};

export const verifyEmail = async (token: string): Promise<{ message: string }> => {
  const { data } = await api.post<{ message: string }>("/auth/verify-email", { token });
  return data;
};

export const resendVerificationEmail = async (): Promise<{ message: string }> => {
  const { data } = await api.post<{ message: string }>("/auth/resend-verification");
  return data;
};

export const updateMarketingOptIn = async (input: Partial<MarketingOptIn>): Promise<User> => {
  const { data } = await api.patch<User>("/auth/marketing-opt-in", input);
  return data;
};

// The button on the page a campaign email's unsubscribe link opens — public,
// no login required. A POST, so merely opening the link (as email link
// scanners do) changes nothing. Only ever turns off email marketing.
export const unsubscribeFromMarketing = async (
  uid: string,
  token: string
): Promise<{ message: string }> => {
  const { data } = await api.post<{ message: string }>("/auth/unsubscribe", { uid, token });
  return data;
};
