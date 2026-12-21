import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  QrCode,
} from 'lucide-react';
import { DataPanel } from '../ui/Primitives';
import type { WhatsAppAccountConfig } from '../../lib/whatsapp-account';

interface WhatsAppQrCardProps {
  account: WhatsAppAccountConfig;
  chatUrl: string;
  qrCodeDataUrl: string;
  restaurantName: string;
  restaurantSlug: string;
  publicWebsiteUrl?: string;
  digitalMenuUrl?: string;
  onCopied: (label: string) => void;
}

export function WhatsAppQrCard({
  account,
  chatUrl,
  qrCodeDataUrl,
  restaurantName,
  restaurantSlug,
  onCopied,
}: WhatsAppQrCardProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopy(text: string, id: string, label: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onCopied(label);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 2000);
    } catch {
      onCopied('Copy unavailable in this browser');
    }
  }

  function handleDownloadQr() {
    if (!qrCodeDataUrl) return;
    const link = document.createElement('a');
    link.href = qrCodeDataUrl;
    link.download = `${restaurantSlug || 'restaurant'}-whatsapp-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <DataPanel
      title="Website WhatsApp QR & Link"
      subtitle={
        account.connected
          ? 'Print at your counter or share online for one-scan website chat.'
          : 'Save your storefront WhatsApp number to generate your QR and chat link.'
      }
    >
      {account.connected && chatUrl ? (
        <div className="space-y-4">
          <div className="flex flex-col items-center text-center bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 rounded-xl p-5">
            {qrCodeDataUrl ? (
              <div className="bg-white p-3 rounded-xl border border-stone-200 shadow-sm">
                <img
                  src={qrCodeDataUrl}
                  alt={`WhatsApp QR code for ${account.businessName || restaurantName}`}
                  data-testid="whatsapp-qr-image"
                  className="w-40 h-40 object-contain"
                />
              </div>
            ) : (
              <div className="w-40 h-40 rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 flex items-center justify-center text-stone-400">
                <QrCode className="w-10 h-10" />
              </div>
            )}

            <div className="mt-3 space-y-0.5 min-w-0 max-w-full">
              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                {account.businessName || restaurantName}
              </p>
              <p className="text-xs font-mono-num text-emerald-700 dark:text-emerald-400 font-medium">
                {account.displayNumber}
              </p>
            </div>

            <div className="mt-4 w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadQr}
                disabled={!qrCodeDataUrl}
                className="inline-flex items-center justify-center gap-2 min-h-[38px] px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download QR</span>
              </button>
              <a
                href={chatUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="whatsapp-test-chat-link"
                className="inline-flex items-center justify-center gap-2 min-h-[38px] px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Test on WhatsApp</span>
                <ExternalLink className="w-3 h-3 opacity-80" />
              </a>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="whatsapp-direct-link"
              className="block text-xs font-medium text-stone-600 dark:text-stone-400"
            >
              Direct Click-to-Chat URL
            </label>
            <div className="flex items-stretch gap-2">
              <input
                id="whatsapp-direct-link"
                type="text"
                readOnly
                value={chatUrl}
                data-testid="whatsapp-direct-url-input"
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/60 text-xs text-stone-700 dark:text-stone-300 font-mono-num truncate focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleCopy(chatUrl, 'direct-link', 'WhatsApp chat link copied')}
                aria-label="Copy direct WhatsApp chat link"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors shrink-0"
              >
                {copiedId === 'direct-link' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="py-7 px-4 text-center rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900/30">
          <div className="w-11 h-11 mx-auto rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <QrCode className="w-5 h-5" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-stone-900 dark:text-stone-100">
            No website WhatsApp QR yet
          </h3>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 max-w-xs mx-auto leading-relaxed">
            Save your storefront WhatsApp number to generate your website chat link and scannable QR code.
          </p>
        </div>
      )}
    </DataPanel>
  );
}
