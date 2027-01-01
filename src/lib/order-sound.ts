const AUDIO_PREF_KEY = 'restocraft_orders_audio_enabled';
const MAX_CLIENT_WAV_CACHE = 40;
const CHIME_DURATION_MS = 380;
const RESUME_TIMEOUT_MS = 160;

// Tiny valid 16-sample silent WAV data URI used to unlock reusable HTMLAudioElement on Android/iOS
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRkQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

export interface OrderSoundAlertContext {
  orderId?: number | null;
  amountInr?: number | null;
  tableNumber?: string | null;
  orderType?: string | null;
  customerName?: string | null;
  orderCount?: number;
}

export interface KdsVoiceItemInput {
  itemName: string;
  variantName?: string | null;
  quantity: number;
  kitchenStatus?: string | null;
}

export interface KdsSoundAlertContext {
  orderId?: number | null;
  tableNumber?: string | null;
  orderType?: string | null;
  items?: KdsVoiceItemInput[];
}

export interface SpeechVoiceLike {
  name?: string;
  lang?: string;
  localService?: boolean;
  default?: boolean;
}

export interface OrderSoundPlaybackResult {
  played: boolean;
  voiceSource: 'gemini_tts' | 'browser_tts' | 'chime_only' | 'blocked';
  announcement: string;
  audioLocked: boolean;
}

type AuthHeaderProvider = () => Record<string, string>;
type AudioLockListener = (unlocked: boolean) => void;

let sharedAudioCtx: AudioContext | null = null;
let sharedUnlockedAudioEl: HTMLAudioElement | null = null;
let htmlAudioUnlocked = false;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeHtmlAudioUrl: string | null = null;
let activeFetchAbort: AbortController | null = null;
let pendingVoiceTimer: ReturnType<typeof setTimeout> | null = null;
let playbackSequenceId = 0;

let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerBound = false;
let globalUnlockerInstalled = false;
let silentBufferUnlocked = false;
let pendingBlockedAlert: OrderSoundAlertContext | null = null;
let pendingBlockedKdsAlert: KdsSoundAlertContext[] | null = null;
let pendingBlockedWaiterAlert: KdsSoundAlertContext[] | null = null;

let authHeaderProvider: AuthHeaderProvider | null = null;
const audioLockListeners = new Set<AudioLockListener>();
const clientWavCache = new Map<string, ArrayBuffer>();
const announcedOrderIds = new Set<number>();
const announcedKdsOrderIds = new Set<number>();
const announcedWaiterReadyOrderIds = new Set<number>();
const announcedWaiterReadyItemKeys = new Set<string>();

export function configureSoundboxAuthHeaders(provider: AuthHeaderProvider): void {
  authHeaderProvider = provider;
}

/**
 * Marks historical order IDs as already seen so initial page loads never chime for old orders.
 */
export function markOrdersAlreadySeen(orderIds: number[]): void {
  for (const id of orderIds) {
    if (Number.isFinite(id) && id > 0) {
      announcedOrderIds.add(id);
    }
  }
}

/**
 * Atomically claims an order ID for announcement.
 * Returns true strictly once per order ID so Socket.IO + polling never double-announce.
 */
export function claimOrderAnnouncement(orderId?: number | null): boolean {
  if (!orderId || !Number.isFinite(orderId) || orderId <= 0) return true;
  if (announcedOrderIds.has(orderId)) return false;
  announcedOrderIds.add(orderId);
  if (announcedOrderIds.size > 2000) {
    const oldest = announcedOrderIds.values().next().value;
    if (oldest !== undefined) announcedOrderIds.delete(oldest);
  }
  return true;
}

/**
 * Resets announcement deduplication state (used in unit tests).
 */
export function resetOrderAnnouncementTracking(): void {
  announcedOrderIds.clear();
}

/**
 * Marks existing accepted KDS order IDs as already seen on initial load so page refreshes
 * never re-announce old queued tickets.
 */
export function markKdsOrdersAlreadySeen(orderIds: number[]): void {
  for (const id of orderIds) {
    if (Number.isFinite(id) && id > 0) {
      announcedKdsOrderIds.add(id);
    }
  }
}

/**
 * Atomically claims an accepted KDS order ID for kitchen dish voice announcement.
 * Separate from Live Orders tracking so an order announces once at intake ('new') and
 * once to the kitchen when accepted for cooking ('accepted').
 */
export function claimKdsOrderAnnouncement(orderId?: number | null): boolean {
  if (!orderId || !Number.isFinite(orderId) || orderId <= 0) return true;
  if (announcedKdsOrderIds.has(orderId)) return false;
  announcedKdsOrderIds.add(orderId);
  if (announcedKdsOrderIds.size > 2000) {
    const oldest = announcedKdsOrderIds.values().next().value;
    if (oldest !== undefined) announcedKdsOrderIds.delete(oldest);
  }
  return true;
}

export function resetKdsOrderAnnouncementTracking(): void {
  announcedKdsOrderIds.clear();
}

export function markWaiterReadyOrdersSeen(orderIds: number[]): void {
  for (const id of orderIds) {
    if (Number.isFinite(id) && id > 0) {
      announcedWaiterReadyOrderIds.add(id);
    }
  }
}

export function clearWaiterReadyOrderSeen(orderId: number): void {
  announcedWaiterReadyOrderIds.delete(orderId);
}

