import React, { useState, useEffect } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { auth } from "./firebase";
import { UserProfile, FemaleOnboardingHealthData } from "./types";
import AuthAndPairing from "./components/AuthAndPairing";
import Dashboard from "./components/Dashboard";
import FemaleOnboardingTour from "./components/FemaleOnboardingTour";
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import { ToghroolArtwork } from "./components/ToghroolMascot";
import { Heart, RefreshCw, Key, ArrowRight, HeartHandshake, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { fetchFromPhpApi } from "./apiClient";

declare const __APP_BUILD_TIME__: string;

// Helper to generate a random uppercase 6-character couple code
const generateCoupleCode = (): string => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<any | null>(() => {
    const stored = localStorage.getItem("custom_user_session");
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        return null;
      }
    }
    return null;
  });
  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => {
    const cached = localStorage.getItem("cached_user_profile");
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        return null;
      }
    }
    return null;
  });
  const [loading, setLoading] = useState(() => {
    // Only show blocking loader if we have a session/token to restore AND no cached profile yet.
    // Logged-out visitors see the Auth screen instantaneously (<50ms) even if Firebase is slow/blocked.
    if (localStorage.getItem("cached_user_profile")) return false;
    const hasSession = Boolean(
      localStorage.getItem("custom_user_session") || localStorage.getItem("toghrool_auth_token")
    );
    return hasSession;
  });
  const [error, setError] = useState<string | null>(null);

  const [sessionTrigger, setSessionTrigger] = useState(0);

  // Auto-reload and cache invalidation when a new build is deployed
  useEffect(() => {
    const currentBuild = typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : 'dev';
    const savedBuild = localStorage.getItem("app_build_version");

    if (savedBuild && savedBuild !== currentBuild) {
      console.log("New application build detected. Updating build marker while preserving offline cache...");
      localStorage.setItem("app_build_version", currentBuild);
    } else {
      localStorage.setItem("app_build_version", currentBuild);
    }

    // Refresh root document cache entry so normal reloads always serve the latest HTML
    try {
      fetch(window.location.pathname, { cache: "reload" }).catch(() => {});
    } catch (e) {}

    const checkServerVersion = async () => {
      try {
        const res = await fetch(`/version.json?_t=${Date.now()}`, {
          cache: "no-store",
          headers: {
            "Pragma": "no-cache",
            "Cache-Control": "no-cache"
          }
        });
        if (res.ok) {
          const data = await res.json();
          if (data.buildTime && data.buildTime !== currentBuild) {
            console.log(`Server has newer build (${data.buildTime} vs ${currentBuild}). Purging cache and reloading...`);

            // 1. Clear CacheStorage
            if ('caches' in window) {
              try {
                const keys = await caches.keys();
                await Promise.all(keys.map(k => caches.delete(k)));
              } catch (err) {}
            }

            // 2. Unregister any Service Workers
            if ('serviceWorker' in navigator) {
              try {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map(r => r.unregister()));
              } catch (err) {}
            }

            // 3. Overwrite browser HTTP cache for root path before redirecting
            try {
              await fetch(window.location.pathname, { cache: "reload" });
            } catch (err) {}

            // 4. Preserve user session & cached profile across build reloads
            localStorage.setItem("app_build_version", data.buildTime);

            // 5. Force browser to fetch fresh HTML using cache-busting query parameter
            const targetUrl = new URL(window.location.href);
            targetUrl.searchParams.set('v', data.buildTime);
            window.location.replace(targetUrl.toString());
          }
        }
      } catch (e) {
        // Safe ignore network glitches
      }
    };

    // Immediate check on load
    checkServerVersion();

    // Balanced polling every 60 seconds
    const interval = setInterval(checkServerVersion, 60000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkServerVersion();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  useEffect(() => {
    let unsubscribeUserDoc: (() => void) | null = null;

    const isOnboardingLocallyDone = (uid: string, profileObj?: any) => {
      try {
        if (localStorage.getItem(`female_onboarding_done_${uid}`) === "true") return true;
      } catch {}
      return Boolean(
        profileObj?.onboardingCompleted ||
        profileObj?.femaleHealthOnboarding ||
        profileObj?.onboardingHealthData
      );
    };

    const setupUserSubscription = async (uid: string, email: string, displayName: string) => {
      let parsedCache: any = null;
      const cachedRaw = localStorage.getItem("cached_user_profile");
      if (cachedRaw) {
        try {
          parsedCache = JSON.parse(cachedRaw);
        } catch {}
      }

      // 1. Try PHP API first (source of truth on cPanel host)
      try {
        const res = await fetchFromPhpApi('getUser', { uid });
        if (res && res.code === 'UNAUTHORIZED') {
          setFirebaseUser(null);
          setUserProfile(null);
          setLoading(false);
          return;
        }
        if (res && res.status === 'success' && res.user) {
          const onboardingDone = isOnboardingLocallyDone(uid, parsedCache) || isOnboardingLocallyDone(uid, res.user);
          const mergedUser: UserProfile = {
            ...(parsedCache && parsedCache.uid === uid ? parsedCache : {}),
            ...res.user,
            onboardingCompleted: onboardingDone
          };
          if (onboardingDone) {
            try {
              localStorage.setItem(`female_onboarding_done_${uid}`, "true");
            } catch {}
          }
          setUserProfile(mergedUser);
          localStorage.setItem("cached_user_profile", JSON.stringify(mergedUser));
          setLoading(false);
          setError(null);
          return;
        }
      } catch (phpErr) {
        console.warn("PHP API getUser failed:", phpErr);
      }

      // If cached profile exists, use it
      if (parsedCache) {
        const onboardingDone = isOnboardingLocallyDone(uid, parsedCache);
        const mergedCache = { ...parsedCache, onboardingCompleted: onboardingDone };
        setUserProfile(mergedCache);
        setLoading(false);
        setError(null);
        return;
      }

      // Construct local fallback profile for current user
      const localProfile: UserProfile = {
        uid,
        email,
        displayName,
        coupleCode: generateCoupleCode(),
        partnerEmail: null,
        partnerUid: null,
        coupleId: null,
        onboardingCompleted: isOnboardingLocallyDone(uid)
      };
      setUserProfile(localProfile);
      localStorage.setItem("cached_user_profile", JSON.stringify(localProfile));
      setLoading(false);
      setError(null);
    };

    // Fast-path: If custom session exists, setup Firestore listener immediately for sub-millisecond response
    const storedCustomUser = localStorage.getItem("custom_user_session");
    if (storedCustomUser) {
      try {
        const parsed = JSON.parse(storedCustomUser);
        setupUserSubscription(parsed.uid, parsed.email, parsed.displayName);
      } catch (e) {
        console.error("Error restoring custom session", e);
      }
    }

    // 1. Listen to Firebase Authentication state
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setFirebaseUser(user);
        setupUserSubscription(
          user.uid, 
          user.email || `${user.uid}@dummy.com`, 
          user.displayName || user.email?.split("@")[0] || "پارتنر عزیز"
        );
      } else {
        // If there's no active Firebase user, check if there's a custom user session
        const storedCustomUserNow = localStorage.getItem("custom_user_session");
        if (storedCustomUserNow) {
          try {
            const parsed = JSON.parse(storedCustomUserNow);
            setFirebaseUser(parsed);
            setupUserSubscription(parsed.uid, parsed.email, parsed.displayName);
          } catch (e) {
            console.error("Error loading custom session", e);
            localStorage.removeItem("custom_user_session");
            setFirebaseUser(null);
            setUserProfile(null);
            setLoading(false);
          }
        } else {
          setFirebaseUser(null);
          setUserProfile(null);
          setLoading(false);
        }
      }
    });

    const handleUnauthorizedEvent = () => {
      auth.signOut().catch(() => {});
      setFirebaseUser(null);
      setUserProfile(null);
      setLoading(false);
    };
    window.addEventListener('toghrool:unauthorized', handleUnauthorizedEvent);

    // Safety fallback: never let slow Firebase network block UI for more than 1.5s
    const safetyTimer = setTimeout(() => {
      setLoading(false);
    }, 1500);

    return () => {
      clearTimeout(safetyTimer);
      window.removeEventListener('toghrool:unauthorized', handleUnauthorizedEvent);
      unsubscribeAuth();
      if (unsubscribeUserDoc) {
        unsubscribeUserDoc();
      }
    };
  }, [sessionTrigger]);

  const handleUpdateUserProfile = (updated: UserProfile) => {
    const uid = updated.uid || userProfile?.uid;
    const localDone = uid ? localStorage.getItem(`female_onboarding_done_${uid}`) === "true" : false;
    const mergedUpdated: UserProfile = {
      ...(userProfile && userProfile.uid === updated.uid ? userProfile : {}),
      ...updated,
      onboardingCompleted: Boolean(
        updated.onboardingCompleted ||
        (updated as any).femaleHealthOnboarding ||
        updated.onboardingHealthData ||
        localDone
      )
    };
    if (uid && mergedUpdated.onboardingCompleted) {
      try {
        localStorage.setItem(`female_onboarding_done_${uid}`, "true");
      } catch {}
    }

    setUserProfile(mergedUpdated);
    localStorage.setItem("cached_user_profile", JSON.stringify(mergedUpdated));

    const sessionPayload = {
      uid: mergedUpdated.uid,
      email: mergedUpdated.email,
      displayName: mergedUpdated.displayName,
      gender: mergedUpdated.gender
    };
    const stored = localStorage.getItem("custom_user_session");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        localStorage.setItem("custom_user_session", JSON.stringify({ ...parsed, ...mergedUpdated }));
      } catch {
        localStorage.setItem("custom_user_session", JSON.stringify(sessionPayload));
      }
    } else {
      localStorage.setItem("custom_user_session", JSON.stringify(sessionPayload));
    }

    setFirebaseUser((prev: any) => prev || sessionPayload);
  };

  // Safe manual refresh method
  const handleRefreshProfile = async () => {
    setSessionTrigger(prev => prev + 1);
    const activeUid = firebaseUser?.uid || JSON.parse(localStorage.getItem("custom_user_session") || "{}")?.uid;
    if (!activeUid) return;
    if (!userProfile) {
      setLoading(true);
    }
    try {
      const res = await fetchFromPhpApi('getUser', { uid: activeUid });
      if (res && res.status === 'success' && res.user) {
        const localDone = localStorage.getItem(`female_onboarding_done_${activeUid}`) === "true";
        const mergedUser: UserProfile = {
          ...(userProfile && userProfile.uid === activeUid ? userProfile : {}),
          ...res.user,
          onboardingCompleted: Boolean(
            res.user.onboardingCompleted ||
            (res.user as any).femaleHealthOnboarding ||
            res.user.onboardingHealthData ||
            localDone
          )
        };
        if (mergedUser.onboardingCompleted) {
          localStorage.setItem(`female_onboarding_done_${activeUid}`, "true");
        }
        setUserProfile(mergedUser);
        localStorage.setItem("cached_user_profile", JSON.stringify(mergedUser));
      }
    } catch (phpErr) {
      console.warn("PHP getUser refresh failed", phpErr);
    } finally {
      setLoading(false);
    }
  };

  // Complete female onboarding tour & persist health profile
  const handleOnboardingComplete = async (data: FemaleOnboardingHealthData) => {
    const uid = userProfile?.uid;
    const targetId = userProfile?.coupleId || uid;
    if (uid) {
      try {
        localStorage.setItem(`female_onboarding_done_${uid}`, "true");
      } catch {}
    }
    if (targetId && data?.lastPeriodStartDate) {
      try {
        const initialSettings = {
          trackerOwnerUid: uid,
          cycleLength: data.cycleLength || 28,
          periodLength: data.periodLength || 5,
          lastPeriodStartDate: data.lastPeriodStartDate,
          goalMode: "track",
          birthDate: "2000-01-01",
          viewMode: "circular"
        };
        localStorage.setItem(`impo_period_settings_${targetId}`, JSON.stringify(initialSettings));
        localStorage.setItem(`impo_period_settings_${uid}`, JSON.stringify(initialSettings));
        localStorage.setItem(`impo_period_configured_${targetId}`, "true");
      } catch {}
    }

    try {
      const res = await fetchFromPhpApi('saveOnboarding', {
        onboardingHealthData: data,
        cycleLength: data.cycleLength,
        periodLength: data.periodLength,
        lastPeriodStartDate: data.lastPeriodStartDate
      });
      if (res && res.status === 'success' && res.user) {
        handleUpdateUserProfile({
          ...res.user,
          onboardingCompleted: true,
          onboardingHealthData: res.user.onboardingHealthData || data
        });
      } else {
        const updated: UserProfile = {
          ...userProfile!,
          onboardingCompleted: true,
          onboardingHealthData: data
        };
        handleUpdateUserProfile(updated);
      }
    } catch (err) {
      console.error("Save onboarding failed:", err);
      const updated: UserProfile = {
        ...userProfile!,
        onboardingCompleted: true,
        onboardingHealthData: data
      };
      handleUpdateUserProfile(updated);
    }
  };

  const isFemalePendingOnboarding = Boolean(
    firebaseUser &&
    userProfile &&
    userProfile.gender === 'female' &&
    !userProfile.onboardingCompleted &&
    !(userProfile as any).femaleHealthOnboarding &&
    !userProfile.onboardingHealthData &&
    localStorage.getItem(`female_onboarding_done_${userProfile.uid}`) !== "true"
  );

  const [skippedPairing, setSkippedPairing] = useState<boolean>(() => {
    const activeUid = JSON.parse(localStorage.getItem("custom_user_session") || "{}")?.uid;
    if (activeUid && localStorage.getItem(`skip_pairing_${activeUid}`) === "true") {
      return true;
    }
    return false;
  });

  const [showPairingModal, setShowPairingModal] = useState<boolean>(false);

  const handleSkipPairing = () => {
    const activeUid = userProfile?.uid || JSON.parse(localStorage.getItem("custom_user_session") || "{}")?.uid;
    if (activeUid) {
      localStorage.setItem(`skip_pairing_${activeUid}`, "true");
    }
    setSkippedPairing(true);
    setShowPairingModal(false);
  };

  return (
    <div className="min-h-dvh bg-[#EFECE6] text-[#1F1B2E] font-sans selection:bg-[#EDE4FF] selection:text-[#1F1B2E] overflow-x-hidden">
      <AnimatePresence mode="wait">
        {loading ? (
          /* Mobile-First Soft Pastel Toghrool Loader */
          <motion.div
            key="loader"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 flex flex-col items-center justify-center z-50 bg-[#EFECE6]"
          >
            <div className="w-full max-w-[430px] min-h-dvh bg-[#FAF6F0] flex flex-col items-center justify-center px-6">
              <div className="w-28 h-28 bg-gradient-to-br from-[#EDE4FF] via-[#FFEAF3] to-[#FFF0B3] rounded-[32px] flex items-center justify-center shadow-[0_14px_34px_-12px_rgba(123,63,228,0.22)]">
                <ToghroolArtwork slotId="home_hero_mascot" className="w-22 h-22 animate-bounce" mood="happy" />
              </div>
              <p className="mt-5 text-xs font-extrabold text-[#1F1B2E] flex items-center gap-2 bg-white shadow-xs px-5 py-2 rounded-full">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#7B3FE4] stroke-[2.2]" />
                <span>در حال آماده‌سازی دنیای طغرل...</span>
              </p>
            </div>
          </motion.div>
        ) : error ? (
          /* Mobile-First Soft Error Page */
          <motion.div
            key="error"
            className="fixed inset-0 flex flex-col items-center justify-center bg-[#EFECE6]"
          >
            <div className="w-full max-w-[430px] min-h-dvh bg-[#FAF6F0] flex flex-col items-center justify-center p-6 text-center">
              <div className="w-24 h-24 bg-[#FFD8EC] rounded-[28px] flex items-center justify-center text-[#942258] mb-4">
                <ToghroolArtwork slotId="home_hero_mascot" className="w-20 h-20" mood="sleepy" />
              </div>
              <h3 className="text-lg font-black text-[#1F1B2E]">خطایی رخ داد</h3>
              <p className="text-[#7A7485] font-semibold text-xs mt-1.5 max-w-xs leading-relaxed">{error}</p>
              <button
                onClick={() => window.location.reload()}
                className="mt-6 py-3 px-7 bg-[#1F1B2E] text-white font-bold rounded-full text-xs cursor-pointer transition-colors shadow-sm"
              >
                تلاش دوباره
              </button>
            </div>
          </motion.div>
        ) : !firebaseUser || !userProfile ? (
          /* Authentication flow */
          <motion.div
            key="auth"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <AuthAndPairing 
              userProfile={userProfile} 
              loading={loading} 
              onRefreshProfile={handleRefreshProfile}
              onRegisteredFemale={(femaleUser) => {
                handleUpdateUserProfile(femaleUser);
              }}
            />
          </motion.div>
        ) : isFemalePendingOnboarding ? (
          /* Interactive Female Health & Cycle Onboarding Tour */
          <motion.div
            key="female-onboarding"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.3 }}
          >
            <FemaleOnboardingTour
              userProfile={userProfile}
              onComplete={handleOnboardingComplete}
              onSkip={() => {
                handleOnboardingComplete({
                  cycleRegularity: 'regular',
                  contraceptionIntent: 'not_in_relationship',
                  healthConditions: ['none'],
                  heightCm: 170,
                  weightKg: 70,
                  periodLength: 7,
                  cycleLength: 28,
                  lastPeriodStartDate: new Date().toISOString().slice(0, 10),
                  completedAt: new Date().toISOString()
                });
              }}
            />
          </motion.div>
        ) : !userProfile.coupleId && !skippedPairing ? (
          /* Pairing view (Logged in, but no couple connected yet and not skipped) */
          <motion.div
            key="pairing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <AuthAndPairing 
              userProfile={userProfile} 
              loading={loading} 
              onRefreshProfile={handleRefreshProfile}
              onSkipPairing={handleSkipPairing}
            />
          </motion.div>
        ) : (
          /* Main App (Solo Mode OR Paired Mode — single clean Dashboard header) */
          <motion.div
            key="dashboard-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="relative min-h-screen"
          >
            {/* Main Synchronized Dashboard */}
            <Dashboard 
              userProfile={userProfile} 
              onRefreshProfile={handleRefreshProfile} 
              onUpdateUserProfile={handleUpdateUserProfile}
              onOpenPairingModal={() => setShowPairingModal(true)}
            />

            {/* Interactive Pairing Modal when clicked from header/status */}
            <AnimatePresence>
              {showPairingModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1C1C]/40 backdrop-blur-xs">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="w-full max-w-md relative"
                  >
                    <AuthAndPairing
                      userProfile={userProfile}
                      loading={loading}
                      onRefreshProfile={() => {
                        handleRefreshProfile();
                        setShowPairingModal(false);
                      }}
                      isPairingModal={true}
                      onCloseModal={() => setShowPairingModal(false)}
                      onSkipPairing={() => setShowPairingModal(false)}
                    />
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PWA Install Prompt — only auto-prompts inside Dashboard, never on Auth/Pairing */}
      <PWAInstallPrompt
        canAutoPrompt={Boolean(
          !loading &&
          firebaseUser &&
          userProfile &&
          !isFemalePendingOnboarding &&
          (userProfile.coupleId || skippedPairing) &&
          !showPairingModal
        )}
      />
    </div>
  );
}
