// The ONLY shape in which a user may leave the API: no passwordHash, no refreshTokenHash.
export const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  status: true,
  createdAt: true,
} as const;