export function claimWaiterReadyAnnouncement(orderId?: number | null): boolean {
  if (!orderId || !Number.isFinite(orderId) || orderId <= 0) return true;
  if (announcedWaiterReadyOrderIds.has(orderId)) return false;
  announcedWaiterReadyOrderIds.add(orderId);
  if (announcedWaiterReadyOrderIds.size > 2000) {
    const oldest = announcedWaiterReadyOrderIds.values().next().value;
    if (oldest !== undefined) announcedWaiterReadyOrderIds.delete(oldest);
  }
  return true;
}

export function resetWaiterReadyAnnouncementTracking(): void {
  announcedWaiterReadyOrderIds.clear();
  announcedWaiterReadyItemKeys.clear();
}

export function markWaiterReadyItemsSeen(keys: string[]): void {
  for (const key of keys) {
    if (key) announcedWaiterReadyItemKeys.add(key);
  }
}

export function clearWaiterReadyItemSeen(key: string): void {
  announcedWaiterReadyItemKeys.delete(key);
}

export function claimWaiterReadyItemAnnouncement(key: string): boolean {
  if (!key) return true;
  if (announcedWaiterReadyItemKeys.has(key)) return false;
  announcedWaiterReadyItemKeys.add(key);
  if (announcedWaiterReadyItemKeys.size > 4000) {
    const oldest = announcedWaiterReadyItemKeys.values().next().value;
    if (oldest !== undefined) announcedWaiterReadyItemKeys.delete(oldest);
  }
  return true;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
    sharedAudioCtx.addEventListener?.('statechange', () => {
      notifyAudioLockListeners();
    });
  }
  return sharedAudioCtx;
}

function getSharedAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedUnlockedAudioEl) {
    sharedUnlockedAudioEl = new Audio();
    sharedUnlockedAudioEl.preload = 'auto';
    sharedUnlockedAudioEl.volume = 1;
  }
  return sharedUnlockedAudioEl;
}

/**
 * Attempts to resume AudioContext without EVER hanging indefinitely
 * (Android Chrome may leave ctx.resume() pending when called outside a user tap).
 */
