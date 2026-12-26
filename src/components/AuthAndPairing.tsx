import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { auth } from "../firebase";
import { signOut } from "firebase/auth";
import {
  Heart,
  Key,
  Mail,
  User,
  ShieldAlert,
  Sparkles,
  LogOut,
  Copy,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Lock,
  Send,
  CheckCircle2,
  ShieldCheck,
  Edit3,
  RefreshCw
} from "lucide-react";
import { UserProfile } from "../types";
import { fetchFromPhpApi, setAuthToken, clearAuthSession } from "../apiClient";
import { toPersianDigits } from "../utils/jalali";
import { ToghroolArtwork } from "./ToghroolMascot";

interface AuthAndPairingProps {
  userProfile: UserProfile | null;
  loading: boolean;
  onRefreshProfile: () => void;
  onRegisteredFemale?: (user: UserProfile) => void;
  onSkipPairing?: () => void;
  isPairingModal?: boolean;
  onCloseModal?: () => void;
}

type AuthMode = "login" | "signup" | "signup_otp" | "forgot_request" | "forgot_reset";

const normalizeDigits = (str: string): string => {
  const persianMap: { [key: string]: string } = {
    "۰": "0",
    "۱": "1",
    "۲": "2",
    "۳": "3",
    "۴": "4",
    "۵": "5",
    "۶": "6",
    "۷": "7",
    "۸": "8",
    "۹": "9"
  };
  return str.replace(/[۰-۹]/g, (w) => persianMap[w] || w);
};

