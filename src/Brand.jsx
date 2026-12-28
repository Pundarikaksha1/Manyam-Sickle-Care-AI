import React from 'react';
import { Link } from 'react-router-dom';
import './brand.css';

export function StitchLogoMark({ inverted = false, size = 34 }) {
  const bg = inverted ? '#087F8C' : '#12304A';
  const crescent = inverted ? '#FFFFFF' : '#087F8C';
  return (
    <svg
      className="manyam-brand-mark"
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="8" fill={bg} />
      <path
        d="M18 6L28 10V17.5C28 23.8 23.7 28.9 18 30.5C12.3 28.9 8 23.8 8 17.5V10L18 6Z"
        stroke="#FFFFFF"
        strokeWidth="1.6"
      />
      <path
        d="M14.5 18C14.5 15.8 16.3 14 18.5 14C19.6 14 20.6 14.5 21.3 15.2C20.2 15.6 19.4 16.7 19.4 18C19.4 19.3 20.2 20.4 21.3 20.8C20.6 21.5 19.6 22 18.5 22C16.3 22 14.5 20.2 14.5 18Z"
        fill={crescent}
      />
      <path
        d="M18 10.5V12.5M18 23.5V25.5M11.5 18H13.5M22.5 18H24.5"
        stroke="#CFF8FF"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function Brand({ subtitle = 'ASR District Public Health', inverted = false }) {
  return (
    <Link
      className={`brand manyam-brand${inverted ? ' is-inverted' : ''}`}
      to="/"
      aria-label="Manyam SickleCare AI"
    >
      <StitchLogoMark inverted={inverted} size={34} />
      <span className="manyam-brand-wordmark">
        Manyam SickleCare AI
        <span className="brand-sub">{subtitle}</span>
      </span>
    </Link>
  );
}