async function tryResumeAudioContext(ctx: AudioContext, timeoutMs = RESUME_TIMEOUT_MS): Promise<boolean> {
  if (ctx.state === 'running') return true;
  try {
    await Promise.race([
      ctx.resume().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // ignore resume rejection
  }
  return (ctx.state as AudioContextState) === 'running';
}

export function isOrderAudioUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  if (htmlAudioUnlocked) return true;
  if (sharedAudioCtx && sharedAudioCtx.state === 'running') return true;
  return false;
}

function notifyAudioLockListeners(): void {
  const unlocked = isOrderAudioUnlocked();
  for (const listener of audioLockListeners) {
    try {
      listener(unlocked);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeOrderAudioUnlock(listener: AudioLockListener): () => void {
  audioLockListeners.add(listener);
  listener(isOrderAudioUnlocked());
  return () => {
    audioLockListeners.delete(listener);
  };
}

function loadAvailableVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const synth = window.speechSynthesis;
  const list = synth.getVoices();
  if (list && list.length > 0) {
    cachedVoices = list;
  }
  if (!voicesListenerBound && typeof synth.addEventListener === 'function') {
    voicesListenerBound = true;
    synth.addEventListener('voiceschanged', () => {
      const updated = synth.getVoices();
      if (updated && updated.length > 0) {
        cachedVoices = updated;
      }
    });
  }
  return cachedVoices.length > 0 ? cachedVoices : list || [];
}

const KDS_AUDIO_PREF_KEY = 'restocraft_kds_chime_enabled';
const WAITER_AUDIO_PREF_KEY = 'restocraft_waiter_audio_enabled';

export function getOrdersAudioPreference(): boolean {
  try {
    const raw = window.localStorage.getItem(AUDIO_PREF_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setOrdersAudioPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUDIO_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage failures
  }
}

export function getKdsAudioPreference(): boolean {
  try {
    const raw = window.localStorage.getItem(KDS_AUDIO_PREF_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setKdsAudioPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(KDS_AUDIO_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage failures
  }
}

export function getWaiterAudioPreference(): boolean {
  try {
    const raw = window.localStorage.getItem(WAITER_AUDIO_PREF_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setWaiterAudioPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(WAITER_AUDIO_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage failures
  }
}

/**
 * Formats an INR amount into natural Indian-English PhonePe Soundbox speech.
 * e.g. 450 -> "Rupees 450", 93.5 -> "Rupees 93 and 50 paise"
 */
export function formatSpokenRupees(amountInr: number): string {
  const safe = Math.max(0, Number(amountInr) || 0);
  const rounded = Math.round(safe * 100) / 100;
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);
  if (paise > 0) {
    return `Rupees ${rupees} and ${paise} paise`;
  }
  return `Rupees ${rupees}`;
}

/**
 * Formats a table identifier cleanly for clear English TTS pronunciation.
 * e.g. "6" -> "Table 6", "Table 6" -> "Table 6", "T1" -> "Table T 1"
 */
export function formatSpokenTable(tableNumber?: string | null): string {
  const cleaned = (tableNumber || '').trim();
  if (!cleaned) return '';
  const withoutPrefix = cleaned.replace(/^table\s*/i, '').trim();
  if (!withoutPrefix) return '';
  const spaced = withoutPrefix.replace(/^([A-Za-z]+)(\d+)$/, '$1 $2');
  return `Table ${spaced}`;
}

const GENERIC_GUEST_NAMES = new Set([
  'walk-in guest',
  'walk in guest',
  'walk-in',
  'walk in',
  'guest',
  'guest customer',
  'deleted guest',
]);

/**
 * Cleans a customer account name for crisp English Soundbox speech.
 * Returns empty string for blank or generic walk-in placeholders.
 */
export function formatSpokenCustomerName(customerName?: string | null): string {
  const cleaned = String(customerName || '')
    .replace(/[^\p{L}\p{N}\s.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  if (!cleaned) return '';
  if (GENERIC_GUEST_NAMES.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

/**
 * Builds the crisp PhonePe SmartSpeaker-style English voice announcement for a new order,
 * including the customer account name when available.
 */
export function buildOrderVoiceAnnouncement(context?: OrderSoundAlertContext): string {
  const count = Math.max(1, Math.floor(Number(context?.orderCount) || 1));
  const amountNum =
    context && context.amountInr !== null && context.amountInr !== undefined
      ? Number(context.amountInr)
      : Number.NaN;
  const hasAmount = Number.isFinite(amountNum) && amountNum > 0;
  const tableLabel = formatSpokenTable(context?.tableNumber);
  const customerLabel = formatSpokenCustomerName(context?.customerName);
  const type = (context?.orderType || '').trim().toLowerCase();

  let basePrefix: string;
  if (count > 1) {
    basePrefix = `${count} new orders received`;
  } else if (type === 'delivery') {
    basePrefix = 'New delivery order received';
  } else if (type === 'takeaway') {
    basePrefix = 'New takeaway order received';
  } else {
    basePrefix = 'New order received';
  }

  const prefix = customerLabel ? `${basePrefix} from ${customerLabel}.` : `${basePrefix}.`;

  const parts: string[] = [prefix];
  if (tableLabel) {
    parts.push(`${tableLabel},`);
  }
  if (hasAmount) {
    parts.push(`${formatSpokenRupees(amountNum)}.`);
  }

  return parts
    .join(' ')
    .replace(/,\s*$/, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatAggregatedSpokenDishes(list: KdsSoundAlertContext[]): string {
  const dishMap = new Map<string, { name: string; variant: string; qty: number }>();
  for (const ord of list) {
    const items = Array.isArray(ord?.items) ? ord.items : [];
    for (const item of items) {
      if (!item || item.kitchenStatus === 'cancelled') continue;
      const cleanName = String(item.itemName || '').replace(/\s+/g, ' ').trim();
      if (!cleanName) continue;
      const cleanVariant = String(item.variantName || '').replace(/\s+/g, ' ').trim();
      const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
      const key = `${cleanName.toLowerCase()}::${cleanVariant.toLowerCase()}`;
      const existing = dishMap.get(key);
      if (existing) {
        existing.qty += qty;
      } else {
        dishMap.set(key, { name: cleanName, variant: cleanVariant, qty });
      }
    }
  }

  const allDishes = Array.from(dishMap.values());
  if (allDishes.length === 0) return '';

  const MAX_SPOKEN_DISHES = 5;
  const spokenParts = allDishes.slice(0, MAX_SPOKEN_DISHES).map((d) =>
    d.variant ? `${d.qty} ${d.name} ${d.variant}` : `${d.qty} ${d.name}`
  );
  if (allDishes.length > MAX_SPOKEN_DISHES) {
    const remaining = allDishes.length - MAX_SPOKEN_DISHES;
    spokenParts.push(`and ${remaining} more ${remaining === 1 ? 'dish' : 'dishes'}`);
  }
  return `${spokenParts.join(', ')}.`;
}

/**
 * Builds the Kitchen Display voice announcement spoken when accepted orders arrive for cooking,
 * announcing that a new order has arrived along with each dish name, portion, and quantity.
 */
export function buildKdsOrderVoiceAnnouncement(
  input?: KdsSoundAlertContext | KdsSoundAlertContext[]
): string {
  const list = Array.isArray(input) ? input : input ? [input] : [];
  if (list.length === 0) {
    return 'New kitchen order received.';
  }

  const single = list.length === 1 ? list[0] : null;
  const tableLabel = single ? formatSpokenTable(single.tableNumber) : '';
  const type = single ? (single.orderType || '').trim().toLowerCase() : '';

  let intro: string;
  if (list.length > 1) {
    intro = `${list.length} new kitchen orders received.`;
  } else if (tableLabel) {
    intro = `New order received for ${tableLabel}.`;
  } else if (type === 'delivery') {
    intro = 'New delivery order received.';
  } else if (type === 'takeaway') {
    intro = 'New takeaway order received.';
  } else {
    intro = 'New order received.';
  }

  const dishesText = formatAggregatedSpokenDishes(list);
  if (!dishesText) return intro;
  return `${intro} ${dishesText}`.replace(/\s+/g, ' ').trim();
}

/**
 * Builds the Waiter Service voice announcement spoken when kitchen marks food ready
 * for pickup and delivery to a table.
 */
export function buildWaiterPickupVoiceAnnouncement(
  input?: KdsSoundAlertContext | KdsSoundAlertContext[]
): string {
  const list = Array.isArray(input) ? input : input ? [input] : [];
  if (list.length === 0) {
    return 'Order ready for pickup.';
  }

  const single = list.length === 1 ? list[0] : null;
  const tableLabel = single ? formatSpokenTable(single.tableNumber) : '';
  const type = single ? (single.orderType || '').trim().toLowerCase() : '';

  let intro: string;
  if (list.length > 1) {
    intro = `${list.length} orders ready for pickup.`;
  } else if (tableLabel) {
    intro = `Order ready for pickup at ${tableLabel}.`;
  } else if (type === 'delivery') {
    intro = 'Delivery order ready for pickup.';
  } else if (type === 'takeaway') {
    intro = 'Takeaway order ready for pickup.';
  } else {
    intro = 'Order ready for pickup.';
  }

  const dishesText = formatAggregatedSpokenDishes(list);
  if (!dishesText) return intro;
  return `${intro} ${dishesText}`.replace(/\s+/g, ' ').trim();
}

export function buildWaiterCleaningVoiceAnnouncement(tableNumber?: string | null): string {
  const tableLabel = formatSpokenTable(tableNumber);
  if (tableLabel) {
    return `Cleaning requested for ${tableLabel}.`;
  }
  return 'New table cleaning request.';
}

/**
 * Scores available SpeechSynthesis voices (used strictly as offline fallback if server TTS fails).
 */
export function selectSoundboxVoice<T extends SpeechVoiceLike>(voices: T[]): T | null {
  if (!Array.isArray(voices) || voices.length === 0) return null;

  const FEMALE_HINTS =
    /\b(female|neerja|heera|veena|raveena|aditi|kajal|priya|samantha|aria|jenny|zira|serena|martha|karen|moira|siri|google uk english female|google us english)\b/i;
  const MALE_HINTS =
    /\b(male|rishi|prabhat|ravi|hemant|david|mark|daniel|alex|fred|george|arthur|google uk english male)\b/i;

  let bestVoice: T | null = null;
  let bestScore = -1;

  for (const voice of voices) {
    const lang = (voice.lang || '').replace(/_/g, '-').toLowerCase();
    const name = (voice.name || '').toLowerCase();
    if (!lang.startsWith('en')) continue;

    let score = 10;
    if (lang === 'en-in') {
      score += 100;
    } else if (lang === 'en-gb') {
      score += 45;
    } else if (lang === 'en-us') {
      score += 35;
    } else {
      score += 20;
    }

    if (FEMALE_HINTS.test(name)) {
      score += 30;
    } else if (MALE_HINTS.test(name)) {
      score -= 18;
    }

    if (name.includes('google') || name.includes('natural') || name.includes('neural')) {
      score += 12;
    }

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

/**
 * Unlocks BOTH Web Audio API AND a persistent reusable HTMLAudioElement during a user gesture
 * so live incoming orders play reliably on Android Chrome & iOS Safari even minutes later
 * or right after returning from another tab.
 */
export async function primeOrderAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (!silentBufferUnlocked) {
        try {
          const silent = ctx.createBuffer(1, 1, 22050);
          const src = ctx.createBufferSource();
          src.buffer = silent;
          src.connect(ctx.destination);
          src.start(0);
          silentBufferUnlocked = true;
        } catch {
          // ignore
        }
      }
      await tryResumeAudioContext(ctx, 180);
    }

    // Unlock reusable HTMLAudioElement once on first gesture so async playback survives AudioContext suspension
    if (!htmlAudioUnlocked) {
      const el = getSharedAudioElement();
      if (el) {
        try {
          el.src = SILENT_WAV_DATA_URI;
          el.muted = true;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            await Promise.race([
              p
                .then(() => {
                  el.pause();
                  el.currentTime = 0;
                  el.muted = false;
                  htmlAudioUnlocked = true;
                })
                .catch(() => {
                  el.muted = false;
                }),
              new Promise<void>((resolve) => setTimeout(resolve, 180)),
            ]);
          }
        } catch {
          el.muted = false;
        }
      }
    }

    loadAvailableVoices();
    notifyAudioLockListeners();

    const unlocked = isOrderAudioUnlocked();
    if (unlocked) {
      if (pendingBlockedAlert && getOrdersAudioPreference()) {
        const queued = pendingBlockedAlert;
        pendingBlockedAlert = null;
        void playNewOrderChime(queued);
      } else if (pendingBlockedKdsAlert && getKdsAudioPreference()) {
        const queuedKds = pendingBlockedKdsAlert;
        pendingBlockedKdsAlert = null;
        void playKdsOrderVoiceAlert(queuedKds);
      } else if (pendingBlockedWaiterAlert && getWaiterAudioPreference()) {
        const queuedWaiter = pendingBlockedWaiterAlert;
        pendingBlockedWaiterAlert = null;
        void playWaiterReadyVoiceAlert(queuedWaiter);
      }
    }
    return unlocked;
  } catch {
    return false;
  }
}

/**
 * Installs persistent global gesture + visibilitychange listeners so:
 * 1. The very first tap/click/key anywhere unlocks both AudioContext and HTMLAudioElement.
 * 2. Switching back from a QR tab or waking the phone resumes audio and plays any pending alert.
 */
export function installGlobalAudioUnlocker(): void {
  if (typeof window === 'undefined' || globalUnlockerInstalled) return;
  globalUnlockerInstalled = true;

  const flushPendingBlockedAlerts = () => {
    if (pendingBlockedAlert && getOrdersAudioPreference()) {
      const queued = pendingBlockedAlert;
      pendingBlockedAlert = null;
      void playNewOrderChime(queued);
    } else if (pendingBlockedKdsAlert && getKdsAudioPreference()) {
      const queuedKds = pendingBlockedKdsAlert;
      pendingBlockedKdsAlert = null;
      void playKdsOrderVoiceAlert(queuedKds);
    } else if (pendingBlockedWaiterAlert && getWaiterAudioPreference()) {
      const queuedWaiter = pendingBlockedWaiterAlert;
      pendingBlockedWaiterAlert = null;
      void playWaiterReadyVoiceAlert(queuedWaiter);
    }
  };

  const handleGesture = () => {
    if (
      isOrderAudioUnlocked() &&
      htmlAudioUnlocked &&
      !pendingBlockedAlert &&
      !pendingBlockedKdsAlert &&
      !pendingBlockedWaiterAlert
    ) {
      return;
    }
    void primeOrderAudio();
  };

  const handleVisibilityOrFocus = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const ctx = sharedAudioCtx;
    if (ctx && ctx.state === 'suspended') {
      void tryResumeAudioContext(ctx, 160).then(() => {
        notifyAudioLockListeners();
        flushPendingBlockedAlerts();
      });
    } else if (
      (pendingBlockedAlert || pendingBlockedKdsAlert || pendingBlockedWaiterAlert) &&
      isOrderAudioUnlocked()
    ) {
      flushPendingBlockedAlerts();
    }
  };

  window.addEventListener('click', handleGesture, { capture: true, passive: true });
  window.addEventListener('touchend', handleGesture, { capture: true, passive: true });
  window.addEventListener('pointerup', handleGesture, { capture: true, passive: true });
  window.addEventListener('keydown', handleGesture, { capture: true, passive: true });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
  }
  window.addEventListener('focus', handleVisibilityOrFocus);
}

export function stopOrderVoiceAlert(): void {
  playbackSequenceId += 1;

  if (pendingVoiceTimer !== null) {
    clearTimeout(pendingVoiceTimer);
    pendingVoiceTimer = null;
  }

  if (activeFetchAbort) {
    try {
      activeFetchAbort.abort();
    } catch {
      // ignore abort errors
    }
    activeFetchAbort = null;
  }

  if (activeBufferSource) {
    try {
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // already stopped
    }
    activeBufferSource = null;
  }

  if (sharedUnlockedAudioEl) {
    try {
      sharedUnlockedAudioEl.pause();
      sharedUnlockedAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
  }

  if (activeHtmlAudioUrl) {
    try {
      URL.revokeObjectURL(activeHtmlAudioUrl);
    } catch {
      // ignore
    }
    activeHtmlAudioUrl = null;
  }

  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore speech cancel errors
  }
}

/**
 * Peak-normalizes and soft-maximizes mono/stereo Float32 PCM samples in-place so
 * Soundbox voice alerts project at maximum clean loudness even at lower phone volume levels.
 */
export function normalizePcmSamplesToMaxLoudness(
  samples: Float32Array,
  targetPeak = 0.98,
  maxGain = 4.0
): number {
  if (!samples || samples.length === 0) return 1;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
  }
  if (peak < 1e-4) return 1;

  const normGain = Math.min(maxGain, targetPeak / peak);
  const drive = 1.65;
  const tanhNorm = Math.tanh(drive);

  for (let i = 0; i < samples.length; i += 1) {
    const normalized = samples[i] * normGain;
    const maximized = (Math.tanh(normalized * drive) / tanhNorm) * targetPeak;
    samples[i] = Math.max(-targetPeak, Math.min(targetPeak, maximized));
  }
  return normGain;
}

/**
 * Synthesizes the loud 4-note PhonePe Soundbox ascending chime directly into Float32 PCM
 * samples so HTMLAudioElement fallback plays the exact chime + loud voice seamlessly in one WAV.
 */
function synthesizeChimePcm(sampleRate: number): Float32Array {
  const totalSamples = Math.floor(sampleRate * 0.44);
  const out = new Float32Array(totalSamples);
  const notes = [
    { freq: 783.99, overtone: 1567.98, start: 0.0, dur: 0.13, peak: 0.52 },
    { freq: 987.77, overtone: 1975.53, start: 0.09, dur: 0.13, peak: 0.56 },
    { freq: 1174.66, overtone: 2349.32, start: 0.18, dur: 0.15, peak: 0.6 },
    { freq: 1567.98, overtone: 3135.96, start: 0.28, dur: 0.16, peak: 0.66 },
    { freq: 1174.66, overtone: 2349.32, start: 0.28, dur: 0.15, peak: 0.32 },
  ];

  for (const note of notes) {
    const startIdx = Math.floor(note.start * sampleRate);
    const len = Math.floor(note.dur * sampleRate);
    for (let i = 0; i < len && startIdx + i < totalSamples; i += 1) {
      const t = i / sampleRate;
      const env =
        t < 0.01
          ? t / 0.01
          : Math.pow(Math.max(0.0001, 1 - (t - 0.01) / Math.max(0.01, note.dur - 0.01)), 2.2);
      const primary = Math.sin(2 * Math.PI * note.freq * t) * note.peak * env;
      const shimmer = Math.sin(2 * Math.PI * note.overtone * t) * note.peak * 0.22 * env;
      out[startIdx + i] += primary + shimmer;
    }
  }
  normalizePcmSamplesToMaxLoudness(out, 0.96, 2.0);
  return out;
}

/**
 * Merges the PhonePe Soundbox chime in front of a 16-bit mono PCM WAV and peak-normalizes
 * the voice samples for loud single-shot HTMLAudioElement playback on mobile browsers.
 */
export function buildLoudCombinedSoundboxWav(
  voiceWavBuffer: ArrayBuffer,
  includeChime: boolean
): ArrayBuffer {
  if (!voiceWavBuffer || voiceWavBuffer.byteLength <= 44) return voiceWavBuffer;
  const view = new DataView(voiceWavBuffer);
  // Check RIFF / WAVE header
  if (
    view.getUint32(0, false) !== 0x52494646 ||
    view.getUint32(8, false) !== 0x57415645
  ) {
    return voiceWavBuffer;
  }

  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataLength = 0;

  let offset = 12;
  while (offset + 8 <= voiceWavBuffer.byteLength) {
    const chunkId = view.getUint32(offset, false);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 0x666d7420 && offset + 24 <= voiceWavBuffer.byteLength) {
      // 'fmt '
      const audioFormat = view.getUint16(offset + 8, true);
      if (audioFormat !== 1) return voiceWavBuffer;
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (chunkId === 0x64617461) {
      // 'data'
      dataOffset = offset + 8;
      dataLength = Math.min(chunkSize, voiceWavBuffer.byteLength - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || channels !== 1 || bitsPerSample !== 16 || dataLength < 4) {
    return voiceWavBuffer;
  }

  const voiceCount = Math.floor(dataLength / 2);
  const voiceSamples = new Float32Array(voiceCount);
  for (let i = 0; i < voiceCount; i += 1) {
    voiceSamples[i] = view.getInt16(dataOffset + i * 2, true) / 32768;
  }
  normalizePcmSamplesToMaxLoudness(voiceSamples, 0.98, 4.0);

  const chimeSamples = includeChime ? synthesizeChimePcm(sampleRate) : new Float32Array(0);
  const totalSamples = chimeSamples.length + voiceSamples.length;
  const outBuffer = new ArrayBuffer(44 + totalSamples * 2);
  const outView = new DataView(outBuffer);

  // Write clean 44-byte RIFF/WAVE header
  outView.setUint32(0, 0x52494646, false); // RIFF
  outView.setUint32(4, 36 + totalSamples * 2, true);
  outView.setUint32(8, 0x57415645, false); // WAVE
  outView.setUint32(12, 0x666d7420, false); // fmt 
  outView.setUint32(16, 16, true);
  outView.setUint16(20, 1, true); // PCM
  outView.setUint16(22, 1, true); // Mono
  outView.setUint32(24, sampleRate, true);
  outView.setUint32(28, sampleRate * 2, true);
  outView.setUint16(32, 2, true);
  outView.setUint16(34, 16, true);
  outView.setUint32(36, 0x64617461, false); // data
  outView.setUint32(40, totalSamples * 2, true);

  let writePos = 44;
  for (let i = 0; i < chimeSamples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, chimeSamples[i]));
    outView.setInt16(writePos, Math.round(s * 32767), true);
    writePos += 2;
  }
  for (let i = 0; i < voiceSamples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, voiceSamples[i]));
    outView.setInt16(writePos, Math.round(s * 32767), true);
    writePos += 2;
  }

  return outBuffer;
}

/**
 * Plays a loud, sparkling PhonePe SmartSpeaker-style 4-note ascending electronic chime
 * with harmonic shimmer and mastering limiter via Web Audio API.
 */
async function playPhonePeSoundboxChime(): Promise<{ played: boolean; audioLocked: boolean }> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return { played: false, audioLocked: true };

    const running = await tryResumeAudioContext(ctx, RESUME_TIMEOUT_MS);
    notifyAudioLockListeners();

    if (!running) {
      return { played: false, audioLocked: true };
    }

    const now = ctx.currentTime;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-6, now);
    compressor.knee.setValueAtTime(6, now);
    compressor.ratio.setValueAtTime(12, now);
    compressor.attack.setValueAtTime(0.002, now);
    compressor.release.setValueAtTime(0.08, now);

    const masterBoost = ctx.createGain();
    masterBoost.gain.setValueAtTime(1.45, now);

    compressor.connect(masterBoost);
    masterBoost.connect(ctx.destination);

    // Signature ascending PhonePe-style payment/order soundbox chime (G5 -> B5 -> D6 -> G6 sparkle)
    const chimeNotes = [
      { freq: 783.99, overtone: 1567.98, start: 0.0, dur: 0.13, peak: 0.58 }, // G5
      { freq: 987.77, overtone: 1975.53, start: 0.09, dur: 0.13, peak: 0.62 }, // B5
      { freq: 1174.66, overtone: 2349.32, start: 0.18, dur: 0.15, peak: 0.66 }, // D6
      { freq: 1567.98, overtone: 3135.96, start: 0.28, dur: 0.36, peak: 0.72 }, // G6 bright resolve
      { freq: 1174.66, overtone: 2349.32, start: 0.28, dur: 0.32, peak: 0.34 }, // D6 warm chord tail
    ];

    for (const note of chimeNotes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(note.peak, now + note.start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);

      osc.connect(gain);
      gain.connect(compressor);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.03);

      const shimmer = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(note.overtone, now + note.start);

      shimmerGain.gain.setValueAtTime(0.0001, now + note.start);
      shimmerGain.gain.exponentialRampToValueAtTime(note.peak * 0.28, now + note.start + 0.008);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur * 0.68);

      shimmer.connect(shimmerGain);
      shimmerGain.connect(compressor);
      shimmer.start(now + note.start);
      shimmer.stop(now + note.start + note.dur + 0.02);
    }

    return { played: true, audioLocked: false };
  } catch {
    return { played: false, audioLocked: true };
  }
}

async function fetchGeminiSoundboxWav(
  text: string,
  signal: AbortSignal
): Promise<ArrayBuffer | null> {
  const cacheKey = text.toLowerCase();
  const cached = clientWavCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const authHeaders = authHeaderProvider ? authHeaderProvider() : {};
    const res = await fetch('/api/tts/order-alert', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({ text }),
      signal,
    });

    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('audio/')) return null;

    const arrayBuffer = await res.arrayBuffer();
    if (!arrayBuffer || arrayBuffer.byteLength < 64) return null;

    if (clientWavCache.size >= MAX_CLIENT_WAV_CACHE) {
      const oldestKey = clientWavCache.keys().next().value;
      if (oldestKey) clientWavCache.delete(oldestKey);
    }
    clientWavCache.set(cacheKey, arrayBuffer);
    return arrayBuffer;
  } catch {
    return null;
  }
}

