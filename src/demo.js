// Built-in demo: a tabby cat in an argyle sweater, drawn with Canvas on a transparent
// ground. It covers a full grey ramp (the disc), solid black and white (the diamonds) and
// fine detail (whiskers, fur, ribbing).
export const DEMO_W = 1080, DEMO_H = 1350;

export function drawDemo() {
  const cv = document.createElement('canvas');
  cv.width = DEMO_W; cv.height = DEMO_H;
  const x = cv.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  const path = (d) => new Path2D(d);
  const mirror = (fn) => { fn(); x.save(); x.translate(1080, 0); x.scale(-1, 1); fn(); x.restore(); };
  const lin = (x0, y0, x1, y1, ...st) => { const g = x.createLinearGradient(x0, y0, x1, y1); st.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  const rad = (cx, cy, r, ...st) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); st.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  x.lineCap = x.lineJoin = 'round';

  // Grey ramp disc
  x.fillStyle = lin(0, 70, 0, 930, [0, grey(250)], [1, grey(20)]);
  x.beginPath(); x.arc(540, 500, 430, 0, 7); x.fill();

  // Sweater
  const body = path('M372 800 C300 850 200 880 160 990 C130 1080 118 1220 112 1350 L968 1350 C962 1220 950 1080 920 990 C880 880 780 850 708 800 Z');
  x.save(); x.clip(body);
  x.fillStyle = grey(248); x.fillRect(0, 780, 1080, 600);
  for (let r = -1; r < 4; r++) for (let c = -4; c < 5; c++) {
    const cx = 540 + c * 168, cy = 1010 + r * 216;
    x.fillStyle = grey(12);
    x.beginPath(); x.moveTo(cx, cy - 106); x.lineTo(cx + 82, cy); x.lineTo(cx, cy + 106); x.lineTo(cx - 82, cy); x.fill();
  }
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = lin(112, 0, 968, 0, [0, grey(120)], [0.2, grey(245)], [0.5, grey(255)], [0.78, grey(190)], [1, grey(70)]);
  x.fillRect(0, 780, 1080, 600);
  x.globalCompositeOperation = 'source-over';
  x.strokeStyle = grey(60, 0.8); x.lineWidth = 9;
  x.stroke(path('M262 1350 C268 1230 286 1140 318 1070')); x.stroke(path('M818 1350 C812 1230 794 1140 762 1070'));
  x.restore();

  // Ears
  mirror(() => {
    const ear = path('M302 520 C268 400 262 270 286 168 C372 214 452 300 492 392 Z');
    x.fillStyle = lin(260, 200, 470, 440, [0, grey(120)], [1, grey(58)]); x.fill(ear);
    x.fillStyle = lin(300, 220, 420, 470, [0, grey(205)], [1, grey(110)]);
    x.fill(path('M326 470 C304 380 300 300 310 232 C366 272 412 330 440 396 Z'));
    x.strokeStyle = grey(240, 0.85); x.lineWidth = 3.5;
    for (let i = 0; i < 11; i++) { x.beginPath(); x.moveTo(330 + i * 7, 462 - i * 5); x.quadraticCurveTo(330 + i * 6, 400, 318 + i * 9 + rnd() * 12, 300 + i * 8 + rnd() * 30); x.stroke(); }
  });

  // Head
  const head = path('M540 338 C650 330 770 400 800 520 C822 610 800 690 742 752 C690 808 620 842 540 842 C460 842 390 808 338 752 C280 690 258 610 280 520 C310 400 430 330 540 338 Z');
  x.save(); x.clip(head);
  x.fillStyle = rad(450, 500, 430, [0, grey(176)], [0.55, grey(128)], [1, grey(52)]); x.fillRect(0, 0, 1080, 900);
  // Fur follows lines radiating from the nose
  for (let i = 0; i < 3600; i++) {
    const a = rnd() * 6.283, d = 70 + rnd() * 260, px = 540 + Math.cos(a) * d * 1.05, py = 630 + Math.sin(a) * d, l = 12 + rnd() * 20;
    x.strokeStyle = rnd() < 0.5 ? grey(235, 0.22) : grey(20, 0.26); x.lineWidth = 1.5 + rnd() * 1.5;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a + 0.2) * l, py + Math.sin(a + 0.2) * l); x.stroke();
  }
  // Tabby stripes
  x.strokeStyle = grey(16, 0.92);
  x.lineWidth = 19; x.stroke(path('M540 330 C538 400 540 430 540 474'));
  mirror(() => {
    x.lineWidth = 17; x.stroke(path('M494 330 C486 400 496 440 508 476')); x.stroke(path('M442 340 C430 400 444 440 462 474'));
    x.lineWidth = 15; x.stroke(path('M268 600 C310 606 350 620 384 648')); x.stroke(path('M282 672 C326 668 360 678 392 700')); x.stroke(path('M330 752 C360 736 388 734 412 744'));
    x.lineWidth = 12; x.stroke(path('M352 566 C320 560 296 548 276 528'));
  });
  // Muzzle
  mirror(() => { x.fillStyle = rad(478, 706, 112, [0, grey(255)], [0.72, grey(246)], [1, grey(246, 0)]); x.fillRect(340, 580, 260, 260); });
  x.fillStyle = rad(540, 800, 84, [0, grey(250)], [0.6, grey(238)], [1, grey(238, 0)]); x.fillRect(440, 720, 200, 130);
  x.fillStyle = lin(0, 470, 0, 680, [0, grey(245, 0)], [1, grey(245, 0.85)]); x.fill(path('M522 470 L558 470 L586 680 L494 680 Z'));
  x.restore();

  // Eyes
  mirror(() => {
    const eye = path('M354 566 C372 506 452 496 494 584 C458 618 388 618 354 566 Z');
    x.lineWidth = 20; x.strokeStyle = grey(8); x.stroke(eye);
    x.fillStyle = lin(0, 510, 0, 612, [0, grey(150)], [1, grey(250)]); x.fill(eye);
    x.save(); x.clip(eye); x.fillStyle = grey(4); x.beginPath(); x.ellipse(427, 560, 25, 47, 0, 0, 7); x.fill(); x.restore();
    x.strokeStyle = grey(225, 0.9); x.lineWidth = 7; x.stroke(path('M346 530 C372 486 440 478 478 516'));
  });
  x.fillStyle = grey(255);
  for (const ex of [416, 642]) { x.beginPath(); x.arc(ex, 541, 11, 0, 7); x.fill(); }

  // Nose and mouth
  x.fillStyle = grey(14); x.fill(path('M498 648 C520 636 560 636 582 648 C584 670 556 690 540 694 C524 690 496 670 498 648 Z'));
  x.strokeStyle = grey(14); x.lineWidth = 8; x.stroke(path('M540 692 L540 722')); mirror(() => x.stroke(path('M540 722 C524 752 486 756 462 736')));
  x.fillStyle = grey(40);
  mirror(() => { for (const [a, b] of [[470, 690], [448, 706], [474, 714], [440, 686]]) { x.beginPath(); x.arc(a, b, 4, 0, 7); x.fill(); } });

  // Roll neck
  const neck = path('M352 812 C430 866 650 866 728 812 C746 850 744 896 722 924 C640 972 440 972 358 924 C336 896 334 850 352 812 Z');
  x.fillStyle = lin(340, 0, 740, 0, [0, grey(60)], [0.35, grey(92)], [1, grey(14)]); x.fill(neck);
  x.save(); x.clip(neck); x.strokeStyle = grey(215, 0.55); x.lineWidth = 4;
  for (let i = 0; i <= 26; i++) { const t = i / 26, a = 344 + t * 392, sag = Math.sin(t * Math.PI) * 44; x.beginPath(); x.moveTo(a, 806 + sag); x.lineTo(a + (t - 0.5) * 12, 930 + sag); x.stroke(); }
  x.restore();

  // Whiskers
  mirror(() => {
    for (const [d, w] of [['M448 690 C360 660 260 650 168 664', 5], ['M442 706 C350 700 250 712 164 744', 5], ['M452 722 C370 738 280 776 214 828', 4.5]]) {
      x.strokeStyle = grey(10, 0.55); x.lineWidth = w + 5; x.stroke(path(d));
      x.strokeStyle = grey(255); x.lineWidth = w; x.stroke(path(d));
    }
  });
  return cv;
}

