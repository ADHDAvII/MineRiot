import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { User, ConfirmationResult } from 'firebase/auth';
import {
  subscribeToAuth,
  signInWithEmail as fbSignInEmail,
  signInWithGoogle as fbSignInGoogle,
  sendPhoneOtp as fbSendPhoneOtp,
  verifyPhoneOtp as fbVerifyPhoneOtp,
  signOutUser,
  syncUserProfile,
  UserProfile,
  setupRecaptcha
} from '../firebase/auth';
import { isFirebaseConfigured } from '../firebase/config';
import {
  acceptIamInvite,
  claimFounderCto as claimFounderCtoApi,
  fetchIamStatus,
  loginWithIam,
  logoutIamSession,
  registerFirstAdmin,
  registerStandardUser,
  updateMyIamProfile,
  type IamUser,
} from '../services/iamClient';

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  isLoading: boolean;
  authError: string | null;
  profileLoadError: string | null;
  isFirebaseConfigured: boolean;
  iamEnabled: boolean;
  hasAdmin: boolean;
  hasFounder: boolean;
  demoEnabled: boolean;
  iamUser: IamUser | null;
  iamLoading: boolean;
  refreshIamStatus: () => Promise<void>;
  loginIam: (identifier: string, password: string) => Promise<IamUser>;
  registerAdmin: (payload: {
    email?: string;
    username?: string;
    phone?: string;
    password: string;
    displayName: string;
    setupKey: string;
    asFounder?: boolean;
    title?: string;
  }) => Promise<IamUser>;
  registerUser: (payload: {
    email?: string;
    username?: string;
    phone?: string;
    password: string;
    displayName: string;
  }) => Promise<IamUser>;
  acceptInvite: (payload: {
    inviteToken: string;
    password: string;
    displayName: string;
    email?: string;
    username?: string;
    phone?: string;
  }) => Promise<IamUser>;
  claimFounderCto: (setupKey: string) => Promise<IamUser>;
  logoutIam: () => Promise<void>;
  updateIamProfile: (payload: {
    displayName?: string;
    email?: string;
    username?: string;
    phone?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<IamUser>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendPhoneOtp: (phone: string, containerId: string) => Promise<ConfirmationResult>;
  verifyPhoneOtp: (confirmationResult: ConfirmationResult, otp: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [iamEnabled, setIamEnabled] = useState(false);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [hasFounder, setHasFounder] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [iamUser, setIamUser] = useState<IamUser | null>(null);
  const [iamLoading, setIamLoading] = useState(true);
  const profileLoadRef = useRef(0);

  const refreshIamStatus = async () => {
    const status = await fetchIamStatus();
    if (status) {
      setIamEnabled(true);
      setHasAdmin(status.hasAdmin);
      setHasFounder(status.hasFounder);
      setDemoEnabled(status.demoEnabled);
      setIamUser(status.currentUser);
    } else {
      setIamEnabled(false);
    }
    setIamLoading(false);
  };

  useEffect(() => {
    void refreshIamStatus();
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToAuth((currentUser) => {
      const requestId = ++profileLoadRef.current;
      setUser(currentUser);
      setUserProfile(null);
      setProfileLoadError(null);
      setIsLoading(Boolean(currentUser && isFirebaseConfigured));

      if (!currentUser || !isFirebaseConfigured) {
        setIsLoading(false);
        return;
      }

      void syncUserProfile(currentUser)
        .then((profile) => {
          if (profileLoadRef.current === requestId) setUserProfile(profile);
        })
        .catch(() => {
          if (profileLoadRef.current === requestId) {
            setProfileLoadError('Access status could not be verified. Please try again later.');
          }
        })
        .finally(() => {
          if (profileLoadRef.current === requestId) setIsLoading(false);
        });
    });

    return () => {
      profileLoadRef.current += 1;
      unsubscribe();
    };
  }, []);

  const clearAuthError = () => setAuthError(null);

  const signInWithEmail = async (email: string, pass: string) => {
    setAuthError(null);
    try {
      await fbSignInEmail(email, pass);
    } catch (error) {
      setAuthError('Unable to sign in. Check your credentials and try again.');
      throw error;
    }
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await fbSignInGoogle();
    } catch (error) {
      setAuthError('Unable to sign in with Google. Try again or use another sign-in method.');
      throw error;
    }
  };

  const sendPhoneOtp = async (phone: string, containerId: string) => {
    setAuthError(null);
    try {
      const verifier = setupRecaptcha(containerId);
      const confirmation = await fbSendPhoneOtp(phone, verifier);
      return confirmation;
    } catch (error) {
      setAuthError('Unable to send a verification code. Check the phone number and try again.');
      throw error;
    }
  };

  const verifyPhoneOtp = async (confirmationResult: ConfirmationResult, otp: string) => {
    setAuthError(null);
    try {
      await fbVerifyPhoneOtp(confirmationResult, otp);
    } catch (error) {
      setAuthError('Unable to verify that code. Check it and try again.');
      throw error;
    }
  };

  const signOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
      setUser(null);
      setUserProfile(null);
      setProfileLoadError(null);
    } catch (error) {
      setAuthError('Unable to sign out. Please try again.');
      throw error;
    }
  };

  const loginIam = async (identifier: string, password: string) => {
    setAuthError(null);
    const logged = await loginWithIam(identifier, password);
    setIamUser(logged);
    setIamEnabled(true);
    return logged;
  };

  const registerAdmin = async (payload: {
    email?: string;
    username?: string;
    phone?: string;
    password: string;
    displayName: string;
    setupKey: string;
    asFounder?: boolean;
    title?: string;
  }) => {
    setAuthError(null);
    const admin = await registerFirstAdmin(payload);
    setHasAdmin(true);
    if (admin.role === 'founder_cto') {
      setHasFounder(true);
    }
    setIamUser(admin);
    setIamEnabled(true);
    return admin;
  };

  const registerUser = async (payload: {
    email?: string;
    username?: string;
    phone?: string;
    password: string;
    displayName: string;
  }) => {
    setAuthError(null);
    const created = await registerStandardUser(payload);
    setIamUser(created);
    setIamEnabled(true);
    return created;
  };

  const acceptInvite = async (payload: {
    inviteToken: string;
    password: string;
    displayName: string;
    email?: string;
    username?: string;
    phone?: string;
  }) => {
    setAuthError(null);
    const joined = await acceptIamInvite(payload);
    if (joined.role === 'founder_cto') {
      setHasFounder(true);
    }
    setIamUser(joined);
    setIamEnabled(true);
    return joined;
  };

  const claimFounderCto = async (setupKey: string) => {
    setAuthError(null);
    const elevated = await claimFounderCtoApi(setupKey);
    setHasFounder(true);
    setIamUser(elevated);
    return elevated;
  };

  const logoutIam = async () => {
    await logoutIamSession();
    setIamUser(null);
  };

  const updateIamProfile = async (payload: {
    displayName?: string;
    email?: string;
    username?: string;
    phone?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => {
    const updated = await updateMyIamProfile(payload);
    setIamUser(updated);
    return updated;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        isLoading,
        authError,
        profileLoadError,
        isFirebaseConfigured,
        iamEnabled,
        hasAdmin,
        hasFounder,
        demoEnabled,
        iamUser,
        iamLoading,
        refreshIamStatus,
        loginIam,
        registerAdmin,
        registerUser,
        acceptInvite,
        claimFounderCto,
        logoutIam,
        updateIamProfile,
        signInWithEmail,
        signInWithGoogle,
        sendPhoneOtp,
        verifyPhoneOtp,
        signOut,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
