import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

interface OfficialStampSignatureProps {
  isTerminal?: boolean;
  resumptionDate?: string;
  compact?: boolean;
}

export const OfficialStampSignature: React.FC<OfficialStampSignatureProps> = ({
  isTerminal = false,
  resumptionDate = '',
  compact = false,
}) => {
  const [sigImgError, setSigImgError] = useState(false);

  return (
    <div
      className={`${
        compact ? 'mt-4 pt-2.5' : 'mt-8 pt-6'
      } print:mt-1 print:pt-1 border-t-2 border-slate-700 print:border-black flex flex-col sm:flex-row print:flex-row justify-between items-center text-xs text-slate-400 print:text-black gap-4 print:gap-2 break-inside-avoid`}
    >
      {/* Left: Registry Verification & Next Term Begins (Terminal only) */}
      <div className="flex items-start gap-2.5 print:gap-1.5">
        <ShieldCheck className="w-7 h-7 print:w-4 print:h-4 text-emerald-400 print:text-black shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <strong className="text-white print:text-black block text-xs print:text-[8px]">
            Fenster International School Official Registry
          </strong>
          <span className="text-[10.5px] print:text-[7px] text-slate-400 print:text-slate-700 block">
            Validated against Institutional Master Ledger • Issued on {new Date().toLocaleDateString('en-GB')}
          </span>
          {isTerminal && (
            <div className="pt-0.5 text-[11px] print:text-[8px] font-bold text-amber-300 print:text-black">
              Next Term Begins:{' '}
              <span className="underline decoration-dotted underline-offset-2 font-extrabold">
                {resumptionDate && resumptionDate.trim() !== ''
                  ? resumptionDate.trim()
                  : '________________________'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Official Circular School Stamp + Principal Signature */}
      <div className="flex items-end justify-end gap-4 print:gap-3 text-center shrink-0">
        {/* Inline SVG Official Circular School Stamp (Never fails or clips in print) */}
        <div
          className="flex flex-col items-center justify-center shrink-0"
          aria-label="Fenster International School Official Stamp"
        >
          <svg
            viewBox="0 0 120 120"
            className="w-16 h-16 print:w-12 print:h-12 text-emerald-400 print:text-emerald-900"
          >
            <defs>
              <path
                id="fisStampTopArc"
                d="M 18,60 A 42,42 0 1,1 102,60"
              />
              <path
                id="fisStampBottomArc"
                d="M 104,64 A 44,44 0 0,1 16,64"
              />
            </defs>
            <circle
              cx="60"
              cy="60"
              r="55"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
            />
            <circle
              cx="60"
              cy="60"
              r="49"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeDasharray="3 2"
            />
            <circle
              cx="60"
              cy="60"
              r="32"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <text
              fill="currentColor"
              fontSize="8.5"
              fontWeight="800"
              letterSpacing="1.1"
            >
              <textPath href="#fisStampTopArc" startOffset="50%" textAnchor="middle">
                FENSTER INT&apos;L SCHOOL
              </textPath>
            </text>
            <text
              fill="currentColor"
              fontSize="7.5"
              fontWeight="800"
              letterSpacing="0.9"
            >
              <textPath href="#fisStampBottomArc" startOffset="50%" textAnchor="middle">
                OFFICE OF THE PRINCIPAL
              </textPath>
            </text>
            <text
              x="60"
              y="55"
              textAnchor="middle"
              fill="currentColor"
              fontSize="8.5"
              fontWeight="900"
              letterSpacing="0.8"
            >
              OFFICIAL
            </text>
            <text
              x="60"
              y="66"
              textAnchor="middle"
              fill="currentColor"
              fontSize="8.5"
              fontWeight="900"
              letterSpacing="0.8"
            >
              STAMP
            </text>
            <text
              x="60"
              y="76"
              textAnchor="middle"
              fill="currentColor"
              fontSize="6.5"
              fontWeight="700"
            >
              ★ VERIFIED ★
            </text>
          </svg>
        </div>

        {/* Principal Signature (white-backed clean img + SVG fallback so print never drops it) */}
        <div className="flex flex-col items-center">
          <div className="bg-white rounded px-2 py-0.5 mb-1 print:mb-0.5 print:bg-white flex items-center justify-center min-w-[96px] min-h-[28px] print:min-h-[22px]">
            {!sigImgError ? (
              <img
                src="https://i.ibb.co/MzHp6Yt/Whats-App-Image-2026-10-02-at-11-29-34-AM.jpg"
                alt="School Principal Signature"
                onError={() => setSigImgError(true)}
                className="h-10 print:h-7 w-auto object-contain block"
              />
            ) : (
              <svg
                viewBox="0 0 140 44"
                className="h-9 print:h-6 w-28 text-slate-900"
                aria-label="Principal Signature"
              >
                <path
                  d="M12,32 C22,10 34,8 30,30 C28,36 42,16 50,24 C56,30 62,14 70,22 C76,28 84,18 92,24 C104,26 118,22 132,18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M16,36 Q72,32 128,35"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </div>
          <div className="w-36 print:w-28 border-b border-slate-400 print:border-black mb-1 print:mb-0.5" />
          <span className="text-[10.5px] print:text-[7.5px] font-bold uppercase tracking-wider text-slate-200 print:text-black block">
            School Principal
          </span>
        </div>
      </div>
    </div>
  );
};
