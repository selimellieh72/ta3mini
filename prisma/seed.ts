import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

// Realistic Lebanese dishes. Macros are per the serving described in servingDesc.
// Seed foods always win over model numbers at meal-log time (US-05, rules/10 #6).
const seedFoods: Prisma.SeedFoodCreateInput[] = [
  {
    name: 'kibbeh',
    aliases: ['kibbe', 'kebbe', 'kubba', 'fried kibbeh'],
    kcal: 290,
    proteinG: 12,
    carbG: 20,
    fatG: 17,
    servingDesc: '2 pieces (~90g)',
  },
  {
    name: 'shawarma sandwich',
    aliases: ['shawarma', 'chicken shawarma', 'shawarma wrap', 'shawarma sandwch'],
    kcal: 610,
    proteinG: 28,
    carbG: 52,
    fatG: 30,
    servingDesc: '1 sandwich (~250g)',
  },
  {
    name: 'fries',
    aliases: ['french fries', 'batata mekleye', 'potato fries', 'chips'],
    kcal: 430,
    proteinG: 5,
    carbG: 55,
    fatG: 21,
    servingDesc: '1 serving (~150g)',
  },
  {
    name: 'tabbouleh',
    aliases: ['tabouleh', 'tabbouli', 'tabouli', 'taboule'],
    kcal: 120,
    proteinG: 3,
    carbG: 18,
    fatG: 5,
    servingDesc: '1 cup (~150g)',
  },
  {
    name: 'fattoush',
    aliases: ['fatoush', 'fattoosh', 'fattouche'],
    kcal: 180,
    proteinG: 4,
    carbG: 20,
    fatG: 10,
    servingDesc: '1 bowl (~200g)',
  },
  {
    name: 'hummus',
    aliases: ['hommos', 'houmous', 'hommus', 'humus'],
    kcal: 220,
    proteinG: 8,
    carbG: 20,
    fatG: 13,
    servingDesc: '1/2 cup (~120g)',
  },
  {
    name: "man'ouche zaatar",
    aliases: ['manoushe zaatar', 'manakish zaatar', 'zaatar manoushe', 'manousheh zaatar'],
    kcal: 320,
    proteinG: 8,
    carbG: 42,
    fatG: 13,
    servingDesc: '1 piece (~120g)',
  },
  {
    name: "man'ouche cheese",
    aliases: ['manoushe cheese', 'jibneh manoushe', 'cheese manakish', 'cheese manoushe'],
    kcal: 400,
    proteinG: 15,
    carbG: 40,
    fatG: 20,
    servingDesc: '1 piece (~130g)',
  },
  {
    name: 'falafel sandwich',
    aliases: ['falafel wrap', 'falafel', 'falafel sandwch'],
    kcal: 540,
    proteinG: 15,
    carbG: 60,
    fatG: 26,
    servingDesc: '1 sandwich (~230g)',
  },
  {
    name: 'grilled chicken breast',
    aliases: ['grilled chicken', 'chicken breast', 'shish taouk breast'],
    kcal: 250,
    proteinG: 46,
    carbG: 0,
    fatG: 6,
    servingDesc: '1 breast (~150g)',
  },
  {
    name: 'labneh with olive oil',
    aliases: ['labneh', 'labne', 'lebne', 'labaneh'],
    kcal: 180,
    proteinG: 8,
    carbG: 6,
    fatG: 14,
    servingDesc: '~100g with 1 tbsp olive oil',
  },
  {
    name: 'rice with vermicelli',
    aliases: ['riz', 'lebanese rice', 'rice', 'roz', 'riz bel shaghria'],
    kcal: 280,
    proteinG: 6,
    carbG: 52,
    fatG: 6,
    servingDesc: '1 cup (~200g)',
  },
  {
    name: 'mujaddara',
    aliases: ['mjaddara', 'mujadara', 'moujadara', 'mudardara'],
    kcal: 310,
    proteinG: 11,
    carbG: 50,
    fatG: 8,
    servingDesc: '1 cup (~200g)',
  },
  {
    name: 'kafta skewer',
    aliases: ['kafta', 'kefta', 'kofta', 'kafta meshwiye'],
    kcal: 280,
    proteinG: 18,
    carbG: 3,
    fatG: 22,
    servingDesc: '1 skewer (~100g)',
  },
  {
    name: 'batata harra',
    aliases: ['spicy potatoes', 'batata hara', 'batata harrah'],
    kcal: 250,
    proteinG: 4,
    carbG: 30,
    fatG: 13,
    servingDesc: '1 serving (~150g)',
  },
];

const quests: Prisma.QuestCreateInput[] = [
  {
    code: 'LOG_3',
    title: 'Log 3 meals',
    description: 'Log 3 meals today.',
    targetCount: 3,
    xpReward: 20,
  },
  {
    code: 'USE_CHAT',
    title: 'Chat with your food buddy',
    description: 'Send a message in chat today.',
    targetCount: 1,
    xpReward: 10,
  },
  {
    code: 'LOG_BREAKFAST',
    title: 'Log breakfast',
    description: 'Log your first meal of the day.',
    targetCount: 1,
    xpReward: 10,
  },
];

async function main(): Promise<void> {
  for (const food of seedFoods) {
    await prisma.seedFood.upsert({
      where: { name: food.name },
      update: food,
      create: food,
    });
  }

  for (const quest of quests) {
    await prisma.quest.upsert({
      where: { code: quest.code },
      update: quest,
      create: quest,
    });
  }

  console.log(`Seeded ${seedFoods.length} foods and ${quests.length} quests.`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: Error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