async function playWavThroughAudioContextOrHtml(
  wavData: ArrayBuffer,
  seqId: number,
  chimeAlreadyPlayed: boolean
): Promise<boolean> {
  if (seqId !== playbackSequenceId) return false;

  const ctx = getAudioContext();
  if (ctx && (ctx.state === 'running' || (await tryResumeAudioContext(ctx, 100)))) {
    try {
      const decoded = await ctx.decodeAudioData(wavData.slice(0));
      if (seqId !== playbackSequenceId) return false;

      for (let ch = 0; ch < decoded.numberOfChannels; ch += 1) {
        normalizePcmSamplesToMaxLoudness(decoded.getChannelData(ch));
      }

      const source = ctx.createBufferSource();
      source.buffer = decoded;

      const now = ctx.currentTime;

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(120, now);

      const presenceEq = ctx.createBiquadFilter();
      presenceEq.type = 'peaking';
      presenceEq.frequency.setValueAtTime(2600, now);
      presenceEq.Q.setValueAtTime(1.1, now);
      presenceEq.gain.setValueAtTime(4.5, now);

      const preBoost = ctx.createGain();
      preBoost.gain.setValueAtTime(2.1, now);

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-4, now);
      limiter.knee.setValueAtTime(4, now);
      limiter.ratio.setValueAtTime(14, now);
      limiter.attack.setValueAtTime(0.002, now);
      limiter.release.setValueAtTime(0.075, now);

      const postGain = ctx.createGain();
      postGain.gain.setValueAtTime(1.25, now);

      source.connect(highpass);
      highpass.connect(presenceEq);
      presenceEq.connect(preBoost);
      preBoost.connect(limiter);
      limiter.connect(postGain);
      postGain.connect(ctx.destination);

      source.onended = () => {
        if (activeBufferSource === source) {
          activeBufferSource = null;
        }
      };

      activeBufferSource = source;
      source.start(0);
      return true;
    } catch {
      // Fall through to pre-unlocked HTMLAudioElement playback
    }
  }

  // Mobile-safe fallback: reuse pre-unlocked HTMLAudioElement with loud pre-mixed Chime + Voice WAV
  try {
    if (seqId !== playbackSequenceId) return false;
    const el = getSharedAudioElement();
    if (!el) return false;

    const finalWav = buildLoudCombinedSoundboxWav(wavData, !chimeAlreadyPlayed);
    const blob = new Blob([finalWav], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);

    if (activeHtmlAudioUrl) {
      URL.revokeObjectURL(activeHtmlAudioUrl);
    }
    activeHtmlAudioUrl = url;

    el.muted = false;
    el.volume = 1;
    el.src = url;
    el.currentTime = 0;
    el.onended = () => {
      if (activeHtmlAudioUrl === url) {
        URL.revokeObjectURL(url);
        activeHtmlAudioUrl = null;
      }
    };
    await el.play();
    htmlAudioUnlocked = true;
    notifyAudioLockListeners();
    return true;
  } catch {
    return false;
  }
}

