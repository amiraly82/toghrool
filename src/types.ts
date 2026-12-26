export interface PartnerCheatSheet {
  clothingSize?: string;
  shoeSize?: string;
  ringSize?: string;
  favoriteDrink?: string;
  favoriteFlower?: string;
  favoriteFood?: string;
  favoriteColor?: string;
  perfumeStyle?: string;
  allergies?: string;
  loveLanguage?: string;
  littleFantasies?: string;
  updatedAt?: number;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  coupleCode: string;
  partnerEmail: string | null;
  partnerUid: string | null;
  coupleId: string | null;
  passwordHash?: string;
  isCustomUser?: boolean;
  photoURL?: string;
  gender?: 'female' | 'male';
  onboardingCompleted?: boolean;
  onboardingHealthData?: FemaleOnboardingHealthData;
  isOnline?: boolean;
  lastActiveAt?: number;
  batteryLevel?: number; // 0 to 100
  needStatus?: string;
  needUpdatedAt?: number;
  cheatSheet?: PartnerCheatSheet | null;
  spaceMode?: boolean;
  spaceModeUntil?: number | null;
  coupleInfo?: {
    id: string;
    relationshipStartDate?: string | null;
    marriageDate?: string | null;
    createdAt?: string;
  } | null;
}

export interface FemaleOnboardingHealthData {
  cycleRegularity: 'regular' | 'irregular' | 'unknown';
  contraceptionIntent: 'not_in_relationship' | 'preventing';
  contraceptionMethod?: 'condom' | 'natural' | 'pills' | 'iud' | 'emergency' | 'other';
  fertilityAwareness?: 'yes_less_stress' | 'unaware_active' | 'dont_know_safe_days';
  healthConditions: string[];
  heightCm: number;
  weightKg: number;
  periodLength: number;
  cycleLength: number;
  lastPeriodStartDate: string; // YYYY-MM-DD
  bmi?: number;
  completedAt?: string;
}

export interface CoupleSpace {
  id: string;
  partner1Uid: string;
  partner1Email: string;
  partner1Name: string;
  partner2Uid: string | null;
  partner2Email: string | null;
  partner2Name: string | null;
  createdAt: any;
}

export interface LinkPreview {
  title: string;
  description: string;
  image: string;
  url: string;
}

export type WishlistCategory = 'place' | 'buy' | 'trip' | 'book' | 'movie';
export type WishlistBudget = 'economy' | 'medium' | 'luxury';

export interface WishlistItem {
  id: string;
  coupleId: string;
  title: string;
  category: string;
  budget?: WishlistBudget;
  description: string;
  link: string;
  linkPreview: LinkPreview | null;
  date: string | null; // ISO string YYYY-MM-DD for trips / calendar
  progress: number; // 0 to 100
  isCompleted: boolean;
  completedAt: any;
  createdBy: string;
  createdByName: string;
  createdAt: any;
}

export interface Poke {
  id: string;
  coupleId: string;
  senderUid: string;
  senderName: string;
  recipientUid: string;
  message: string;
  itemId: string;
  itemTitle: string;
  createdAt: any;
  read: boolean;
}

export interface UserPeriodSettings {
  uid: string;
  cycleLengthMin: number;
  cycleLengthMax: number;
  cycleLengthTypical: number;
  periodLength: number;
  lastPeriodStartDate: string;
  pmsNotificationEnabled: boolean;
  pmsNotificationDaysBefore: number;
  showPmsPredictions: boolean;
  goalMode?: 'track' | 'pregnancy' | 'prevention';
  birthDate?: string;
  updatedAt?: any;
}

export type CycleGoalMode = 'track' | 'pregnancy' | 'prevention';

export interface PeriodSharingSettings {
  sharePhase: boolean;
  shareNextPeriod: boolean;
  shareFertileWindow: boolean;
  shareFlow: boolean;
  shareMood: boolean;
  shareSymptoms: boolean;
  shareSex: boolean;
  shareTests: boolean;
  shareNotes: boolean;
  allowPartnerLogging: boolean;
}

export interface ImpoPeriodSettings {
  trackerOwnerUid?: string | null;
  isOwner?: boolean;
  allowPartnerLogging?: boolean;
  cycleLength: number;
  periodLength: number;
  lastPeriodStartDate: string;
  goalMode: CycleGoalMode;
  birthDate?: string;
  cycleHistory?: Array<{ startDate: string; periodLength: number; cycleLength?: number }>;
  viewMode?: 'circular' | 'flat';
}

export interface ImpoDailyLog {
  id: string;
  date: string; // YYYY-MM-DD
  isPeriodDay: boolean;
  isPeriodStart?: boolean;
  flow?: 'spotting' | 'light' | 'medium' | 'heavy' | 'none';
  moods?: string[];
  symptoms?: string[];
  discharge?: 'clear' | 'creamy' | 'sticky' | 'watery' | 'none';
  sex?: 'protected' | 'unprotected' | 'none';
  notes?: string;
  waterGlasses?: number;
  ovulationTestResult?: 'negative' | 'positive_weak' | 'positive_peak' | 'none';
  pregnancyTestResult?: 'negative' | 'positive' | 'none';
  sharePregnancyTestWithPartner?: boolean;
  loggedByUid?: string;
  loggedByName?: string;
  createdAt?: any;
}

