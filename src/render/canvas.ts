import {
  ActiveDistraction,
  CustomerAppearance,
  FaintState,
  GameState,
  HairLayer,
  HairStrand,
  HEAD_CX,
  HEAD_CY,
  HEAD_RX,
  HEAD_RY,
  NickMark,
  ToolId,
  Vec2,
  WORLD_H,
  WORLD_W,
} from '../game/types';
import { worldToHeadLocal } from '../game/engine';
import { computeBaldRatio, getBladeEdgeOffset } from '../game/hair';

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 0xff) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (num & 0xff) + amount));
  return `rgb(${r}, ${g}, ${b})`;
}

interface PortraitOptions {
  useTargetLengths: boolean;
  anger: number;
  lookTargetLocal?: Vec2 | null;
  hazardStage?: GameState['hazard']['stage'];
  hazardType?: GameState['hazard']['type'];
  nickMarks: NickMark[];
  timeSec: number;
  showDangerGlow?: boolean;
  activeTool?: ToolId;
  distraction?: ActiveDistraction | null;
  faint?: FaintState;
  baldRatio?: number;
}

function drawHairLayer(
  ctx: CanvasRenderingContext2D,
  strands: HairStrand[],
  layer: HairLayer,
  customer: CustomerAppearance,
  useTarget: boolean
): void {
  for (const s of strands) {
    if (s.layer !== layer) continue;
    const normLen = useTarget ? s.targetLength : s.length;
    if (normLen < 0.03) continue; // Bare razor-shaved skin!

    const pxLen = normLen * s.maxPx;
    const angle = s.baseAngle + (useTarget ? 0 : s.swayAngle);

    if (normLen <= 0.14) {
      // Soft buzzed stubble cap right on scalp (clean buzz cut look!)
      const tx = s.rootX + Math.cos(angle) * Math.max(5, pxLen);
      const ty = s.rootY + Math.sin(angle) * Math.max(5, pxLen);
      ctx.fillStyle = customer.hairColor;
      ctx.beginPath();
      ctx.arc(s.rootX, s.rootY, s.thickness * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = customer.hairColor;
      ctx.lineWidth = Math.max(4.2, s.thickness * 0.58);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.rootX, s.rootY);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      continue;
    }

    const tipX = s.rootX + Math.cos(angle) * pxLen;
    const tipY = s.rootY + Math.sin(angle) * pxLen;
    const perpX = -Math.sin(angle);
    const perpY = Math.cos(angle);
    const curveOffset = s.curl * pxLen * 0.45;
    const ctrlX = (s.rootX + tipX) * 0.5 + perpX * curveOffset;
    const ctrlY = (s.rootY + tipY) * 0.5 + perpY * curveOffset;

    const halfW = s.thickness * 0.5;
    const baseLx = s.rootX + perpX * halfW;
    const baseLy = s.rootY + perpY * halfW;
    const baseRx = s.rootX - perpX * halfW;
    const baseRy = s.rootY - perpY * halfW;

    const midLx = ctrlX + perpX * (halfW * 0.72);
    const midLy = ctrlY + perpY * (halfW * 0.72);
    const midRx = ctrlX - perpX * (halfW * 0.72);
    const midRy = ctrlY - perpY * (halfW * 0.72);

    ctx.fillStyle = shadeHex(customer.hairColor, s.shade);
    ctx.strokeStyle = customer.hairShadow;
    ctx.lineWidth = 0.9;

    ctx.beginPath();
    ctx.moveTo(baseLx, baseLy);
    ctx.quadraticCurveTo(midLx, midLy, tipX, tipY);
    ctx.quadraticCurveTo(midRx, midRy, baseRx, baseRy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Seamless rounded hair root base so scalp stays richly covered whenever hair is present
    ctx.beginPath();
    ctx.arc(s.rootX, s.rootY, halfW * 0.95, 0, Math.PI * 2);
    ctx.fill();

    // Soft glossy hair highlight on longer locks
    if (normLen > 0.35 && s.id % 3 === 0) {
      ctx.strokeStyle = customer.hairHighlight;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.rootX + perpX * 1.5, s.rootY + perpY * 1.5);
      ctx.quadraticCurveTo(ctrlX, ctrlY, (ctrlX + tipX) * 0.5, (ctrlY + tipY) * 0.5);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}

function drawBandage(ctx: CanvasRenderingContext2D, mark: NickMark): void {
  ctx.save();
  ctx.translate(mark.x, mark.y);
  ctx.rotate(mark.angle);
  ctx.fillStyle = '#ffe5c8';
  ctx.strokeStyle = '#c8553d';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-11, -4.5, 22, 9, 4);
  ctx.fill();
  ctx.stroke();
  // Little red ouch pad in center
  ctx.fillStyle = '#ff4d5a';
  ctx.fillRect(-3.5, -3.5, 7, 7);
  ctx.restore();
}

function drawCustomerHead(
  ctx: CanvasRenderingContext2D,
  customer: CustomerAppearance,
  strands: HairStrand[],
  opts: PortraitOptions
): void {
  const { anger, useTargetLengths, lookTargetLocal, hazardStage, hazardType, nickMarks, timeSec } = opts;

  // 1. Back / lower curtain hair (behind shoulders, neck & ears!)
  drawHairLayer(ctx, strands, 'back', customer, useTargetLengths);

  // 2. Neck
  ctx.fillStyle = customer.skinShadow;
  ctx.strokeStyle = '#2d1c16';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-27, 72, 54, 66, 16);
  ctx.fill();
  ctx.stroke();

  // 3. Striped Barber Cape & Tissue Collar (extends generously down to cover tall mobile screens)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-148, 430);
  ctx.quadraticCurveTo(-124, 140, -44, 118);
  ctx.lineTo(44, 118);
  ctx.quadraticCurveTo(124, 140, 148, 430);
  ctx.closePath();
  ctx.fillStyle = customer.capePrimary;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = customer.capeStripe;
  for (let x = -150; x <= 150; x += 28) {
    ctx.fillRect(x, 112, 9, 330);
  }
  ctx.restore();
  ctx.strokeStyle = '#1f1626';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Crisp white collar strip
  ctx.fillStyle = '#faf8f2';
  ctx.beginPath();
  ctx.ellipse(0, 118, 46, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 4. Ears (sensitive nick zones!)
  for (const side of [-1, 1]) {
    const ex = side * 78;
    const ey = 10;
    ctx.fillStyle = customer.skinColor;
    ctx.strokeStyle = '#2d1c16';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 15, 21, side * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = customer.earInnerColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(ex - side * 2, ey + 1, 7.5, side > 0 ? -1.1 : Math.PI - 1.1, side > 0 ? 1.2 : Math.PI + 1.2);
    ctx.stroke();

    // Subtle razor danger pulse ring on outer ear lobe when razor is equipped
    if (opts.showDangerGlow && opts.activeTool === 'razor') {
      ctx.strokeStyle = `rgba(255, 59, 77, ${0.26 + 0.16 * Math.sin(timeSec * 8)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(side * 86, 12, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 5. Head Silhouette
  ctx.fillStyle = customer.skinColor;
  ctx.strokeStyle = '#2d1c16';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, HEAD_RX, HEAD_RY, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle jaw shadow & angry red blush
  ctx.save();
  ctx.clip();
  ctx.fillStyle = customer.skinShadow;
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.ellipse(0, 88, 76, 36, 0, 0, Math.PI * 2);
  ctx.fill();

  if (anger > 30) {
    const blushAlpha = Math.min(0.55, ((anger - 30) / 70) * 0.55);
    const grad = ctx.createRadialGradient(0, -15, 10, 0, 0, 95);
    grad.addColorStop(0, `rgba(255, 55, 65, ${blushAlpha})`);
    grad.addColorStop(1, `rgba(235, 30, 50, ${blushAlpha * 0.4})`);
    ctx.globalAlpha = 1;
    ctx.fillStyle = grad;
    ctx.fillRect(-90, -105, 180, 210);
  }
  ctx.restore();

  // Re-stroke head outline crisply
  ctx.strokeStyle = '#2d1c16';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, HEAD_RX, HEAD_RY, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 6. Expressive Face
  const isSneezing = hazardType === 'sneeze' && (hazardStage === 'telegraph' || hazardStage === 'active');
  const isFainted = Boolean(opts.faint?.active) && !useTargetLengths;
  const eyeY = 6;
  const eyeSep = 28;

  // Pale shocked green tint when fainting!
  if (isFainted) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, HEAD_RX, HEAD_RY, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(180, 235, 195, 0.34)';
    ctx.fill();
    ctx.restore();
  }

  // Compute pupil look direction toward active tool
  let lookX = 0;
  let lookY = 0;
  if (lookTargetLocal) {
    const dist = Math.hypot(lookTargetLocal.x, lookTargetLocal.y - eyeY) || 1;
    lookX = (lookTargetLocal.x / dist) * 4.2;
    lookY = ((lookTargetLocal.y - eyeY) / dist) * 3.5;
  }

  for (const side of [-1, 1]) {
    const ex = side * eyeSep;
    if (isFainted) {
      // Spinning dizzy cartoon spiral eyes (@ @)!
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#22171d';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#22171d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const spin = timeSec * 7 * side;
      for (let t = 0; t <= 16; t++) {
        const a = spin + t * 0.55;
        const r = t * 0.55;
        const sx = ex + Math.cos(a) * r;
        const sy = eyeY + Math.sin(a) * r;
        if (t === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    } else if (isSneezing) {
      // Scrunched tight > < eyes during sneeze!
      ctx.strokeStyle = '#22171d';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - side * 11, eyeY - 7);
      ctx.lineTo(ex + side * 6, eyeY);
      ctx.lineTo(ex - side * 11, eyeY + 7);
      ctx.stroke();
    } else {
      // Expressive cartoon eyes
      const eyeH = anger >= 80 ? 13.5 : anger >= 45 ? 11 : 12;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#22171d';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 11.5, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pupil
      const pupilR = anger >= 75 ? 4.2 : 5.4;
      ctx.fillStyle = '#1b1420';
      ctx.beginPath();
      ctx.arc(ex + lookX, eyeY + lookY, pupilR, 0, Math.PI * 2);
      ctx.fill();
      // Catchlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex + lookX - 1.8, eyeY + lookY - 2, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Angry upper eyelid chop
      if (anger >= 45) {
        ctx.fillStyle = customer.skinColor;
        ctx.beginPath();
        ctx.moveTo(ex - 14, eyeY - 14);
        ctx.lineTo(ex + 14, eyeY - 14);
        ctx.lineTo(ex + 14, eyeY - (side > 0 ? 9 : 2));
        ctx.lineTo(ex - 14, eyeY - (side > 0 ? 2 : 9));
        ctx.closePath();
        ctx.fill();
      }
    }

    // Eyebrows
    const browSlope = anger >= 70 ? 8 : anger >= 35 ? 4.5 : -2;
    ctx.strokeStyle = customer.hairShadow;
    ctx.lineWidth = customer.eyebrowStyle === 'bushy' ? 6.5 : customer.eyebrowStyle === 'thick' ? 5.2 : 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - side * 14, eyeY - 17 - browSlope * 0.45);
    ctx.lineTo(ex + side * 12, eyeY - 17 + browSlope * 0.75);
    ctx.stroke();
  }

  // Optional glasses
  if (customer.glassesStyle === 'round') {
    ctx.strokeStyle = '#2d2438';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(-eyeSep, eyeY, 17, 0, Math.PI * 2);
    ctx.moveTo(-eyeSep + 17, eyeY);
    ctx.lineTo(eyeSep - 17, eyeY);
    ctx.moveTo(eyeSep + 17, eyeY);
    ctx.arc(eyeSep, eyeY, 17, 0, Math.PI * 2);
    ctx.stroke();
  } else if (customer.glassesStyle === 'shades' && !isSneezing) {
    ctx.fillStyle = 'rgba(26, 20, 36, 0.78)';
    ctx.strokeStyle = '#14101c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-eyeSep - 18, eyeY - 11, 36, 22, 6);
    ctx.roundRect(eyeSep - 18, eyeY - 11, 36, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-eyeSep + 18, eyeY - 2);
    ctx.lineTo(eyeSep - 18, eyeY - 2);
    ctx.stroke();
  }

  // Cute Nose
  ctx.strokeStyle = customer.skinShadow;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.quadraticCurveTo(6, 26, -2, 30);
  ctx.stroke();

  // Optional freckles
  if (customer.hasFreckles) {
    ctx.fillStyle = customer.skinShadow;
    for (const sx of [-38, -32, -26, 26, 32, 38]) {
      ctx.beginPath();
      ctx.arc(sx, 26 + (Math.abs(sx) % 4), 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Mouth (reacts strongly to anger, faint & sneeze!)
  const mouthY = 54;
  ctx.strokeStyle = '#2d161a';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';

  if (isFainted) {
    // Shocked woozy wavy "O" faint mouth!
    ctx.fillStyle = '#4f1b2b';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 4, 15, 11 + Math.sin(timeSec * 10) * 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (isSneezing) {
    ctx.fillStyle = '#5c1824';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 2, 14, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (anger >= 78) {
    // Roaring furious open mouth with teeth!
    ctx.fillStyle = '#6b1220';
    ctx.beginPath();
    ctx.roundRect(-24, mouthY - 8, 48, 22, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-18, mouthY - 6, 36, 6);
    ctx.fillRect(-16, mouthY + 6, 32, 5);
  } else if (anger >= 45) {
    // Tense wobbly frown
    ctx.beginPath();
    ctx.moveTo(-20, mouthY + 6);
    ctx.quadraticCurveTo(0, mouthY - 10, 20, mouthY + 6);
    ctx.stroke();
  } else if (anger >= 22) {
    // Nervous flat mouth
    ctx.beginPath();
    ctx.moveTo(-16, mouthY + 1);
    ctx.lineTo(16, mouthY - 1);
    ctx.stroke();
  } else {
    // Friendly confident grin
    ctx.beginPath();
    ctx.moveTo(-18, mouthY - 2);
    ctx.quadraticCurveTo(0, mouthY + 12, 18, mouthY - 2);
    ctx.stroke();
  }

  // Nervous sweat drop when annoyed
  if (anger >= 42 && !useTargetLengths) {
    const dropY = -18 + ((timeSec * 36) % 24);
    ctx.fillStyle = '#7ad7ff';
    ctx.strokeStyle = '#1f5a85';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(54, dropY - 9);
    ctx.quadraticCurveTo(61, dropY + 1, 54, dropY + 7);
    ctx.quadraticCurveTo(47, dropY + 1, 54, dropY - 9);
    ctx.fill();
    ctx.stroke();
  }

  // Cartoon steam puffs shooting out of both ears when furious!
  if (anger >= 75 && !useTargetLengths) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const phase = (timeSec * 2.4 + i * 0.33) % 1;
        const sx = side * (94 + phase * 38);
        const sy = 4 - phase * 22 + Math.sin(phase * 8) * 4;
        const r = 6 + phase * 10;
        ctx.fillStyle = `rgba(255, 255, 255, ${(1 - phase) * 0.8})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Band-aids on nicked spots!
  if (!useTargetLengths) {
    for (const mark of nickMarks) {
      drawBandage(ctx, mark);
    }
  }

  // 7. Front Hair Layers: Sides -> Crown -> Bangs
  drawHairLayer(ctx, strands, 'leftSide', customer, useTargetLengths);
  drawHairLayer(ctx, strands, 'rightSide', customer, useTargetLengths);
  drawHairLayer(ctx, strands, 'crown', customer, useTargetLengths);
  drawHairLayer(ctx, strands, 'bangs', customer, useTargetLengths);

  // 8. Glossy Cue-Ball Bald Head Shine! (appears when >= 72% bare skin!)
  const effectiveBald = useTargetLengths ? computeBaldRatio(strands.map((s) => ({ ...s, length: s.targetLength }))) : (opts.baldRatio ?? computeBaldRatio(strands));
  if (effectiveBald >= 0.72) {
    const shineAlpha = Math.min(1, (effectiveBald - 0.7) / 0.28);
    ctx.save();
    ctx.globalAlpha = shineAlpha * 0.65;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-26, -54, 18, 8, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-8, -68, 7, 4, -0.3, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling 4-point cartoon sparkle star!
    const twinkle = 0.65 + 0.35 * Math.sin(timeSec * 7.5);
    const drawStar = (sx: number, sy: number, r: number) => {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(twinkle, twinkle);
      ctx.fillStyle = '#fff9c4';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? r : r * 0.28;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    ctx.globalAlpha = shineAlpha;
    drawStar(-30, -56, 11);
    drawStar(24, -64, 7);
    ctx.restore();
  }

  // 9. Hilarious Distraction / Stall Visual Gags covering the customer's eyes!
  if (!useTargetLengths && opts.distraction) {
    const d = opts.distraction;
    ctx.save();
    if (d.type === 'hotTowel') {
      // Plush steaming white spa towel strapped right across their eyes!
      ctx.fillStyle = '#fffdf8';
      ctx.strokeStyle = '#2d2438';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-72, -16, 144, 46, 16);
      ctx.fill();
      ctx.stroke();
      // Towel fold seams
      ctx.strokeStyle = '#d8dce8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-60, 4);
      ctx.lineTo(60, 4);
      ctx.moveTo(-54, 15);
      ctx.lineTo(54, 15);
      ctx.stroke();
      // Rising spa steam curls
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 3;
      for (const sx of [-32, 0, 32]) {
        const lift = (timeSec * 24 + Math.abs(sx)) % 18;
        ctx.beginPath();
        ctx.moveTo(sx, -18 - lift);
        ctx.quadraticCurveTo(sx + 6, -26 - lift, sx - 2, -34 - lift);
        ctx.stroke();
      }
    } else if (d.type === 'powderCloud') {
      // Giant fluffy cartoon talcum powder cloud in front of their eyes!
      for (let i = 0; i < 7; i++) {
        const px = -48 + i * 16 + Math.sin(timeSec * 5 + i) * 5;
        const py = 10 + Math.cos(timeSec * 4 + i * 1.3) * 7;
        const pr = 19 + (i % 3) * 5;
        ctx.fillStyle = 'rgba(255, 253, 248, 0.94)';
        ctx.strokeStyle = 'rgba(180, 175, 195, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (d.type === 'magazine') {
      // Glossy barbershop gossip magazine held up over their eyes!
      ctx.translate(0, 20);
      ctx.rotate(Math.sin(timeSec * 3.5) * 0.04);
      ctx.fillStyle = '#ff4d8d';
      ctx.strokeStyle = '#1e1628';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-58, -32, 116, 78, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd23f';
      ctx.font = '900 15px "Impact", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HAIR TODAY!', 0, -10);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText('★ HOT GOSSIP ★', 0, 8);
      ctx.fillText('TOP 10 MULLETS', 0, 24);
    }
    ctx.restore();
  }

  // 10. Dizzy orbiting stars & left-finger PROP HEAD grab prompt when fainted!
  if (isFainted && opts.faint) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const a = timeSec * 4.2 + (i * Math.PI) / 2;
      const sx = Math.cos(a) * 64;
      const sy = -104 + Math.sin(a) * 14;
      ctx.fillStyle = i % 2 === 0 ? '#ffd23f' : '#a7f3d0';
      ctx.strokeStyle = '#1e1628';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (opts.faint.droopAmount > 0.25) {
      const grabY = opts.faint.droopDir > 0 ? 74 : -70;
      const pulse = 1 + Math.sin(timeSec * 10) * 0.08;
      ctx.save();
      ctx.translate(0, grabY);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(255, 210, 63, 0.92)';
      ctx.strokeStyle = '#1e1628';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-64, -14, 128, 28, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1e1628';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.faint.droopDir > 0 ? '✋ PUSH HEAD UP!' : '✋ PULL HEAD DOWN!', 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
}

function drawBarbershopBackdrop(ctx: CanvasRenderingContext2D, timeSec: number): void {
  // Warm vintage barbershop wall gradient (bleeds past 700px height so tall phones stay seamless!)
  const wallGrad = ctx.createLinearGradient(0, -140, 0, WORLD_H + 180);
  wallGrad.addColorStop(0, '#fdf3e2');
  wallGrad.addColorStop(0.57, '#f5e2c4');
  wallGrad.addColorStop(0.575, '#3b6c7a');
  wallGrad.addColorStop(1, '#234652');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(-100, -160, WORLD_W + 200, WORLD_H + 340);

  // Subtle vintage vertical wallpaper stripes on upper wall
  ctx.fillStyle = 'rgba(210, 165, 115, 0.14)';
  for (let x = -80; x < WORLD_W + 80; x += 36) {
    ctx.fillRect(x, -160, 14, WORLD_H * 0.62 + 160);
  }

  // Wainscoting wood rail
  ctx.fillStyle = '#75462c';
  ctx.fillRect(-100, WORLD_H * 0.615, WORLD_W + 200, 12);

  // Animated spinning mini barber poles on left & right edges
  for (const px of [12, WORLD_W - 26]) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(px, 165, 14, 150, 7);
    ctx.fillStyle = '#fff9f2';
    ctx.fill();
    ctx.clip();
    const scroll = (timeSec * 36) % 28;
    for (let y = 135; y < 340; y += 28) {
      ctx.strokeStyle = '#d93848';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(px - 6, y + scroll);
      ctx.lineTo(px + 22, y + scroll + 14);
      ctx.stroke();

      ctx.strokeStyle = '#26619c';
      ctx.beginPath();
      ctx.moveTo(px - 6, y + scroll + 14);
      ctx.lineTo(px + 22, y + scroll + 28);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#332420';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, 165, 14, 150, 7);
    ctx.stroke();
  }

  // Oval barbershop mirror halo behind customer
  ctx.fillStyle = 'rgba(255, 252, 245, 0.45)';
  ctx.strokeStyle = '#c9934c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(HEAD_CX, HEAD_CY - 12, 142, 178, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Plush crimson barber chair backrest
  ctx.fillStyle = '#8e2330';
  ctx.strokeStyle = '#2d1219';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(HEAD_CX - 94, HEAD_CY + 60, 188, 170, 34);
  ctx.fill();
  ctx.stroke();
}

function drawToolCursor(ctx: CanvasRenderingContext2D, state: GameState, timeSec: number): void {
  if (!state.pointerWorld || state.phase !== 'playing') return;
  const { x, y } = state.pointerWorld;
  const active = state.pointerDown;
  const dirAngle = state.bladeAngle;
  const sizeMult = state.brushScale;
  const edgeOffset = getBladeEdgeOffset(state.activeTool, state.bladeAngle, state.brushScale);
  const baseRadius =
    state.activeTool === 'clippers'
      ? 28
      : state.activeTool === 'razor'
        ? 19
        : state.activeTool === 'growSpray'
          ? 32
          : 11;
  const radius = baseRadius * sizeMult;

  const ex = x + edgeOffset.x;
  const ey = y + edgeOffset.y;

  ctx.save();

  // 1. Directional active cutting-edge arc centered on the sharp blade edge (ex, ey)
  ctx.strokeStyle =
    state.activeTool === 'razor'
      ? active
        ? 'rgba(255, 45, 75, 0.95)'
        : 'rgba(255, 45, 75, 0.62)'
      : state.activeTool === 'growSpray'
        ? active
          ? 'rgba(52, 211, 153, 0.95)'
          : 'rgba(52, 211, 153, 0.65)'
        : state.activeTool === 'scissors'
          ? active
            ? 'rgba(46, 213, 180, 0.95)'
            : 'rgba(46, 213, 180, 0.65)'
          : active
            ? 'rgba(255, 214, 70, 0.95)'
            : 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = active ? 3.5 : 2.5;
  ctx.beginPath();
  ctx.arc(ex, ey, radius, dirAngle - 1.35, dirAngle + 1.35);
  ctx.stroke();

  // Safe guard back-arc (faint dashed)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(ex, ey, radius, dirAngle + 1.45, dirAngle - 1.45 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Scissors precision strategy: dashed barber cut-line showing exact shear trim plane!
  if (state.activeTool === 'scissors') {
    const lineHalf = 24 * sizeMult;
    const perpX = -Math.sin(dirAngle);
    const perpY = Math.cos(dirAngle);
    ctx.strokeStyle = active ? 'rgba(46, 213, 180, 0.95)' : 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(ex - perpX * lineHalf, ey - perpY * lineHalf);
    ctx.lineTo(ex + perpX * lineHalf, ey + perpY * lineHalf);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 2. Stylized directional tool rotated smoothly to state.bladeAngle!
  ctx.translate(x, y);
  ctx.rotate(dirAngle + Math.PI / 2);

  if (state.activeTool === 'clippers') {
    const jitter = active ? Math.sin(timeSec * 90) * 1.8 : 0;
    const sc = 0.74 + sizeMult * 0.26;
    ctx.translate(jitter, 12);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#e03e52';
    ctx.strokeStyle = '#1b1420';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-13, -4, 26, 38, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e4eaf2';
    ctx.fillRect(-16, -15, 32, 13);
    ctx.strokeRect(-16, -15, 32, 13);
  } else if (state.activeTool === 'scissors') {
    const open = active ? Math.abs(Math.sin(timeSec * 28)) * 0.26 : 0.2;
    ctx.translate(0, 10);
    ctx.strokeStyle = '#e6ecf5';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(14 * Math.sin(open) + 5, 14);
    ctx.moveTo(0, -20);
    ctx.lineTo(-14 * Math.sin(open) - 5, 14);
    ctx.stroke();
    ctx.strokeStyle = '#1d9a8f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(8, 19, 5.5, 0, Math.PI * 2);
    ctx.arc(-8, 19, 5.5, 0, Math.PI * 2);
    ctx.stroke();
  } else if (state.activeTool === 'growSpray') {
    // Fizzy emerald Hair Growth Spray can!
    ctx.translate(0, 14);
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = '#1b1420';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-12, -2, 24, 34, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-6, -11, 12, 9, 3);
    ctx.fill();
    ctx.stroke();
    if (active) {
      ctx.fillStyle = 'rgba(110, 231, 183, 0.45)';
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(-22 * sizeMult, -42 * sizeMult);
      ctx.lineTo(22 * sizeMult, -42 * sizeMult);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Classic Folding Barber Straight Razor (shaving blade — NOT a butcher knife!)
    ctx.translate(0, 6);
    ctx.fillStyle = '#eef4fb';
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, -26);
    ctx.quadraticCurveTo(3, -27, 5, -21);
    ctx.lineTo(5, 2);
    ctx.lineTo(-4, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Honed shaving edge glint
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-3, -24);
    ctx.lineTo(-3, 0);
    ctx.stroke();
    // Brass pivot rivet
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(1, 5, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Hinged warm tortoiseshell folding razor handle
    ctx.save();
    ctx.translate(1, 6);
    ctx.rotate(0.62);
    ctx.fillStyle = '#8b4513';
    ctx.strokeStyle = '#1b1420';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-4.5, 0, 9, 32, 4.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(0, 16, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawSpeechCallout(ctx: CanvasRenderingContext2D, state: GameState): void {
  if (!state.callout) return;
  const { text, tone } = state.callout;
  const y = 178;

  ctx.save();
  ctx.font = '700 18px "Fredoka", system-ui, sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = Math.min(WORLD_W - 28, tw + 34);
  const bx = (WORLD_W - bw) / 2;

  const bg =
    tone === 'danger'
      ? '#ff334b'
      : tone === 'warn'
        ? '#ff9f1c'
        : tone === 'happy'
          ? '#2ec4b6'
          : '#ffffff';
  const fg = tone === 'info' ? '#1c1526' : '#ffffff';

  ctx.fillStyle = bg;
  ctx.strokeStyle = '#1c1526';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(bx, y - 22, bw, 38, 16);
  ctx.fill();
  ctx.stroke();

  // Speech tail
  ctx.beginPath();
  ctx.moveTo(HEAD_CX - 8, y + 16);
  ctx.lineTo(HEAD_CX + 8, y + 16);
  ctx.lineTo(HEAD_CX, y + 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, WORLD_W / 2, y - 3, bw - 22);
  ctx.restore();
}

function drawHazardTelegraphBanner(ctx: CanvasRenderingContext2D, state: GameState, timeSec: number): void {
  if (state.phase !== 'playing' || state.hazard.stage !== 'telegraph') return;
  const progress = 1 - Math.max(0, state.hazard.timer / Math.max(0.001, state.hazard.duration));
  const pulse = 0.85 + 0.15 * Math.sin(timeSec * 22);

  ctx.save();
  ctx.translate(WORLD_W / 2, 134);
  ctx.scale(pulse, pulse);

  const label =
    state.hazard.type === 'sneeze'
      ? '⚠️ SNEEZE! LIFT FINGER! ⚠️'
      : state.hazard.type === 'headTilt'
        ? state.hazard.direction < 0
          ? '⚠️ HEAD TURNING LEFT! ⚠️'
          : '⚠️ HEAD TURNING RIGHT! ⚠️'
        : '⚠️ ANGRY SHAKE! WATCH OUT! ⚠️';

  ctx.fillStyle = '#ff2442';
  ctx.strokeStyle = '#fff5d6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-146, -18, 292, 36, 18);
  ctx.fill();
  ctx.stroke();

  // Countdown bar inside badge
  ctx.fillStyle = 'rgba(255, 240, 140, 0.35)';
  ctx.beginPath();
  ctx.roundRect(-142, -14, 284 * (1 - progress), 28, 14);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px "Fredoka", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

export function renderMainCanvas(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  timeSec: number,
  skipOverlays = false
): void {
  ctx.save();

  // Apply screen shake on nicks / over-cuts / sneeze!
  if (state.screenShake > 0.2) {
    const sx = (Math.random() - 0.5) * state.screenShake * 1.6;
    const sy = (Math.random() - 0.5) * state.screenShake * 1.6;
    ctx.translate(sx, sy);
  }

  drawBarbershopBackdrop(ctx, timeSec);

  // Customer Head + Hair in animated head transform
  ctx.save();
  ctx.translate(HEAD_CX + state.headOffsetX, HEAD_CY + state.headOffsetY);
  ctx.rotate(state.headRotation);

  const lookTargetLocal = state.pointerWorld ? worldToHeadLocal(state, state.pointerWorld) : null;
  drawCustomerHead(ctx, state.customer, state.strands, {
    useTargetLengths: false,
    anger: state.anger,
    lookTargetLocal,
    hazardStage: state.hazard.stage,
    hazardType: state.hazard.type,
    nickMarks: state.nickMarks,
    timeSec,
    showDangerGlow: state.phase === 'playing',
    activeTool: state.activeTool,
    distraction: state.distraction,
    faint: state.faint,
    baldRatio: state.baldRatio,
  });
  ctx.restore();

  // Falling severed hair clippings
  for (const c of state.clippings) {
    ctx.save();
    ctx.globalAlpha = c.alpha;
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);
    ctx.strokeStyle = c.color;
    ctx.lineWidth = c.thickness;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-c.lengthPx * 0.5, 0);
    ctx.lineTo(c.lengthPx * 0.5, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Snip & Nick sparks
  for (const sp of state.sparks) {
    const a = 1 - sp.life / sp.maxLife;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.size * a, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Live tool cursor (stays aligned with zoomed world coords!)
  drawToolCursor(ctx, state, timeSec);

  if (!skipOverlays) {
    renderHudOverlays(ctx, state, timeSec);
  }

  ctx.restore();
}

export function renderHudOverlays(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  timeSec: number
): void {
  // Speech, Faint Rescue Bar, Distraction status & Hazard telegraph callouts stay crisp & unzoomed!
  drawSpeechCallout(ctx, state);
  drawHazardTelegraphBanner(ctx, state, timeSec);

  if (state.phase === 'playing' && state.faint.active) {
    const pct = Math.min(1, state.faint.recoveryProgress / Math.max(1, state.faint.recoveryNeeded));
    ctx.save();
    ctx.translate(WORLD_W / 2, 134);
    ctx.fillStyle = '#7c2d12';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-142, -17, 284, 34, 17);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.roundRect(-138, -13, 276 * pct, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('😵 FAINTED! PROP HEAD + 🧴 GROW SPRAY!', 0, 0);
    ctx.restore();
  } else if (state.phase === 'playing' && state.distraction && state.hazard.stage !== 'telegraph') {
    ctx.save();
    ctx.translate(WORLD_W / 2, 134);
    ctx.fillStyle = '#1d9a8f';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-132, -16, 264, 32, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const secLeft = state.distraction.remaining.toFixed(1);
    ctx.fillText(`🧖 DISTRACTED ${secLeft}s — CAN'T SEE CUTS!`, 0, 0);
    ctx.restore();
  }

  // Floating green "+2s CLEAN!" time-replenish popup!
  if (state.phase === 'playing' && state.timeBonusFlash > 0.02) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.timeBonusFlash * 1.4);
    const lift = (1 - state.timeBonusFlash) * 24;
    ctx.fillStyle = '#16a34a';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(128, 86 - lift, 96, 24, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.lastTimeBonusText || '+2s CLEAN!', 176, 98 - lift);
    ctx.restore();
  }

  // Urgent red danger vignette when anger is high or flashing
  const vignetteStrength = Math.max(
    state.angerFlash * 0.45,
    state.anger >= 70 ? ((state.anger - 70) / 30) * (0.28 + 0.1 * Math.sin(timeSec * 12)) : 0
  );
  if (vignetteStrength > 0.01) {
    const grad = ctx.createRadialGradient(
      WORLD_W / 2,
      WORLD_H / 2,
      WORLD_W * 0.28,
      WORLD_W / 2,
      WORLD_H / 2,
      WORLD_H * 0.62
    );
    grad.addColorStop(0, 'rgba(255, 20, 45, 0)');
    grad.addColorStop(1, `rgba(255, 20, 45, ${vignetteStrength})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }
}

/**
 * Renders either the Reference Photo (target lengths) or the Player's Cut into a portrait canvas.
 */
export function renderPortraitToCanvas(
  canvas: HTMLCanvasElement,
  customer: CustomerAppearance,
  strands: HairStrand[],
  useTargetLengths: boolean,
  anger = 0,
  nickMarks: NickMark[] = []
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);

  // Warm studio portrait photo backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  if (useTargetLengths) {
    bg.addColorStop(0, '#fff7e6');
    bg.addColorStop(1, '#e8d2b0');
  } else {
    bg.addColorStop(0, '#edf6f9');
    bg.addColorStop(1, '#cbe3ec');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Scale head cleanly inside the portrait card so tall Mohawks & long Mullets are 100% visible!
  const scale = Math.min(w / 345, h / 375);
  ctx.save();
  ctx.translate(w * 0.5, h * 0.54);
  ctx.scale(scale, scale);

  drawCustomerHead(ctx, customer, strands, {
    useTargetLengths,
    anger: useTargetLengths ? 0 : anger,
    lookTargetLocal: null,
    hazardStage: 'none',
    hazardType: 'sneeze',
    nickMarks: useTargetLengths ? [] : nickMarks,
    timeSec: 0,
    showDangerGlow: false,
  });

  ctx.restore();
}
