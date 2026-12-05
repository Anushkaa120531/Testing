import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export interface UserData {
  fullName: string;
  email: string;
}

export interface RegisteredUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: 'user' | 'admin';
  lastLogin: string;
  status: 'active' | 'disabled';
}

interface UserContextType {
  userData: UserData;
  registeredUsers: RegisteredUser[];
  updateUserData: (data: Partial<UserData>) => void;
  recordLoginUser: (params: { fullName?: string; email: string; role?: 'user' | 'admin' }) => void;
  toggleRegisteredUserStatus: (userId: string) => void;
}

const CURRENT_USER_KEY = 'testhub_current_user';
const USERS_LIST_KEY = 'testhub_registered_users';

const UserContext = createContext<UserContextType | undefined>(undefined);

function toUsername(nameOrEmail: string) {
  const base = nameOrEmail.includes('@') ? nameOrEmail.split('@')[0] : nameOrEmail;
  const cleaned = base.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '_');
  return cleaned || 'user';
}

function formatNameFromEmail(email: string) {
  const localPart = email.split('@')[0] || 'User';
  return localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function loadUsers(): RegisteredUser[] {
  try {
    return JSON.parse(localStorage.getItem(USERS_LIST_KEY) || '[]');
  } catch {
    return [];
  }
}

function loadCurrentUser(): UserData {
  try {
    const saved = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null');
    if (saved && (saved.fullName || saved.email)) {
      return {
        fullName: saved.fullName || formatNameFromEmail(saved.email),
        email: saved.email || '',
      };
    }
  } catch {
    // ignore storage parse error
  }
  return {
    fullName: 'Anushka Berwal',
    email: '',
  };
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [userData, setUserData] = useState<UserData>(() => loadCurrentUser());
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUser[]>(() => loadUsers());

  useEffect(() => {
    try {
      localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(userData));
    } catch {
      // ignore storage error
    }
  }, [userData]);

  useEffect(() => {
    try {
      localStorage.setItem(USERS_LIST_KEY, JSON.stringify(registeredUsers));
    } catch {
      // ignore storage error
    }
  }, [registeredUsers]);

  const recordLoginUser = ({
    fullName,
    email,
    role = 'user',
  }: {
    fullName?: string;
    email: string;
    role?: 'user' | 'admin';
  }) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return;

    const resolvedName =
      (fullName && fullName.trim()) ||
      (userData.email.toLowerCase() === normalizedEmail && userData.fullName) ||
      formatNameFromEmail(normalizedEmail);

    setUserData({ fullName: resolvedName, email: normalizedEmail });

    const nowIso = new Date().toISOString();
    setRegisteredUsers((prev) => {
      const existingIndex = prev.findIndex((u) => u.email.toLowerCase() === normalizedEmail);
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          fullName: resolvedName,
          username: toUsername(resolvedName || normalizedEmail),
          role,
          lastLogin: nowIso,
        };
        return updated;
      }
      const nextUser: RegisteredUser = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        username: toUsername(resolvedName || normalizedEmail),
        fullName: resolvedName,
        email: normalizedEmail,
        role,
        lastLogin: nowIso,
        status: 'active',
      };
      return [nextUser, ...prev];
    });
  };

  const updateUserData = (data: Partial<UserData>) => {
    setUserData((prev) => {
      const next = { ...prev, ...data };
      if (next.email) {
        const normalizedEmail = next.email.trim().toLowerCase();
        setRegisteredUsers((users) => {
          const idx = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);
          if (idx >= 0) {
            const copy = [...users];
            copy[idx] = {
              ...copy[idx],
              fullName: next.fullName,
              username: toUsername(next.fullName || normalizedEmail),
            };
            return copy;
          }
          return [
            {
              id: `${Date.now()}`,
              username: toUsername(next.fullName || normalizedEmail),
              fullName: next.fullName,
              email: normalizedEmail,
              role: 'user',
              lastLogin: new Date().toISOString(),
              status: 'active',
            },
            ...users,
          ];
        });
      }
      return next;
    });
  };

  const toggleRegisteredUserStatus = (userId: string) => {
    setRegisteredUsers((prev) =>
      prev.map((u) =>
        u.id === userId ? { ...u, status: u.status === 'active' ? 'disabled' : 'active' } : u
      )
    );
  };

  return (
    <UserContext.Provider
      value={{
        userData,
        registeredUsers,
        updateUserData,
        recordLoginUser,
        toggleRegisteredUserStatus,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
}
