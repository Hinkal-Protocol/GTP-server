export interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  hasAccess: boolean;
}