function speakBrowserFallback(text: string): boolean {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return false;

    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    const voices = loadAvailableVoices();
    const chosen = selectSoundboxVoice(voices);

    if (chosen) {
      try {
        utterance.voice = chosen;
      } catch {
        // Fall back to utterance.lang if host rejects voice object
      }
      utterance.lang = chosen.lang || 'en-IN';
    } else {
      utterance.lang = 'en-IN';
    }

    utterance.rate = 0.98;
    utterance.pitch = 1.06;
    utterance.volume = 1;

    if (synth.paused && typeof synth.resume === 'function') {
      synth.resume();
    }
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    pendingVoiceTimer = setTimeout(() => {
      pendingVoiceTimer = null;
      resolve();
    }, ms);
  });
}

async function playSoundboxAnnouncement(
  announcement: string,
  onBlocked: () => void,
  onSuccessClearBlocked: () => void
): Promise<OrderSoundPlaybackResult> {
  stopOrderVoiceAlert();
  const seqId = playbackSequenceId;

  // If the browser tab is hidden (e.g. user placed a QR order in another tab on the same phone),
  // queue this alert so it plays immediately when the user switches back to the tab!
  const isTabHidden =
    typeof document !== 'undefined' && document.visibilityState === 'hidden';

  const abortController = new AbortController();
  activeFetchAbort = abortController;

  // Always start fetching/caching the real human Gemini WAV immediately in parallel
  const wavPromise = fetchGeminiSoundboxWav(announcement, abortController.signal);

  if (isTabHidden) {
    onBlocked();
    // Still let wavPromise warm the cache in the background!
    await wavPromise;
    return {
      played: false,
      voiceSource: 'blocked',
      announcement,
      audioLocked: true,
    };
  }

  const chimeStart = Date.now();
  const { played: chimePlayed, audioLocked } = await playPhonePeSoundboxChime();

  const wavBuffer = await wavPromise;
  if (seqId !== playbackSequenceId) {
    return { played: chimePlayed, voiceSource: 'chime_only', announcement, audioLocked };
  }

  if (chimePlayed) {
    const elapsed = Date.now() - chimeStart;
    if (elapsed < CHIME_DURATION_MS) {
      await delayMs(CHIME_DURATION_MS - elapsed);
    }
  }

  if (seqId !== playbackSequenceId) {
    return { played: chimePlayed, voiceSource: 'chime_only', announcement, audioLocked };
  }

  if (wavBuffer) {
    const wavPlayed = await playWavThroughAudioContextOrHtml(wavBuffer, seqId, chimePlayed);
    if (wavPlayed) {
      onSuccessClearBlocked();
      return {
        played: true,
        voiceSource: 'gemini_tts',
        announcement,
        audioLocked: false,
      };
    }
  }

  if (!audioLocked) {
    const fallbackPlayed = speakBrowserFallback(announcement);
    if (fallbackPlayed) {
      onSuccessClearBlocked();
      return {
        played: true,
        voiceSource: 'browser_tts',
        announcement,
        audioLocked: false,
      };
    }
  }

  // Autoplay was still blocked (user hasn't tapped once yet): queue so next tap plays immediately
  onBlocked();

  return {
    played: chimePlayed,
    voiceSource: chimePlayed ? 'chime_only' : 'blocked',
    announcement,
    audioLocked: true,
  };
}

