export type UserRole = 'customer' | 'seller' | 'admin';

/** What @CurrentUser() returns: identity comes ONLY from the signed token. */
export interface AuthUser {
  id: string;
  role: UserRole;
}

export interface JwtPayload {
  sub: string;
  typ: 'access' | 'refresh';
  role?: UserRole; // access tokens only
  jti?: string; // refresh tokens only (makes every refresh token unique)
}
