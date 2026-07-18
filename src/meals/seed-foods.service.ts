import { Injectable } from '@nestjs/common';
import { SeedFood } from '@prisma/client';
import { SeedFoodsRepository } from './seed-foods.repository';

// Lebanon dish matching (US-05). Seed foods always win over model/user numbers,
// re-enforced at save time by MealsService (D10). Holds no raw Prisma calls
// (rules/00); the repository owns the (cached) query.
@Injectable()
export class SeedFoodsService {
  constructor(private readonly repo: SeedFoodsRepository) {}

  /**
   * Match a meal name to a seed food, or null. Case-insensitive, in precedence:
   * exact name → exact alias → normalized (trim/lowercase/collapsed-whitespace)
   * against name and aliases. The seed list is small, so this is a linear scan
   * over the cached rows — no per-request DB round trip.
   */
  async match(name: string): Promise<SeedFood | null> {
    const foods = await this.repo.findAll();
    const lower = name.toLowerCase();
    const normalized = normalize(name);

    for (const food of foods) {
      if (food.name.toLowerCase() === lower) {
        return food;
      }
    }
    for (const food of foods) {
      if (food.aliases.some((alias) => alias.toLowerCase() === lower)) {
        return food;
      }
    }
    for (const food of foods) {
      if (normalize(food.name) === normalized) {
        return food;
      }
      if (food.aliases.some((alias) => normalize(alias) === normalized)) {
        return food;
      }
    }
    return null;
  }
}

// Trim, lowercase, and collapse internal whitespace to a single space.
function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}
