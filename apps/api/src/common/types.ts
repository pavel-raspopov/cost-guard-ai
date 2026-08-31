/** Identity attached to the request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  email: string | null;
}
