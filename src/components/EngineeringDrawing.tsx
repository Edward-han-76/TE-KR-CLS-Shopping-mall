import { ExternalLink } from 'lucide-react';
import type { Product } from '../types';
import { isSafeTeUrl } from '../utils/pricing';

interface EngineeringDrawingProps {
  product: Product;
  compact?: boolean;
}

export function EngineeringDrawing({ product, compact = false }: EngineeringDrawingProps) {
  const { drawing } = product;
  const visiblePins = Math.min(Math.max(drawing.positions, 2), 8);
  const pinSpacing = visiblePins > 1 ? 160 / (visiblePins - 1) : 0;
  const startX = 110;

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="bg-[#F8FAFC] p-4 sm:p-6 border-b border-slate-200">
        <svg
          viewBox="0 0 800 420"
          className="w-full h-auto block bg-white border border-slate-300"
          role="img"
          aria-label={`${product.partNumber} TE Connectivity 고객 도면 (${drawing.drawingNumber})`}
        >
          {/* Technical CAD border frame */}
          <rect x="12" y="12" width="776" height="396" fill="none" stroke="#1E293B" strokeWidth="1.5" />
          <rect x="18" y="18" width="764" height="384" fill="none" stroke="#94A3B8" strokeWidth="0.6" />

          {/* Subtle blueprint engineering grid */}
          <defs>
            <pattern id={`grid-${product.partNumber}`} width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#F1F5F9" strokeWidth="0.8" />
            </pattern>
            <marker id="arrow-start" markerWidth="6" markerHeight="6" refX="0" refY="3" orient="auto">
              <path d="M6,0 L0,3 L6,6 Z" fill="#0F172A" />
            </marker>
            <marker id="arrow-end" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#0F172A" />
            </marker>
          </defs>
          <rect x="18" y="18" width="764" height="384" fill={`url(#grid-${product.partNumber})`} />

          {/* Left Section Label: FRONT ELEVATION */}
          <text x="36" y="42" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#334155">
            FRONT VIEW (정면도)
          </text>

          {/* Dimension A (Overall Length) */}
          <line x1="80" y1="68" x2="300" y2="68" stroke="#0F172A" strokeWidth="1" markerStart="url(#arrow-start)" markerEnd="url(#arrow-end)" />
          <line x1="80" y1="62" x2="80" y2="112" stroke="#64748B" strokeWidth="0.8" strokeDasharray="3 2" />
          <line x1="300" y1="62" x2="300" y2="112" stroke="#64748B" strokeWidth="0.8" strokeDasharray="3 2" />
          <rect x="150" y="57" width="80" height="18" fill="#FFFFFF" />
          <text x="190" y="70" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#0F172A">
            A = {drawing.lengthMm.toFixed(2)}
          </text>

          {/* Component Front Geometry based on schematicType */}
          {drawing.schematicType === 'pcb-header' && (
            <g>
              {/* Shroud housing */}
              <rect x="80" y="112" width="220" height="106" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.8" />
              <rect x="92" y="124" width="196" height="82" fill="#FFFFFF" stroke="#475569" strokeWidth="1" />
              {/* Center latch / keyway */}
              <rect x="168" y="102" width="44" height="10" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.2" />
              {/* Solder pins extending downward */}
              {Array.from({ length: visiblePins }).map((_, idx) => {
                const cx = visiblePins === 1 ? 190 : startX + idx * pinSpacing;
                return (
                  <g key={idx}>
                    <rect x={cx - 4} y="140" width="8" height="66" fill="#CBD5E1" stroke="#0F172A" strokeWidth="1" />
                    <path d={`M ${cx - 3.5} 218 L ${cx + 3.5} 218 L ${cx + 3.5} 266 L ${cx} 274 L ${cx - 3.5} 266 Z`} fill="#94A3B8" stroke="#0F172A" strokeWidth="1" />
                  </g>
                );
              })}
              {/* Pitch Dimension B */}
              {visiblePins >= 2 && (
                <g>
                  <line x1={startX} y1="292" x2={startX + pinSpacing} y2="292" stroke="#E95B1C" strokeWidth="1.2" markerStart="url(#arrow-start)" markerEnd="url(#arrow-end)" />
                  <line x1={startX} y1="276" x2={startX} y2="298" stroke="#E95B1C" strokeWidth="0.8" />
                  <line x1={startX + pinSpacing} y1="276" x2={startX + pinSpacing} y2="298" stroke="#E95B1C" strokeWidth="0.8" />
                  <text x={startX + pinSpacing / 2} y="310" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#E95B1C">
                    B = {drawing.pitchMm.toFixed(2)} TYP
                  </text>
                </g>
              )}
            </g>
          )}

          {drawing.schematicType === 'plug-housing' && (
            <g>
              <rect x="80" y="112" width="220" height="114" rx="4" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.8" />
              {/* Locking wing */}
              <path d="M 155 112 L 165 92 L 215 92 L 225 112" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.3" />
              {/* Contact cavities */}
              {Array.from({ length: visiblePins }).map((_, idx) => {
                const cx = visiblePins === 1 ? 190 : startX + idx * pinSpacing;
                return (
                  <g key={idx}>
                    <circle cx={cx} cy="169" r="14" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.3" />
                    <circle cx={cx} cy="169" r="7" fill="#E2E8F0" stroke="#475569" strokeWidth="0.9" />
                  </g>
                );
              })}
              {visiblePins >= 2 && (
                <g>
                  <line x1={startX} y1="252" x2={startX + pinSpacing} y2="252" stroke="#E95B1C" strokeWidth="1.2" markerStart="url(#arrow-start)" markerEnd="url(#arrow-end)" />
                  <line x1={startX} y1="186" x2={startX} y2="260" stroke="#E95B1C" strokeWidth="0.7" strokeDasharray="3 2" />
                  <line x1={startX + pinSpacing} y1="186" x2={startX + pinSpacing} y2="260" stroke="#E95B1C" strokeWidth="0.7" strokeDasharray="3 2" />
                  <text x={startX + pinSpacing / 2} y="272" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#E95B1C">
                    B = {drawing.pitchMm.toFixed(2)} TYP
                  </text>
                </g>
              )}
            </g>
          )}

          {drawing.schematicType === 'cap-housing' && (
            <g>
              {/* Mounting ears */}
              <path d="M 52 146 L 80 146 L 80 192 L 52 192 Q 44 169 52 146 Z" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.4" />
              <path d="M 300 146 L 328 146 Q 336 169 328 192 L 300 192 Z" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.4" />
              <circle cx="64" cy="169" r="5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1" />
              <circle cx="316" cy="169" r="5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1" />
              {/* Cap Shroud */}
              <rect x="80" y="112" width="220" height="114" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.8" />
              <rect x="94" y="126" width="192" height="86" fill="#FFFFFF" stroke="#475569" strokeWidth="1" />
              {Array.from({ length: visiblePins }).map((_, idx) => {
                const cx = visiblePins === 1 ? 190 : startX + idx * pinSpacing;
                return (
                  <rect key={idx} x={cx - 8} y="153" width="16" height="32" rx="2" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1" />
                );
              })}
            </g>
          )}

          {(drawing.schematicType === 'accessory-contact' || drawing.schematicType === 'accessory-backshell') && (
            <g>
              {/* Side profile technical outline for crimp contact or backshell */}
              <path
                d="M 80 154 L 185 154 L 195 142 L 245 142 L 255 134 L 300 134 L 300 204 L 255 204 L 245 196 L 195 196 L 185 184 L 80 184 Z"
                fill="#F1F5F9"
                stroke="#0F172A"
                strokeWidth="1.8"
              />
              <line x1="64" y1="169" x2="318" y2="169" stroke="#E95B1C" strokeWidth="0.9" strokeDasharray="10 3 2 3" />
              <rect x="200" y="152" width="38" height="34" fill="#FFFFFF" stroke="#475569" strokeWidth="1" />
              <rect x="260" y="144" width="32" height="50" fill="#E2E8F0" stroke="#475569" strokeWidth="1" />
            </g>
          )}

          {/* Height Dimension C */}
          <line x1="348" y1="112" x2="348" y2="226" stroke="#0F172A" strokeWidth="1" markerStart="url(#arrow-start)" markerEnd="url(#arrow-end)" />
          <line x1="304" y1="112" x2="356" y2="112" stroke="#64748B" strokeWidth="0.8" strokeDasharray="3 2" />
          <line x1="304" y1="226" x2="356" y2="226" stroke="#64748B" strokeWidth="0.8" strokeDasharray="3 2" />
          <text x="360" y="173" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#0F172A">
            C = {drawing.heightMm.toFixed(2)}
          </text>

          {/* Divider between Front View and PCB Footprint / Side View */}
          <line x1="435" y1="26" x2="435" y2="305" stroke="#CBD5E1" strokeWidth="1" strokeDasharray="4 4" />

          {/* Right Section: RECOMMENDED PCB LAYOUT / PANEL CUTOUT / PROFILE */}
          <text x="456" y="42" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#334155">
            {drawing.pcbHoleMm
              ? 'RECOMMENDED PCB LAYOUT (권장 기판 홀)'
              : drawing.panelCutoutMm
              ? 'RECOMMENDED PANEL CUTOUT (패널 컷아웃)'
              : 'TOP / SECTION PROFILE (평면 참조도)'}
          </text>

          {/* Right Technical View Box */}
          <rect x="470" y="96" width="265" height="128" fill="#FFFFFF" stroke="#475569" strokeWidth="1.2" strokeDasharray={drawing.pcbHoleMm ? '6 3' : undefined} />

          {/* Centerlines */}
          <line x1="458" y1="160" x2="748" y2="160" stroke="#94A3B8" strokeWidth="0.8" strokeDasharray="10 3 2 3" />

          {drawing.pcbHoleMm ? (
            <g>
              {Array.from({ length: visiblePins }).map((_, idx) => {
                const cx = 505 + idx * (195 / Math.max(visiblePins - 1, 1));
                return (
                  <g key={idx}>
                    <circle cx={cx} cy="160" r="11" fill="#FEF2F2" stroke="#E95B1C" strokeWidth="1.4" />
                    <circle cx={cx} cy="160" r="5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
                    <line x1={cx} y1="142" x2={cx} y2="178" stroke="#64748B" strokeWidth="0.6" />
                  </g>
                );
              })}
              <text x="602" y="250" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#0F172A">
                ØH = {drawing.pcbHoleMm.toFixed(2)} ±0.08 mm ({drawing.positions}x PLCS)
              </text>
            </g>
          ) : (
            <g>
              <rect x="505" y="122" width="195" height="76" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.5" />
              <text x="602" y="164" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#334155">
                {drawing.panelCutoutMm ? `CUTOUT: ${drawing.panelCutoutMm}` : `D = ${drawing.widthMm.toFixed(2)} mm`}
              </text>
              <text x="602" y="250" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#0F172A">
                {drawing.positions} POS / {drawing.rows} ROW · PITCH {drawing.pitchMm.toFixed(2)} mm
              </text>
            </g>
          )}

          {/* Width Dimension D callout */}
          <line x1="470" y1="74" x2="735" y2="74" stroke="#0F172A" strokeWidth="1" markerStart="url(#arrow-start)" markerEnd="url(#arrow-end)" />
          <rect x="562" y="63" width="82" height="18" fill="#FFFFFF" />
          <text x="603" y="76" textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#0F172A">
            D = {drawing.widthMm.toFixed(2)}
          </text>

          {/* Engineering Title Block (Bottom) */}
          <rect x="18" y="328" width="764" height="74" fill="#F8FAFC" stroke="#1E293B" strokeWidth="1.2" />
          <line x1="250" y1="328" x2="250" y2="402" stroke="#1E293B" strokeWidth="1" />
          <line x1="485" y1="328" x2="485" y2="402" stroke="#1E293B" strokeWidth="1" />
          <line x1="635" y1="328" x2="635" y2="402" stroke="#1E293B" strokeWidth="1" />
          <line x1="18" y1="365" x2="782" y2="365" stroke="#CBD5E1" strokeWidth="0.9" />

          <text x="30" y="346" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">MANUFACTURER / SERIES</text>
          <text x="30" y="359" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#0F172A">
            TE Connectivity · {product.series}
          </text>
          <text x="30" y="381" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">UNITS / PROJECTION</text>
          <text x="30" y="394" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fill="#0F172A">
            mm [in] · {drawing.projection}
          </text>

          <text x="262" y="346" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">TE PART NUMBER</text>
          <text x="262" y="360" fontSize="12" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#E95B1C">
            {product.partNumber}
          </text>
          <text x="262" y="381" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">GENERAL TOLERANCE</text>
          <text x="262" y="394" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fill="#0F172A">
            ±0.25 mm (±0.010 in) UNLESS NOTED
          </text>

          <text x="497" y="346" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">CUSTOMER DWG NO.</text>
          <text x="497" y="360" fontSize="11.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#0F172A">
            {drawing.drawingNumber}
          </text>
          <text x="497" y="381" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">SCALE</text>
          <text x="497" y="394" fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#0F172A">
            {drawing.scale}
          </text>

          <text x="647" y="346" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">REVISION</text>
          <text x="647" y="360" fontSize="11.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#0F172A">
            {drawing.revision}
          </text>
          <text x="647" y="381" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" fill="#64748B">SOURCE</text>
          <text x="647" y="394" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fill="#0F172A">
            www.te.com
          </text>
        </svg>
      </div>

      {!compact && (
        <div className="p-6 space-y-6">
          {/* Dimensional Specification Table */}
          <div>
            <h4 className="text-sm font-semibold text-slate-900 mb-3">
              주요 치수 기준표 (TE.com Customer Drawing {drawing.drawingNumber})
            </h4>
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">기호</th>
                    <th className="px-4 py-2.5 font-medium">치수 항목</th>
                    <th className="px-4 py-2.5 font-medium text-right">미터법 (mm)</th>
                    <th className="px-4 py-2.5 font-medium text-right">인치 (in)</th>
                    <th className="px-4 py-2.5 font-medium text-right">허용 공차</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {drawing.dimensions.map((dim) => (
                    <tr key={dim.code} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#E95B1C]">{dim.code}</td>
                      <td className="px-4 py-2.5 text-slate-800">{dim.label}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-900">{dim.mm}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-600">{dim.inch}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-600">{dim.tolerance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Official TE.com CAD Downloads */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-200">
            <div>
              <p className="text-sm font-semibold text-slate-900">TE.com 공식 2D / 3D CAD 모델 다운로드</p>
              <p className="text-xs text-slate-500 mt-1">
                지원 포맷: {drawing.cadFormats.join(' · ')}
              </p>
            </div>
            {isSafeTeUrl(drawing.teCadUrl) && (
              <a
                href={drawing.teCadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <span>TE.com 도면 및 CAD 열기</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