// Built-in portrait for Line Screen: a face lit hard from the upper left, so it has clean
// highlights, a full run of midtones and deep shadow down one side.
export function drawPortrait() {
  const cv = document.createElement('canvas');
  cv.width = DEMO_W; cv.height = DEMO_H;
  const x = cv.getContext('2d');
  const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  const path = (d) => new Path2D(d);
  const lin = (x0, y0, x1, y1, ...st) => { const g = x.createLinearGradient(x0, y0, x1, y1); st.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  const rad = (cx, cy, r0, r, ...st) => { const g = x.createRadialGradient(cx, cy, r0, cx, cy, r); st.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  const soft = (cx, cy, rx, ry, v, a, rot = 0) => { // a soft oval of tone
    x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(1, ry / rx);
    x.fillStyle = rad(0, 0, 0, rx, [0, grey(v, a)], [1, grey(v, 0)]);
    x.fillRect(-rx, -rx, rx * 2, rx * 2); x.restore();
  };
  x.lineCap = x.lineJoin = 'round';

  // Backdrop: bright behind the lit side, falling to grey.
  x.fillStyle = lin(0, 0, 1080, 1350, [0, grey(250)], [0.55, grey(214)], [1, grey(150)]);
  x.fillRect(0, 0, 1080, 1350);

  // Dark coat and neck
  x.fillStyle = lin(150, 0, 980, 0, [0, grey(58)], [0.4, grey(26)], [1, grey(8)]);
  x.fill(path('M70 1350 C90 1180 200 1080 380 1040 L700 1040 C880 1080 1000 1180 1020 1350 Z'));
  x.fillStyle = grey(240); x.fill(path('M440 1050 L540 1180 L640 1050 L610 1040 L540 1120 L470 1040 Z'));
  x.fillStyle = lin(430, 0, 670, 0, [0, grey(198)], [0.45, grey(150)], [1, grey(48)]);
  x.fill(path('M440 820 C440 900 430 990 420 1050 L540 1130 L660 1050 C650 990 640 900 640 820 Z'));
  soft(560, 880, 150, 70, 20, 0.85);

  // Hair behind the head
  x.fillStyle = grey(22);
  x.fill(path('M545 140 C380 142 290 270 296 450 C300 560 286 660 300 760 C330 800 380 806 410 780 C392 700 372 600 360 470 L730 470 C722 600 700 700 680 780 C712 806 760 800 790 760 C806 660 792 560 794 450 C800 270 710 138 545 140 Z'));
  x.fillStyle = lin(296, 0, 420, 0, [0, grey(110)], [1, grey(22, 0)]); // light catching the near side of the hair
  x.fill(path('M545 140 C380 142 290 270 296 450 C300 560 286 660 300 760 C330 800 380 806 410 780 C392 700 372 600 360 470 C400 300 470 200 545 140 Z'));

  // Face, lit from the upper left
  const face = path('M352 450 C350 300 440 228 545 228 C660 228 742 310 738 455 C736 560 720 650 680 730 C640 810 590 858 540 860 C488 858 442 812 404 734 C366 656 354 560 352 450 Z');
  x.save(); x.clip(face);
  x.fillStyle = rad(445, 430, 20, 470, [0, grey(252)], [0.42, grey(214)], [0.7, grey(128)], [1, grey(40)]);
  x.fillRect(300, 200, 500, 700);
  soft(712, 560, 140, 300, 18, 0.9); // shadow side
  soft(640, 700, 120, 120, 30, 0.55);
  soft(560, 840, 160, 60, 40, 0.6); // under the jaw
  soft(440, 610, 70, 50, 255, 0.55); // lit cheek
  // Eye sockets
  soft(458, 470, 70, 34, 70, 0.6); soft(628, 470, 66, 34, 30, 0.75);
  x.restore();

  // Brows
  x.strokeStyle = grey(30); x.lineWidth = 15;
  x.stroke(path('M400 418 C430 398 480 394 515 408')); x.stroke(path('M585 410 C620 396 666 400 694 420'));
  // Eyes
  for (const [ex, lit] of [[460, true], [632, false]]) {
    const eye = path(`M${ex - 46} 472 C${ex - 24} 448 ${ex + 24} 446 ${ex + 46} 470 C${ex + 22} 490 ${ex - 22} 492 ${ex - 46} 472 Z`);
    x.fillStyle = grey(lit ? 236 : 150); x.fill(eye);
    x.save(); x.clip(eye); x.fillStyle = grey(24); x.beginPath(); x.arc(ex + 2, 470, 17, 0, 7); x.fill(); x.restore();
    x.strokeStyle = grey(20); x.lineWidth = 7; x.stroke(path(`M${ex - 48} 472 C${ex - 24} 446 ${ex + 24} 444 ${ex + 48} 468`));
    x.fillStyle = grey(255); x.beginPath(); x.arc(ex - 5, 464, 5, 0, 7); x.fill();
  }

  // Nose: a lit bridge and tip, a shadow plane on the far side, dark nostrils.
  x.fillStyle = lin(530, 0, 610, 0, [0, grey(120, 0)], [0.55, grey(60, 0.55)], [1, grey(30, 0.8)]);
  x.fill(path('M548 470 C560 540 578 590 600 640 C590 660 566 668 548 664 C560 610 552 540 540 470 Z'));
  x.fillStyle = lin(500, 0, 548, 0, [0, grey(255, 0)], [0.6, grey(255, 0.85)], [1, grey(255, 0)]);
  x.fill(path('M520 470 C524 540 520 590 514 630 L540 632 C546 590 548 540 540 470 Z'));
  soft(528, 642, 32, 22, 255, 0.95);
  x.fillStyle = grey(25);
  x.fill(path('M494 662 C504 650 522 652 530 664 C520 670 504 670 494 662 Z'));
  x.fill(path('M556 664 C566 652 586 652 596 664 C586 672 566 672 556 664 Z'));
  soft(560, 690, 70, 18, 60, 0.5);

  // Lips: dark upper lip, lit lower lip, deep mouth line, shadow under the lip.
  x.fillStyle = lin(470, 0, 640, 0, [0, grey(120)], [0.5, grey(84)], [1, grey(38)]);
  x.fill(path('M468 738 C492 718 516 714 540 724 C566 714 596 720 624 740 C590 748 560 750 540 750 C516 750 494 748 468 738 Z'));
  x.fillStyle = lin(470, 0, 630, 0, [0, grey(232)], [0.5, grey(188)], [1, grey(80)]);
  x.fill(path('M474 744 C500 752 520 754 540 754 C562 754 590 752 620 744 C604 778 572 792 540 792 C506 792 486 776 474 744 Z'));
  x.strokeStyle = grey(15); x.lineWidth = 6; x.stroke(path('M466 740 C500 750 580 752 626 740'));
  soft(500, 760, 30, 12, 255, 0.85);
  soft(548, 812, 50, 16, 50, 0.6);

  // Hair over the forehead, with a bright sheen on the lit side
  x.fillStyle = grey(18);
  x.fill(path('M340 470 C320 300 420 170 560 170 C700 172 790 270 760 460 C744 360 700 300 640 290 C590 330 470 330 420 300 C380 340 360 400 340 470 Z'));
  x.strokeStyle = grey(200, 0.7); x.lineWidth = 6;
  for (let i = 0; i < 7; i++) x.stroke(path(`M${410 + i * 14} ${210 + i * 6} C${440 + i * 10} ${200 + i * 4} ${480 + i * 8} ${200 + i * 3} ${520 + i * 6} ${205 + i * 5}`));
  // Colour: the 'color' blend takes hue and saturation from these fills and keeps every
  // pixel's brightness, so luminance-only presets see exactly the same picture.
  x.globalCompositeOperation = 'color';
  x.fillStyle = '#8ea4b8'; x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = '#d9967a';
  x.fill(face); x.fill(path('M440 820 C440 900 430 990 420 1050 L540 1130 L660 1050 C650 990 640 900 640 820 Z'));
  x.fillStyle = '#c4545a'; x.fill(path('M468 738 C492 718 516 714 540 724 C566 714 596 720 624 740 C604 778 572 792 540 792 C506 792 486 776 474 744 Z'));
  x.fillStyle = '#6b4632';
  x.fill(path('M545 140 C380 142 290 270 296 450 C300 560 286 660 300 760 C330 800 380 806 410 780 C392 700 372 600 360 470 L730 470 C722 600 700 700 680 780 C712 806 760 800 790 760 C806 660 792 560 794 450 C800 270 710 138 545 140 Z'));
  x.fill(path('M340 470 C320 300 420 170 560 170 C700 172 790 270 760 460 C744 360 700 300 640 290 C590 330 470 330 420 300 C380 340 360 400 340 470 Z'));
  x.fillStyle = '#2b3d66'; x.fill(path('M70 1350 C90 1180 200 1080 380 1040 L470 1040 L540 1120 L610 1040 L700 1040 C880 1080 1000 1180 1020 1350 Z'));
  x.globalCompositeOperation = 'source-over';
  return cv;
}

// Built-in demo for Grain Field: a plastic chair under a spotlight on a dark floor.
// Bright object, soft light pool, deep shadow: what grain and particle looks need.
export function drawChair() {
  const cv = document.createElement('canvas');
  cv.width = DEMO_W; cv.height = DEMO_H;
  const x = cv.getContext('2d');
  const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  const rad = (cx, cy, r, ...st) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); st.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  const lin = (x0, y0, x1, y1, ...st) => { const g = x.createLinearGradient(x0, y0, x1, y1); st.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  const poly = (pts) => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); };
  x.fillStyle = grey(8); x.fillRect(0, 0, DEMO_W, DEMO_H);
  // the beam and the pool of light on the floor
  x.fillStyle = rad(560, 560, 640, [0, grey(60, 0.55)], [0.55, grey(30, 0.25)], [1, grey(8, 0)]); x.fillRect(0, 0, DEMO_W, DEMO_H);
  x.save(); x.translate(560, 1010); x.scale(1, 0.34);
  x.fillStyle = rad(0, 0, 520, [0, grey(190, 0.95)], [0.45, grey(120, 0.7)], [0.8, grey(45, 0.35)], [1, grey(8, 0)]);
  x.beginPath(); x.arc(0, 0, 520, 0, 7); x.fill(); x.restore();
  // shadow under the chair, thrown slightly back
  x.save(); x.translate(600, 1000); x.rotate(-0.12); x.scale(1, 0.3);
  x.fillStyle = rad(0, 0, 240, [0, grey(10, 0.9)], [0.7, grey(15, 0.6)], [1, grey(20, 0)]);
  x.beginPath(); x.arc(0, 0, 240, 0, 7); x.fill(); x.restore();
  x.lineJoin = x.lineCap = 'round';
  // legs: back ones first, darker
  const leg = (top, foot, w0, w1, shade) => {
    x.fillStyle = lin(top[0] - w0, 0, top[0] + w0, 0, [0, grey(shade * 0.55)], [0.45, grey(shade)], [1, grey(shade * 0.7)]);
    poly([[top[0] - w0, top[1]], [top[0] + w0, top[1]], [foot[0] + w1, foot[1]], [foot[0] - w1, foot[1]]]); x.fill();
  };
  leg([462, 770], [448, 975], 15, 9, 150); leg([712, 760], [728, 950], 15, 9, 140);
  // backrest: curved shell with slats
  const back = new Path2D('M410 760 C392 640 400 520 452 470 C520 420 640 430 700 470 C735 495 742 560 730 680 L718 760 Z');
  x.fillStyle = lin(400, 450, 740, 760, [0, grey(250)], [0.5, grey(222)], [1, grey(150)]); x.fill(back);
  x.save(); x.clip(back);
  for (let i = 0; i < 7; i++) { const sx = 478 + i * 34; x.fillStyle = lin(sx, 0, sx + 16, 0, [0, grey(70)], [1, grey(120)]); x.beginPath(); x.roundRect(sx, 520 + Math.abs(i - 3) * 6, 15, 170 - Math.abs(i - 3) * 10, 8); x.fill(); }
  x.fillStyle = lin(0, 440, 0, 520, [0, grey(255, 0.65)], [1, grey(255, 0)]); x.fillRect(380, 440, 380, 80);
  x.restore();
  x.strokeStyle = grey(255, 0.8); x.lineWidth = 5; x.stroke(new Path2D('M430 520 C460 470 540 448 610 452'));
  // seat
  poly([[420, 760], [728, 752], [760, 812], [392, 828]]);
  x.fillStyle = lin(0, 752, 0, 828, [0, grey(246)], [1, grey(200)]); x.fill();
  x.fillStyle = lin(0, 812, 0, 858, [0, grey(180)], [1, grey(110)]); poly([[392, 828], [760, 812], [756, 842], [396, 860]]); x.fill();
  // armrests
  for (const [a, b, c, d] of [[[405, 640], [392, 700], [360, 790], [384, 800]], [[728, 625], [742, 690], [790, 770], [766, 782]]]) {
    x.fillStyle = grey(232); poly([a, [a[0] + 26, a[1] + 8], d, c]); x.fill();
    x.fillStyle = grey(170); poly([c, d, [d[0], d[1] + 22], [c[0], c[1] + 20]]); x.fill();
    void b;
  }
  // front legs, brightest
  leg([412, 840], [402, 1068], 19, 11, 235); leg([744, 828], [760, 1040], 19, 11, 215);
  // a little floor texture so grain has something to hold
  let sd = 3;
  const rnd = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 2600; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 520; const px = 560 + Math.cos(a) * r, py = 1010 + Math.sin(a) * r * 0.34; x.fillStyle = grey(rnd() < 0.5 ? 20 : 210, 0.12); x.fillRect(px, py, 2, 2); }
  return cv;
}

