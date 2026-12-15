/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type AuthenticatedRole = 'admin' | 'barber';

export interface AuthResult {
  success: boolean;
  username?: string;
  role?: AuthenticatedRole;
  displayName?: string;
  employeeId?: string;
  error?: string;
  captchaError?: boolean;
}

export interface CaptchaChallenge {
  captchaId: string;
  imageDataUrl: string;
  expiresInSeconds: number;
}

/**
 * Gestor OOP de autenticación de personal (administración y barberos) con verificación CAPTCHA.
 * Verifica credenciales y CAPTCHA en el servidor y mantiene el token Bearer únicamente en memoria JS.
 */
export class AuthManager {
  private bearerToken: string | null = null;
  private authenticatedUsername: string | null = null;
  private authenticatedRole: AuthenticatedRole | null = null;
  private authenticatedDisplayName: string | null = null;
  private authenticatedEmployeeId: string | null = null;

  public isAuthenticated(): boolean {
    return Boolean(this.bearerToken);
  }

  public getToken(): string | null {
    return this.bearerToken;
  }

  public getAuthHeaders(): Record<string, string> {
    if (!this.bearerToken) return {};
    return {
      Authorization: `Bearer ${this.bearerToken}`,
    };
  }

  public getAdminUsername(): string {
    return this.authenticatedUsername || 'adminbarber';
  }

  public getUsername(): string | null {
    return this.authenticatedUsername;
  }

  public getRole(): AuthenticatedRole | null {
    return this.authenticatedRole;
  }

  public getDisplayName(): string | null {
    return this.authenticatedDisplayName;
  }

  public getEmployeeId(): string | null {
    return this.authenticatedEmployeeId;
  }

  public async fetchCaptcha(): Promise<CaptchaChallenge> {
    const response = await fetch('/api/auth/captcha', {
      method: 'GET',
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error('No se pudo cargar el código CAPTCHA.');
    }

    return response.json();
  }

  public async login(
    username: string,
    password: string,
    captchaId: string,
    captchaAnswer: string
  ): Promise<AuthResult> {
    const cleanUser = username.trim();
    const cleanCaptcha = captchaAnswer.trim();

    if (!cleanUser || !password) {
      return {
        success: false,
        error: 'Ingresa el nombre de usuario y la contraseña.',
      };
    }

    if (!captchaId || !cleanCaptcha) {
      return {
        success: false,
        captchaError: true,
        error: 'Ingresa el código CAPTCHA de verificación.',
      };
    }

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: cleanUser,
          password,
          captchaId,
          captchaAnswer: cleanCaptcha,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success || !data?.token) {
        this.clearSession();
        return {
          success: false,
          captchaError: Boolean(data?.captchaError),
          error: data?.error || 'Credenciales incorrectas. Verifica tu usuario y contraseña.',
        };
      }

      const role: AuthenticatedRole = data.role === 'barber' ? 'barber' : 'admin';
      this.bearerToken = String(data.token);
      this.authenticatedUsername = String(data.username || cleanUser);
      this.authenticatedRole = role;
      this.authenticatedDisplayName = data.displayName
        ? String(data.displayName)
        : role === 'barber'
        ? 'Barbero'
        : 'Administrador';
      this.authenticatedEmployeeId = data.employeeId ? String(data.employeeId) : null;

      return {
        success: true,
        username: this.authenticatedUsername,
        role: this.authenticatedRole,
        displayName: this.authenticatedDisplayName,
        employeeId: this.authenticatedEmployeeId || undefined,
      };
    } catch {
      return {
        success: false,
        error: 'No se pudo conectar con el servidor de autenticación.',
      };
    }
  }

  private clearSession(): void {
    this.bearerToken = null;
    this.authenticatedUsername = null;
    this.authenticatedRole = null;
    this.authenticatedDisplayName = null;
    this.authenticatedEmployeeId = null;
  }

  public async logout(): Promise<void> {
    const headers = this.getAuthHeaders();
    this.clearSession();

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers,
      });
    } catch {
      // Ignorar fallos de red al cerrar sesión
    }
  }
}

export const authManager = new AuthManager();