export interface MemoryReaction {
  emoji: string;
  uid: string;
  userName: string;
}

export interface MemoryComment {
  id: string;
  memoryId: string;
  coupleId: string;
  uid: string;
  userName: string;
  userPhoto?: string;
  text: string;
  createdAt: any;
}

export interface Memory {
  id: string;
  coupleId: string;
  title: string;
  date: string; // format (e.g. YYYY-MM-DD or Jalali date string)
  imageUrl: string;
  rawImageUrl?: string;
  content: string;
  isTimeCapsule?: boolean;
  unlockDate?: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: any;
  reactions?: MemoryReaction[];
  comments?: MemoryComment[];
}

export type DailyQuestionCategory = 'nostalgia' | 'deep' | 'fun' | 'future';

export interface DailyQuestion {
  id: number;
  text: string;
  category: DailyQuestionCategory;
  categoryLabel: string;
}

export interface DailyQuestionAnswerState {
  date: string;
  question: DailyQuestion;
  myAnswer: string | null;
  myAnsweredAt?: number | null;
  hasPartnerAnswered: boolean;
  partnerAnswer: string | null;
  partnerAnsweredAt?: number | null;
  isRevealed: boolean;
}


export interface PrivateExpense {
  id: string;
  userId: string;
  amount: number;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  type: 'expense' | 'income';
  createdAt: any;
}

export interface PrivateBudget {
  userId: string;
  budgets: { [category: string]: number };
  monthlyIncomeGoal: number;
  updatedAt: any;
}

export type SharedSplitMode = 'equal' | 'custom' | 'gift' | 'shared_pot';
export type SavingGoalColorTheme = 'lavender' | 'pink' | 'mint' | 'yellow' | 'sky';

export interface SharedFinanceTransaction {
  id: string;
  coupleId: string;
  createdByUid: string;
  createdByName: string;
  paidByUid: string;
  paidByName: string;
  amount: number;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  type: 'expense' | 'income' | 'settlement';
  splitMode: SharedSplitMode;
  payerSharePercent: number;
  isSettled: boolean;
  createdAt?: any;
}

export interface SavingGoalContribution {
  id: string;
  goalId: string;
  coupleId: string;
  userId: string;
  userName: string;
  amount: number;
  note: string;
  date: string;
  createdAt?: any;
}

export interface CoupleSavingGoal {
  id: string;
  coupleId: string;
  title: string;
  emoji: string;
  colorTheme: SavingGoalColorTheme;
  targetAmount: number;
  currentAmount: number;
  targetDate?: string | null;
  wishlistItemId?: string | null;
  isCompleted: boolean;
  createdByUid: string;
  contributions: SavingGoalContribution[];
  createdAt?: any;
}

export interface RecurringBill {
  id: string;
  coupleId: string;
  userId: string;
  scope: 'shared' | 'personal';
  title: string;
  category: string;
  amount: number;
  dueDay: number;
  paidMonths: string[];
  isActive: boolean;
}

export interface FinanceSharingSettings {
  userId: string;
  coupleId: string;
  shareNetSavings: boolean;
  shareMonthlyBudgetPct: boolean;
  sharePersonalIncome: boolean;
  sharedMonthlyBudget: number;
  sharedCategoryBudgets: { [category: string]: number };
}

export interface PartnerFinanceSnapshot {
  partnerName: string;
  hasSharedAny: boolean;
  shareNetSavings: boolean;
  shareMonthlyBudgetPct: boolean;
  sharePersonalIncome: boolean;
  netSavings?: number | null;
  monthlyBudgetPct?: number | null;
  monthlyIncome?: number | null;
  monthlySavingsRate?: number | null;
}

export type CoupleChatRoom = 'couple' | 'saved';
export type CoupleMessageKind = 'text' | 'image' | 'voice' | 'sticker';
export type CoupleWallpaperStyle = 'cream' | 'lavender' | 'blush' | 'mint';
export type CoupleFontSize = 'sm' | 'md' | 'lg';

export interface CoupleMessageReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface CoupleReplyRef {
  id: string;
  senderName: string;
  text: string;
}

export interface CoupleChatMessage {
  id: string;
  coupleId: string;
  room: CoupleChatRoom;
  senderUid: string;
  senderName: string;
  kind: CoupleMessageKind;
  text: string;
  mediaUrl?: string | null;
  voiceDuration?: number | null;
  stickerId?: string | null;
  replyTo?: CoupleReplyRef | null;
  forwardedFrom?: string | null;
  reactions: CoupleMessageReaction[];
  isEdited: boolean;
  readByPartner: boolean;
  isDeleted?: boolean;
  status?: 'sending' | 'sent' | 'read';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CoupleChatUnreadSummary {
  unreadCount: number;
  partnerTyping: boolean;
  lastMessage: {
    id: string;
    senderUid: string;
    senderName: string;
    kind: CoupleMessageKind;
    text: string;
    createdAtMs: number;
  } | null;
}



