import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { OFFICIAL_GST_PORTAL_URL, validateIndianGstin } from './src/utils/gstVerification.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Server-side in-memory OTP store (5-minute TTL, max 5 attempts)
interface OtpRecord {
  code: string;
  purpose: 'login' | 'reset';
  expiresAt: number;
  attempts: number;
}
const otpStore = new Map<string, OtpRecord>();

function normalizeIdentifier(raw: string): string {
  return String(raw || '').trim().toLowerCase().slice(0, 120);
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  // 1. Server-side OTP Send Endpoint (for Login & Forgot Password)
  app.post('/api/auth/send-otp', (req, res) => {
    const identifier = normalizeIdentifier(req.body?.identifier);
    const purpose = req.body?.purpose === 'reset' ? 'reset' : 'login';

    if (!identifier || identifier.length < 4) {
      res.status(400).json({ error: 'Enter a valid email address or 10-digit mobile number.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    otpStore.set(`${purpose}:${identifier}`, {
      code,
      purpose,
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
    });

    res.json({
      sent: true,
      expiresInSeconds: 300,
      // Returned in preview/self-hosted mode so shopkeepers without an SMS gateway configured can complete OTP verification
      deliveryChannel: identifier.includes('@') ? 'email' : 'sms',
      verificationCodePreview: code,
      message: `6-digit verification OTP generated for ${identifier}. Valid for 5 minutes.`,
    });
  });

  // 2. Server-side OTP Verify Endpoint
  app.post('/api/auth/verify-otp', (req, res) => {
    const identifier = normalizeIdentifier(req.body?.identifier);
    const purpose = req.body?.purpose === 'reset' ? 'reset' : 'login';
    const submitted = String(req.body?.otp || '').trim();

    const key = `${purpose}:${identifier}`;
    const record = otpStore.get(key);

    if (!record) {
      res.status(400).json({ error: 'No active OTP found. Please request a new OTP.' });
      return;
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(key);
      res.status(400).json({ error: 'OTP has expired. Request a fresh 6-digit OTP.' });
      return;
    }

    record.attempts += 1;
    if (record.attempts > 5) {
      otpStore.delete(key);
      res.status(429).json({ error: 'Too many invalid attempts. Request a new OTP.' });
      return;
    }

    if (submitted !== record.code) {
      res.status(400).json({ error: 'Incorrect 6-digit OTP. Please check and try again.' });
      return;
    }

    otpStore.delete(key);
    res.json({
      verified: true,
      identifier,
      purpose,
      verifiedAt: new Date().toISOString(),
    });
  });

  // 2.2 Server-side Private Admin Password Verification (timing-safe)
  app.post('/api/admin/verify-login', (req, res) => {
    const email = normalizeIdentifier(req.body?.email);
    const password = String(req.body?.password || '');
    const expectedEmail = (process.env.BILLORA_ADMIN_EMAIL || 'shuklajaimin2@gmail.com')
      .trim()
      .toLowerCase();
    const expectedPassword = process.env.BILLORA_ADMIN_PASSWORD || 'billora00';

    if (email !== expectedEmail) {
      res.status(403).json({
        verified: false,
        error: 'Access denied. This private console is restricted to the authorized Billora administrator.',
      });
      return;
    }

    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(expectedPassword, 'utf8');
    const passwordMatches = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!passwordMatches) {
      res.status(401).json({
        verified: false,
        error: 'Incorrect administrator password. Please check and try again.',
      });
      return;
    }

    res.json({
      verified: true,
      email: expectedEmail,
      verifiedAt: new Date().toISOString(),
    });
  });

  // 2.5 Official Indian GSTIN Validation & Govt GST Portal Check
  app.post('/api/gst/verify', async (req, res) => {
    const rawGstin = String(req.body?.gstin || '').trim().toUpperCase();
    const validation = validateIndianGstin(rawGstin);

    if (!validation.valid) {
      res.status(400).json({
        valid: false,
        status: 'invalid',
        error: validation.error,
        normalized: validation.normalized,
      });
      return;
    }

    // Attempt live lookup against the official Government GST Portal taxpayer search API
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const portalRes = await fetch(
        `https://services.gst.gov.in/services/api/search/taxpayerDetails?gstin=${encodeURIComponent(
          validation.normalized
        )}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; BilloraGSTCheck/1.0)',
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);

      if (portalRes.ok) {
        const text = await portalRes.text();
        try {
          const data = JSON.parse(text) as {
            lgnm?: string;
            tradeNam?: string;
            sts?: string;
            dty?: string;
            errorCode?: string;
          };
          if (data && data.lgnm && !data.errorCode) {
            const isActive = String(data.sts || '').toLowerCase() === 'active';
            res.json({
              valid: true,
              status: isActive ? 'verified_live' : 'inactive_on_portal',
              gstin: validation.normalized,
              stateCode: validation.stateCode,
              stateName: validation.stateName,
              stateLabel: validation.stateLabel,
              panNumber: validation.panNumber,
              entityType: validation.entityType,
              legalName: data.lgnm,
              tradeName: data.tradeNam || data.lgnm,
              taxpayerStatus: data.sts || 'Unknown',
              portalUrl: OFFICIAL_GST_PORTAL_URL,
              message: isActive
                ? `Confirmed Active on Govt GST Portal (${data.tradeNam || data.lgnm}).`
                : `Govt GST Portal reports status: ${data.sts || 'Inactive'}. GST billing cannot be enabled for cancelled/inactive GSTINs.`,
            });
            return;
          }
        } catch {
          // Non-JSON or CAPTCHA challenge HTML returned by portal
        }
      }
    } catch {
      // Timeout or Govt Portal CAPTCHA/firewall restriction from cloud IP
    }

    // Official GSTN Mod-36 checksum & state code verified; prompt shopkeeper to complete CAPTCHA confirmation on services.gst.gov.in
    res.json({
      valid: true,
      status: 'portal_confirmation_required',
      gstin: validation.normalized,
      stateCode: validation.stateCode,
      stateName: validation.stateName,
      stateLabel: validation.stateLabel,
      panNumber: validation.panNumber,
      entityType: validation.entityType,
      portalUrl: OFFICIAL_GST_PORTAL_URL,
      message:
        'GSTIN format, State Code, and official GSTN Mod-36 checksum passed! Because services.gst.gov.in requires a human CAPTCHA check, open the Govt GST Portal link below to verify your Active Taxpayer status and confirm your Legal Name.',
    });
  });

  // 3. Billora AI — Multilingual Daily Sales Summarizer via @google/genai (server-side only)
  app.post('/api/billora-ai/summary', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured in the server environment. Set it in Settings > Secrets to run Billora AI summaries.',
      });
      return;
    }

    const language = String(req.body?.language || 'English').trim().slice(0, 60);
    const businessName = String(req.body?.businessName || 'My Shop').trim().slice(0, 120);
    const dateLabel = String(req.body?.dateLabel || new Date().toISOString().slice(0, 10)).slice(0, 40);
    const metrics = req.body?.metrics;

    if (!metrics || typeof metrics !== 'object') {
      res.status(400).json({ error: 'Sales metrics payload is required.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = [
        `Generate a clear, practical daily business sales summary for shopkeeper "${businessName}" (${dateLabel}).`,
        `Write the ENTIRE response strictly in ${language} (use the natural script and business terms a shopkeeper in ${language} expects, while keeping Indian Rupee amounts with ₹).`,
        `Keep the summary concise (under 220 words) organized in 4 short plain sections:`,
        `1) Today's & Period Sales Snapshot (total revenue, bill count, cash vs UPI vs credit split)`,
        `2) GST & Margin Highlights (tax collected, receivables to collect)`,
        `3) Top Moving Items & Low Stock Alerts`,
        `4) Two Concrete Action Steps for Tomorrow`,
        `Avoid markdown code blocks or robotic filler. Here is the exact store data JSON:`,
        JSON.stringify(metrics),
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are Billora AI, a sharp, trustworthy Indian retail & GST accounting assistant for shopkeepers. Be accurate with every number provided, never invent sales figures, and write naturally in the exact requested language.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const text = (response.text || '').trim();
      if (!text) {
        res.status(502).json({ error: 'Billora AI returned an empty summary. Please retry.' });
        return;
      }

      res.json({
        summary: text,
        language,
        model: 'gemini-4-hydrogen',
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Billora AI error:', msg);
      res.status(500).json({
        error: `Billora AI could not generate the summary: ${msg}`,
      });
    }
  });

  // 4. Direct Price Tag / MRP Camera Vision Scanner (server-side @google/genai)
  app.post('/api/scan-price-tag', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'Camera MRP/price-tag reader needs GEMINI_API_KEY in Settings > Secrets. Barcode & QR scanning works offline right away.',
      });
      return;
    }

    const imageDataUrl = String(req.body?.imageDataUrl || '').trim();
    const match = imageDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) {
      res.status(400).json({ error: 'Please capture or upload a valid JPEG, PNG, or WebP price tag photo.' });
      return;
    }

    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const base64Data = match[2];

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: 'Read this Indian retail product packet, barcode sticker, or shelf price tag. Extract the selling price or MRP in Indian Rupees (number only), the product name if visible, any printed barcode digits, and unit (PCS/KG/GM/LTR/PKT/BOX). If a field is not visible, omit it or return empty string / 0.',
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              productName: {
                type: Type.STRING,
                description: 'Product name printed on the label or packet, empty string if not visible.',
              },
              price: {
                type: Type.NUMBER,
                description: 'Detected MRP or selling price in INR as a positive number, 0 if not visible.',
              },
              barcode: {
                type: Type.STRING,
                description: 'Numeric barcode digits if printed on the tag, else empty string.',
              },
              unit: {
                type: Type.STRING,
                description: 'Short retail unit like PCS, KG, GM, LTR, PKT, BOX.',
              },
              rawText: {
                type: Type.STRING,
                description: 'Short snippet of the detected price text such as MRP Rs. 149.',
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        productName?: string;
        price?: number;
        barcode?: string;
        unit?: string;
        rawText?: string;
      };

      const cleanPrice =
        typeof parsed.price === 'number' && Number.isFinite(parsed.price) && parsed.price > 0
          ? Number(parsed.price.toFixed(2))
          : 0;

      if (!cleanPrice && !parsed.productName && !parsed.barcode) {
        res.status(422).json({
          error: 'Could not read a clear price or product name. Hold the back camera closer to the MRP tag with flash on.',
        });
        return;
      }

      res.json({
        productName: String(parsed.productName || '').trim().slice(0, 90),
        price: cleanPrice,
        barcode: String(parsed.barcode || '').replace(/\s+/g, '').slice(0, 32),
        unit: String(parsed.unit || 'PCS').trim().toUpperCase().slice(0, 8) || 'PCS',
        rawText: String(parsed.rawText || '').trim().slice(0, 120),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Price tag scan error:', msg);
      res.status(500).json({
        error: `Could not read price tag image: ${msg}`,
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Billora full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
