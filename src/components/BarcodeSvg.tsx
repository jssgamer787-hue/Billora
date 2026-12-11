import React, { useEffect, useMemo, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { generateQrMatrix } from '../utils/qrCode';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  width?: number;
  fontSize?: number;
  className?: string;
}

export function BarcodeSvg({
  value,
  height = 46,
  width = 1.6,
  fontSize = 11,
  className = '',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    const isEan13 = /^\d{13}$/.test(value);
    try {
      JsBarcode(svgRef.current, value, {
        format: isEan13 ? 'EAN13' : 'CODE128',
        width,
        height,
        fontSize,
        margin: 4,
        background: '#ffffff',
        lineColor: '#0f172a',
        displayValue: true,
        font: 'JetBrains Mono, monospace',
      });
    } catch {
      try {
        JsBarcode(svgRef.current, value, {
          format: 'CODE128',
          width,
          height,
          fontSize,
          margin: 4,
          background: '#ffffff',
          lineColor: '#0f172a',
          displayValue: true,
          font: 'JetBrains Mono, monospace',
        });
      } catch {
        // Fallback if invalid characters passed temporarily while typing
      }
    }
  }, [value, height, width, fontSize]);

  return <svg ref={svgRef} className={className} aria-label={`Barcode ${value}`} />;
}

interface UpiQrSvgProps {
  uri: string;
  size?: number;
}

export function UpiQrSvg({ uri, size = 188 }: UpiQrSvgProps) {
  const matrix = useMemo(() => generateQrMatrix(uri), [uri]);
  const count = matrix.length;
  const quiet = 3;
  const total = count + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label="Scannable UPI Autopay QR Code for 9265964077@junio"
      className="bg-white rounded-lg border border-slate-200 p-1"
    >
      <rect width={total} height={total} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#0F172A"
            />
          ) : null
        )
      )}
    </svg>
  );
}
