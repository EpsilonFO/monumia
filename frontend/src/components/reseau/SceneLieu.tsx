import type { ReactNode } from 'react';
import type { GenreLieu } from '@/lib/reseau';

/**
 * L'illustration d'un lieu, en attendant de vraies photos : un château, une
 * abbaye, un manoir ou une église sur des collines, dans l'une des quatre
 * palettes. Dessins repris du prototype.
 */
const PALETTES = [
  ['#dce6f7', '#b9cbeb', '#7f97c4'],
  ['#f7e7d4', '#ebc9a2', '#b88a5e'],
  ['#e2eee4', '#b7d3ba', '#6f9a76'],
  ['#ece6f4', '#cfc2e2', '#8c7aae'],
] as const;

const MUR = '#fbf7ef';
const TOIT = '#3a4a6e';
const VITRE = '#9db4e0';
const OMBRE = '#26324a';

const BATIMENTS: Record<Exclude<GenreLieu, 'autre'>, ReactNode> = {
  chateau: (
    <>
      <rect x="150" y="120" width="100" height="80" fill={MUR} />
      <path d="M144 120 200 86 256 120Z" fill={TOIT} />
      <rect x="116" y="104" width="36" height="96" fill={MUR} />
      <path d="M111 104 134 58 157 104Z" fill={TOIT} />
      <rect x="248" y="104" width="36" height="96" fill={MUR} />
      <path d="M243 104 266 58 289 104Z" fill={TOIT} />
      <path d="M190 200v-24a10 10 0 0 1 20 0v24" fill={TOIT} />
      <rect x="165" y="134" width="12" height="17" fill={VITRE} />
      <rect x="223" y="134" width="12" height="17" fill={VITRE} />
      <rect x="128" y="124" width="12" height="17" fill={VITRE} />
      <rect x="260" y="124" width="12" height="17" fill={VITRE} />
    </>
  ),
  abbaye: (
    <>
      <rect x="116" y="138" width="130" height="62" fill={MUR} />
      <path d="M110 138 181 100 252 138Z" fill={TOIT} />
      <circle cx="160" cy="160" r="10" fill={VITRE} />
      <path d="M174 200v-22a9 9 0 0 1 18 0v22" fill={TOIT} />
      <rect x="244" y="90" width="38" height="110" fill={MUR} />
      <path d="M240 90 263 36 286 90Z" fill={TOIT} />
      <path d="M255 132v-13a8 8 0 0 1 16 0v13Z" fill={OMBRE} />
      <rect x="210" y="156" width="10" height="20" rx="5" fill={VITRE} />
    </>
  ),
  manoir: (
    <>
      <rect x="140" y="128" width="132" height="72" fill={MUR} />
      <path d="M133 128 160 84H252L279 128Z" fill={TOIT} />
      <rect x="236" y="70" width="12" height="22" fill={TOIT} />
      <rect x="108" y="116" width="34" height="84" fill={MUR} />
      <path d="M103 116 125 80 147 116Z" fill={TOIT} />
      <rect x="156" y="146" width="13" height="18" fill={VITRE} />
      <rect x="186" y="146" width="13" height="18" fill={VITRE} />
      <rect x="244" y="146" width="13" height="18" fill={VITRE} />
      <path d="M212 200v-26h18v26" fill={TOIT} />
      <rect x="118" y="134" width="13" height="16" fill={VITRE} />
    </>
  ),
  eglise: (
    <>
      <rect x="168" y="140" width="96" height="60" fill={MUR} />
      <path d="M162 140 216 110 270 140Z" fill={TOIT} />
      <path d="M132 200V118L152 92 172 118V200Z" fill={MUR} />
      <path d="M144 126v-9a8 8 0 0 1 16 0v9Z" fill={OMBRE} />
      <path d="M144 200v-20a8 8 0 0 1 16 0v20" fill={TOIT} />
      <rect x="204" y="158" width="10" height="20" rx="5" fill={VITRE} />
      <rect x="232" y="158" width="10" height="20" rx="5" fill={VITRE} />
    </>
  ),
};

export function SceneLieu({ genre, variante }: { genre: GenreLieu; variante: number }) {
  const v = ((variante % 4) + 4) % 4;
  const [ciel, collines, pre] = PALETTES[v];
  const decalage = v % 3;
  return (
    <svg viewBox="-320 0 1040 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect x="-320" width="1040" height="240" fill={ciel} />
      <circle cx={540 - decalage * 90} cy="58" r="20" fill="#fff6e0" />
      <path
        d={`M-320 170 Q-160 ${140 + decalage * 8} 0 182 Q100 ${136 + decalage * 10} 200 172 T400 160 Q560 140 720 172 V240 H-320Z`}
        fill={collines}
      />
      <g stroke={OMBRE} strokeWidth="2" strokeLinejoin="round">
        {BATIMENTS[genre === 'autre' ? 'manoir' : genre]}
      </g>
      <path d="M-320 200 Q-140 186 0 206 Q120 186 230 206 T400 200 Q560 190 720 204 V240 H-320Z" fill={pre} />
    </svg>
  );
}
