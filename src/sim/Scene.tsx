import React from 'react';

/* ==========================================================================
   The bay. One SVG, lit from three places: a cool ceiling pool over the bed, the
   teal wash off the monitor on the patient's right, and a warm spill from the
   corridor door on the left. Depth is carried by planes at different scales and
   blur, not by polygons.

   Everything that moves is a CSS variable set by the simulation loop, so the
   scene never re-renders: the chest rises, the bag swings, the line carries a
   pulse of fluid, and the monitor's glow breathes, all on the compositor.
   ========================================================================== */

export type SceneProps = {
  bagRef: React.Ref<SVGGElement>;
  hookRef: React.Ref<SVGGElement>;
  hubRef: React.Ref<SVGGElement>;
  bagAttached: boolean;
  lineAttached: boolean;
  flowing: boolean;
};

export function Scene({ bagRef, hookRef, hubRef, bagAttached, lineAttached, flowing }: SceneProps) {
  return (
    <svg className="sim-svg" viewBox="0 0 1000 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d1a20" /><stop offset="0.55" stopColor="#0a1419" /><stop offset="1" stopColor="#070f13" />
        </linearGradient>
        <radialGradient id="ceiling" cx="0.5" cy="0.1" r="0.75">
          <stop offset="0" stopColor="#dff6ff" stopOpacity="0.16" />
          <stop offset="0.45" stopColor="#9fd8e6" stopOpacity="0.05" />
          <stop offset="1" stopColor="#0a1419" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="window" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#1b3f57" /><stop offset="0.5" stopColor="#12303f" /><stop offset="1" stopColor="#0a1c26" />
        </linearGradient>
        <linearGradient id="curtain" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stopColor="#13242a" /><stop offset="0.4" stopColor="#1b323a" /><stop offset="0.7" stopColor="#122228" /><stop offset="1" stopColor="#0c171c" />
        </linearGradient>
        <linearGradient id="doorSpill" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0" stopColor="#f0c48a" stopOpacity="0.20" /><stop offset="0.5" stopColor="#c98b52" stopOpacity="0.05" /><stop offset="1" stopColor="#000000" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mattress" x1="0" y1="0" x2="0.15" y2="1">
          <stop offset="0" stopColor="#3f5a66" /><stop offset="0.35" stopColor="#2b424c" /><stop offset="1" stopColor="#16262d" />
        </linearGradient>
        <linearGradient id="blanket" x1="0.1" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#6d8794" /><stop offset="0.28" stopColor="#4f6a78" /><stop offset="0.62" stopColor="#3a525f" /><stop offset="1" stopColor="#22363f" />
        </linearGradient>
        <linearGradient id="gown" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#9fb4bd" /><stop offset="0.5" stopColor="#7d939e" /><stop offset="1" stopColor="#5b727e" />
        </linearGradient>
        <radialGradient id="skinFace" cx="0.38" cy="0.3" r="0.85">
          <stop offset="0" stopColor="#e6b79b" /><stop offset="0.4" stopColor="#cf9a7c" /><stop offset="0.75" stopColor="#b47a5f" /><stop offset="1" stopColor="#8d5a45" />
        </radialGradient>
        <linearGradient id="skinArm" x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0" stopColor="#d7a184" /><stop offset="0.55" stopColor="#bc8367" /><stop offset="1" stopColor="#8f5b46" />
        </linearGradient>
        <linearGradient id="hair" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#2a2320" /><stop offset="0.5" stopColor="#171310" /><stop offset="1" stopColor="#0c0a09" />
        </linearGradient>
        <radialGradient id="monitorWash" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#2dd4bf" stopOpacity="0.30" /><stop offset="0.55" stopColor="#139487" stopOpacity="0.10" /><stop offset="1" stopColor="#139487" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="vignette" cx="0.5" cy="0.45" r="0.72">
          <stop offset="0.45" stopColor="#000000" stopOpacity="0" /><stop offset="1" stopColor="#000000" stopOpacity="0.72" />
        </radialGradient>
        <linearGradient id="tube" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b9d4dc" stopOpacity="0.85" /><stop offset="1" stopColor="#7fa4ae" stopOpacity="0.7" />
        </linearGradient>
        <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9" /></filter>
        <filter id="softer" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="22" /></filter>
        <filter id="tight" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4" /></filter>
      </defs>

      <rect width="1000" height="640" fill="url(#wall)" />
      <rect width="1000" height="640" fill="url(#ceiling)" />

      <g opacity="0.9">
        <rect x="26" y="54" width="196" height="250" rx="6" fill="url(#window)" />
        <rect x="26" y="54" width="196" height="250" rx="6" fill="none" stroke="#1e3a49" strokeWidth="3" />
        <line x1="124" y1="54" x2="124" y2="304" stroke="#16303c" strokeWidth="3" />
        <line x1="26" y1="180" x2="222" y2="180" stroke="#16303c" strokeWidth="3" />
        <ellipse cx="80" cy="286" rx="70" ry="26" fill="#2a5f78" opacity="0.35" filter="url(#soft)" />
        <ellipse cx="176" cy="296" rx="52" ry="18" fill="#1f4d63" opacity="0.3" filter="url(#soft)" />
      </g>

      <g opacity="0.85">
        <path d="M812 30 C806 150 816 300 800 470 L1000 470 L1000 30 Z" fill="url(#curtain)" />
        <path d="M842 40 C838 160 848 320 836 470" stroke="#0a1418" strokeWidth="2" opacity="0.5" fill="none" />
        <path d="M900 34 C896 170 906 330 894 470" stroke="#0a1418" strokeWidth="2" opacity="0.4" fill="none" />
      </g>

      <rect x="0" y="0" width="420" height="640" fill="url(#doorSpill)" />
      <ellipse cx="470" cy="300" rx="360" ry="210" fill="#cfeeff" opacity="0.10" filter="url(#softer)" />

      <g>
        <path d="M1000 96 L860 112 L858 124 L1000 112 Z" fill="#22333b" />
        <path d="M860 112 L846 132 L858 136 L872 118 Z" fill="#2b3f48" />
      </g>
      <ellipse cx="800" cy="330" rx="230" ry="170" fill="url(#monitorWash)" className="sim-monwash" />

      <g>
        <rect x="700" y="150" width="7" height="360" rx="3" fill="#465c66" />
        <rect x="700" y="150" width="2.4" height="360" fill="#6d8894" opacity="0.7" />
        <path d="M640 508 L770 508" stroke="#3c515b" strokeWidth="7" strokeLinecap="round" />
        <circle cx="703" cy="150" r="7" fill="#4e6670" />
      </g>

      <g ref={bagRef} className={'sim-bag' + (bagAttached ? ' on' : '')}>
        <path d="M660 172 C660 160 676 156 690 156 C706 156 720 162 720 174 L720 262 C720 276 706 284 690 284 C674 284 660 276 660 262 Z"
          fill="#cfe6ee" opacity={bagAttached ? 0.42 : 0.16} stroke="#9fc3ce" strokeWidth="1.4" />
        <rect x="676" y="148" width="28" height="10" rx="3" fill="#8fb0bb" opacity={bagAttached ? 0.8 : 0.25} />
        <path d="M690 284 L690 300" stroke="#8fb0bb" strokeWidth="3" opacity={bagAttached ? 0.9 : 0.2} />
        <path d="M668 262 C672 220 708 220 712 262" stroke="#e6f7ff" strokeWidth="1.2" opacity={bagAttached ? 0.35 : 0} fill="none" />
      </g>
      <g ref={hookRef} className="sim-hook">
        <path d="M700 150 C716 150 722 158 716 166" stroke="#6d8894" strokeWidth="4" fill="none" strokeLinecap="round" />
      </g>

      <ellipse cx="470" cy="560" rx="380" ry="52" fill="#000" opacity="0.5" filter="url(#softer)" />
      <g transform="translate(-30,-41) scale(1.15)">

      <g opacity="0.85">
        <path d="M196 300 L206 300 L206 470 L196 470 Z" fill="#31454f" />
        <path d="M196 300 L340 292" stroke="#3a5058" strokeWidth="5" strokeLinecap="round" />
        <path d="M206 340 L300 334" stroke="#31454f" strokeWidth="4" strokeLinecap="round" />
      </g>

      <path d="M210 392 C300 372 420 366 560 366 C680 366 760 372 820 384 L826 470 C740 486 560 492 380 488 C290 486 236 480 208 472 Z" fill="url(#mattress)" />
      <path d="M208 470 C240 480 320 488 420 490 C580 494 720 486 828 468 L828 486 C720 506 560 512 400 508 C310 506 244 498 208 488 Z" fill="#132128" />
      <path d="M250 480 L860 468 L866 492 L256 506 Z" fill="#2b3f48" />
      <path d="M250 480 L860 468 L861 474 L251 486 Z" fill="#57707c" opacity="0.6" />

      <path d="M232 340 C240 316 300 306 356 312 C392 316 404 336 396 356 C386 380 320 390 268 382 C236 376 226 360 232 340 Z" fill="#7d929c" />
      <path d="M240 340 C250 322 300 314 350 320 C376 323 388 336 382 350 C372 368 318 376 274 370 C248 366 234 354 240 340 Z" fill="#93a8b1" opacity="0.55" />
      <path d="M232 358 C290 372 360 372 398 356" stroke="#5d747f" strokeWidth="2" fill="none" opacity="0.6" />

      <g className="sim-patient">
        {/* the shadow the body throws into the mattress: without this the figure floats */}
        <ellipse cx="452" cy="452" rx="196" ry="46" fill="#0a1216" opacity="0.62" filter="url(#soft)" />
        <ellipse cx="300" cy="404" rx="66" ry="40" fill="#0a1216" opacity="0.5" filter="url(#soft)" />
        <path d="M300 352 C348 336 430 330 500 336 C556 342 590 360 596 388 L588 430 C520 442 420 446 350 440 C312 436 292 424 288 404 Z" fill="url(#gown)" />
        <path d="M340 372 C370 386 392 404 398 438" stroke="#5f7783" strokeWidth="2.4" fill="none" opacity="0.55" />
        <path d="M420 360 C440 382 452 408 454 440" stroke="#5f7783" strokeWidth="2" fill="none" opacity="0.45" />
        <path d="M500 350 C520 372 528 400 528 432" stroke="#688089" strokeWidth="2" fill="none" opacity="0.4" />
        <path d="M316 366 C360 352 440 346 512 352" stroke="#b7c9d1" strokeWidth="2" fill="none" opacity="0.35" />

        <path d="M352 424 C430 412 520 410 600 416 C690 422 760 436 806 456 L812 520 C740 542 560 548 400 542 C330 540 300 534 292 526 L296 470 C300 448 320 430 352 424 Z" fill="url(#blanket)" />
        <path d="M330 452 C420 466 520 470 620 462" stroke="#2b414c" strokeWidth="3" fill="none" opacity="0.55" />
        <path d="M360 490 C450 504 560 506 680 496" stroke="#2b414c" strokeWidth="3.4" fill="none" opacity="0.45" />
        <path d="M420 430 C440 458 446 492 444 522" stroke="#22363f" strokeWidth="2.6" fill="none" opacity="0.4" />
        <path d="M540 424 C556 454 562 490 560 524" stroke="#22363f" strokeWidth="2.4" fill="none" opacity="0.35" />
        <path d="M660 428 C672 456 676 490 674 522" stroke="#22363f" strokeWidth="2.2" fill="none" opacity="0.3" />
        <path d="M356 428 C450 418 540 416 610 422" stroke="#8fa9b5" strokeWidth="2.6" fill="none" opacity="0.35" />
        <path d="M430 436 C470 452 500 470 508 494" stroke="#9fc4cf" strokeWidth="2" fill="none" opacity="0.45" />
        <path d="M432 437 C472 453 502 471 510 495" stroke="#e2fffa" strokeWidth="1" fill="none" opacity="0.5" />
        <g className="sim-chest">
          <path d="M352 424 C420 414 500 412 560 416 C540 400 470 392 400 398 C372 402 356 412 352 424 Z" fill="#7d97a3" opacity="0.28" />
        </g>

        <path d="M296 330 C300 348 304 362 306 374 L344 368 C338 352 334 338 334 322 Z" fill="url(#skinArm)" />
        <path d="M300 344 C312 356 330 358 344 350" stroke="#8d5a45" strokeWidth="2" fill="none" opacity="0.4" />

        <g className="sim-head">
          <ellipse cx="292" cy="286" rx="52" ry="58" fill="url(#skinFace)" />
          <path d="M252 296 C258 330 276 344 300 344 C318 344 332 334 338 316" fill="url(#skinFace)" opacity="0.95" />
          <ellipse cx="336" cy="290" rx="10" ry="15" fill="#b57c61" />
          <path d="M334 282 C340 286 340 296 334 300" stroke="#8d5a45" strokeWidth="1.6" fill="none" opacity="0.7" />
          <path d="M240 268 C244 232 268 218 296 218 C326 218 344 234 346 258 C344 246 330 238 310 236 C288 234 264 242 252 258 Z" fill="url(#hair)" />
          <path d="M252 252 C266 236 292 230 314 234" stroke="#4a3f38" strokeWidth="2" fill="none" opacity="0.5" />
          <path d="M262 276 C274 270 292 270 304 276" stroke="#5b4034" strokeWidth="3" fill="none" opacity="0.75" strokeLinecap="round" />
          <path d="M264 288 C276 284 292 284 302 288" stroke="#3d2a22" strokeWidth="2.2" fill="none" opacity="0.8" strokeLinecap="round" />
          <path d="M258 296 C250 306 250 314 258 318" stroke="#8d5a45" strokeWidth="2.4" fill="none" opacity="0.65" strokeLinecap="round" />
          <ellipse cx="256" cy="318" rx="4" ry="2.6" fill="#7d4c3a" opacity="0.7" />
          <path d="M256 330 C266 326 278 326 286 330" stroke="#6d4234" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.8" />
          <path d="M258 334 C268 337 278 337 286 334" stroke="#a8635a" strokeWidth="1.6" fill="none" opacity="0.5" />
          <g opacity="0.9">
            <path d="M246 312 C240 320 244 326 252 326" stroke="#cfe6ee" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M244 320 L236 322" stroke="#cfe6ee" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M248 314 L240 316" stroke="#cfe6ee" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M246 314 C228 316 214 322 206 334" stroke="#bcdbe6" strokeWidth="2.2" fill="none" opacity="0.7" />
          </g>
          <path d="M330 262 C338 280 338 304 328 320" stroke="#cdeee8" strokeWidth="2.4" fill="none" opacity="0.32" strokeLinecap="round" />
          <ellipse cx="278" cy="262" rx="16" ry="7" fill="#ffe9dc" opacity="0.16" filter="url(#tight)" />
          <ellipse cx="268" cy="306" rx="10" ry="5" fill="#ffe9dc" opacity="0.10" filter="url(#tight)" />
        </g>

        <g className="sim-arm">
          <path d="M348 404 C392 412 452 428 512 452 C528 458 532 472 522 480 C508 490 480 484 444 472 C402 458 360 442 338 430 Z" fill="url(#skinArm)" />
          <path d="M420 470 C470 484 512 494 548 498 L548 512 C508 510 462 500 418 486 Z" fill="#2d424c" />
          <path d="M420 470 C470 484 512 494 548 498" stroke="#5b7682" strokeWidth="2" fill="none" opacity="0.6" />
          <path d="M372 420 C384 432 390 442 390 452" stroke="#8d5a45" strokeWidth="2" fill="none" opacity="0.35" />
          <path d="M470 458 C486 464 498 470 502 476" stroke="#8d5a45" strokeWidth="1.8" fill="none" opacity="0.3" />
          <g>
            <rect x="496" y="450" width="34" height="22" rx="5" fill="#e9f2f5" opacity="0.82" transform="rotate(12 513 461)" />
            <path d="M500 456 L526 464" stroke="#9fb9c4" strokeWidth="1.6" opacity="0.8" />
            <circle cx="512" cy="461" r="3.4" fill="#2dd4bf" opacity="0.75" />
          </g>
        </g>

        <path d="M604 424 C622 420 636 424 642 434 C646 442 638 450 626 450 C612 450 600 442 600 432 Z" fill="#c08a6e" opacity="0.9" />
        {/* rim: a cool edge where the monitor's light catches the shoulder, the blanket crest and the arm */}
        <path d="M330 340 C352 330 372 330 392 336" stroke="#bff3ec" strokeWidth="2.6" fill="none" opacity="0.5" strokeLinecap="round" />
        <path d="M352 424 C430 412 520 410 600 416 C660 420 712 430 752 444" stroke="#a8e6e0" strokeWidth="2.2" fill="none" opacity="0.34" strokeLinecap="round" />
        <path d="M356 428 C450 418 540 416 610 422" stroke="#d8fff8" strokeWidth="1.5" fill="none" opacity="0.3" />
        <path d="M350 410 C392 420 448 434 506 456" stroke="#cdf6ef" strokeWidth="1.8" fill="none" opacity="0.4" strokeLinecap="round" />
      </g>

      <g>
        <path className={'sim-line' + (lineAttached ? ' on' : '')}
          d="M512 461 C556 470 600 452 640 430 C672 412 686 380 690 330"
          fill="none" stroke="url(#tube)" strokeWidth="3.2" strokeLinecap="round" />
        <path className={'sim-line-flow' + (flowing && lineAttached ? ' on' : '')}
          d="M512 461 C556 470 600 452 640 430 C672 412 686 380 690 330"
          fill="none" stroke="#8ff2e2" strokeWidth="2.4" strokeLinecap="round" />
      </g>

      <g ref={hubRef} className="sim-hub">
        <circle cx="512" cy="461" r="12" fill="none" stroke="#2dd4bf" strokeWidth="1.6" opacity={lineAttached ? 0.25 : 0.75} />
      </g>

      </g>
      <g opacity="0.96">
        <path d="M0 520 L250 502 L268 640 L0 640 Z" fill="#0d191f" />
        <path d="M0 520 L250 502 L252 512 L0 530 Z" fill="#25404b" />
        <path d="M0 556 L256 540" stroke="#16262d" strokeWidth="2" opacity="0.8" />
      </g>

      <rect width="1000" height="640" fill="url(#vignette)" pointerEvents="none" />
    </svg>
  );
}
