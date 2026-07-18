import { Test } from '@nestjs/testing';
import { SeedFood } from '@prisma/client';
import { SeedFoodsRepository } from './seed-foods.repository';
import { SeedFoodsService } from './seed-foods.service';

// Service tier: faked repository (rules/40). Proves the match precedence —
// exact name, alias, normalized — and a clean miss.
describe('SeedFoodsService.match', () => {
  let service: SeedFoodsService;
  let repo: { findAll: jest.Mock };

  const kibbeh: SeedFood = {
    id: 'seed-kibbeh',
    name: 'kibbeh',
    aliases: ['kibbe', 'fried kibbeh'],
    kcal: 290,
    proteinG: 12,
    carbG: 20,
    fatG: 17,
    servingDesc: '2 pieces (~90g)',
    createdAt: new Date(),
  };

  const shawarma: SeedFood = {
    id: 'seed-shawarma',
    name: 'shawarma sandwich',
    aliases: ['shawarma', 'chicken shawarma'],
    kcal: 610,
    proteinG: 28,
    carbG: 52,
    fatG: 30,
    servingDesc: '1 sandwich (~250g)',
    createdAt: new Date(),
  };

  beforeEach(async () => {
    repo = { findAll: jest.fn().mockResolvedValue([kibbeh, shawarma]) };
    const moduleRef = await Test.createTestingModule({
      providers: [SeedFoodsService, { provide: SeedFoodsRepository, useValue: repo }],
    }).compile();
    service = moduleRef.get(SeedFoodsService);
  });

  it('matches the exact name case-insensitively', async () => {
    expect(await service.match('Kibbeh')).toBe(kibbeh);
  });

  it('matches an alias case-insensitively', async () => {
    expect(await service.match('CHICKEN SHAWARMA')).toBe(shawarma);
  });

  it('matches after normalizing surrounding and collapsed whitespace', async () => {
    expect(await service.match('  shawarma   sandwich ')).toBe(shawarma);
  });

  it('matches a normalized alias (extra spaces around it)', async () => {
    expect(await service.match(' fried  kibbeh ')).toBe(kibbeh);
  });

  it('returns null on a miss', async () => {
    expect(await service.match('sushi')).toBeNull();
  });
});
