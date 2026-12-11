import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Headphones,
  MessageCircle,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { MERCHANT_UPI_ID } from '../utils/billing';

export const SUPPORT_WHATSAPP_NUMBER = '9265964077';
export const SUPPORT_WHATSAPP_DISPLAY = '+91 92659 64077';

interface ContactUsViewProps {
  defaultShopName?: string;
}

const SUPPORT_TOPICS = [
  'Plan Purchase & UPI Autopay Activation',
  'Barcode Scanner Machine / Thermal Printer Setup',
  'Govt GST Portal GSTIN Verification Help',
  'Custom Shop Logo, Bill Design & Dynamic QR',
  'General Business / Multi-Counter Inquiry',
];

export function ContactUsView({ defaultShopName = '' }: ContactUsViewProps) {
  const [shopName, setShopName] = useState(defaultShopName);
  const [topic, setTopic] = useState(SUPPORT_TOPICS[0]);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  const whatsAppUrl = useMemo(() => {
    const lines = [
      'Hello Billora Support,',
      `Topic: ${topic}`,
      shopName.trim() ? `Shop Name: ${shopName.trim()}` : '',
      message.trim() ? `Message: ${message.trim()}` : 'Please help me with my Billora account.',
    ].filter(Boolean);
    return `https://wa.me/91${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
  }, [topic, shopName, message]);

  const directChatUrl = `https://wa.me/91${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(
    'Hello Billora Support, I need assistance with Billora GST Billing & Barcode POS.'
  )}`;

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_WHATSAPP_NUMBER);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C92F1] mb-1">
            <Headphones className="w-4 h-4" />
            <span>Direct Shopkeeper Support Desk</span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Contact Billora Support on WhatsApp
          </h2>
          <p className="text-sm text-slate-600 mt-1.5">
            Need help connecting a USB/Bluetooth barcode scanner, thermal printer, GSTIN Govt Portal verification, or plan activation? Message our team directly on WhatsApp.
          </p>
        </div>

        <a
          href={directChatUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="contact-whatsapp-direct"
          className="inline-flex items-center gap-2 px-5 py-3 bg-emerald-600 text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
        >
          <MessageCircle className="w-4 h-4" />
          WhatsApp {SUPPORT_WHATSAPP_NUMBER}
        </a>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Official Contact Channels */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Direct WhatsApp &amp; Phone</h3>

            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-900">Official WhatsApp Number</span>
                <button
                  type="button"
                  onClick={() => void handleCopyNumber()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-2xl font-extrabold font-mono text-emerald-950 tracking-tight">
                {SUPPORT_WHATSAPP_DISPLAY}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={directChatUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Open WhatsApp Chat
                </a>
                <a
                  href={`tel:+91${SUPPORT_WHATSAPP_NUMBER}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold rounded-lg hover:bg-emerald-100/50"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Call {SUPPORT_WHATSAPP_NUMBER}
                </a>
              </div>
            </div>

            <div className="space-y-3 text-xs text-slate-600 pt-1">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#1C92F1] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Support Hours (IST)</p>
                  <p>Monday – Saturday, 9:00 AM – 9:00 PM IST</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#1C92F1] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">UPI Autopay Settlement Desk</p>
                  <p className="font-mono text-slate-700">{MERCHANT_UPI_ID}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Share your 12-digit UTR number on WhatsApp {SUPPORT_WHATSAPP_NUMBER} for priority billing help.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right 7 Cols: Quick WhatsApp Message Composer */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Send a Quick Message on WhatsApp</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compose your query below and send directly to <span className="font-mono font-semibold text-slate-700">{SUPPORT_WHATSAPP_DISPLAY}</span>.
            </p>
          </div>

          <div className="space-y-3.5 text-sm">
            <div>
              <label htmlFor="contact-topic" className="block text-xs font-medium text-slate-700 mb-1">
                Help Topic
              </label>
              <select
                id="contact-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#1C92F1]"
              >
                {SUPPORT_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="contact-shop" className="block text-xs font-medium text-slate-700 mb-1">
                Your Shop / Business Name
              </label>
              <input
                id="contact-shop"
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g. Shree Ganesh Supermart"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>

            <div>
              <label htmlFor="contact-message" className="block text-xs font-medium text-slate-700 mb-1">
                Your Question or Hardware Model
              </label>
              <textarea
                id="contact-message"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your question (e.g., printer model, scanner model, GSTIN help, or UTR query)..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>

            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 bg-emerald-600 text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 transition-colors inline-flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              Send Message to WhatsApp {SUPPORT_WHATSAPP_NUMBER}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
