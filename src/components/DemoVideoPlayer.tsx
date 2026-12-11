import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

interface Chapter {
  title: string;
  subtitle: string;
  durationSec: number;
  bullets: string[];
  accentTag: string;
}

const CHAPTERS: Chapter[] = [
  {
    title: '01. Customize Your Shop & Bill Design',
    subtitle: 'Upload your personal shop logo, address, GSTIN & pick your bill template.',
    durationSec: 6,
    accentTag: 'Bill Designer',
    bullets: [
      'Upload Shop Logo & set Shop Name + Address',
      'Pick Classic GST, Modern Header, or Thermal 80mm layout',
      'Add your Shop UPI QR code directly onto printed invoices',
    ],
  },
  {
    title: '02. Scan Barcodes at Counter POS',
    subtitle: 'Plug in any USB/Bluetooth barcode gun or open Camera Scan.',
    durationSec: 6,
    accentTag: 'Barcode POS',
    bullets: [
      'Scan EAN-13 / Code128 barcodes for instant cart entry',
      'Automatic CGST + SGST or IGST tax calculation',
      'Split Cash, UPI, Card, or Customer Khata credit checkout',
    ],
  },
  {
    title: '03. Track Daily & Monthly Revenue Graphs',
    subtitle: 'Watch sales trends update live with every bill issued.',
    durationSec: 6,
    accentTag: 'Live Analytics',
    bullets: [
      '14-Day Daily Revenue & 6-Month Monthly Revenue graphs',
      'Instant To Collect / To Pay party khata totals',
      'Low-stock reorder warnings & CA-ready GSTR-1 CSV export',
    ],
  },
  {
    title: '04. Billora AI Daily Summary in Any Language',
    subtitle: 'Read your closing-time shop summary in Hindi, Gujarati, Tamil, Marathi & more.',
    durationSec: 6,
    accentTag: 'Billora AI',
    bullets: [
      '18+ Indian & global languages plus any custom language',
      'Summarizes Cash vs UPI split, GST collected & top sellers',
      'One-click Copy to share directly on WhatsApp',
    ],
  },
  {
    title: '05. Install App & Activate UPI Autopay',
    subtitle: 'Install Billora on Windows, Android, or iOS & choose ₹150 / ₹300 / ₹450 plan.',
    durationSec: 6,
    accentTag: 'PWA + Autopay',
    bullets: [
      'Save 20% on Yearly plans (₹1,440 / ₹2,880 / ₹4,320 per year)',
      'Instant UPI Autopay checkout via 9265964077@junio',
      'Google Login + Password & OTP protected cloud sync',
    ],
  },
];

const TOTAL_DURATION = CHAPTERS.reduce((s, c) => s + c.durationSec, 0);