// A figure behind frosted glass, both hands pressed against it, for Frosted Silhouette.
export function drawSilhouette() {
  const cv = document.createElement('canvas');
  cv.width = DEMO_W; cv.height = DEMO_H;
  const x = cv.getContext('2d');
  const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  const g = x.createRadialGradient(540, 560, 80, 540, 640, 900);
  g.addColorStop(0, grey(240)); g.addColorStop(1, grey(205));
  x.fillStyle = g; x.fillRect(0, 0, DEMO_W, DEMO_H);
  // body: head, neck, shoulders and torso, lighter where it is further back
  const body = x.createLinearGradient(0, 300, 0, 1350);
  body.addColorStop(0, grey(120)); body.addColorStop(0.55, grey(95)); body.addColorStop(1, grey(60));
  x.fillStyle = body;
  x.beginPath(); x.ellipse(560, 430, 112, 140, -0.08, 0, 7); x.fill();
  x.beginPath();
  x.moveTo(505, 540); x.lineTo(615, 540); x.lineTo(630, 640);
  x.bezierCurveTo(760, 660, 800, 700, 820, 800); x.lineTo(830, 1350); x.lineTo(300, 1350); x.lineTo(310, 800);
  x.bezierCurveTo(330, 700, 380, 660, 495, 640); x.closePath(); x.fill();
  // arms reaching up to the glass
  x.lineCap = 'round'; x.strokeStyle = grey(88);
  x.lineWidth = 92; x.beginPath(); x.moveTo(360, 760); x.quadraticCurveTo(250, 600, 285, 410); x.stroke();
  x.lineWidth = 86; x.beginPath(); x.moveTo(770, 780); x.quadraticCurveTo(850, 700, 820, 590); x.stroke();
  // hands flat on the glass: the darkest, closest parts
  const hand = (cx, cy, rot, k) => {
    x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(k, k); x.fillStyle = grey(38);
    x.beginPath(); x.ellipse(0, 20, 62, 72, 0, 0, 7); x.fill();
    [[-50, -20, -0.5, 70], [-24, -60, -0.15, 96], [4, -68, 0, 104], [30, -60, 0.15, 96], [52, -38, 0.35, 78]].forEach(([fx, fy, fr, len]) => {
      x.save(); x.translate(fx, fy); x.rotate(fr); x.beginPath(); x.roundRect(-12, -len + 20, 24, len, 12); x.fill(); x.restore();
    });
    x.restore();
  };
  hand(290, 330, -0.25, 1); hand(815, 520, 0.2, 0.92);
  return cv;
}
