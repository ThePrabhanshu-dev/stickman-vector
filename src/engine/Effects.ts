import { COLORS } from './Palette';

type ParticleShape = 'circle' | 'square' | 'line';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  drag: number;
  shape: ParticleShape;
  rotation: number;
  spin: number;
}

interface Ring {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface BurstOptions {
  speedMin?: number;
  speedMax?: number;
  lifeMin?: number;
  lifeMax?: number;
  sizeMin?: number;
  sizeMax?: number;
  gravity?: number;
  drag?: number;
  shape?: ParticleShape | 'mix';
  spread?: number;
  angle?: number;
  spin?: number;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)] as T;
}

/** Lightweight pooled particle + shockwave system. */
export class ParticleSystem {
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private readonly maxParticles: number;

  constructor(maxParticles = 700) {
    this.maxParticles = maxParticles;
  }

  clear(): void {
    this.particles.length = 0;
    this.rings.length = 0;
  }

  emit(
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    life: number,
    opts: Partial<Pick<Particle, 'gravity' | 'drag' | 'shape' | 'rotation' | 'spin'>> = {},
  ): void {
    if (this.particles.length >= this.maxParticles) this.particles.shift();
    this.particles.push({
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      size,
      color,
      gravity: opts.gravity ?? 0,
      drag: opts.drag ?? 0.99,
      shape: opts.shape ?? 'circle',
      rotation: opts.rotation ?? 0,
      spin: opts.spin ?? 0,
    });
  }

  burst(x: number, y: number, count: number, colors: readonly string[], opts: BurstOptions = {}): void {
    const speedMin = opts.speedMin ?? 80;
    const speedMax = opts.speedMax ?? 380;
    const lifeMin = opts.lifeMin ?? 0.3;
    const lifeMax = opts.lifeMax ?? 0.75;
    const sizeMin = opts.sizeMin ?? 1.8;
    const sizeMax = opts.sizeMax ?? 4.8;
    const centerAngle = opts.angle ?? 0;
    const spread = opts.spread ?? Math.PI * 2;

    for (let i = 0; i < count; i++) {
      const angle = centerAngle + rand(-spread / 2, spread / 2);
      const speed = rand(speedMin, speedMax);
      let shape: ParticleShape;
      if (opts.shape === 'mix' || opts.shape === undefined) {
        shape = Math.random() < 0.35 ? 'line' : Math.random() < 0.5 ? 'square' : 'circle';
      } else {
        shape = opts.shape;
      }
      this.emit(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, pick(colors), rand(sizeMin, sizeMax), rand(lifeMin, lifeMax), {
        gravity: opts.gravity ?? 780,
        drag: opts.drag ?? 0.985,
        shape,
        rotation: rand(0, Math.PI * 2),
        spin: opts.spin ?? rand(-10, 10),
      });
    }
  }

  ring(x: number, y: number, color: string, maxRadius: number, life = 0.35, lineWidth = 3): void {
    if (this.rings.length > 40) this.rings.shift();
    this.rings.push({ x, y, radius: 4, maxRadius, life, maxLife: life, color, lineWidth });
  }

  dust(x: number, y: number, direction: number, count = 3, spreadPower = 1): void {
    for (let i = 0; i < count; i++) {
      this.emit(
        x + rand(-7, 7),
        y + rand(-2, 1),
        direction * rand(18, 78) * spreadPower + rand(-24, 24),
        rand(-62, -12) * spreadPower,
        i % 3 === 0 ? '#a8b4c4' : COLORS.dust,
        rand(2, 4.6),
        rand(0.28, 0.52),
        { gravity: -18, drag: 0.94, shape: 'circle' },
      );
    }
  }

  slideDust(x: number, y: number, direction: number, speedFactor = 1): void {
    this.emit(
      x + rand(-6, 6),
      y - rand(0, 5),
      direction * rand(60, 150) * speedFactor,
      rand(-100, -25),
      Math.random() < 0.3 ? COLORS.amber : COLORS.dust,
      rand(2, 4.4),
      rand(0.22, 0.4),
      { gravity: 120, drag: 0.95, shape: Math.random() < 0.3 ? 'line' : 'circle' },
    );
  }

  wallSparks(x: number, y: number, wallDir: number): void {
    for (let i = 0; i < 2; i++) {
      this.emit(
        x + rand(-2, 2),
        y + rand(-8, 8),
        -wallDir * rand(20, 85),
        rand(-130, -20),
        i === 0 ? COLORS.amber : '#ffd43b',
        rand(1.6, 2.8),
        rand(0.2, 0.38),
        { gravity: 420, drag: 0.985, shape: 'line', rotation: rand(0, 6), spin: rand(-6, 6) },
      );
    }
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      const drag = Math.pow(p.drag, dt * 60);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      r.radius = 4 + (r.maxRadius - 4) * (1 - Math.pow(1 - t, 3));
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const r of this.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (0.5 + alpha * 0.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.45 + alpha * 0.55), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'square') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        const s = p.size * 1.25;
        ctx.fillRect(-s / 2, -s / 2, s, s);
      } else {
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.lineWidth = Math.max(1, p.size * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-p.size * 1.8, 0);
        ctx.lineTo(p.size * 1.8, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