/**
 * Plays the loud PhonePe Soundbox ascending chime followed seamlessly by a realistic
 * human Indian-English voice announcement generated by Gemini 3.8 TTS.
 * Never hangs on suspended mobile AudioContext; automatically falls back to pre-unlocked
 * HTMLAudioElement or queues for instant playback upon returning to the tab / next tap.
 */
export async function playNewOrderChime(
  context?: OrderSoundAlertContext
): Promise<OrderSoundPlaybackResult> {
  const announcement = buildOrderVoiceAnnouncement(context);
  return playSoundboxAnnouncement(
    announcement,
    () => {
      if (context) pendingBlockedAlert = context;
    },
    () => {
      pendingBlockedAlert = null;
    }
  );
}

/**
 * Plays the Kitchen Display chime + spoken dish-by-dish voice alert when an accepted order
 * arrives on KDS for cooking.
 */
export async function playKdsOrderVoiceAlert(
  context?: KdsSoundAlertContext | KdsSoundAlertContext[]
): Promise<OrderSoundPlaybackResult> {
  const normalizedList = Array.isArray(context) ? context : context ? [context] : [];
  const announcement = buildKdsOrderVoiceAnnouncement(normalizedList);
  return playSoundboxAnnouncement(
    announcement,
    () => {
      if (normalizedList.length > 0) pendingBlockedKdsAlert = normalizedList;
    },
    () => {
      pendingBlockedKdsAlert = null;
    }
  );
}

/**
 * Plays Waiter Service chime + pickup announcement when kitchen marks an order ready to serve.
 */
export async function playWaiterReadyVoiceAlert(
  context?: KdsSoundAlertContext | KdsSoundAlertContext[]
): Promise<OrderSoundPlaybackResult> {
  const normalizedList = Array.isArray(context) ? context : context ? [context] : [];
  const announcement = buildWaiterPickupVoiceAnnouncement(normalizedList);
  return playSoundboxAnnouncement(
    announcement,
    () => {
      if (normalizedList.length > 0) pendingBlockedWaiterAlert = normalizedList;
    },
    () => {
      pendingBlockedWaiterAlert = null;
    }
  );
}

/**
 * Plays Waiter Service voice alert when a table cleaning request arrives.
 */
export async function playWaiterCleaningVoiceAlert(
  tableNumber?: string | null
): Promise<OrderSoundPlaybackResult> {
  const announcement = buildWaiterCleaningVoiceAnnouncement(tableNumber);
  return playSoundboxAnnouncement(
    announcement,
    () => {},
    () => {}
  );
}