export function DemoVideoPlayer() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  // Determine current chapter from elapsed seconds
  let acc = 0;
  let chapterIdx = 0;
  let chapterLocalTime = 0;
  for (let i = 0; i < CHAPTERS.length; i++) {
    if (elapsed < acc + CHAPTERS[i].durationSec || i === CHAPTERS.length - 1) {
      chapterIdx = i;
      chapterLocalTime = Math.min(CHAPTERS[i].durationSec, Math.max(0, elapsed - acc));
      break;
    }
    acc += CHAPTERS[i].durationSec;
  }

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setElapsed((prev) => {
        const next = prev + dt;
        if (next >= TOTAL_DURATION) {
          setPlaying(false);
          return TOTAL_DURATION;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing]);

  // Render crisp interactive tutorial video frame on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const chapter = CHAPTERS[chapterIdx];
    const progress = chapterLocalTime / chapter.durationSec;

    // Clean light slate studio backdrop
    ctx.fillStyle = '#0B3A66';
    ctx.fillRect(0, 0, w, h);

    // Subtle geometric top-right azure panel
    ctx.fillStyle = '#1C92F1';
    ctx.fillRect(w - 280, 0, 280, h);

    // Billora geometric logo mark top-left
    ctx.fillStyle = '#1C92F1';
    ctx.beginPath();
    ctx.roundRect(36, 28, 38, 38, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(45, 37);
    ctx.lineTo(55, 37);
    ctx.lineTo(45, 47);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(45, 47);
    ctx.lineTo(55, 47);
    ctx.lineTo(45, 57);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(55, 37, 8, 20);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Billora Walkthrough', 86, 52);

    ctx.fillStyle = '#BAE6FD';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(`CHAPTER ${chapterIdx + 1} OF ${CHAPTERS.length} · ${chapter.accentTag.toUpperCase()}`, 36, 102);

    // Headline & subtitle
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(chapter.title, 36, 140);

    ctx.fillStyle = '#E0F2FE';
    ctx.font = '400 14px "Source Sans 3", sans-serif';
    ctx.fillText(chapter.subtitle, 36, 168);

    // Animated step bullets
    chapter.bullets.forEach((b, i) => {
      const reveal = Math.min(1, Math.max(0, (progress * 3.2) - i * 0.45));
      ctx.globalAlpha = 0.25 + reveal * 0.75;
      ctx.fillStyle = '#1C92F1';
      ctx.beginPath();
      ctx.roundRect(36, 198 + i * 44, 22, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillText(String(i + 1), 43, 213 + i * 44);
      ctx.font = '500 14px "Source Sans 3", sans-serif';
      ctx.fillText(b, 70, 214 + i * 44);
    });
    ctx.globalAlpha = 1;

    // Right-side animated UI mockup preview card
    const cardX = w - 252;
    const cardY = 44;
    const cardW = 224;
    const cardH = 268;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 12);
    ctx.fill();

    // Draw chapter-specific clean visual inside right card
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(chapter.accentTag, cardX + 16, cardY + 28);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(cardX + 16, cardY + 38, cardW - 32, 1);

    if (chapterIdx === 0) {
      // Bill Designer visual
      ctx.fillStyle = '#1C92F1';
      ctx.fillRect(cardX + 16, cardY + 52, cardW - 32, 34);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('YOUR SHOP NAME', cardX + 26, cardY + 73);
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = r % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
        ctx.fillRect(cardX + 16, cardY + 96 + r * 26, cardW - 32, 22);
        ctx.fillStyle = '#64748B';
        ctx.fillRect(cardX + 22, cardY + 104 + r * 26, 90, 6);
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(cardX + 148, cardY + 104 + r * 26, 46, 6);
      }
      ctx.fillStyle = '#1C92F1';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText('TOTAL: ₹1,134.00', cardX + 16, cardY + 236);
    } else if (chapterIdx === 1) {
      // Barcode scanning animation
      for (let b = 0; b < 24; b++) {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(cardX + 24 + b * 7.5, cardY + 60, b % 3 === 0 ? 4 : 2, 54);
      }
      const laserY = cardY + 62 + ((Math.sin(progress * Math.PI * 4) + 1) / 2) * 48;
      ctx.fillStyle = '#1C92F1';
      ctx.fillRect(cardX + 18, laserY, cardW - 36, 3);
      ctx.fillStyle = '#0F172A';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText('8901058001129', cardX + 54, cardY + 132);
      ctx.fillStyle = '#EFF7FF';
      ctx.beginPath();
      ctx.roundRect(cardX + 16, cardY + 150, cardW - 32, 86, 8);
      ctx.fill();
      ctx.fillStyle = '#0B3A66';
      ctx.font = '700 12px "Source Sans 3", sans-serif';
      ctx.fillText('Basmati Rice 5kg × 1', cardX + 26, cardY + 178);
      ctx.fillStyle = '#15803D';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText('Added · ₹540.00', cardX + 26, cardY + 206);
    } else if (chapterIdx === 2) {
      // Animated bar graph
      const vals = [42, 68, 55, 86, 72, 108];
      vals.forEach((v, i) => {
        const animH = v * Math.min(1, progress * 1.8 + 0.25);
        ctx.fillStyle = i === vals.length - 1 ? '#0B3A66' : '#1C92F1';
        ctx.beginPath();
        ctx.roundRect(cardX + 22 + i * 31, cardY + 210 - animH, 20, animH, 4);
        ctx.fill();
      });
      ctx.fillStyle = '#64748B';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText('DAILY & MONTHLY ₹', cardX + 22, cardY + 236);
    } else if (chapterIdx === 3) {
      // Multilingual AI cards
      const langs = ['हिन्दी: आज की बिक्री ₹18,450', 'ગુજરાતી: આજનું વેચાણ ₹18,450', 'தமிழ்: இன்றைய விற்பனை', 'English: +14% vs avg'];
      langs.forEach((l, i) => {
        ctx.fillStyle = i === 0 ? '#EFF7FF' : '#F8FAFC';
        ctx.beginPath();
        ctx.roundRect(cardX + 14, cardY + 54 + i * 46, cardW - 28, 36, 6);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = '600 11px "Source Sans 3", sans-serif';
        ctx.fillText(l, cardX + 22, cardY + 76 + i * 46);
      });
    } else {
      // Pricing & UPI Autopay summary
      const tiers = ['Starter · ₹150/mo', 'Growth · ₹300/mo', 'Enterprise · ₹450/mo'];
      tiers.forEach((t, i) => {
        ctx.fillStyle = i === 1 ? '#EFF7FF' : '#F8FAFC';
        ctx.beginPath();
        ctx.roundRect(cardX + 16, cardY + 56 + i * 44, cardW - 32, 34, 6);
        ctx.fill();
        ctx.fillStyle = i === 1 ? '#0B3A66' : '#0F172A';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillText(t, cardX + 26, cardY + 77 + i * 44);
      });
      ctx.fillStyle = '#15803D';
      ctx.font = '700 11px "Source Sans 3", sans-serif';
      ctx.fillText('20% OFF ON YEARLY PLANS', cardX + 24, cardY + 214);
      ctx.fillStyle = '#475569';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText('UPI: 9265964077@junio', cardX + 24, cardY + 236);
    }

    // Bottom timeline bar inside canvas
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(36, h - 22, w - 340, 4);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(36, h - 22, (w - 340) * (elapsed / TOTAL_DURATION), 4);
  }, [chapterIdx, chapterLocalTime, elapsed]);

  const jumpToChapter = (idx: number) => {
    let start = 0;
    for (let i = 0; i < idx; i++) start += CHAPTERS[i].durationSec;
    setElapsed(start);
    setPlaying(true);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            How to Use Billora — Interactive Demo Video (30s Walkthrough)
          </h2>
          <p className="text-xs text-slate-500">
            Play the guided shopkeeper tutorial or jump to any feature chapter below.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (elapsed >= TOTAL_DURATION) setElapsed(0);
              setPlaying((p) => !p);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1C92F1] text-white text-xs font-semibold rounded-lg hover:bg-[#127CD4]"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? 'Pause Demo' : elapsed > 0 && elapsed < TOTAL_DURATION ? 'Resume Demo' : 'Play Demo Video'}
          </button>
          <button
            type="button"
            aria-label="Restart demo video"
            onClick={() => {
              setElapsed(0);
              setPlaying(true);
            }}
            className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        <div className="rounded-xl overflow-hidden border border-slate-200 bg-[#0B3A66]">
          <canvas
            ref={canvasRef}
            width={860}
            height={360}
            onClick={() => setPlaying((p) => !p)}
            className="w-full h-auto block cursor-pointer"
            data-testid="demo-video-canvas"
          />
        </div>

        {/* Interactive Timeline Scrub + Chapters */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-3 text-xs font-mono text-slate-500">
            <span>0:{String(Math.floor(elapsed)).padStart(2, '0')}</span>
            <input
              type="range"
              min={0}
              max={TOTAL_DURATION}
              step={0.1}
              value={elapsed}
              aria-label="Demo video timeline"
              onChange={(e) => setElapsed(Number(e.target.value))}
              className="flex-1 accent-[#1C92F1]"
            />
            <span>0:{TOTAL_DURATION}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            {CHAPTERS.map((ch, idx) => (
              <button
                key={ch.title}
                type="button"
                onClick={() => jumpToChapter(idx)}
                className={`p-2.5 rounded-lg border text-left transition-colors ${
                  chapterIdx === idx
                    ? 'border-[#1C92F1] bg-[#EFF7FF] text-[#0B3A66]'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                <p className="text-[11px] font-bold truncate">{ch.accentTag}</p>
                <p className="text-[10px] text-slate-500 truncate mt-0.5">{ch.title.slice(4)}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
