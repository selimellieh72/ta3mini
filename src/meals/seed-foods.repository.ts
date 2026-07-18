import { Injectable } from '@nestjs/common';
import { SeedFood } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// Seed foods are static reference data (curated in prisma/seed.ts), so the full
// list is cached in-memory for a few minutes to keep the save-time re-match (D10)
// and every meal log off the DB. Still queries-only (rules/00, D21) — the cache
// is a read optimization, not business logic.
const CACHE_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class SeedFoodsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private cache: SeedFood[] | null = null;
  private cacheExpiresAt = 0;

  /** All seed foods, served from a 5-minute in-memory cache. */
  async findAll(): Promise<SeedFood[]> {
    const now = Date.now();
    if (this.cache !== null && now < this.cacheExpiresAt) {
      return this.cache;
    }
    const foods = await this.prisma.seedFood.findMany();
    this.cache = foods;
    this.cacheExpiresAt = now + CACHE_TTL_MS;
    return foods;
  }
}