export default function AuthAndPairing({
  userProfile,
  loading,
  onRefreshProfile,
  onRegisteredFemale,
  onSkipPairing,
  isPairingModal = false,
  onCloseModal
}: AuthAndPairingProps) {
  const [authMode, setAuthMode] = useState<AuthMode>("login");

  // Form fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [gender, setGender] = useState<"female" | "male">("female");

  // OTP & Password Reset fields
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpSentEmail, setOtpSentEmail] = useState("");
  const [otpTimer, setOtpTimer] = useState(0);

  // Status feedback
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);

  // Pairing state
  const [partnerCode, setPartnerCode] = useState("");
  const [pairingLoading, setPairingLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (otpTimer <= 0) return;
    const interval = setInterval(() => {
      setOtpTimer((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [otpTimer]);

  useEffect(() => {
    if (authMode === "forgot_reset") {
      setOtpCode("");
      setNewPassword("");
      setConfirmPassword("");
    } else if (authMode === "signup_otp") {
      setOtpCode("");
    }
  }, [authMode]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${toPersianDigits(m.toString().padStart(2, "0"))}:${toPersianDigits(s.toString().padStart(2, "0"))}`;
  };

  const saveSessionAndProceed = (user: UserProfile, token?: string) => {
    if (token) {
      setAuthToken(token);
    }
    localStorage.setItem(
      "custom_user_session",
      JSON.stringify({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        gender: user.gender
      })
    );
    localStorage.setItem("cached_user_profile", JSON.stringify(user));
    if (user.gender) {
      localStorage.setItem(`impo_partner_role_${user.uid}`, user.gender);
    }

    if (user.gender === "female" && onRegisteredFemale) {
      onRegisteredFemale(user);
    } else {
      onRefreshProfile();
    }
  };

  // 1. LOGIN SUBMIT
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError("لطفاً ایمیل و رمز عبور را وارد کنید.");
      return;
    }

    setAuthLoading(true);
    setError("");
    setInfoMessage("");
    const emailLower = email.toLowerCase().trim();

    try {
      const res = await fetchFromPhpApi("login", { email: emailLower, password });
      if (res && res.status === "success" && res.user) {
        saveSessionAndProceed(res.user, res.token);
      } else {
        setError(res?.message || "ایمیل یا رمز عبور اشتباه است.");
      }
    } catch (err: any) {
      console.error(err);
      setError("خطا در ورود به حساب. لطفاً اتصال اینترنت خود را بررسی کنید.");
    } finally {
      setAuthLoading(false);
    }
  };

  // 2. SIGNUP REQUEST (SEND OTP)
  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("لطفاً نام یا لقب خود را وارد کنید.");
      return;
    }
    if (!email.trim()) {
      setError("لطفاً آدرس ایمیل خود را وارد کنید.");
      return;
    }
    if (password.length < 6) {
      setError("رمز عبور باید حداقل ۶ کاراکتر باشد.");
      return;
    }

    setAuthLoading(true);
    setError("");
    setInfoMessage("");
    const emailLower = email.toLowerCase().trim();

    try {
      const res = await fetchFromPhpApi("send_signup_otp", {
        email: emailLower,
        password,
        displayName: name.trim(),
        gender
      });

      if (res && res.status === "success") {
        setOtpSentEmail(emailLower);
        setOtpCode("");
        setOtpTimer(60);
        setAuthMode("signup_otp");
        setInfoMessage(res.message || `کد تایید ۵ رقمی به ایمیل ${emailLower} ارسال شد.`);
      } else {
        setError(res?.message || "خطا در ارسال کد تایید به ایمیل. لطفاً مجدداً امتحان کنید.");
      }
    } catch (err: any) {
      console.error(err);
      setError("خطا در برقراری ارتباط با سرور. لطفاً مجدداً امتحان کنید.");
    } finally {
      setAuthLoading(false);
    }
  };

  // 3. VERIFY SIGNUP OTP & ACTIVATE ACCOUNT
  const handleVerifySignupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeDigits(otpCode.trim());
    if (cleanCode.length !== 5) {
      setError("لطفاً کد تایید ۵ رقمی را کامل وارد کنید.");
      return;
    }

    setAuthLoading(true);
    setError("");
    setInfoMessage("");

    try {
      const res = await fetchFromPhpApi("verify_signup_otp", {
        email: otpSentEmail,
        otp_code: cleanCode
      });

      if (res && res.status === "success" && res.user) {
        saveSessionAndProceed(res.user, res.token);
      } else {
        setError(res?.message || "کد تایید وارد شده نامعتبر یا منقضی شده است.");
      }
    } catch (err: any) {
      console.error(err);
      setError("خطا در تایید کد. لطفاً مجدداً تلاش کنید.");
    } finally {
      setAuthLoading(false);
    }
  };

  // 4. FORGOT PASSWORD REQUEST (SEND OTP)
  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError("لطفاً ایمیل حساب کاربری خود را وارد کنید.");
      return;
    }

    setAuthLoading(true);
    setError("");
    setInfoMessage("");
    const emailLower = email.toLowerCase().trim();

    try {
      const res = await fetchFromPhpApi("send_forgot_otp", { email: emailLower });
      if (res && res.status === "success") {
        setOtpSentEmail(emailLower);
        setOtpCode("");
        setNewPassword("");
        setConfirmPassword("");
        setOtpTimer(60);
        setAuthMode("forgot_reset");
        setInfoMessage(res.message || `کد بازیابی به ایمیل ${emailLower} ارسال شد.`);
      } else {
        setError(res?.message || "کاربری با این ایمیل یافت نشد.");
      }
    } catch (err: any) {
      console.error(err);
      setError("خطا در ارسال ایمیل بازیابی. لطفاً مجدداً امتحان کنید.");
    } finally {
      setAuthLoading(false);
    }
  };

  // 5. RESET PASSWORD WITH OTP
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeDigits(otpCode.trim());
    if (cleanCode.length !== 5) {
      setError("لطفاً کد بازیابی ۵ رقمی را کامل وارد کنید.");
      return;
    }
    if (newPassword.length < 6) {
      setError("رمز عبور جدید باید حداقل ۶ کاراکتر باشد.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("تکرار رمز عبور با رمز عبور جدید همخوانی ندارد.");
      return;
    }

    setAuthLoading(true);
    setError("");
    setInfoMessage("");

    try {
      const res = await fetchFromPhpApi("reset_password_with_otp", {
        email: otpSentEmail,
        otp_code: cleanCode,
        newPassword
      });

      if (res && res.status === "success" && res.user) {
        saveSessionAndProceed(res.user, res.token);
      } else {
        setError(res?.message || "کد تایید اشتباه یا منقضی شده است.");
      }
    } catch (err: any) {
      console.error(err);
      setError("خطا در تغییر رمز عبور. لطفاً مجدداً امتحان کنید.");
    } finally {
      setAuthLoading(false);
    }
  };

  // 6. RESEND OTP CODE
  const handleResendCode = async () => {
    if (otpTimer > 0 || resendLoading) return;
    setResendLoading(true);
    setError("");
    setInfoMessage("");

    try {
      if (authMode === "signup_otp") {
        const res = await fetchFromPhpApi("send_signup_otp", {
          email: otpSentEmail,
          password,
          displayName: name.trim(),
          gender
        });
        if (res && res.status === "success") {
          setOtpTimer(60);
          setInfoMessage("کد تایید جدید به ایمیل شما ارسال شد.");
        } else {
          setError(res?.message || "خطا در ارسال مجدد کد.");
        }
      } else if (authMode === "forgot_reset") {
        const res = await fetchFromPhpApi("send_forgot_otp", { email: otpSentEmail });
        if (res && res.status === "success") {
          setOtpTimer(60);
          setInfoMessage("کد بازیابی جدید به ایمیل شما ارسال شد.");
        } else {
          setError(res?.message || "خطا در ارسال مجدد کد.");
        }
      }
    } catch (e) {
      setError("خطا در ارسال مجدد کد تایید.");
    } finally {
      setResendLoading(false);
    }
  };

  // 7. PAIRING LOGIC
  const handlePairingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerCode || (partnerCode.trim().length !== 6 && partnerCode.trim().length !== 8)) {
      setError("کد اتصال باید ۶ یا ۸ کاراکتر باشد.");
      return;
    }

    setPairingLoading(true);
    setError("");

    try {
      if (!userProfile) return;
      const targetCode = partnerCode.trim().toUpperCase();

      if (targetCode === userProfile.coupleCode) {
        setError("شما نمی‌توانید به خودتان متصل شوید!");
        setPairingLoading(false);
        return;
      }

      const res = await fetchFromPhpApi("pairByCode", { code: targetCode });
      if (res && res.status === "success" && res.coupleId) {
        const updatedProfile = {
          ...userProfile,
          coupleId: res.coupleId
        };
        localStorage.setItem("cached_user_profile", JSON.stringify(updatedProfile));
        onRefreshProfile();
      } else {
        setError(res?.message || "کد نامعتبر است یا پارتنر پیدا نشد.");
      }
    } catch (err: any) {
      console.error(err);
      setError("خطایی در اتصال رخ داد: " + err.message);
    } finally {
      setPairingLoading(false);
    }
  };

  const copyCode = () => {
    if (userProfile?.coupleCode) {
      navigator.clipboard.writeText(userProfile.coupleCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const isPurpleTheme = !userProfile && (authMode === "signup" || authMode === "signup_otp");

  return (
    <div
      className={
        isPairingModal
          ? "w-full"
          : "w-full min-h-dvh flex justify-center bg-[#EFECE6]"
      }
      dir="rtl"
    >
      <div
        className={`w-full max-w-[430px] relative flex flex-col justify-between overflow-hidden transition-colors duration-500 ${
          isPairingModal
            ? "bg-[#FAF2EA] rounded-[32px] p-6 shadow-2xl"
            : `min-h-dvh px-6 pt-8 pb-0 shadow-[0_0_60px_rgba(31,27,46,0.08)] ${
                isPurpleTheme ? "bg-[#7B3FE4] text-white" : "bg-[#FAF2EA] text-[#1F1B2E]"
              }`
        }`}
      >
        {/* Decorative Ref 1 Pastel Shapes */}
        {!isPairingModal && (
          <>
            <div
              className={`absolute -top-10 -left-10 w-36 h-36 rounded-full pointer-events-none transition-colors ${
                isPurpleTheme ? "bg-white/10" : "bg-[#FFE0D6]"
              }`}
            />
            <div
              className={`absolute top-24 -right-12 w-28 h-28 rounded-full pointer-events-none transition-colors ${
                isPurpleTheme ? "bg-[#FF857A]/25" : "bg-[#DDF5E3]"
              }`}
            />
          </>
        )}

        {isPairingModal && onCloseModal && (
          <button
            type="button"
            onClick={onCloseModal}
            className="absolute top-4 left-4 w-9 h-9 rounded-full bg-white shadow-xs flex items-center justify-center text-[#1F1B2E] cursor-pointer z-20"
            title="بستن"
          >
            <X className="w-4 h-4 stroke-[2]" />
          </button>
        )}

        {/* Top Mascot Header (Ref 1 "Nudge" Peeking Eyes) */}
        <div className="relative z-10 flex flex-col items-center text-center mb-4">
          {!userProfile ? (
            <>
              <div className="w-40 h-22 mb-1 animate-float">
                <ToghroolArtwork slotId="auth_peeking_top" className="w-full h-full" />
              </div>
              <h1
                className={`text-[26px] font-black tracking-tight leading-snug ${
                  isPurpleTheme ? "text-white" : "text-[#1F1B2E]"
                }`}
              >
                {authMode === "login"
                  ? "سلام دوباره، خوش برگشتی!"
                  : authMode === "signup"
                  ? "بیا با طغرل شروع کنیم"
                  : authMode === "signup_otp"
                  ? "کد تایید ایمیلت رو بزن"
                  : "بازیابی رمز عبور"}
              </h1>
              <p
                className={`text-xs mt-1 font-medium max-w-[260px] leading-relaxed ${
                  isPurpleTheme ? "text-white/80" : "text-[#7C758C]"
                }`}
              >
                فضای آروم، شیرین و اختصاصی دونفره شما با مسکات بامزه طغرل
              </p>
            </>
          ) : (
            <>
              <div className="w-28 h-28 mb-1 animate-float">
                <ToghroolArtwork slotId="auth_pairing_mascot" className="w-full h-full" />
              </div>
              <h1 className="text-[24px] font-black text-[#1F1B2E] tracking-tight">
                وصل شدن به پارتنرت 💕
              </h1>
              <p className="text-xs mt-1 text-[#7C758C] font-medium max-w-[260px]">
                طغرل منتظره هر دوتون رو به یک دنیای مشترک بیاره!
              </p>
            </>
          )}
        </div>

        {/* Main Card / Form Content */}
        <div className="relative z-10 flex-1 flex flex-col justify-center pb-4">
          <AnimatePresence mode="wait">
            {!userProfile ? (
              <motion.div
                key={authMode}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
              >
                {/* Soft Segmented Mode Switcher */}
                {(authMode === "login" || authMode === "signup") && (
                  <div
                    className={`p-1 rounded-full grid grid-cols-2 gap-1 mb-5 ${
                      isPurpleTheme ? "bg-white/20 border border-white/25" : "bg-[#EFE6DC]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("login");
                        setError("");
                        setInfoMessage("");
                      }}
                      className={`py-2.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                        authMode === "login"
                          ? "bg-white text-[#1F1B2E] shadow-xs"
                          : isPurpleTheme
                          ? "text-white hover:bg-white/15"
                          : "text-[#7C758C] hover:text-[#1F1B2E]"
                      }`}
                    >
                      ورود به حساب
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("signup");
                        setError("");
                        setInfoMessage("");
                      }}
                      className={`py-2.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                        authMode === "signup"
                          ? "bg-white text-[#7B3FE4] shadow-xs"
                          : isPurpleTheme
                          ? "text-white hover:bg-white/15"
                          : "text-[#7C758C] hover:text-[#1F1B2E]"
                      }`}
                    >
                      عضویت جدید
                    </button>
                  </div>
                )}

                {/* Feedback Alerts */}
                {error && (
                  <div className="mb-4 p-3.5 bg-[#FFE2DC] text-[#8F2417] rounded-[20px] text-xs flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 stroke-[2]" />
                    <span className="font-bold leading-relaxed">{error}</span>
                  </div>
                )}

                {infoMessage && (
                  <div className="mb-4 p-3.5 bg-[#CCF7D1] text-[#174A22] rounded-[20px] text-xs flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 stroke-[2]" />
                    <span className="font-bold leading-relaxed">{infoMessage}</span>
                  </div>
                )}

                {/* VIEW 1: LOGIN (Warm Cream Theme) */}
                {authMode === "login" && (
                  <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#7C758C] block mr-2">ایمیل</label>
                      <div className="relative">
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full pl-4 pr-11 py-3.5 bg-white rounded-[20px] text-sm text-[#1F1B2E] placeholder:text-[#B4ACBE] text-left font-mono font-medium outline-none shadow-[0_6px_20px_-10px_rgba(31,27,46,0.08)] focus:ring-2 focus:ring-[#FF7E6B]/40 transition-all"
                          dir="ltr"
                          required
                        />
                        <Mail className="absolute right-4 top-4 w-4 h-4 text-[#7C758C] stroke-[1.9]" />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#7C758C] block mr-2">رمز عبور</label>
                      <div className="relative">
                        <input
                          type="password"
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-4 pr-11 py-3.5 bg-white rounded-[20px] text-sm text-[#1F1B2E] placeholder:text-[#B4ACBE] text-left font-mono font-medium outline-none shadow-[0_6px_20px_-10px_rgba(31,27,46,0.08)] focus:ring-2 focus:ring-[#FF7E6B]/40 transition-all"
                          dir="ltr"
                          required
                        />
                        <Key className="absolute right-4 top-4 w-4 h-4 text-[#7C758C] stroke-[1.9]" />
                      </div>
                    </div>

                    <div className="flex items-center justify-end px-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode("forgot_request");
                          setError("");
                          setInfoMessage("");
                          if (email) setOtpSentEmail(email.toLowerCase().trim());
                        }}
                        className="text-xs font-bold text-[#7C758C] hover:text-[#1F1B2E] transition-colors cursor-pointer flex items-center gap-1.5 py-1"
                      >
                        <Lock className="w-3.5 h-3.5 stroke-[1.9]" />
                        <span>رمز عبور را فراموش کرده‌اید؟</span>
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-4 mt-1 bg-[#FF7E6B] hover:bg-[#FA6D58] text-white font-bold rounded-full text-sm transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-[0_12px_24px_-10px_rgba(255,126,107,0.75)]"
                    >
                      {authLoading ? (
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <span>ورود به فضای مشترک</span>
                          <Sparkles className="w-4 h-4 stroke-[2]" />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* VIEW 2: SIGN UP (Ref 1 Vibrant Nudge Purple Theme) */}
                {authMode === "signup" && (
                  <form onSubmit={handleSignupSubmit} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-white/90 block mr-2">جنسیت شما</label>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setGender("female")}
                          className={`p-3 rounded-[20px] text-right transition-all flex items-center justify-between cursor-pointer border ${
                            gender === "female"
                              ? "bg-[#FFD8EC] text-[#1F1B2E] border-white shadow-md"
                              : "bg-white/20 text-white border-white/30 hover:bg-white/25"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-lg">🌸</span>
                            <div>
                              <div className="text-xs font-bold">خانم</div>
                              <div className={`text-[10px] ${gender === "female" ? "text-[#1F1B2E]/75" : "text-white/90"}`}>
                                سلامت و چرخه
                              </div>
                            </div>
                          </div>
                          {gender === "female" && (
                            <span className="w-5 h-5 rounded-full bg-[#FF4D94] text-white flex items-center justify-center text-[10px] font-bold">
                              ✓
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setGender("male")}
                          className={`p-3 rounded-[20px] text-right transition-all flex items-center justify-between cursor-pointer border ${
                            gender === "male"
                              ? "bg-[#C9F0FF] text-[#1F1B2E] border-white shadow-md"
                              : "bg-white/20 text-white border-white/30 hover:bg-white/25"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-lg">💙</span>
                            <div>
                              <div className="text-xs font-bold">آقا</div>
                              <div className={`text-[10px] ${gender === "male" ? "text-[#1F1B2E]/75" : "text-white/90"}`}>
                                همراهی و مراقبت
                              </div>
                            </div>
                          </div>
                          {gender === "male" && (
                            <span className="w-5 h-5 rounded-full bg-[#3A8DFF] text-white flex items-center justify-center text-[10px] font-bold">
                              ✓
                            </span>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-white/90 block mr-2">نام یا لقب شما</label>
                      <div className="relative">
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="مثلاً امیر یا سارا"
                          className="w-full pl-4 pr-11 py-3 bg-white/15 focus:bg-white text-white focus:text-[#1F1B2E] placeholder:text-white/60 focus:placeholder:text-[#B4ACBE] rounded-[20px] text-sm text-right font-medium outline-none transition-all"
                          required
                        />
                        <User className="absolute right-4 top-3.5 w-4 h-4 text-white/75 pointer-events-none stroke-[1.9]" />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-white/90 block mr-2">ایمیل معتبر</label>
                      <div className="relative">
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full pl-4 pr-11 py-3 bg-white/15 focus:bg-white text-white focus:text-[#1F1B2E] placeholder:text-white/60 focus:placeholder:text-[#B4ACBE] rounded-[20px] text-sm text-left font-mono outline-none transition-all"
                          dir="ltr"
                          required
                        />
                        <Mail className="absolute right-4 top-3.5 w-4 h-4 text-white/75 pointer-events-none stroke-[1.9]" />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-white/90 block mr-2">رمز عبور (حداقل ۶ کاراکتر)</label>
                      <div className="relative">
                        <input
                          type="password"
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-4 pr-11 py-3 bg-white/15 focus:bg-white text-white focus:text-[#1F1B2E] placeholder:text-white/60 focus:placeholder:text-[#B4ACBE] rounded-[20px] text-sm text-left font-mono outline-none transition-all"
                          dir="ltr"
                          required
                        />
                        <Key className="absolute right-4 top-3.5 w-4 h-4 text-white/75 pointer-events-none stroke-[1.9]" />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-4 mt-2 bg-[#FF7E6B] hover:bg-[#FA6D58] text-white font-bold rounded-full text-sm transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-[0_12px_28px_-10px_rgba(0,0,0,0.3)]"
                    >
                      {authLoading ? (
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <span>دریافت کد تایید ایمیل</span>
                          <Send className="w-4 h-4 stroke-[2]" />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* VIEW 3: SIGNUP OTP VERIFICATION */}
                {authMode === "signup_otp" && (
                  <form onSubmit={handleVerifySignupOtp} className="space-y-4" autoComplete="off">
                    <div style={{ display: "none", opacity: 0, position: "absolute", left: "-9999px" }} aria-hidden="true">
                      <input type="text" name="fake_username_trap" tabIndex={-1} autoComplete="off" />
                      <input type="password" name="fake_password_trap" tabIndex={-1} autoComplete="off" />
                    </div>

                    <div className="p-4 bg-white/15 rounded-[22px] text-right space-y-2 text-white">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold flex items-center gap-1.5">
                          <Mail className="w-4 h-4 text-[#FFF0B3]" />
                          <span>ارسال کد به ایمیل:</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode("signup");
                            setError("");
                          }}
                          className="text-[11px] font-bold text-[#FFF0B3] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>تغییر ایمیل</span>
                        </button>
                      </div>
                      <p className="text-xs font-mono font-bold dir-ltr text-right truncate">{otpSentEmail}</p>
                      <p className="text-[11px] text-white/80 leading-relaxed">
                        صندوق ورودی (Inbox) یا Spam ایمیل را چک کنید و کد ۵ رقمی را بنویسید.
                      </p>
                    </div>

                    <input
                      type="text"
                      name="token_otp_signup"
                      id="token_otp_signup"
                      autoComplete="one-time-code"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      inputMode="numeric"
                      value={otpCode}
                      onChange={(e) => setOtpCode(normalizeDigits(e.target.value).replace(/\D/g, "").slice(0, 5))}
                      placeholder="• • • • •"
                      className="w-full py-4 bg-white rounded-[22px] text-center font-mono text-2xl font-black tracking-[12px] text-[#1F1B2E] outline-none shadow-lg placeholder:tracking-normal placeholder:text-[#B4ACBE]"
                      maxLength={5}
                      autoFocus
                      required
                    />

                    <div className="flex items-center justify-between text-xs pt-1 px-1 text-white">
                      {otpTimer > 0 ? (
                        <span className="text-white/80 font-medium">
                          ارسال مجدد تا: <strong className="font-mono text-white">{formatTimer(otpTimer)}</strong>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleResendCode}
                          disabled={resendLoading}
                          className="text-[#FFF0B3] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${resendLoading ? "animate-spin" : ""}`} />
                          <span>ارسال مجدد کد</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading || otpCode.trim().length !== 5}
                      className="w-full py-4 bg-[#FF7E6B] hover:bg-[#FA6D58] text-white font-bold rounded-full text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-lg"
                    >
                      {authLoading ? (
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <span>تایید و ساخت حساب</span>
                          <CheckCircle2 className="w-4 h-4 stroke-[2]" />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* VIEW 4: FORGOT PASSWORD REQUEST */}
                {authMode === "forgot_request" && (
                  <form onSubmit={handleForgotRequest} className="space-y-4">
                    <div className="p-4 bg-[#EDE4FF] rounded-[22px] text-right space-y-1">
                      <h3 className="text-xs font-black text-[#1F1B2E] flex items-center gap-1.5">
                        <Lock className="w-4 h-4 text-[#7B3FE4]" />
                        <span>بازیابی رمز عبور</span>
                      </h3>
                      <p className="text-[11px] text-[#5B526E] leading-relaxed">
                        ایمیل ثبت‌نامی خود را وارد کنید تا کد ۵ رقمی برایتان ارسال شود.
                      </p>
                    </div>

                    <div className="relative">
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full pl-4 pr-11 py-3.5 bg-white rounded-[20px] text-sm text-[#1F1B2E] placeholder:text-[#B4ACBE] text-left font-mono outline-none shadow-xs"
                        dir="ltr"
                        autoFocus
                        required
                      />
                      <Mail className="absolute right-4 top-4 w-4 h-4 text-[#7C758C] stroke-[1.9]" />
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-4 bg-[#7B3FE4] hover:bg-[#6A2FD4] text-white font-bold rounded-full text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-md"
                    >
                      {authLoading ? (
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <span>ارسال کد بازیابی</span>
                          <Send className="w-4 h-4 stroke-[2]" />
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("login");
                        setError("");
                        setInfoMessage("");
                      }}
                      className="w-full py-2.5 text-xs font-bold text-[#7C758C] hover:text-[#1F1B2E] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4 stroke-[2]" />
                      <span>بازگشت به صفحه ورود</span>
                    </button>
                  </form>
                )}

                {/* VIEW 5: FORGOT PASSWORD RESET */}
                {authMode === "forgot_reset" && (
                  <form onSubmit={handleResetPassword} className="space-y-3.5" autoComplete="off">
                    <div style={{ display: "none", opacity: 0, position: "absolute", left: "-9999px" }} aria-hidden="true">
                      <input type="text" name="fake_username_trap" tabIndex={-1} autoComplete="off" />
                      <input type="password" name="fake_password_trap" tabIndex={-1} autoComplete="off" />
                    </div>

                    <div className="p-4 bg-[#CCF7D1] rounded-[22px] text-right space-y-1">
                      <h3 className="text-xs font-black text-[#1F1B2E] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#1E8238]" />
                        <span>تنظیم رمز عبور جدید</span>
                      </h3>
                      <p className="text-[11px] text-[#1F1B2E]/80 leading-relaxed">
                        کد ۵ رقمی ارسالی به <strong>{otpSentEmail}</strong> و رمز جدید را بنویسید.
                      </p>
                    </div>

                    <input
                      type="text"
                      name="token_otp_recovery"
                      id="token_otp_recovery"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={otpCode}
                      onChange={(e) => setOtpCode(normalizeDigits(e.target.value).replace(/\D/g, "").slice(0, 5))}
                      placeholder="• • • • •"
                      className="w-full py-3.5 bg-white rounded-[20px] text-center font-mono text-2xl font-black tracking-[12px] text-[#1F1B2E] outline-none shadow-xs placeholder:tracking-normal"
                      maxLength={5}
                      autoFocus
                      required
                    />

                    <div className="flex items-center justify-between text-xs px-1">
                      {otpTimer > 0 ? (
                        <span className="text-[#7C758C] font-medium">
                          ارسال مجدد: <strong className="text-[#1F1B2E] font-mono">{formatTimer(otpTimer)}</strong>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleResendCode}
                          disabled={resendLoading}
                          className="text-[#7B3FE4] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${resendLoading ? "animate-spin" : ""}`} />
                          <span>ارسال مجدد کد</span>
                        </button>
                      )}
                    </div>

                    <input
                      type="password"
                      name="new_user_secret_password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="رمز عبور جدید"
                      className="w-full px-4 py-3.5 bg-white rounded-[20px] text-sm text-[#1F1B2E] text-left font-mono outline-none shadow-xs"
                      dir="ltr"
                      required
                    />

                    <input
                      type="password"
                      name="confirm_user_secret_password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="تکرار رمز عبور جدید"
                      className="w-full px-4 py-3.5 bg-white rounded-[20px] text-sm text-[#1F1B2E] text-left font-mono outline-none shadow-xs"
                      dir="ltr"
                      required
                    />

                    <button
                      type="submit"
                      disabled={authLoading || otpCode.trim().length !== 5 || newPassword.length < 6}
                      className="w-full py-4 bg-[#FF7E6B] text-white font-bold rounded-full text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-md"
                    >
                      {authLoading ? (
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <span>ذخیره رمز جدید و ورود</span>
                          <CheckCircle2 className="w-4 h-4 stroke-[2]" />
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("login");
                        setError("");
                        setInfoMessage("");
                      }}
                      className="w-full py-2 text-xs font-bold text-[#7C758C] hover:text-[#1F1B2E] cursor-pointer"
                    >
                      انصراف و بازگشت
                    </button>
                  </form>
                )}
              </motion.div>
            ) : (
              /* PAIRING VIEW */
              <motion.div
                key="pairing-view"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.25 }}
                className="space-y-4"
              >
                <div className="bg-[#EDE4FF] p-5 rounded-[26px] text-right">
                  <span className="text-xs font-bold text-[#5C31A8] block">کد اختصاصی اتصال زوجین</span>
                  <div className="flex items-center justify-between gap-2 mt-2.5">
                    <span className="font-mono text-2xl font-black tracking-widest text-[#1F1B2E] select-all bg-white px-4 py-2 rounded-2xl shadow-xs">
                      {userProfile.coupleCode}
                    </span>
                    <button
                      type="button"
                      onClick={copyCode}
                      className="px-4 py-2.5 bg-[#CCF7D1] hover:bg-[#B8F2C0] text-[#174A22] rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? "کپی شد" : "کپی کد"}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[#4E4266] mt-3 leading-relaxed font-medium">
                    این کد رو برای پارتنرت بفرست یا کد اون رو پایین وارد کن تا به هم وصل بشید.
                  </p>
                </div>

                <form onSubmit={handlePairingSubmit} className="space-y-3.5">
                  {error && (
                    <div className="p-3.5 bg-[#FFE2DC] text-[#8F2417] rounded-[20px] text-xs flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="font-bold">{error}</span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#7C758C] block mr-2">
                      کد اتصال پارتنرت رو وارد کن:
                    </label>
                    <input
                      type="text"
                      value={partnerCode}
                      onChange={(e) => setPartnerCode(e.target.value)}
                      placeholder="LV92K4"
                      className="w-full px-4 py-3.5 bg-white rounded-[20px] font-mono text-center text-lg font-black tracking-widest uppercase text-[#1F1B2E] placeholder:text-[#B4ACBE] outline-none shadow-xs"
                      maxLength={8}
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={pairingLoading}
                    className="w-full py-4 bg-[#FF7E6B] hover:bg-[#FA6D58] text-white font-bold rounded-full text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-[0_12px_24px_-10px_rgba(255,126,107,0.75)]"
                  >
                    {pairingLoading ? (
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <span>اتصال به پارتنر</span>
                        <Heart className="w-4 h-4 fill-current" />
                      </>
                    )}
                  </button>

                  {onSkipPairing && (
                    <button
                      type="button"
                      onClick={onSkipPairing}
                      className="w-full py-3 px-4 bg-white text-[#1F1B2E] font-bold rounded-full text-xs flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                    >
                      <span>فعلاً بدون پارتنر ادامه می‌دهم</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                </form>

                <div className="pt-3 flex items-center justify-between text-xs text-[#7C758C]">
                  <span className="font-medium">
                    حساب فعال: <strong className="text-[#1F1B2E]">{userProfile.displayName}</strong>
                  </span>
                  <button
                    onClick={async () => {
                      try {
                        await fetchFromPhpApi("logout");
                      } catch (e) {}
                      clearAuthSession();
                      await signOut(auth);
                      window.location.reload();
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-white text-[#1F1B2E] flex items-center gap-1.5 font-bold cursor-pointer shadow-xs"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>خروج</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Peeking Toghrool Illustration (Ref 1 Screen 1 style) */}
        {!isPairingModal && !userProfile && (authMode === "login" || authMode === "forgot_request" || authMode === "forgot_reset") && (
          <div className="w-56 h-24 mx-auto mt-2 overflow-hidden shrink-0 pointer-events-none">
            <ToghroolArtwork slotId="auth_peeking_bottom" className="w-full h-full" />
          </div>
        )}
      </div>
    </div>
  );
}
